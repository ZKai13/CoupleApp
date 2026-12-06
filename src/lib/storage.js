import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// 私人存储桶(回忆、心愿清单)里的照片,不能直接用固定网址打开,
// 要先向 Supabase 领一张"临时门票"(signed URL):带着门票的网址才能看,过了时间就失效。
// 这样就算网址被转出去,过一阵子也打不开了。

const TTL = 60 * 60 // 门票有效 1 小时(单位:秒)
// 领过的门票先记着,1 小时内不用重复领:"桶/key" -> { url, expires }。
// 也存一份在手机上(关掉 app 再打开还能用),照片就不用每次等领门票才出来
const SAVE_KEY = 'signedUrls'
const cache = new Map(loadSaved())

function loadSaved() {
  try {
    const now = Date.now()
    return Object.entries(JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}')).filter(([, v]) => v.expires > now)
  } catch {
    return []
  }
}

function save() {
  try {
    const now = Date.now()
    localStorage.setItem(SAVE_KEY, JSON.stringify(Object.fromEntries([...cache].filter(([, v]) => v.expires > now))))
  } catch {
    // 存不下就算了
  }
}

// 已经领过、还没过期的门票:不用等网络,马上就能用
function knownUrls(bucket, keys) {
  const now = Date.now()
  const out = {}
  for (const key of keys) {
    const hit = cache.get(`${bucket}/${key}`)
    if (hit?.expires > now) out[key] = hit.url
  }
  return out
}

// key 通常就是文件路径;路径后面可以带 "?v=版本",换了版本就会重新领一张(照片被覆盖时用)
const pathOf = (key) => key.split('?')[0]

async function signUrls(bucket, keys) {
  const now = Date.now()
  const missing = [...new Set(keys)].filter((key) => !(cache.get(`${bucket}/${key}`)?.expires > now))

  if (missing.length > 0) {
    // 一次领一整批,不用一张一张问
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing.map(pathOf), TTL)
    if (error) throw error
    data.forEach((d, i) => {
      // 提前 10 分钟当作过期,免得用到一半刚好失效
      if (d.signedUrl) cache.set(`${bucket}/${missing[i]}`, { url: d.signedUrl, expires: now + (TTL - 600) * 1000 })
    })
    save()
  }

  return Object.fromEntries(keys.map((key) => [key, cache.get(`${bucket}/${key}`)?.url]))
}

// 给一串照片 key,拿回 { key: 能打开的网址 }。还没领到的那几张暂时是 undefined
export function useSignedUrls(bucket, keys) {
  const joined = keys.join('\n') // 变成一个字符串,内容没变就不会重新领
  const [urls, setUrls] = useState(() => (joined ? knownUrls(bucket, joined.split('\n')) : {}))

  useEffect(() => {
    if (!joined) return
    let alive = true
    signUrls(bucket, joined.split('\n'))
      .then((result) => alive && setUrls((prev) => ({ ...prev, ...result })))
      .catch(() => {}) // 领不到就先不显示照片,不影响其他内容
    return () => {
      alive = false
    }
  }, [bucket, joined])

  return urls
}
