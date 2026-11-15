// 主题颜色:每部手机自己选(存在这部手机里,不会影响对方)。
// 做法:在 <html> 上加 data-accent="blue",index.css 里对应的那组 --primary 就会盖掉原本的。
// 所有按钮、选中态本来就用 var(--primary),所以整个 app 一起换色,不用改任何组件
export const ACCENTS = [
  { value: 'rose', label: '胭脂' },
  { value: 'blue', label: '雾蓝' },
  { value: 'tea', label: '奶茶' },
  { value: 'lilac', label: '紫藤' },
]

const KEY = 'accent'

export function getAccent() {
  try {
    const saved = localStorage.getItem(KEY)
    if (ACCENTS.some((a) => a.value === saved)) return saved
  } catch {
    // 存不了(无痕模式之类):用默认
  }
  return 'rose'
}

export function applyAccent(value = getAccent()) {
  document.documentElement.dataset.accent = value
}

export function setAccent(value) {
  try {
    localStorage.setItem(KEY, value)
  } catch {
    // 存不了也照样换,只是下次打开会回到默认
  }
  applyAccent(value)
}
