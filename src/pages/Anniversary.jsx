import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { daysTogether, daysUntilNext, formatDate, nextMilestone } from '../lib/dates'
import TopNav from '../components/TopNav'
import './Anniversary.css'

function Anniversary() {
  const [items, setItems] = useState([])
  const [newTitle, setNewTitle] = useState('')
  const [newDate, setNewDate] = useState('')
  const [error, setError] = useState('')
  // 修改面板:正在改哪一个纪念日(null = 面板没开),以及面板里的输入
  const [editing, setEditing] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDate, setEditDate] = useState('')
  const [saving, setSaving] = useState(false)

  async function loadItems() {
    const { data, error } = await supabase
      .from('anniversaries')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) setError(error.message)
    else setItems(data)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方加了纪念日,这边马上看到
    const channel = supabase
      .channel('anniversaries_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'anniversaries' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  async function addItem(e) {
    e.preventDefault()
    const title = newTitle.trim()
    if (!title || !newDate) return

    const { error } = await supabase.from('anniversaries').insert({ title, date: newDate })
    if (error) setError(error.message)
    else {
      setNewTitle('')
      setNewDate('')
    }
    loadItems()
  }

  function openEdit(item) {
    setEditing(item)
    setEditTitle(item.title)
    setEditDate(item.date)
  }

  // 点"保存"才真的改:日期选择器滚动时日期会不停变,不能一滚就存
  async function saveEdit(e) {
    e.preventDefault()
    const title = editTitle.trim()
    if (!title || !editDate || saving) return
    setSaving(true)
    const { error } = await supabase.from('anniversaries').update({ title, date: editDate }).eq('id', editing.id)
    setSaving(false)
    if (error) {
      setError(error.message)
      return
    }
    setEditing(null)
    loadItems()
  }

  async function deleteItem(item) {
    const { error } = await supabase.from('anniversaries').delete().eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  const main = items.find((item) => item.is_main)
  const days = main ? daysTogether(main.date) : null
  const milestone = days ? nextMilestone(days) : null

  // 其他纪念日:离得最近的排最前面
  const others = items
    .filter((item) => !item.is_main)
    .map((item) => ({ ...item, daysLeft: daysUntilNext(item.date) }))
    .sort((a, b) => a.daysLeft - b.daysLeft)

  return (
    <div className="anniv-page">
      <TopNav title="纪念日" backTo="/more" />

      {/* 最大的一块:在一起第几天 */}
      <section className="anniv-hero">
        <p className="anniv-hero-label">我们在一起的第</p>
        <p className="anniv-hero-number">
          {days ?? '–'}
          <span className="anniv-hero-unit">天</span>
        </p>
        {main && <p className="anniv-hero-date">从 {formatDate(main.date)} 开始</p>}
        {milestone && (
          <p className="anniv-hero-milestone">
            再过 {milestone.left} 天,就是第 {milestone.target} 天
          </p>
        )}
      </section>

      {error && <p className="anniv-error" role="alert">出错了:{error}</p>}

      <h2 className="anniv-section-title">其他纪念日</h2>

      {others.length === 0 && <p className="anniv-empty">还没有,加一个生日或者重要的日子吧</p>}

      <ul className="anniv-list">
        {others.map((item) => (
          <li key={item.id} className="anniv-item">
            {/* 点这一块(名字、日期、还有几天)打开修改面板 */}
            <button className="anniv-item-main" onClick={() => openEdit(item)} aria-label={`修改 ${item.title}`}>
              <span className="anniv-item-text">
                <span className="anniv-item-title">{item.title}</span>
                <span className="anniv-item-date">{formatDate(item.date)}</span>
              </span>
              <span className={`anniv-item-left${item.daysLeft === 0 ? ' is-today' : ''}`}>
                {item.daysLeft === 0 ? '就是今天 ♥' : `还有 ${item.daysLeft} 天`}
              </span>
            </button>
            <button
              className="anniv-delete"
              onClick={() => deleteItem(item)}
              aria-label={`删除 ${item.title}`}
            >
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </li>
        ))}
      </ul>

      <form className="anniv-form" onSubmit={addItem}>
        <input
          className="anniv-input"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="纪念日名字,比如:她的生日"
          aria-label="纪念日名字"
        />
        <input
          className="anniv-input"
          type="date"
          value={newDate}
          onChange={(e) => setNewDate(e.target.value)}
          aria-label="日期"
        />
        <button className="anniv-add" type="submit" disabled={!newTitle.trim() || !newDate}>
          添加纪念日
        </button>
      </form>

      {/* 修改纪念日:名字和日期 */}
      {editing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setEditing(null)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="修改纪念日" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">修改纪念日</h2>
                <button className="sheet-close" onClick={() => setEditing(null)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>
              <form className="anniv-edit-form" onSubmit={saveEdit}>
                <input
                  className="sheet-input"
                  value={editTitle}
                  maxLength={50}
                  aria-label="名字"
                  onChange={(e) => setEditTitle(e.target.value)}
                />
                <input
                  className="sheet-input"
                  type="date"
                  value={editDate}
                  aria-label="日期"
                  onChange={(e) => setEditDate(e.target.value)}
                />
                <button className="sheet-primary" type="submit" disabled={!editTitle.trim() || !editDate || saving}>
                  {saving ? '保存中...' : '保存'}
                </button>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Anniversary
