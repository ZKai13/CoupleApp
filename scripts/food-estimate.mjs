// 测试脚本:给一张食物照片,直接问 Gemini 有什么、多少卡路里,印出结果(不经过 app 和 Supabase)。
// 用法(在项目根目录):
//   npm run food:estimate -- test-photos/nasi-lemak.jpg        估算一张照片
//   npm run food:estimate -- test-photos/nasi-lemak.jpg --raw  顺便印出 Gemini 的原始回答
//   npm run food:estimate -- test-photos/nasi-lemak.jpg --note "饭只吃了一半"  补一句话
//   npm run food:models                                        列出你的钥匙能用哪些模型
// API 钥匙从 .env.local 的 GEMINI_API_KEY 读,不会写在代码里(不是 VITE_ 开头,所以网页拿不到)。

import { readFile, stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { foodPrompt, parseFoodResponse } from '../src/lib/food.js'

// 读 .env.local(Node 20.12 以上自带这个功能,不用装 dotenv)。读不到也不报错,下面会提醒你
try {
  process.loadEnvFile(fileURLToPath(new URL('../.env.local', import.meta.url)))
} catch {
  // 没有 .env.local,或 Node 太旧(没有 loadEnvFile)
}

const API = 'https://generativelanguage.googleapis.com/v1beta'
const apiKey = process.env.GEMINI_API_KEY
// 用哪个模型:可以在 .env 里改 GEMINI_MODEL。免费方案能用哪些,用 npm run models 查
const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash'

// 照片格式 → Gemini 要的 MIME 类型(iPhone 默认拍的是 HEIC)
const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
}

function fail(message) {
  console.error(`\n✗ ${message}\n`)
  process.exit(1)
}

// 叫 Gemini 的 API。钥匙放在 header(x-goog-api-key),不放在网址里,免得出现在记录里
async function callGemini(path, body) {
  const res = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    const reason = data?.error?.message ?? res.statusText
    if (res.status === 400 && /API key/i.test(reason)) fail(`API 钥匙不对:${reason}`)
    if (res.status === 404) fail(`找不到模型 ${model}。跑 npm run food:models 看看能用哪些,再改 .env.local 的 GEMINI_MODEL\n  (${reason})`)
    if (res.status === 429) fail(`超过免费额度了,等一下再试\n  (${reason})`)
    fail(`Gemini 出错了(${res.status}):${reason}`)
  }
  return data
}

// npm run models:列出支援"看图回答"(generateContent)的模型
async function listModels() {
  const data = await callGemini('models')
  const names = (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace('models/', ''))
  console.log(`\n你的钥匙能用的模型(${names.length} 个):\n`)
  for (const name of names) console.log(`  ${name}${name === model ? '   ← 现在用的' : ''}`)
  console.log('\n名字有 "flash" 的通常又快又有免费额度。要换就改 .env.local 的 GEMINI_MODEL\n')
}

async function estimate(imagePath, showRaw, note) {
  // 1. 读照片
  const mimeType = MIME_TYPES[extname(imagePath).toLowerCase()]
  if (!mimeType) fail(`不支援这种格式:${extname(imagePath) || '(没有副档名)'},要 jpg / png / webp / heic`)
  const info = await stat(imagePath).catch(() => null)
  if (!info) fail(`找不到照片:${imagePath}`)
  // 照片是放在请求里一起送的,太大会被拒绝。app 会先把照片缩小到 1024px
  if (info.size > 15 * 1024 * 1024) fail(`照片太大了(${(info.size / 1024 / 1024).toFixed(1)} MB),先缩小到 15 MB 以下`)
  const base64 = (await readFile(imagePath)).toString('base64')

  // 2. 送去 Gemini:照片 + 提示词;要求它用 JSON 回答,温度调低让数字比较稳定
  console.log(`\n正在问 ${model}…`)
  const started = Date.now()
  const data = await callGemini(`models/${model}:generateContent`, {
    contents: [{ parts: [{ inline_data: { mime_type: mimeType, data: base64 } }, { text: foodPrompt(note) }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
  })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)

  // 3. 拿出文字回答(Gemini 可能把回答拆成好几段,接起来)
  const candidate = data.candidates?.[0]
  const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('') ?? ''
  if (!text) fail(`Gemini 没有回答(原因:${candidate?.finishReason ?? data.promptFeedback?.blockReason ?? '不明'})`)
  if (showRaw) console.log(`\n--- Gemini 原始回答 ---\n${text}\n-----------------------`)

  // 4. 整理成固定格式,印出来
  let result
  try {
    result = parseFoodResponse(text)
  } catch (err) {
    fail(`${err.message}\n  加 --raw 可以看 Gemini 原本回了什么`)
  }

  console.log(`(花了 ${seconds} 秒)\n`)
  if (result.items.length === 0) {
    console.log('照片里没有认出食物。\n')
  } else {
    console.table(
      result.items.map((item) => ({
        食物: item.name,
        克: item.grams,
        卡路里: item.kcal,
        蛋白质g: item.protein,
        碳水g: item.carbs,
        脂肪g: item.fat,
      })),
    )
    console.log(`\n总共约 ${result.total_kcal} kcal\n`)
  }
  console.log(JSON.stringify(result, null, 2))
}

// ---- 从这里开始跑 ----
if (!apiKey) {
  fail('没有找到 GEMINI_API_KEY。\n  在项目根目录的 .env.local 加一行:GEMINI_API_KEY=你的钥匙')
}

const args = process.argv.slice(2)
if (args[0] === '--models') {
  await listModels()
} else {
  // --note 后面那一段是补的话,不是照片
  const noteAt = args.indexOf('--note')
  const note = noteAt >= 0 ? args[noteAt + 1] : ''
  const imagePath = args.find((a, i) => !a.startsWith('--') && (noteAt < 0 || i !== noteAt + 1))
  if (!imagePath) fail('要给一张照片,例如:npm run food:estimate -- test-photos/nasi-lemak.jpg')
  await estimate(imagePath, args.includes('--raw'), note)
}
