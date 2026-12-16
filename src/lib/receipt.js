// 拍收据记账:给 Gemini 的提示词 + 把回答整理成固定格式。
// 和 food.js 一样只用最基本的 JavaScript:app、测试、Supabase 云端小程序(npm run build-food-function 合并进去)共用这一份
import { extractJson } from './food.js'

// 记账的分类(要和 src/lib/categories.js 的 value 一致,测试会检查)。
// 这里不直接 import categories.js:那个文件用到手机的 localStorage,云端小程序里没有
export const RECEIPT_CATEGORIES = {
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

export const RECEIPT_PROMPT = `You are reading a receipt or payment screenshot from Malaysia (currency RM / MYR).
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
export function normalizeReceipt(data) {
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
export function parseReceiptResponse(text) {
  return normalizeReceipt(extractJson(text))
}
