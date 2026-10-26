import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { dayKey, dayLabel, timeLabel } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Notes.css'

function Notes() {
  const { user, getProfile } = useProfile()
  const [notes, setNotes] = useState([])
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

  // 纸条变多时,自动滚到最底下
  useEffect(() => {
    // 滚到整个页面的最底部。不能用 scrollIntoView:它会把最后一张纸条对齐到屏幕最下缘,
    // 那里正好被"贴在底部的输入栏"盖住,所以会差一截
    window.scrollTo({ top: document.documentElement.scrollHeight })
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
    loadNotes()
  }

  return (
    <div className="notes-page">
      <TopNav
        left={
          <>
            <Link to="/" className="top-nav-back" aria-label="返回首页">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3L5 8l5 5" />
              </svg>
            </Link>
            <span className="top-nav-title">小纸条</span>
          </>
        }
      />

      <div className="notes-list">
        {notes.length === 0 && (
          <p className="notes-empty">
            <span className="notes-empty-heart">💌</span>
            还没有小纸条,写下第一张吧
          </p>
        )}

        {notes.map((note, i) => {
          const mine = note.added_by === user.id
          const author = getProfile(note.added_by)
          // 和上一张不是同一天,就先放一个日期标题
          const newDay = i === 0 || dayKey(notes[i - 1].created_at) !== dayKey(note.created_at)

          return (
            <div key={note.id}>
              {newDay && <p className="notes-day">{dayLabel(note.created_at)}</p>}

              <div className={`note-row${mine ? ' is-mine' : ''}`}>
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
