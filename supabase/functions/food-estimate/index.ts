// 自动产生的文件,不要直接改!改 src/lib/food.js、src/lib/receipt.js 或 supabase/food-estimate-handler.ts,再跑 npm run build-food-function
// 部署:Supabase → Edge Functions → food-estimate,把这整个文件贴进去 → Deploy

// 食物卡路里估算:给 Gemini 的提示词 + 把 Gemini 的回答整理成固定格式。
// 只用最基本的 JavaScript(没有 Node 专用的东西),
// 所以 app、测试脚本(Node)和 Supabase Edge Function(Deno,用 npm run build-food-function 合并进去)都用这一份。

// 问 Gemini 的话。要求它只回 JSON,格式固定,方便程序读
const FOOD_PROMPT = `You are a nutrition estimator. Look at the photo and:
1. Identify every distinct food or drink item in the photo.
2. Assume it is common Malaysian food (e.g. nasi lemak, roti canai, char kuey teow, mamak dishes, kopitiam drinks) unless it is clearly something else.
3. Estimate the portion of each item in grams, based on what is visible (plate size, cutlery, typical servings).
4. Estimate kcal, protein, carbs and fat (grams) for that portion.

Return ONLY valid JSON, no explanation, in exactly this shape:
{"items":[{"name":"","grams":0,"kcal":0,"protein":0,"carbs":0,"fat":0}],"total_kcal":0}

Rules:
- "name" is a short English name, add the Malay name in brackets if it is a local dish, e.g. "Coconut rice (nasi lemak)".
- All numbers are plain numbers (no units, no ranges).
- If there is no food in the photo, return {"items":[],"total_kcal":0}.`

// 补一句话最多几个字(太长没意义,也免得塞爆请求)
const NOTE_MAX = 200

// 完整的提示词:基本的问法 + 拍照的人补的那句话(选填,例如"饭只吃了一半""两块鸡")。
// 照片最难看出的就是份量,这句话能让估算准很多
function foodPrompt(note) {
  const extra = String(note ?? '').trim().slice(0, NOTE_MAX)
  if (!extra) return FOOD_PROMPT
  return `${FOOD_PROMPT}

The person who ate this added a note. Trust it over what you see when they conflict (portion size, how much was eaten, hidden ingredients), and still return only the JSON:
<note>${extra}</note>`
}

// 把 AI 回答里的 JSON 挖出来。
// 常见的几种包法都要能处理:```json ... ```、``` ... ```、前后多了几句话
function extractJson(text) {
  if (typeof text !== 'string') throw new Error('AI 没有回文字')
  let s = text.trim()

  // 去掉 markdown 代码块的围栏(```json 开头、``` 结尾)
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced) s = fenced[1].trim()

  // 还是有多余的字:只取第一个 { 到最后一个 } 之间
  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start === -1 || end <= start) throw new Error(`回答里找不到 JSON:${text.slice(0, 200)}`)

  try {
    return JSON.parse(s.slice(start, end + 1))
  } catch {
    throw new Error(`回答里的 JSON 格式坏了:${text.slice(0, 200)}`)
  }
}

// 把各种奇怪的数字(字符串 "120"、"120g"、负数、null)整理成 >= 0 的数字,保留 1 位小数
function toNumber(value) {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0
}

// 检查、整理成固定格式:{ items: [{ name, grams, kcal, protein, carbs, fat }], total_kcal }
// total_kcal 一律自己用每一样加起来,不相信 AI 算的总数(它有时会加错)
function normalizeResult(data) {
  if (!data || !Array.isArray(data.items)) throw new Error('JSON 里没有 items 清单')

  const items = data.items
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      name: String(item.name ?? '').trim() || 'Unknown food',
      grams: toNumber(item.grams),
      kcal: toNumber(item.kcal),
      protein: toNumber(item.protein),
      carbs: toNumber(item.carbs),
      fat: toNumber(item.fat),
    }))

  const total_kcal = Math.round(items.reduce((sum, item) => sum + item.kcal, 0))
  return { items, total_kcal }
}

// 一步到位:AI 的原始文字 → 整理好的结果
function parseFoodResponse(text) {
  return normalizeResult(extractJson(text))
}

// 拍收据记账:给 Gemini 的提示词 + 把回答整理成固定格式。
// 和 food.js 一样只用最基本的 JavaScript:app、测试、Supabase 云端小程序(npm run build-food-function 合并进去)共用这一份

