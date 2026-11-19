// 像 TNG 那样输入金额:只打数字,最后两位自动当"仙"。
// 1348 → "13.48"、13480 → "134.80"、134 → "1.34";删到没有数字就变回空的。
// 输入框里原本是 "13.48",再打一个 5 变成 "13.485" → 只看数字 13485 → "134.85"
export const MAX_DIGITS = 8 // 最多 999999.99,打太多就不再变长

export function typedToAmount(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_DIGITS)
  if (!digits) return ''
  return (Number(digits) / 100).toFixed(2)
}
