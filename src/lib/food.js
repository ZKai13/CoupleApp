// 食物卡路里估算:给 Gemini 的提示词 + 把 Gemini 的回答整理成固定格式。
// 只用最基本的 JavaScript(没有 Node 专用的东西),
// 所以 app、测试脚本(Node)和 Supabase Edge Function(Deno,用 npm run build-food-function 合并进去)都用这一份。

// 问 Gemini 的话。要求它只回 JSON,格式固定,方便程序读
export const FOOD_PROMPT = `You are a nutrition estimator. Look at the photo and:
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
export const NOTE_MAX = 200

// 完整的提示词:基本的问法 + 拍照的人补的那句话(选填,例如"饭只吃了一半""两块鸡")。
// 照片最难看出的就是份量,这句话能让估算准很多
export function foodPrompt(note) {
  const extra = String(note ?? '').trim().slice(0, NOTE_MAX)
  if (!extra) return FOOD_PROMPT
  return `${FOOD_PROMPT}

The person who ate this added a note. Trust it over what you see when they conflict (portion size, how much was eaten, hidden ingredients), and still return only the JSON:
<note>${extra}</note>`
}

// 把 AI 回答里的 JSON 挖出来。
// 常见的几种包法都要能处理:```json ... ```、``` ... ```、前后多了几句话
export function extractJson(text) {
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
export function normalizeResult(data) {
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
export function parseFoodResponse(text) {
  return normalizeResult(extractJson(text))
}
