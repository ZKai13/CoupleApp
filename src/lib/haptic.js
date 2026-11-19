// 按下去轻轻震一下。
// iPhone 的网页 app 没有"震动"的功能,但 iOS 18 起,按一下"开关"(<input type="checkbox" switch>)
// 手机自己会震一下。所以这里偷偷放一个看不见的开关,要震的时候帮你按它一下。
// Android 用 navigator.vibrate。都不支持就什么都不做(不会出错)。
// 一定要在"手指按下去"的那一刻叫它(像 onClick 里),不然手机不让震
let label = null

function hiddenSwitch() {
  if (label?.isConnected) return label
  label = document.createElement('label')
  label.setAttribute('aria-hidden', 'true')
  label.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.setAttribute('switch', '')
  input.tabIndex = -1
  label.append(input)
  document.body.append(label)
  return label
}

export function haptic() {
  try {
    if (navigator.vibrate) navigator.vibrate(10)
    else hiddenSwitch().click()
  } catch {
    // 震不了就算了
  }
}
