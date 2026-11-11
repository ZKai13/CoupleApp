import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { dayKey, dayLabel, timeLabel } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Envelope } from '../components/Graphics'
import './Notes.css'
import { vanish } from '../lib/vanish'

function Notes() {
  const { user, getProfile } = useProfile()
  const [notes, setNotes] = useState([])
  const [loaded, setLoaded] = useState(false) // 第一次拿回来了没(还没回来就显示骨架屏)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState(null) // 点了哪张自己的纸条(显示"删除")

  // 拿最近 200 张,最新的在最下面(像聊天)
  async function loadNotes() {
    const { data, error } = await supabase
      .from('notes')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200)

    if (error) setError(error.message)
    else {
      setNotes(data.reverse())
      // 我正在看着,所以这些都算"已读"。新纸条在页面开着时进来,也会走到这里
      // 等"已读"记好了,再通知底部 Tab 栏重新数红点(不然它数的时候还没记好,红点会留着)
      supabase
        .rpc('mark_seen', { p_feature: 'notes' })
        .then(() => window.dispatchEvent(new Event('notes-seen')))
    }
    setLoaded(true)
  }

  useEffect(() => {
    loadNotes()

    // 实时同步:对方一发,这边马上出现
    const channel = supabase
      .channel('notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, loadNotes)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 打开页面以后才进来的纸条(对方刚发、自己刚发):从下面冒上来。一开始就有的不用动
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

  async function sendNote(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return

    setError('')
    const { error } = await supabase.from('notes').insert({ content })
    if (error) setError(error.message)
    else setText('')
    loadNotes()
  }

  async function deleteNote(note) {
    const { error } = await supabase.from('notes').delete().eq('id', note.id)
    if (error) setError(error.message)
    setSelectedId(null)
    // 删掉的那张纸条慢慢模糊、消失,下面的滑上来
    if (!error) await vanish(`note-${note.id}`, () => setNotes((list) => list.filter((x) => x.id !== note.id)))
    loadNotes()
  }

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

        {notes.map((note, i) => {
          const mine = note.added_by === user.id
          const author = getProfile(note.added_by)
          // 和上一张不是同一天,就先放一个日期标题
          const newDay = i === 0 || dayKey(notes[i - 1].created_at) !== dayKey(note.created_at)

          return (
            <div key={note.id} data-vanish={`note-${note.id}`}>
              {newDay && <p className="notes-day">{dayLabel(note.created_at)}</p>}

              <div className={`note-row${mine ? ' is-mine' : ''}${seenRef.current && !seenRef.current.has(note.id) ? ' is-new' : ''}`}>
                {!mine && <Avatar url={author?.avatar_url} name={author?.name} size={32} />}

                <div className="note-body">
                  <div
                    className="note-bubble"
                    onClick={() => mine && setSelectedId(selectedId === note.id ? null : note.id)}
                  >
                    {note.content}
                  </div>
                  <div className="note-meta">
                    {timeLabel(note.created_at)}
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

      </div>

      {error && <p className="notes-error" role="alert">出错了:{error}</p>}

      <form className="notes-composer" onSubmit={sendNote}>
        <input
          className="notes-input"
          value={text}
          maxLength={500}
          onChange={(e) => setText(e.target.value)}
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
