import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { dayLabel } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Feedback.css'

function Feedback() {
  const { user, getProfile } = useProfile()
  const [items, setItems] = useState([])
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  async function loadItems() {
    const { data, error } = await supabase
      .from('feedback')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) setError(error.message)
    else setItems(data)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方写了新的意见,这边马上看到
    const channel = supabase
      .channel('feedback_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feedback' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  async function addItem(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content) return

    setError('')
    const { error } = await supabase.from('feedback').insert({ content })
    if (error) setError(error.message)
    else setText('')
    loadItems()
  }

  async function toggleDone(item) {
    const { error } = await supabase
      .from('feedback')
      .update({ is_done: !item.is_done })
      .eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  async function deleteItem(item) {
    const { error } = await supabase.from('feedback').delete().eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  const todo = items.filter((item) => !item.is_done)
  const done = items.filter((item) => item.is_done)

  function renderItem(item) {
    const author = getProfile(item.added_by)
    const mine = item.added_by === user.id

    return (
      <li key={item.id} className={`fb-item${item.is_done ? ' is-done' : ''}`}>
        <input
          className="fb-check"
          type="checkbox"
          checked={item.is_done}
          onChange={() => toggleDone(item)}
          aria-label={item.is_done ? '改回待处理' : '标记已完成'}
        />

        <div className="fb-body">
          <p className="fb-content">{item.content}</p>
          <p className="fb-meta">
            <Avatar url={author?.avatar_url} name={author?.name} size={20} />
            {author?.name || '对方'} · {dayLabel(item.created_at)}
          </p>
        </div>

        {/* 只有自己写的才能删 */}
        {mine && (
          <button className="fb-delete" onClick={() => deleteItem(item)} aria-label="删除这条意见">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        )}
      </li>
    )
  }

  return (
    <div className="fb-page">
      <TopNav
        left={
          <>
            <Link to="/" className="top-nav-back" aria-label="返回首页">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3L5 8l5 5" />
              </svg>
            </Link>
            <span className="top-nav-title">意见单</span>
          </>
        }
      />

      <header className="fb-header">
        <h1 className="fb-title">想要什么功能?</h1>
        <p className="fb-subtitle">新功能、哪里不好用,都写在这里</p>
      </header>

      <form className="fb-form" onSubmit={addItem}>
        <textarea
          className="fb-input"
          value={text}
          maxLength={500}
          rows={3}
          onChange={(e) => setText(e.target.value)}
          placeholder="比如:想要一个记录我们去过哪些地方的地图"
          aria-label="意见内容"
        />
        <button className="fb-submit" type="submit" disabled={!text.trim()}>
          提交
        </button>
      </form>

      {error && <p className="fb-error" role="alert">出错了:{error}</p>}

      {items.length === 0 && (
        <p className="fb-empty">
          <span className="fb-empty-icon">📮</span>
          还没有意见,写下第一条吧
        </p>
      )}

      {todo.length > 0 && (
        <>
          <h2 className="fb-section-label">待处理 · {todo.length}</h2>
          <ul className="fb-list">{todo.map(renderItem)}</ul>
        </>
      )}

      {done.length > 0 && (
        <>
          <h2 className="fb-section-label">已完成 · {done.length}</h2>
          <ul className="fb-list">{done.map(renderItem)}</ul>
        </>
      )}
    </div>
  )
}

export default Feedback
