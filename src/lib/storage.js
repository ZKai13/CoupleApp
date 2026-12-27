import { useEffect, useState } from 'react'
import { resizeToFit } from './image'
import { supabase } from './supabase'

// 私人存储桶(回忆、心愿清单)里的照片,不能直接用固定网址打开,
// 要先向 Supabase 领一张"临时门票"(signed URL):带着门票的网址才能看,过了时间就失效。
// 这样就算网址被转出去,过一阵子也打不开了。

const TTL = 60 * 60 // 门票有效 1 小时(单位:秒)
// 领过的门票先记着,1 小时内不用重复领:"桶/key" -> { url, expires }。
// 也存一份在手机上(关掉 app 再打开还能用),照片就不用每次等领门票才出来
const SAVE_KEY = 'signedUrls'
const PHOTO_CACHE = 'photos-v1' // 要和 public/sw.js 里的 PHOTOS 一样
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

// 退出登录:门票和存在手机上的照片(public/sw.js 存的)都清掉
export function forgetPhotos() {
  cache.clear()
  try {
    localStorage.removeItem(SAVE_KEY)
  } catch {
    // 没关系
  }
  globalThis.caches?.delete(PHOTO_CACHE).catch(() => {})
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
      const expires = now + (TTL - 600) * 1000
      const version = missing[i].split('?')[1] // 网址也带着版本:换了照片,手机上存的旧照片才不会被拿来用
      if (d.signedUrl) cache.set(`${bucket}/${missing[i]}`, { url: version ? `${d.signedUrl}&${version}` : d.signedUrl, expires })
      // 没有这个文件(以前的照片还没有小图):也记下来,不用每次都问
      else if (d.error) cache.set(`${bucket}/${missing[i]}`, { url: null, expires })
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

// ---- 小图 ----
// 一张照片存两份:原图(点开看)和小图(列表、格子用,大小约原图的四分之一)。
// 小图放在原图旁边:a/1.jpg → a/1.thumb.jpg
const THUMB_SIDE = 600
export const thumbOf = (path) => path.replace(/\.jpg$/, '.thumb.jpg')

async function uploadThumb(bucket, path, blob) {
  const thumb = await resizeToFit(blob, THUMB_SIDE)
  const { error } = await supabase.storage.from(bucket).upload(thumbOf(path), thumb, { contentType: 'image/jpeg' })
  if (!error) cache.delete(`${bucket}/${thumbOf(path)}`) // 之前记着"没有小图"的话,忘掉它
}

// 上传照片,顺便做一张小图。小图失败没关系(会先用原图),原图失败才算失败
export async function uploadPhoto(bucket, path, blob) {
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: 'image/jpeg' })
  if (error) throw error
  await uploadThumb(bucket, path, blob).catch(() => {})
}

// 删照片:原图和小图一起删。删不掉也不影响显示
export function removePhotos(bucket, paths) {
  if (paths.length > 0) supabase.storage.from(bucket).remove(paths.flatMap((p) => [p, thumbOf(p)]))
}

// 以前的照片没有小图:页面空闲时在背景补做,一次一张,每次打开 app 最多补几张(省流量)。
// mine:只补自己传的(有些存储桶只让人放进自己的文件夹)
let makeQuota = 12
const tried = new Set()
let making = Promise.resolve()
function makeThumbs(bucket, photos) {
  for (const { path, url } of photos) {
    const id = `${bucket}/${path}`
    if (makeQuota <= 0) return
    if (tried.has(id)) continue
    tried.add(id)
    makeQuota -= 1
    making = making
      .then(() => new Promise((resolve) => setTimeout(resolve, 1500)))
      .then(() => fetch(url))
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(res.statusText))))
      .then((blob) => uploadThumb(bucket, path, blob))
      .catch(() => {}) // 补不了就下次再说
  }
}

// 一次拿原图和小图的网址:{ full: { 路径: 网址 }, thumb: { 路径: 网址 } }
// 还没有小图的,thumb 里放的是原图,所以列表直接用 thumb 就好
export function usePhotos(bucket, paths, { mine = () => true } = {}) {
  const urls = useSignedUrls(bucket, paths.flatMap((p) => [p, thumbOf(p)]))
  const thumb = {}
  const without = []
  for (const path of paths) {
    const small = urls[thumbOf(path)]
    // undefined = 还在问;null = 问过了,没有小图
    thumb[path] = small === null ? urls[path] : small
    if (small === null && urls[path] && mine(path)) without.push(path)
  }

  const joined = without.join('\n')
  useEffect(() => {
    if (joined) makeThumbs(bucket, joined.split('\n').map((path) => ({ path, url: urls[path] })))
  }, [bucket, joined]) // eslint-disable-line react-hooks/exhaustive-deps

  return { full: urls, thumb }
}
