import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { dayKey, dayLabel } from '../lib/dates'
import { removePhotos, uploadPhoto, usePhotos } from '../lib/storage'
import { insertOrQueue, isNetworkError, loadCache, saveCache, useOutbox } from '../lib/outbox'
import { vanish } from '../lib/vanish'
import { Envelope, Icon } from '../components/Graphics'
import NoteBubble from '../components/NoteBubble'
import NoteComposer from '../components/NoteComposer'
import NoteMenu, { REACTIONS } from '../components/NoteMenu'
import NoteToList from '../components/NoteToList'
import TopNav from '../components/TopNav'
import './Wishlist.css' // 全屏看图(.wish-viewer)
import './Notes.css'

const PAGE = 100 // 一次拿几张;往上滑再拿更早的
const BOTTOM_SLACK = 160 // 离最下面这么近就当作"在看最新的"

const pageHeight = () => document.documentElement.scrollHeight
const setupError = (error) =>
  /reply_to|photo|kind|note_keeps|bucket|schema cache/i.test(error.message) ? '要先在 Supabase 运行 supabase/notes_chat.sql' : error.message

function Notes() {
  const { user, getProfile, partnerName } = useProfile()
  // 一打开先放上次存在手机上的纸条(马上看得到,没网络也看得到),新的拿回来再换掉
  const [notes, setNotes] = useState(() => loadCache('notes') ?? [])
  const [loaded, setLoaded] = useState(() => loadCache('notes') !== null) // 有东西可以显示了没
  const [sending, setSending] = useState([]) // 刚按发送、还没存好的:先显示在画面上
  const [error, setError] = useState('')
  const [reactions, setReactions] = useState([]) // 谁给哪张纸条什么回应 [{ note_id, user_id, kind }]
  const [keeps, setKeeps] = useState([]) // 收藏了哪几张(id)
  const [quotes, setQuotes] = useState({}) // 被回复、但太久以前没有载进来的纸条
  const [partnerSeen, setPartnerSeen] = useState(null) // 对方上次看小纸条的时间(显示"已读")
  const [partnerTyping, setPartnerTyping] = useState(false) // 对方正在打字
  const [menu, setMenu] = useState(null) // 长按了哪张 { note, anchor }
  const [replyTo, setReplyTo] = useState(null)
  const [listing, setListing] = useState(null) // 正在"加进清单"的纸条
  const [added, setAdded] = useState(null) // 刚加进了哪里(小提示)
  const [viewer, setViewer] = useState(null) // 全屏看哪张照片(路径)
  const [unseen, setUnseen] = useState(0) // 在看旧的时候,下面来了几张新的
  // 跳到很久以前的某一张(从搜索进来 /notes?note=xxx,或点了引用):先只显示那附近的,不用把中间几千张都载进来。
  // null = 平常的样子;{ id, rows, older, newer } = 那附近的纸条,上面 / 下面还有没有
  const [searchParams, setSearchParams] = useSearchParams()
  const atId = searchParams.get('note')
  const [past, setPast] = useState(() => (atId ? { id: atId, rows: [] } : null))

  const liveRef = useRef(null) // "正在写…"、"看过了"用的即时频道
  const typingSentRef = useRef(0) // 上次告诉对方"我在写"的时间
  const typingTimerRef = useRef(null)
  const pageRef = useRef(null)
  const notesRef = useRef(notes)
  const loadIdRef = useRef(0) // 第几次去拿;比较慢回来的旧答案不要盖掉新的
  const syncedRef = useRef(false) // 这次进来以后拿到过最新的了没
  const moreRef = useRef(false) // 上面还有没有更早的
  const loadingMoreRef = useRef(false)
  const keepPlaceRef = useRef(null) // 上面加了旧的之后,要停在原本看的地方
  const atBottomRef = useRef(!atId)
  const wantBottomRef = useRef(false) // 按了"回到最新":画好以后滚到最下面
  const pastRef = useRef(past)
  const pastIdRef = useRef(0) // 第几次跳;比较慢回来的旧答案不要用
  const foundRef = useRef(null) // 画好以后要滚到哪一张
  const unreadRef = useRef(false) // 有新的,但还没滑下去看
  const knownRef = useRef(null) // 画过的纸条;不在里面的就是新的,从下面冒上来
  const newestRef = useRef('') // 目前最新那张的时间
  const localPhotos = useRef({}) // 自己刚传的照片:直接用手机里的,不用等下载 { 路径: 网址 }

  useEffect(() => {
    notesRef.current = notes
    pastRef.current = past
  })

  // 告诉数据库"我看过了",再通知底部 Tab 栏重新数红点,还有对方那边的"已读"
  function markSeen() {
    if (document.visibilityState !== 'visible') return
    // 正在往上看旧的:新的还没看到,滑下去才算
    if (!atBottomRef.current) {
      unreadRef.current = true
      return
    }
    unreadRef.current = false
    supabase.rpc('mark_seen', { p_feature: 'notes' }).then(() => {
      window.dispatchEvent(new Event('notes-seen'))
      liveRef.current?.send({ type: 'broadcast', event: 'seen', payload: {} })
    })
  }

  // 拿最新的一页,最新的在最下面(像聊天)
  async function loadNotes() {
    // 手机知道自己没网络:不用去拿(会一直重试好几秒),直接用手机上的
    if (!navigator.onLine) {
      setNotes((old) => (old.length ? old : (loadCache('notes') ?? [])))
      setLoaded(true)
      return
    }
    const id = ++loadIdRef.current
    const { data, error } = await supabase.from('notes').select('*').order('created_at', { ascending: false }).limit(PAGE)
    if (id !== loadIdRef.current) return

    if (error) {
      // 没网络:留着上次的给他看
      if (!isNetworkError(error)) setError(error.message)
    } else {
      setError('')
      const latest = data.reverse()
      saveCache('notes', latest)
      // 之前往上滑载进来的旧纸条要留着(接得起来才留,中间不能漏)
      const old = notesRef.current
      const joins = syncedRef.current && old.some((n) => n.id === latest[0]?.id)
      if (!joins) moreRef.current = latest.length === PAGE
      syncedRef.current = true
      setNotes(joins ? [...old.filter((n) => n.created_at < latest[0].created_at), ...latest] : latest)
      // 对方新的纸条到了:就不用再显示"正在写…"
      setPartnerTyping(false)
      markSeen()
    }
    setLoaded(true)
    loadExtras()
  }

  // 滑到上面:再拿更早的一页
  async function loadOlder() {
    if (pastRef.current) return loadPast('older')
    if (!moreRef.current || loadingMoreRef.current || !syncedRef.current) return
    loadingMoreRef.current = true
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .lt('created_at', notesRef.current[0].created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE)
    loadingMoreRef.current = false
    if (error) return // 再滑一次就会再试
    moreRef.current = data.length === PAGE
    if (data.length === 0) return
    const older = data.reverse()
    keepPlaceRef.current = { height: pageHeight(), top: window.scrollY }
    setNotes((old) => [...older.filter((n) => n.created_at < old[0].created_at), ...old])
  }

  // ---- 跳到以前的某一张 ----

  const around = (side, time) =>
    side === 'older'
      ? supabase.from('notes').select('*').lte('created_at', time).order('created_at', { ascending: false }).limit(PAGE)
      : supabase.from('notes').select('*').gt('created_at', time).order('created_at', { ascending: true }).limit(PAGE)

  async function openPast(id) {
    const turn = ++pastIdRef.current
    atBottomRef.current = false
    const { data: note, error } = await supabase.from('notes').select('created_at').eq('id', id).maybeSingle()
    // 前面一页(包括它自己)和后面一页,一起拿
    const [before, after] = note ? await Promise.all([around('older', note.created_at), around('newer', note.created_at)]) : []
    if (turn !== pastIdRef.current) return
    if (!before?.data || !after?.data) {
      goLatest()
      await loadNotes() // 它成功时会清掉错误,所以等它好了才写
      const failed = error ?? before?.error ?? after?.error
      setError(!failed ? '这张纸条已经不在了' : isNetworkError(failed) ? '没有网络,看不到以前的' : failed.message)
      return
    }
    foundRef.current = id
    setPast({ id, rows: [...before.data.reverse(), ...after.data], older: before.data.length === PAGE, newer: after.data.length === PAGE })
  }

  // 在看以前的时候,滑到上面 / 下面:再接一页
  async function loadPast(side) {
    const now = pastRef.current
    if (!now[side] || loadingMoreRef.current) return
    const turn = pastIdRef.current
    loadingMoreRef.current = true
    const { data, error } = await around(side, now.rows.at(side === 'older' ? 0 : -1).created_at)
    loadingMoreRef.current = false
    if (error || turn !== pastIdRef.current) return
    const have = new Set(now.rows.map((n) => n.id))
    const rows = data.filter((n) => !have.has(n.id))
    if (side === 'older') keepPlaceRef.current = { height: pageHeight(), top: window.scrollY }
    setPast((p) => p && { ...p, rows: side === 'older' ? [...rows.reverse(), ...p.rows] : [...p.rows, ...rows], [side]: data.length === PAGE })
  }

  // 不看以前的了
  function leavePast() {
    pastIdRef.current++
    pastRef.current = null
    setPast(null)
    setSearchParams({}, { replace: true })
  }

  function goLatest() {
    atBottomRef.current = true
    wantBottomRef.current = true
    leavePast()
  }

  // 网址换了:从搜索进来 → 跳过去;按底下的"小纸条"(网址没有 note 了)→ 回到最新
  useEffect(() => {
    if (atId) openPast(atId)
    else if (pastRef.current) goLatest()
  }, [atId]) // eslint-disable-line react-hooks/exhaustive-deps

  // 往下滑、已经接到最新的了:变回平常的样子,画面不会动
  useEffect(() => {
    if (!past?.rows.length || past.newer) return
    const last = past.rows.at(-1).created_at
    setNotes((old) => [...past.rows, ...old.filter((n) => n.created_at > last)])
    moreRef.current = past.older
    syncedRef.current = true
    knownRef.current ??= new Set(past.rows.map((n) => n.id))
    newestRef.current ||= last
    setLoaded(true)
    leavePast()
  }, [past]) // eslint-disable-line react-hooks/exhaustive-deps

  // 滚到找到的那一张,让它亮一下
  useLayoutEffect(() => {
    const el = foundRef.current && document.getElementById(`note-${foundRef.current}`)
    if (!el) return
    foundRef.current = null
    el.scrollIntoView({ block: 'center' })
    window.dispatchEvent(new Event('tabbar-reset'))
    const color = getComputedStyle(document.documentElement).getPropertyValue('--primary-soft')
    const lit = { backgroundColor: color, boxShadow: `0 0 0 8px ${color}`, borderRadius: '4px' }
    el.closest('.note-row').animate([lit, { ...lit, offset: 0.6 }, { backgroundColor: 'transparent', boxShadow: '0 0 0 8px transparent', borderRadius: '4px' }], {
      duration: 2400,
      easing: 'ease-out',
    })
  }, [past])

  // 回应、收藏、"对方看到哪里"。还没运行 SQL 时会出错,就当没有这些功能
  async function loadExtras() {
    const [h, k, seen] = await Promise.all([
      supabase.from('note_hearts').select('*').order('created_at', { ascending: false }).limit(1000),
      supabase.from('note_keeps').select('note_id'),
      supabase.rpc('partner_seen_at', { p_feature: 'notes' }),
    ])
    if (!h.error) setReactions(h.data ?? [])
    if (!k.error) setKeeps((k.data ?? []).map((x) => x.note_id))
    if (!seen.error) setPartnerSeen(seen.data)
  }

  useEffect(() => {
    loadNotes()

    // 实时同步:对方一发,这边马上出现
    const channel = supabase
      .channel('notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, (change) => {
        // 删掉的可能是很上面的旧纸条,重新拿最新一页看不出来,所以直接拿掉
        if (change.eventType === 'DELETE') dropNote(change.old.id)
        loadNotes()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'note_hearts' }, loadExtras)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'note_keeps' }, loadExtras)
      .subscribe()

    // 即时频道(broadcast):不存进数据库,只是"喊一声"给正开着这一页的对方。
    // 像对讲机:对方开着才听得到,没开就算了
    const live = supabase
      .channel('notes_live', { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.user === user.id) return
        clearTimeout(typingTimerRef.current)
        setPartnerTyping(Boolean(payload?.typing))
        // 4 秒没再听到就当作停下来了(对方可能关了 app)
        if (payload?.typing) typingTimerRef.current = setTimeout(() => setPartnerTyping(false), 4000)
      })
      .on('broadcast', { event: 'seen' }, loadExtras)
      .subscribe()
    liveRef.current = live

    // 补送完(有网络了)、从别的 app 回来:重新拿一次
    const onBack = () => document.visibilityState === 'visible' && loadNotes()
    window.addEventListener('outbox-change', loadNotes)
    document.addEventListener('visibilitychange', onBack)

    return () => {
      supabase.removeChannel(channel)
      supabase.removeChannel(live)
      clearTimeout(typingTimerRef.current)
      window.removeEventListener('outbox-change', loadNotes)
      document.removeEventListener('visibilitychange', onBack)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const dropNote = (id) => {
    setNotes((list) => list.filter((n) => n.id !== id))
    setPast((p) => p && { ...p, rows: p.rows.filter((n) => n.id !== id) })
  }

  // ---- 滚动 ----

  // 滚到整个页面的最底部。不能用 scrollIntoView:它会把最后一张纸条对齐到屏幕最下缘,
  // 那里正好被"贴在底部的输入栏"盖住,所以会差一截
  function toBottom() {
    window.scrollTo({ top: pageHeight() })
    // 这是程序自己滚的,不是手指在滑:通知 Tab 栏别把它当成"往下滚"而收起来
    window.dispatchEvent(new Event('tabbar-reset'))
  }

  useEffect(() => {
    function onScroll() {
      const left = pageHeight() - window.innerHeight - window.scrollY // 下面还有多少没看
      // 在看以前的某一天:滑到最下面也还不是最新的
      if (pastRef.current) {
        if (left < 600) loadPast('newer')
      } else atBottomRef.current = left < BOTTOM_SLACK
      if (atBottomRef.current) {
        setUnseen(0)
        if (unreadRef.current) markSeen()
      }
      if (window.scrollY < 600) loadOlder()
    }
    window.addEventListener('scroll', onScroll, { passive: true })

    // 输入栏长高、"正在写…"出现:本来就在最下面的话,继续贴着最下面
    const observer = new ResizeObserver(() => {
      if (atBottomRef.current && !keepPlaceRef.current) toBottom()
    })
    observer.observe(pageRef.current)
    return () => {
      window.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 上面加了旧的:画面高了多少就往下移多少,看起来原地不动
  useLayoutEffect(() => {
    const place = keepPlaceRef.current
    if (!place) return
    keepPlaceRef.current = null
    window.scrollTo({ top: place.top + pageHeight() - place.height })
    window.dispatchEvent(new Event('tabbar-reset'))
  }, [notes, past])

  // ---- 要显示的纸条 ----

  // 还在待寄信箱里的也排进去(按时间),标"等待送出";刚按发送的一定在最下面
  const waiting = useOutbox('notes').map((x) => ({ ...x.row, queued: true }))
  const have = new Set(notes.map((n) => n.id))
  const queued = waiting.filter((n) => !have.has(n.id))
  queued.forEach((n) => have.add(n.id))
  const ready = past ? past.rows.length > 0 : loaded // 有东西可以显示了没
  const latest = [
    ...[...notes, ...queued].sort((a, b) => a.created_at.localeCompare(b.created_at)),
    ...sending.filter((n) => !have.has(n.id)),
  ]
  const shown = past ? past.rows : latest
  const byId = new Map(shown.map((n) => [n.id, n]))
  const quoteOf = (note) => (note.reply_to ? (byId.get(note.reply_to) ?? quotes[note.reply_to]) : null)

  const { full, thumb } = usePhotos(
    'notes',
    [...shown.filter((n) => !n.status).map((n) => n.photo), viewer].filter((p, i, all) => p && all.indexOf(p) === i),
    { mine: (path) => path.startsWith(`${user.id}/`) },
  )
  const photoUrl = (note) => note.photo && (localPhotos.current[note.photo] ?? thumb[note.photo])

  // 回复的是很久以前的纸条:另外拿那几张回来,才知道引用的是什么
  const missing = [...new Set(shown.map((n) => n.reply_to).filter((id) => id && !byId.has(id) && !(id in quotes)))].join(',')
  useEffect(() => {
    if (!missing || !ready) return
    supabase
      .from('notes')
      .select('*')
      .in('id', missing.split(','))
      .then(({ data }) => {
        if (data) setQuotes((old) => ({ ...old, ...Object.fromEntries(missing.split(',').map((id) => [id, null])), ...Object.fromEntries(data.map((n) => [n.id, n])) }))
      })
  }, [missing, ready])

  // 有新的纸条:自己写的、或本来就在看最新的 → 滚下去;正在看旧的 → 不打扰,只说有几张新的
  const isNew = (note) => knownRef.current !== null && !knownRef.current.has(note.id) && (Boolean(note.status) || note.created_at > newestRef.current)
  const shownIds = shown.map((n) => n.id).join()
  useEffect(() => {
    if (!loaded) return
    // 在看以前的:只记住有哪些,不滚动
    if (past) {
      if (knownRef.current) latest.forEach((n) => knownRef.current.add(n.id))
      return
    }
    const first = knownRef.current === null
    const fresh = shown.filter(isNew)
    knownRef.current = new Set([...(knownRef.current ?? []), ...shown.map((n) => n.id)])
    newestRef.current = notes.at(-1)?.created_at ?? newestRef.current
    if (first || atBottomRef.current || fresh.some((n) => n.added_by === user.id)) {
      atBottomRef.current = true
      if (first || fresh.length > 0 || wantBottomRef.current) toBottom()
      wantBottomRef.current = false
    } else if (fresh.length > 0) setUnseen((n) => n + fresh.length)
  }, [shownIds, loaded, past]) // eslint-disable-line react-hooks/exhaustive-deps

  // "已读"只放在对方看过的、我写的最后一张下面(像 iMessage)
  const lastRead = partnerSeen && !past
    ? shown.findLast((n) => n.added_by === user.id && !n.queued && !n.status && n.created_at <= partnerSeen)
    : null

  // ---- 写 ----

  // 打字时告诉对方"我在写"(最多 2 秒喊一次,不会一直喊)
  function tellTyping() {
    const now = Date.now()
    if (now - typingSentRef.current < 2000) return
    typingSentRef.current = now
    liveRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user: user.id, typing: true } })
  }

  function stopTyping() {
    if (!typingSentRef.current) return
    typingSentRef.current = 0
    liveRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user: user.id, typing: false } })
  }

  // 按发送:先放到画面上,再在背景慢慢送。好几张照片就一张一张排队送,顺序才不会乱
  async function send({ content, photos }) {
    setError('')
    if (past) goLatest() // 在看以前的:回到最新,才看得到自己刚写的
    const reply = replyTo?.id
    setReplyTo(null)
    const items = (photos.length ? photos : [null]).map((photo, i) => {
      const id = crypto.randomUUID()
      // 照片的宽高写在文件名里,对方还没下载好就先知道要留多大的位置
      const path = photo && `${user.id}/${id}_${photo.width}x${photo.height}.jpg`
      if (photo) localPhotos.current[path] = photo.url
      return {
        row: {
          id,
          content: i === 0 ? content : '', // 文字跟着第一张照片
          added_by: user.id,
          ...(path ? { photo: path } : {}),
          ...(reply && i === 0 ? { reply_to: reply } : {}),
        },
        blob: photo?.blob,
      }
    })
    const now = new Date().toISOString()
    setSending((list) => [...list, ...items.map((item) => ({ ...item.row, created_at: now, status: 'sending', item }))])
    for (const item of items) await deliver(item)
  }

  async function deliver(item) {
    const { id, photo } = item.row
    const mark = (status) => setSending((list) => list.map((n) => (n.id === id ? { ...n, status } : n)))
    mark('sending')
    try {
      if (item.blob && !item.uploaded) {
        await uploadPhoto('notes', photo, item.blob)
        item.uploaded = true // 再送一次时不用重传
      }
      // 没网络也能发:先放进待寄信箱(列表里显示"等待送出"),有网络自动送出去
      const { error, queued } = await insertOrQueue('notes', item.row)
      if (error) throw error
      // 送到了:等它出现在 notes 里才从"正在送"拿掉(下面的 useEffect),中间不会闪一下不见
      if (queued) setSending((list) => list.filter((n) => n.id !== id))
      else loadNotes()
    } catch (err) {
      mark('failed')
      if (!isNetworkError(err)) setError(setupError(err))
    }
  }

  useEffect(() => {
    setSending((list) => (list.some((n) => notes.some((x) => x.id === n.id)) ? list.filter((n) => !notes.some((x) => x.id === n.id)) : list))
  }, [notes])

  // ---- 长按菜单 ----

  // 按同一个 = 收回;按别的 = 换一个。先在画面上变,不用等网络
  async function react(note, kind) {
    const mine = (h) => h.note_id === note.id && h.user_id === user.id
    const had = reactions.find(mine)
    const off = (had?.kind ?? (had && 'heart')) === kind
    setReactions((list) => [...list.filter((h) => !mine(h)), ...(off ? [] : [{ note_id: note.id, user_id: user.id, kind }])])
    const { error } = off
      ? await supabase.from('note_hearts').delete().eq('note_id', note.id).eq('user_id', user.id)
      : await supabase.from('note_hearts').upsert({ note_id: note.id, user_id: user.id, kind }, { onConflict: 'note_id,user_id' })
    if (error) {
      setError(setupError(error))
      loadExtras()
    }
  }

  async function toggleKeep(note) {
    const had = keeps.includes(note.id)
    setKeeps((list) => (had ? list.filter((id) => id !== note.id) : [...list, note.id]))
    const { error } = had
      ? await supabase.from('note_keeps').delete().eq('note_id', note.id)
      : await supabase.from('note_keeps').insert({ note_id: note.id })
    // 23505 = 对方刚好也收藏了,一样算成功
    if (error && error.code !== '23505') {
      setError(setupError(error))
      loadExtras()
    }
  }

  async function deleteNote(note) {
    const { error } = await supabase.from('notes').delete().eq('id', note.id)
    if (error) return setError(error.message)
    if (note.photo) removePhotos('notes', [note.photo])
    // 删掉的那张纸条慢慢模糊、消失,下面的滑上来
    await vanish(`note-${note.id}`, () => dropNote(note.id))
    loadNotes()
  }

  function menuAction(note, action) {
    if (action === 'reply') setReplyTo(note)
    if (action === 'keep') toggleKeep(note)
    if (action === 'list') setListing(note)
    if (action === 'copy') navigator.clipboard?.writeText(note.content).catch(() => {})
    if (action === 'delete') deleteNote(note)
  }

  // 点引用的那一句:滚到原本那张,闪一下;太久以前、没有载进来的就跳过去
  function jumpTo(id) {
    const el = document.getElementById(`note-${id}`)
    if (!el) return openPast(id)
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' })
    el.animate([{ opacity: 1 }, { opacity: 0.4 }, { opacity: 1 }], { duration: 600, delay: smooth ? 300 : 0 })
  }

  // "加进购物清单了"几秒后自己收起来
  useEffect(() => {
    if (!added) return
    const timer = setTimeout(() => setAdded(null), 4000)
    return () => clearTimeout(timer)
  }, [added])

  const reactionOf = (note) => {
    const h = reactions.find((x) => x.note_id === note.id)
    return h ? (REACTIONS.find((r) => r.name === h.kind) ?? REACTIONS[0]) : null
  }

  return (
    <div className="notes-page" ref={pageRef}>
      <TopNav
        title="小纸条"
        right={
          <>
            <Link to="/notes/search" className="top-nav-action" aria-label="搜小纸条">
              <Icon name="search" size={20} />
            </Link>
            <Link to="/notes/kept" className="top-nav-action" aria-label="收藏">
              <Icon name="bookmark" size={20} />
            </Link>
          </>
        }
      />

      <div className="notes-list">
        {/* 还在加载:放几个灰色气泡,左边对方的(带头像)、右边自己的,一来一回像聊天 */}
        {!ready &&
          ['58%', '40%', '66%', '48%'].map((width, i) => (
            <div key={i} className={`note-row${i % 2 ? ' is-mine' : ''}`} aria-hidden="true">
              {i % 2 === 0 && <span className="skeleton note-avatar-skeleton" />}
              <span className="skeleton note-skeleton" style={{ width }} />
            </div>
          ))}

        {ready && shown.length === 0 && (
          <p className="notes-empty">
            <Envelope className="notes-empty-heart" />
            还没有小纸条,写下第一张吧
          </p>
        )}

        {shown.map((note, i) => {
          // 和上一张不是同一天,就先放一个日期标题
          const newDay = i === 0 || dayKey(shown[i - 1].created_at) !== dayKey(note.created_at)
          return (
            <div key={note.id} data-vanish={`note-${note.id}`}>
              {newDay && <p className="notes-day">{dayLabel(note.created_at)}</p>}
              <NoteBubble
                note={note}
                mine={note.added_by === user.id}
                isNew={isNew(note)}
                quote={quoteOf(note)}
                photoUrl={photoUrl(note)}
                reaction={reactionOf(note)}
                kept={keeps.includes(note.id)}
                read={lastRead?.id === note.id}
                onHold={(n) => setMenu({ note: n, anchor: document.getElementById(`note-${n.id}`).getBoundingClientRect() })}
                onQuote={() => jumpTo(note.reply_to)}
                onPhoto={() => setViewer(note.photo)}
                onRetry={() => deliver(note.item)}
              />
            </div>
          )
        })}

        {/* 对方正在写:像聊天 app 一样,下面一行小字 */}
        {partnerTyping && !past && (
          <p className="notes-typing" aria-live="polite">
            {partnerName ?? '对方'}正在写…
          </p>
        )}
      </div>

      <div className="notes-bottom">
        {/* 浮在输入栏上面的小提示:有新的、或刚加进清单 */}
        {(added || past || unseen > 0) && (
          <div className="notes-float" role="status">
            {added ? (
              <Link to={added.to}>
                <Icon name="check" size={18} />
                加进{added.label}了
              </Link>
            ) : (
              // 在看以前的:一律写"回到最新"。
              // 直接跳下去:离得远时慢慢滑要等很久,途中画面一变还会停在半路
              <button type="button" onClick={past ? goLatest : toBottom}>
                <Icon name="down" size={18} />
                {past ? '回到最新' : `${unseen} 张新的`}
              </button>
            )}
          </div>
        )}

        {error && <p className="notes-error" role="alert">出错了:{error}</p>}

        <NoteComposer
          replyTo={replyTo}
          replyName={replyTo?.added_by === user.id ? '自己' : (getProfile(replyTo?.added_by)?.name ?? '对方')}
          onCancelReply={() => setReplyTo(null)}
          onSend={send}
          onTyping={tellTyping}
          onStopTyping={stopTyping}
          onError={setError}
        />
      </div>

      {menu && (
        <NoteMenu
          note={menu.note}
          anchor={menu.anchor}
          mine={menu.note.added_by === user.id}
          quote={quoteOf(menu.note)}
          photoUrl={photoUrl(menu.note)}
          reaction={reactionOf(menu.note)?.name}
          kept={keeps.includes(menu.note.id)}
          onReact={(kind) => react(menu.note, kind)}
          onAction={(action) => menuAction(menu.note, action)}
          onClose={() => setMenu(null)}
        />
      )}

      {listing && (
        <NoteToList
          note={listing}
          photoUrl={listing.photo && (localPhotos.current[listing.photo] ?? full[listing.photo])}
          onClose={() => setListing(null)}
          onAdded={(target) => {
            setListing(null)
            setAdded(target)
          }}
        />
      )}

      {viewer &&
        createPortal(
          <div className="wish-viewer" role="dialog" aria-modal="true" aria-label="大图" onClick={() => setViewer(null)}>
            <img src={localPhotos.current[viewer] ?? full[viewer]} alt="" />
            <button className="wish-viewer-close" aria-label="关闭">
              <Icon name="close" size={18} />
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Notes
