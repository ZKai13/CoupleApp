import { supabase } from './supabase'
import { VAPID_PUBLIC_KEY } from './config'

// 这部手机能不能收通知:iPhone 要 iOS 16.4 以上,而且要"从主屏幕打开"才有这些功能
export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

// 打开 app 时就把 Service Worker 装好(装过了不会重复装)
export function registerServiceWorker() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
}

// 自己在菜单里关掉通知时记一下,这样打开 app 时不会又被自动开回来
const OFF_KEY = 'pushTurnedOff'

function setTurnedOff(off) {
  try {
    if (off) localStorage.setItem(OFF_KEY, '1')
    else localStorage.removeItem(OFF_KEY)
  } catch {
    // 存不了也没关系
  }
}

function turnedOff() {
  try {
    return Boolean(localStorage.getItem(OFF_KEY))
  } catch {
    return false
  }
}

// 公钥是 base64url 文字,浏览器要的是一串数字(Uint8Array)
function keyToBytes(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0))
}

// 这部手机现在有没有在收通知
export async function isSubscribed() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.ready
  return Boolean(await reg.pushManager.getSubscription())
}

// 开启通知:问权限 → 向手机要一个"收件地址" → 存进数据库,服务器才知道往哪里寄
export async function subscribe() {
  // iPhone 规定:一定要在"手指点按钮"的那一刻问权限,所以这一步要放在最前面
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('没有允许通知。可以到 iPhone 的 设置 → 通知 里找到这个 app 打开')

  const reg = await navigator.serviceWorker.ready
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID_PUBLIC_KEY) }))

  const { endpoint, keys } = sub.toJSON()
  const { error } = await supabase
    .from('push_subscriptions')
    .upsert({ endpoint, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: 'endpoint' })
  if (error) throw error
  setTurnedOff(false)
}

// 以前已经按过"允许",但数据库里的地址不见了(重新登录、换了地址):打开 app 时悄悄补回去,不会再问。
// 自己关掉的就不补
export function ensureSubscribed() {
  if (pushSupported() && Notification.permission === 'granted' && !turnedOff()) subscribe().catch(() => {})
}

// 首页要不要出现"开启通知"的提示:这部手机能开、还没问过、也没按过"不用了"
const DISMISS_KEY = 'pushPromptDismissed'

export function shouldPromptPush() {
  if (!pushSupported() || Notification.permission !== 'default') return false
  try {
    return !localStorage.getItem(DISMISS_KEY)
  } catch {
    return true
  }
}

export function dismissPushPrompt() {
  try {
    localStorage.setItem(DISMISS_KEY, '1')
  } catch {
    // 存不了就下次再出现,没关系
  }
}

// 关掉这部手机的通知:手机那边退订,数据库里的地址也删掉
export async function unsubscribe() {
  setTurnedOff(true)
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (!sub) return
  await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}
