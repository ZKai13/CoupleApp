import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { dayKey, dayLabel, timeLabel } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Envelope } from '../components/Graphics'
import './Notes.css'
import { vanish } from '../lib/vanish'
import { insertOrQueue, isNetworkError, loadCache, saveCache, useOutbox } from '../lib/outbox'
import { haptic } from '../lib/haptic'
import { Icon } from '../components/Graphics'

function Notes() {
  const { user, getProfile, partnerName } = useProfile()
  // 一打开先放上次存在手机上的纸条(马上看得到,没网络也看得到),新的拿回来再换掉
  const [notes, setNotes] = useState(() => loadCache('notes') ?? [])
  const [loaded, setLoaded] = useState(() => loadCache('notes') !== null) // 有东西可以显示了没
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState(null) // 点了哪张自己的纸条(显示"删除")
  const [hearts, setHearts] = useState([]) // 谁给哪张纸条按了爱心 [{ note_id, user_id }]
  const [partnerSeen, setPartnerSeen] = useState(null) // 对方上次看小纸条的时间(显示"已读")
  const [partnerTyping, setPartnerTyping] = useState(false) // 对方正在打字
  const liveRef = useRef(null) // "正在写…"、"看过了"用的即时频道
  const typingSentRef = useRef(0) // 上次告诉对方"我在写"的时间
  const typingTimerRef = useRef(null)
  const pressRef = useRef(null) // 长按计时

  // 拿最近 200 张,最新的在最下面(像聊天)
  async function loadNotes() {
    // 手机知道自己没网络:不用去拿(会一直重试好几秒),直接用手机上的
    if (!navigator.onLine) {
      setNotes(loadCache('notes') ?? [])
      setLoaded(true)
      return
    }
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)

    // 没网络:先拿上次存在手机上的纸条出来看
    if (error && isNetworkError(error)) setNotes(loadCache('notes') ?? [])
    else if (error) setError(error.message)
    else {
      saveCache('notes', [...data].reverse())
      setNotes(data.reverse())
      // 我正在看着,所以这些都算"已读"。新纸条在页面开着时进来,也会走到这里
      // 等"已读"记好了,再通知底部 Tab 栏重新数红点(不然它数的时候还没记好,红点会留着)
      supabase
        .rpc('mark_seen', { p_feature: 'notes' })
        .then(() => {
          window.dispatchEvent(new Event('notes-seen'))
          // 告诉对方"我看过了",对方那边的"已读"马上出现
          liveRef.current?.send({ type: 'broadcast', event: 'seen', payload: {} })
        })
      // 对方新的纸条到了:就不用再显示"正在写…"
      setPartnerTyping(false)
    }
    setLoaded(true)
    loadExtras()
  }

  // 爱心和"对方看到哪里"。还没运行 notes_extras.sql 时会出错,就当没有这两个功能
  async function loadExtras() {
    const [h, seen] = await Promise.all([
      supabase.from('note_hearts').select('note_id, user_id'),
      supabase.rpc('partner_seen_at', { p_feature: 'notes' }),
    ])
    if (!h.error) setHearts(h.data ?? [])
    if (!seen.error) setPartnerSeen(seen.data)
  }

  useEffect(() => {
    loadNotes()

    // 实时同步:对方一发,这边马上出现
    const channel = supabase
      .channel('notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, loadNotes)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'note_hearts' }, loadExtras)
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

    return () => {
      supabase.removeChannel(channel)
      supabase.removeChannel(live)
      clearTimeout(typingTimerRef.current)
    }
  }, [])

  // 打字时告诉对方"我在写"(最多 2 秒喊一次,不会一直喊)
  function changeText(value) {
    setText(value)
    const now = Date.now()
    if (value.trim() && now - typingSentRef.current > 2000) {
      typingSentRef.current = now
      liveRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user: user.id, typing: true } })
    }
  }

  function stopTyping() {
    if (!typingSentRef.current) return
    typingSentRef.current = 0
    liveRef.current?.send({ type: 'broadcast', event: 'typing', payload: { user: user.id, typing: false } })
  }

  // 长按对方的纸条:送一颗爱心(再长按一次收回)
  async function toggleHeart(note) {
    const had = hearts.some((h) => h.note_id === note.id && h.user_id === user.id)
    // 先在画面上变,不用等网络
    setHearts((list) =>
      had ? list.filter((h) => !(h.note_id === note.id && h.user_id === user.id)) : [...list, { note_id: note.id, user_id: user.id }],
    )
    const { error } = had
      ? await supabase.from('note_hearts').delete().eq('note_id', note.id).eq('user_id', user.id)
      : await supabase.from('note_hearts').insert({ note_id: note.id })
    if (error) loadExtras()
  }

  // 按住 0.45 秒:爱心马上出现。iPhone 只让"手指的动作"本身震动(计时器里不行),
  // 所以震动留到手指放开的那一下
  const heartFiredRef = useRef(false)
  function pressStart(note) {
    clearTimeout(pressRef.current)
    heartFiredRef.current = false
    pressRef.current = setTimeout(() => {
      heartFiredRef.current = true
      toggleHeart(note)
    }, 450)
  }

  function pressEnd(e) {
    clearTimeout(pressRef.current)
    // 手指(touch)的震动交给下面的 touchEnd:iPhone 认 touchend 是"手指的动作",pointerup 不一定
    if (heartFiredRef.current && e?.type === 'pointerup' && e.pointerType !== 'touch') haptic()
  }

  function touchEnd() {
    if (heartFiredRef.current) haptic()
    heartFiredRef.current = false
  }

  // 打开页面以后才进来的纸条(对方刚发、自己刚发):从下面冒上来。一开始就有的不用动
  const waitingNotes = useOutbox('notes').map((x) => x.row)
  // 补送完(有网络了):重新拿一次
  useEffect(() => {
    window.addEventListener('outbox-change', loadNotes)
    return () => window.removeEventListener('outbox-change', loadNotes)
  }, [])

  const seenRef = useRef(null)
  useEffect(() => {
    if (loaded) seenRef.current = new Set(notes.map((n) => n.id))
  }, [notes, loaded])

  // 纸条变多时,自动滚到最底下
  useEffect(() => {
    // 滚到整个页面的最底部。不能用 scrollIntoView:它会把最后一张纸条对齐到屏幕最下缘,
    // 那里正好被"贴在底部的输入栏"盖住,所以会差一截
    window.scrollTo({ top: document.documentElement.scrollHeight })
    // 这是程序自己滚的,不是手指在滑:通知 Tab 栏别把它当成"往下滚"而收起来
    window.dispatchEvent(new Event('tabbar-reset'))
  }, [notes.length])

  // 对方开始写的时候,如果本来就在最下面,往下滚一点让"正在写…"露出来(在看旧纸条就不打扰)
  useEffect(() => {
    if (!partnerTyping) return
    const nearBottom = window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 160
    if (nearBottom) window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })
  }, [partnerTyping])

  async function sendNote(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return

    setError('')
    // 没网络也能发:先放进待寄信箱(列表里显示"等待送出"),有网络自动送出去
    const { error, queued } = await insertOrQueue('notes', { content, added_by: user.id })
    if (error) setError(error.message)
    else {
      setText('')
      stopTyping()
    }
    if (!queued) loadNotes()
  }

  async function deleteNote(note) {
    const { error } = await supabase.from('notes').delete().eq('id', note.id)
    if (error) setError(error.message)
    setSelectedId(null)
    // 删掉的那张纸条慢慢模糊、消失,下面的滑上来
    if (!error) await vanish(`note-${note.id}`, () => setNotes((list) => list.filter((x) => x.id !== note.id)))
    loadNotes()
  }

  // 还在待寄信箱里的纸条也排进去(按时间),标"等待送出"
  const have = new Set(notes.map((n) => n.id))
  const shown = [...notes, ...waitingNotes.filter((n) => !have.has(n.id)).map((n) => ({ ...n, queued: true }))].sort((a, b) =>
    a.created_at.localeCompare(b.created_at),
  )

  // "已读"只放在对方看过的、我写的最后一张下面(像 iMessage)
  const lastRead = partnerSeen
    ? [...shown].reverse().find((n) => n.added_by === user.id && !n.queued && n.created_at <= partnerSeen)
    : null

  return (
    <div className="notes-page">
      <TopNav title="小纸条" />

      <div className="notes-list">
        {/* 还在加载:放几个灰色气泡,左边对方的(带头像)、右边自己的,一来一回像聊天 */}
        {!loaded &&
          ['58%', '40%', '66%', '48%'].map((width, i) => (
            <div key={i} className={`note-row${i % 2 ? ' is-mine' : ''}`} aria-hidden="true">
              {i % 2 === 0 && <span className="skeleton note-avatar-skeleton" />}
              <span className="skeleton note-skeleton" style={{ width }} />
            </div>
          ))}

        {loaded && notes.length === 0 && (
          <p className="notes-empty">
            <Envelope className="notes-empty-heart" />
            还没有小纸条,写下第一张吧
          </p>
        )}

        {shown.map((note, i, notes) => {
          const mine = note.added_by === user.id
          const author = getProfile(note.added_by)
          // 和上一张不是同一天,就先放一个日期标题
          const newDay = i === 0 || dayKey(notes[i - 1].created_at) !== dayKey(note.created_at)
          const hearted = hearts.some((h) => h.note_id === note.id)

          return (
            <div key={note.id} data-vanish={`note-${note.id}`}>
              {newDay && <p className="notes-day">{dayLabel(note.created_at)}</p>}

              <div className={`note-row${mine ? ' is-mine' : ''}${seenRef.current && !seenRef.current.has(note.id) ? ' is-new' : ''}`}>
                {!mine && <Avatar url={author?.avatar_url} name={author?.name} size={32} />}

                <div className="note-body">
                  <div
                    className={`note-bubble${hearted ? ' has-heart' : ''}`}
                    onClick={() => mine && setSelectedId(selectedId === note.id ? null : note.id)}
                    onPointerDown={mine || note.queued ? undefined : () => pressStart(note)}
                    onPointerUp={pressEnd}
                    onPointerLeave={pressEnd}
                    onPointerCancel={pressEnd}
                    onTouchEnd={mine ? undefined : touchEnd}
                    onContextMenu={mine ? undefined : (e) => e.preventDefault()}
                    aria-label={mine ? undefined : `${note.content}(长按送爱心)`}
                  >
                    {note.content}
                    {hearted && (
                      <span className="note-heart" aria-label="爱心">
                        <Icon name="heart" size={14} />
                      </span>
                    )}
                  </div>
                  <div className="note-meta">
                    {note.queued ? '等待送出' : timeLabel(note.created_at)}
                    {lastRead?.id === note.id && <span className="note-read">已读</span>}
                    {mine && selectedId === note.id && (
                      <button className="note-delete" onClick={() => deleteNote(note)}>
                        删除
                      </button>
                    )}
                  </div>
                </div>

                {/* 我的头像在气泡右边 */}
                {mine && <Avatar url={author?.avatar_url} name={author?.name} size={32} />}
              </div>
            </div>
          )
        })}

        {/* 对方正在写:像聊天 app 一样,下面一行小字 */}
        {partnerTyping && (
          <p className="notes-typing" aria-live="polite">
            {partnerName ?? '对方'}正在写…
          </p>
        )}
      </div>

      {error && <p className="notes-error" role="alert">出错了:{error}</p>}

      <form className="notes-composer" onSubmit={sendNote}>
        <input
          className="notes-input"
          value={text}
          maxLength={500}
          onChange={(e) => changeText(e.target.value)}
          onBlur={stopTyping}
          placeholder="写一张小纸条..."
          aria-label="小纸条内容"
          enterKeyHint="send"
        />
        <button className="notes-send" type="submit" disabled={!text.trim()} aria-label="发送">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 16V4M4.5 9.5L10 4l5.5 5.5" />
          </svg>
        </button>
      </form>
    </div>
  )
}

export default Notes
