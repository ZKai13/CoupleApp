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
      // 光标放到最后面:数字是从右边一个一个推进去的。
      // 但如果已经选取了文字(例如全选,准备整个换掉),就不要动,不然全选会被取消、新数字接在旧的后面
      onFocus={(e) => {
        const el = e.target
        requestAnimationFrame(() => {
          if (el.selectionStart === el.selectionEnd) el.setSelectionRange(el.value.length, el.value.length)
        })
      }}
    />
  )
}

export default MoneyInput
