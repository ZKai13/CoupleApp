// 自动产生的文件,不要直接改!改 src/lib/food.js 或 supabase/food-estimate-handler.ts,再跑 npm run build-food-function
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

// ===== 下面是云端小程序本身(上面是从 src/lib/food.js 合并进来的提示词和整理回答) =====
// 饮食页传来缩小后的照片 → 带着 Gemini 钥匙去问 → 把整理好的结果传回去。
// 钥匙放在 Supabase 的 Secrets(GEMINI_API_KEY),网页上永远看不到。
// 只有登录了小窝的人才能用(免得别人拿公开钥匙来用掉我们的免费额度)。

import { createClient } from 'npm:@supabase/supabase-js@2'

const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta'
const MODEL = Deno.env.get('GEMINI_MODEL') || 'gemini-3.5-flash'
// 主要的模型忙不过来时的备用:Google 的"最新 flash"别名
const FALLBACK_MODEL = 'gemini-flash-latest'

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
  try {
    const body = await req.json()
    image = String(body.image ?? '')
    mimeType = String(body.mimeType ?? mimeType)
    note = String(body.note ?? '')
  } catch {
    return json({ error: '看不懂送来的内容' }, 400)
  }
  if (!image) return json({ error: '没有照片' }, 400)
  // 网页会先缩小到 1024px,正常不到 1 MB;太大就是没缩小,挡下来
  if (image.length > 8_000_000) return json({ error: '照片太大了' }, 413)

  // 问 Gemini。503/500 = Google 那边太忙或临时出错:等一下再问;
  // 主要的模型一直忙,就换"最新的 flash"(gemini-flash-latest 会自动指向 Google 现在的 flash)再试
  const body = JSON.stringify({
    contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: image } }, { text: foodPrompt(note) }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
  })
  const models = MODEL === FALLBACK_MODEL ? [MODEL] : [MODEL, FALLBACK_MODEL]
  let res: Response | null = null
  let data: any = null
  let busy = false // 有没有遇过"太忙"
  attempts: for (const model of models) {
    for (let tryNo = 0; tryNo < 2; tryNo++) {
      res = await fetch(`${GEMINI_API}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body,
      })
      data = await res.json().catch(() => null)
      if (res.ok) break attempts
      console.error('Gemini 出错', model, res.status, data)
      if (res.status === 503 || res.status === 500) busy = true
      if (res.status !== 503 && res.status !== 500) break // 其他错误(额度、名字不对)再问也一样
      await new Promise((r) => setTimeout(r, 1500))
    }
    // 名字不对(404)或一直很忙:换下一个模型
    if (res && res.status !== 404 && res.status !== 503 && res.status !== 500) break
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
            ? `模型 ${MODEL} 停用了,去 Supabase Secrets 把 GEMINI_MODEL 换成新的`
            : `Gemini 出错了(${status})`
    return json({ error: reason }, 502)
  }

  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
  try {
    return json(parseFoodResponse(text))
  } catch (err) {
    console.error('整理回答失败', text)
    return json({ error: (err as Error).message }, 502)
  }
})
