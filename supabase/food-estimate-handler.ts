// ===== 下面是云端小程序本身(上面是从 src/lib/food.js、receipt.js 合并进来的提示词和整理回答) =====
// 网页传来缩小后的照片 → 带着 Gemini 钥匙去问 → 把整理好的结果传回去。
// 两种工作(task):food = 饮食页估卡路里(默认);receipt = 记账页读收据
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
      if (tryNo === 0) await new Promise((r) => setTimeout(r, 1500)) // 只在"同一个模型再问一次"之前等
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
    return json(task === 'receipt' ? parseReceiptResponse(text) : parseFoodResponse(text))
  } catch (err) {
    console.error('整理回答失败', text)
    return json({ error: (err as Error).message }, 502)
  }
})
