import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { dayLabel } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import './Feedback.css'
import { Envelope } from '../components/Graphics'
import { vanish } from '../lib/vanish'
import Sheet from '../components/Sheet'

function Feedback() {
  const { user, getProfile } = useProfile()
  // 换页再回来,先显示上次的清单,新的在背景拿;loaded = 有东西可以显示了没(没有就显示骨架屏)
  const [items, setItems, loaded, setLoaded] = useCachedList('page:feedback')
  const [text, setText] = useState('')
  const [adding, setAdding] = useState(false) // 写意见的面板开了没
  const [error, setError] = useState('')

  async function loadItems() {
    const { data, error } = await supabase
      .from('feedback')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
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
    else {
      setText('')
      setAdding(false)
    }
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
    // 删掉的那一条慢慢模糊、消失,下面的滑上来
    else await vanish(`fb-${item.id}`, () => setItems((list) => list.filter((x) => x.id !== item.id)))
    loadItems()
  }

  const todo = items.filter((item) => !item.is_done)
  const done = items.filter((item) => item.is_done)

  function renderItem(item) {
    const author = getProfile(item.added_by)
    const mine = item.added_by === user.id

    return (
      <li key={item.id} className={`fb-item${item.is_done ? ' is-done' : ''}`} data-vanish={`fb-${item.id}`}>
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
      <TopNav title="意见单" back />

      <button className="fab" onClick={() => setAdding(true)} aria-label="写意见">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {error && <p className="fb-error" role="alert">出错了:{error}</p>}

      {!loaded && <SkeletonRows count={3} height={80} lines={2} className="fb-skeleton" />}

      {loaded && items.length === 0 && (
        <p className="fb-empty">
          <Envelope className="fb-empty-icon" />
          点右下角的 + 写下第一条吧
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
      {/* 写意见的面板 */}
      {adding && (
        <Sheet title="写意见" onClose={() => setAdding(false)}>
          <form className="fb-form" onSubmit={addItem}>
            <textarea
              className="fb-input"
              value={text}
              maxLength={500}
              rows={4}
              onChange={(e) => setText(e.target.value)}
              placeholder="比如:想要一个记录我们去过哪些地方的地图"
              aria-label="意见内容"
              autoFocus
            />
            <button className="sheet-primary" type="submit" disabled={!text.trim()}>
              提交
            </button>
          </form>
        </Sheet>
      )}
    </div>
  )
}

export default Feedback
