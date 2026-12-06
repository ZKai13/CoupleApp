// 数字加千位逗号:1234 → "1,234"。
// 直接用 n.toLocaleString('en-US') 每次都会重新准备一整套格式规则,在动画里一秒调用 60 次就会顿;
// 这里只准备一次,之后重复用
const INT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })

export const num = (n) => INT.format(n)