// 记账的分类(要和 src/lib/categories.js 的 value 一致,测试会检查)。
// 这里不直接 import categories.js:那个文件用到手机的 localStorage,云端小程序里没有
const RECEIPT_CATEGORIES = {
  food: 'meals, restaurants, mamak, kopitiam, food delivery',
  dessert: 'desserts, cake, ice cream, sweet soup, pastries',
  drink: 'drinks, coffee, bubble tea, snacks',
  transport: 'Grab, taxi, petrol, parking, toll, LRT/MRT, bus',
  shopping: 'general online shopping (Shopee, Lazada) and things that fit no other category',
  clothes: 'clothes, shoes, bags, accessories (Uniqlo, H&M, Zara, Nike…)',
  beauty: 'skincare, makeup, perfume (Sephora, beauty counters)',
  fun: 'movies, games, karaoke, concerts, entertainment',
  date: 'a date for two people (only if it is clearly a date outing)',
  home: 'household items, groceries for the home, toiletries, cleaning',
  housing: 'rent, mortgage, maintenance / management fee',
  bills: 'electricity, water, internet / WiFi, phone bills (TNB, Unifi, Maxis…)',
  subscription: 'subscriptions and memberships (Netflix, Spotify, iCloud, apps)',
  gift: 'gifts, flowers',
  travel: 'hotels, flights, travel bookings',
  study: 'books, stationery, courses, printing',
  health: 'pharmacy, clinic, medicine',
  sport: 'gym, sports, yoga, court booking, sports gear',
  haircut: 'haircut, hair salon, nails, massage, spa',
  electronics: 'phones, earphones, computers, gadgets, chargers',
  other: 'anything else',
}

const RECEIPT_PROMPT = `You are reading a receipt or payment screenshot from Malaysia (currency RM / MYR).
Return ONLY valid JSON, no explanation, in exactly this shape:
{"merchant":"","total":0,"date":"","category":"","items":[{"name":"","price":0}]}

Rules:
- "merchant": the shop or restaurant name, short (max 30 characters). Empty string if you cannot tell.
- "total": the final amount actually paid, including tax and service charge, as a plain number (e.g. 45.9). 0 if you cannot find it.
- "date": the date on the receipt as YYYY-MM-DD, or "" if there is none.
- "category": exactly one of these values, the best fit for the whole receipt:
${Object.entries(RECEIPT_CATEGORIES)
  .map(([value, hint]) => `  ${value} = ${hint}`)
  .join('\n')}
- "items": every line item with its price (plain number, the line total, not unit price). Leave out tax, service charge, rounding, discounts and totals. Empty list if there are no line items.
- If the photo is not a receipt or payment screenshot, return {"merchant":"","total":0,"date":"","category":"other","items":[]}.`

