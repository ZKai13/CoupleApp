import { useEffect, useState } from 'react'
import { supabase } from './supabase'

// 没网络也能用:新增的东西(记账、小纸条、想你)先试着送出去;
// 送不出去(没网络)就先放进手机里的"待寄信箱"(outbox),有网络了自动补送。
//
// 每一样都在手机上先给好 id:就算送到一半断线、不知道成功了没,再送一次也只会有一份
// (数据库看到同一个 id 会说"已经有了",我们就当作成功)

const KEY = 'outbox'
const CHANGE = 'outbox-change'

// 是不是"网络的问题"(不是资料错了)。Safari 断网时说 Load failed,Chrome 说 Failed to fetch
export function isNetworkError(error) {
  return !navigator.onLine || /fetch|network|load failed|timeout/i.test(error?.message ?? '')
}

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? []
  } catch {
    return []
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // 存不了(私密浏览之类)也不能怎样
  }
  window.dispatchEvent(new Event(CHANGE))
}

async function insertRow(table, row) {
  const result = await supabase.from(table).insert(row)
  // 23503 = 回复的那张纸条已经被删掉了:当作普通纸条送出去,不要把写好的话弄丢
  if (result.error?.code === '23503' && row.reply_to) return supabase.from(table).insert({ ...row, reply_to: null })
  return result
}

// 新增一行:送得出去就送;没网络就放进待寄信箱。
// values 里可以自己带 id(先在画面上显示的那种)。回传 { ok, queued, row, error }:queued = 先存在手机上了,等有网络再送
export async function insertOrQueue(table, values) {
  const row = { id: crypto.randomUUID(), ...values }
  const { error } = await insertRow(table, row)
  if (!error) return { ok: true, queued: false, row }
  if (!isNetworkError(error)) return { ok: false, error }
  // 记下现在的时间:之后才送出去,时间也要算"按下去的那一刻"(排序、算今天几次才对)
  const queuedRow = { created_at: new Date().toISOString(), ...row }
  write([...read(), { table, row: queuedRow }])
  return { ok: true, queued: true, row: queuedRow }
}

// 某张表还在待寄信箱里的那几行(不是 hook,哪里都能叫)
export function queued(table) {
  return read()
    .filter((x) => x.table === table)
    .map((x) => x.row)
}

// 把待寄信箱里的一样一样送出去
let flushing = false
export async function flush() {
  if (flushing || !navigator.onLine || read().length === 0) return
  // 还没登录就先不送(送了会被数据库规则挡下来)
  const { data } = await supabase.auth.getSession()
  if (!data.session) return
  flushing = true
  try {
    for (const item of read()) {
      const { error } = await insertRow(item.table, item.row)
      // 23505 = "已经有这个 id 了":上次其实送成功了,一样当作完成
      if (error && error.code !== '23505') {
        if (isNetworkError(error)) break // 又断线了:剩下的下次再送
        console.error('待寄信箱:这一样送不出去,丢掉', item, error)
      }
      write(read().filter((x) => x.row.id !== item.row.id))
    }
  } finally {
    flushing = false
  }
}

// app 一打开装一次:有网络了、回到 app、每 30 秒,都试着补送
export function installOutbox() {
  window.addEventListener('online', flush)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && flush())
  setInterval(flush, 30000)
  flush()
}

// 某张表(或全部)现在还在待寄信箱里的东西,会跟着变
export function useOutbox(table) {
  const pick = () => read().filter((x) => !table || x.table === table)
  const [items, setItems] = useState(pick)
  useEffect(() => {
    const update = () => setItems(pick())
    window.addEventListener(CHANGE, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(CHANGE, update)
      window.removeEventListener('storage', update)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table])
  return items
}

// 上次拿到的资料存在手机上,没网络时先拿出来看(只看,不能改)
export function saveCache(name, data) {
  try {
    localStorage.setItem(`cache:${name}`, JSON.stringify(data))
  } catch {
    // 太大存不下就算了
  }
}

export function loadCache(name) {
  try {
    return JSON.parse(localStorage.getItem(`cache:${name}`))
  } catch {
    return null
  }
}
