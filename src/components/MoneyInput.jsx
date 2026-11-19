import { typedToAmount } from '../lib/money'

// 金额输入框(TNG 那种):跳出来的是纯数字键盘,不用打小数点。
// value / onChange 都是 "13.48" 这样的文字,和以前的输入框一样,所以外面的代码不用改
function MoneyInput({ value, onChange, ...props }) {
  return (
    <input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      onChange={(e) => onChange(typedToAmount(e.target.value))}
      // 光标永远在最后面:数字是从右边一个一个推进去的
      onFocus={(e) => {
        const el = e.target
        requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length))
      }}
    />
  )
}

export default MoneyInput
