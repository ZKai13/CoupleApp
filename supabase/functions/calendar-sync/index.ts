// 云端小程序:接上 Google Calendar、iCloud 日历(只读)。
//   connect:网页送来是哪一家(source)和自己的 iCal 网址 → 先试拿一次,拿得到才存起来
//   sync:打开行程页时叫;两个人接上的日历,超过 10 分钟没更新的就去拿新的
// 网址像日历的钥匙:只存在资料库,只有这里读得到,不会传回网页,也不写进记录(log)。
// 部署:Supabase → Edge Functions → calendar-sync(index.ts + expand.js 两个文件)。要先跑 supabase/schedule.sql

import { createClient } from 'npm:@supabase/supabase-js@2'
import ICAL from 'npm:ical.js@2.2.1'
import { cleanUrl, expandCalendar } from './expand.js'

const DAY = 86400_000
const FRESH_MS = 10 * 60_000
const MAX_BYTES = 10_000_000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// 去 Google / iCloud 拿,排成一件一件的行程(前 60 天 ~ 后 180 天)。失败时丢出可以直接给人看的话
async function fetchEvents(source: string, saved: string) {
  let url = cleanUrl(saved, source)
  if (!url) throw new Error('网址不对')
  let text = ''
  try {
    const signal = AbortSignal.timeout(15_000)
    let res = await fetch(url, { redirect: 'manual', signal })
    // iCloud 有时会叫你去另一台机器拿:只跟到同一家的网址
    for (let i = 0; i < 2 && res.status >= 300 && res.status < 400; i++) {
      await res.body?.cancel()
      url = cleanUrl(new URL(res.headers.get('location') ?? '', url).href, source)
      if (!url) throw new Error('GONE')
      res = await fetch(url, { redirect: 'manual', signal })
    }
    if (res.status === 404 || res.status === 403) {
      await res.body?.cancel()
      throw new Error('GONE')
    }
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) {
      await res.body?.cancel()
      throw new Error('BUSY')
    }
    text = await res.text()
  } catch (e) {
    throw new Error((e as Error).message === 'GONE' ? '这个网址不能用了,重新复制一次' : '现在拿不到,等一下再试')
  }
  if (text.length > MAX_BYTES) throw new Error('这个日历太大了')
  try {
    return expandCalendar(ICAL, text, Date.now() - 60 * DAY, Date.now() + 180 * DAY)
  } catch {
    throw new Error('看不懂这个日历')
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: '只收 POST' }, 405)

  // 确认是登录的人
  const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: who } = await auth.auth.getUser()
  if (!who?.user) return json({ error: '要先登录' }, 401)
  const me = who.user.id
  // 小程序自己的权限:读得到网址、写得进 linked_events
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const body = await req.json().catch(() => ({}))

  if (body.action === 'connect') {
    const source = String(body.source ?? '')
    const url = cleanUrl(body.url, source)
    if (!url) return json({ error: source === 'icloud' ? '不是这个网址。要复制「公开日历」的链接' : '不是这个网址。要复制「Secret address in iCal format」那一条' })
    try {
      const events = await fetchEvents(source, url)
      const { error } = await db.from('linked_calendars').upsert({ user_id: me, source, url, show_details: body.show_details !== false, error: null })
      if (error) throw new Error('存不进去,等一下再试')
      const saved = await db.rpc('replace_linked_events', { p_user: me, p_source: source, p_events: events })
      if (saved.error) throw new Error('存不进去,等一下再试')
      return json({ ok: true, count: events.length })
    } catch (e) {
      return json({ error: (e as Error).message })
    }
  }

  if (body.action === 'sync') {
    const old = new Date(Date.now() - FRESH_MS).toISOString()
    const { data: calendars, error } = await db.from('linked_calendars').select('user_id, source, url').or(`checked_at.is.null,checked_at.lt.${old}`)
    if (error) return json({ error: '拿不到' })
    let updated = false
    await Promise.all(
      (calendars ?? []).map(async (c) => {
        try {
          const events = await fetchEvents(c.source, c.url)
          const saved = await db.rpc('replace_linked_events', { p_user: c.user_id, p_source: c.source, p_events: events })
          if (saved.error) throw new Error('存不进去,等一下再试')
          updated = true
        } catch (e) {
          // 拿不到就留着上次的行程,只记下原因
          await db.from('linked_calendars').update({ checked_at: new Date().toISOString(), error: (e as Error).message }).eq('user_id', c.user_id).eq('source', c.source)
        }
      }),
    )
    return json({ ok: true, updated })
  }

  return json({ error: '看不懂送来的内容' }, 400)
})