// 把各种奇怪的金额("RM12.50"、"12,50"、负数、null)整理成 >= 0 的数字,保留 2 位小数
function toMoney(value) {
  const n =
    typeof value === 'number' ? value : parseFloat(String(value ?? '').replace(/,(\d{2})$/, '.$1').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0
}

// 只接受真的存在的日期,格式 YYYY-MM-DD
function toDate(value) {
  const s = String(value ?? '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''
  const d = new Date(`${s}T00:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? '' : s
}

// 检查、整理成固定格式:{ merchant, total, date, category, items: [{ name, price }] }
// 收据上没印总额(total 是 0)但有每一样的价钱:用加起来的当总额
function normalizeReceipt(data) {
  if (!data || typeof data !== 'object') throw new Error('看不懂 AI 的回答')
  const items = (Array.isArray(data.items) ? data.items : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({ name: String(item.name ?? '').trim().slice(0, 50), price: toMoney(item.price) }))
    .filter((item) => item.name && item.price > 0)
  let total = toMoney(data.total)
  if (!total && items.length) total = Math.round(items.reduce((sum, item) => sum + item.price * 100, 0)) / 100
  const category = Object.hasOwn(RECEIPT_CATEGORIES, data.category) ? data.category : 'other'
  return {
    merchant: String(data.merchant ?? '').trim().slice(0, 30),
    total,
    date: toDate(data.date),
    category,
    items,
  }
}

// 一步到位:AI 的原始文字 → 整理好的结果
function parseReceiptResponse(text) {
  return normalizeReceipt(extractJson(text))
}

// ===== 下面是云端小程序本身(上面是从 src/lib/food.js、receipt.js 合并进来的提示词和整理回答) =====
// 网页传来缩小后的照片 → 带着 Gemini 钥匙去问 → 把整理好的结果传回去。
// 两种工作(task):food = 饮食页估卡路里(默认);receipt = 记账页读收据
// 钥匙放在 Supabase 的 Secrets(GEMINI_API_KEY),网页上永远看不到。
// 只有登录了小窝的人才能用(免得别人拿公开钥匙来用掉我们的免费额度)。

import { createClient } from 'npm:@supabase/supabase-js@2'

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta'
// 先问又快又不容易塞车的轻量版(实测大约 1 秒);它忙不过来才问大一点的 flash。
// 以前先问 gemini-3.5-flash:常常回"太多人在用",等一下、再问、再换备用,一轮下来要等很久
const FAST_MODEL = Deno.env.get('GEMINI_FAST_MODEL') || 'gemini-3.5-flash-lite'
const MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash'
// 都忙的时候最后再试:Google 的"最新轻量版"别名
const FALLBACK_MODEL = 'gemini-flash-lite-latest'
// 每一次最多等几毫秒:模型卡住时不要让人一直等,直接换下一个
const ATTEMPT_MS = 20_000

// 允许网页从别的网址(Vercel)来叫这个小程序
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: '只收 POST' }, 405)

  // 确认是登录的人:用请求带来的登录凭证问 Supabase"你是谁"
  const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: who } = await auth.auth.getUser()
  if (!who?.user) return json({ error: '要先登录' }, 401)

  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) return json({ error: 'Supabase 的 Secrets 里还没放 GEMINI_API_KEY' }, 500)

  let image = ''
  let mimeType = 'image/jpeg'
  let note = '' // 拍照的人补的一句话(选填)
  let task = 'food'
  try {
    const body = await req.json()
    image = String(body.image ?? '')
    mimeType = String(body.mimeType ?? mimeType)
    note = String(body.note ?? '')
    task = body.task === 'receipt' ? 'receipt' : 'food'
  } catch {
    return json({ error: '看不懂送来的内容' }, 400)
  }
  if (!image) return json({ error: '没有照片' }, 400)
  // 网页会先缩小到 1024px,正常不到 1 MB;太大就是没缩小,挡下来
  if (image.length > 8_000_000) return json({ error: '照片太大了' }, 413)

  // 问 Gemini。503/500 = Google 那边太忙或临时出错:等一下再问;
  // 主要的模型一直忙,就换"最新的 flash"(gemini-flash-latest 会自动指向 Google 现在的 flash)再试
  const body = JSON.stringify({
    contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: image } }, { text: task === 'receipt' ? RECEIPT_PROMPT : foodPrompt(note) }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
  })
  // 依序问,重复的名字只问一次。太忙(503/500)、卡太久、名字停用(404)就马上换下一个,不再等
  const models = [...new Set([FAST_MODEL, MODEL, FALLBACK_MODEL])]
  let res: Response | null = null
  let data: any = null
  let busy = false // 有没有遇过"太忙"
  for (const model of models) {
    try {
      res = await fetch(`${GEMINI_API}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
        signal: AbortSignal.timeout(ATTEMPT_MS),
      })
    } catch (err) {
      console.error('Gemini 太久没回', model, err)
      busy = true
      res = null
      continue
    }
    data = await res.json().catch(() => null)
    if (res.ok) break
    console.error('Gemini 出错', model, res.status, data)
    if (res.status === 503 || res.status === 500) busy = true
    // 额度用完(429)或其他错误:换模型也可能一样,但不同模型的额度是分开算的,还是试下一个
  }
  if (!res || !res.ok) {
    const status = res?.status ?? 0
    // 404 = 这个模型名字 Google 已经停用了(旧模型会定期下架),去 Secrets 的 GEMINI_MODEL 换新的名字
    const reason =
      status === 429
        ? '今天的免费额度用完了,等一下再试'
        : busy
          ? 'Gemini 现在太忙了,过一两分钟再试'
          : status === 404
            ? `模型 ${FAST_MODEL} / ${MODEL} 停用了,去 Supabase Secrets 把 GEMINI_FAST_MODEL / GEMINI_MODEL 换成新的`
            : `Gemini 出错了(${status})`
    return json({ error: reason }, 502)
  }

  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
  try {
    return json(task === 'receipt' ? parseReceiptResponse(text) : parseFoodResponse(text))
  } catch (err) {
    console.error('整理回答失败', text)
    return json({ error: (err as Error).message }, 502)
  }
})
