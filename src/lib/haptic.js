// 按下去轻轻震一下。
// iPhone 的网页 app 没有"震动"的功能,但 iOS 18 起,按一下"开关"(<input type="checkbox" switch>)
// 手机自己会震一下。所以要震的时候,临时做一个看不见的开关,帮你按它一下,再拿掉。
// Android 用 navigator.vibrate。都不支持就什么都不做(不会出错)。
// 一定要在"手指点下去"的那一刻叫它(像 onClick 里),不能等一下再叫,不然手机不让震

// iPad 新版会假装自己是 Mac,所以加看"有没有触控"
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function haptic() {
  try {
    if (!isIOS && navigator.vibrate) {
      navigator.vibrate(10)
      return
    }
    const label = document.createElement('label')
    label.ariaHidden = 'true'
    label.style.display = 'none'
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.setAttribute('switch', '')
    label.append(input)
    document.head.append(label)
    label.click()
    label.remove()
  } catch {
    // 震不了就算了
  }
}
