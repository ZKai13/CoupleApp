import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { vanish } from '../lib/vanish'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import { Doodle, Knot } from '../components/Graphics'
import './Wishes.css'

// 10/30 这样的短日期(实现的那天)
function shortDate(iso) {
  const d = new Date(iso)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

// 心愿清单:我和 ta 各自的心愿。只能写自己的;对方的心愿可以按"帮 ta 实现"
function Wishes() {
  const { user, partner, partnerName } = useProfile()
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState('')
  const [whose, setWhose] = useState('mine') // 现在看谁的:'mine' = 我的,'theirs' = ta 的
  const [editing, setEditing] = useState(null) // 正在写/改的心愿:{ isNew } 或者那一条
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [sheetError, setSheetError] = useState('')

  async function loadItems() {
    const { data, error } = await supabase.from('wishes').select('*').order('created_at', { ascending: false })
    if (error) setError(error.message)
    else {
      setError('')
      setItems(data)
    }
    setLoaded(true)
  }

  useEffect(() => {
    loadItems()
    // 实时同步:对方写了新心愿、帮你实现了,这边马上看到
    const channel = supabase
      .channel('wishes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wishes' }, loadItems)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const other = partnerName ?? 'ta'
  const owner = whose === 'mine' ? user.id : partner?.id
  const list = items.filter((item) => item.added_by === owner)
  const todo = list.filter((item) => !item.is_done)
  const done = list.filter((item) => item.is_done)

  function openAdd() {
    setEditing({ isNew: true })
    setTitle('')
    setNote('')
    setConfirmDelete(false)
    setSheetError('')
  }

  function openEdit(item) {
    setEditing(item)
    setTitle(item.title)
    setNote(item.note ?? '')
    setConfirmDelete(false)
    setSheetError('')
  }

  async function save(e) {
    e.preventDefault()
    const t = title.trim()
    if (!t || saving) return
    setSaving(true)
    const fields = { title: t, note: note.trim() || null }
    const { error } = editing.isNew
      ? await supabase.from('wishes').insert(fields)
      : await supabase.from('wishes').update(fields).eq('id', editing.id)
    setSaving(false)
    if (error) {
      setSheetError(error.message)
      return
    }
    setEditing(null)
    loadItems()
  }

  // 删除要点两次,防止手滑
  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const id = editing.id
    const { error } = await supabase.from('wishes').delete().eq('id', id)
    if (error) {
      setSheetError(error.message)
      return
    }
    setEditing(null)
    // 删掉的心愿慢慢模糊、消失,下面的滑上来
    await vanish(`wish-${id}`, () => setItems((all) => all.filter((x) => x.id !== id)))
    loadItems()
  }

  // 帮 ta 实现(或者按错了,改回"还没实现")
  async function toggleDone(item) {
    const fields = item.is_done
      ? { is_done: false, done_by: null, done_at: null }
      : { is_done: true, done_by: user.id, done_at: new Date().toISOString() }
    const { error } = await supabase.from('wishes').update(fields).eq('id', item.id)
    if (error) {
      setError(error.message)
      return
    }
    // 从这一组慢慢淡出,再出现在另一组
    await vanish(`wish-${item.id}`, () =>
      setItems((all) => all.map((x) => (x.id === item.id ? { ...x, ...fields } : x))),
    )
    loadItems()
  }

  function renderItem(item) {
    const mine = item.added_by === user.id
    const helper = item.done_by === user.id ? '我' : other
    const body = (
      <span className="wishes-text">
        <span className="wishes-title">{item.title}</span>
        {item.note && <span className="wishes-note">{item.note}</span>}
        {item.is_done && (
          <span className="wishes-done-by">
            <Doodle kind="check" size={14} />
            {helper} 帮忙实现 · {shortDate(item.done_at)}
          </span>
        )}
      </span>
    )
    return (
      <li key={item.id} className={`wishes-item${item.is_done ? ' is-done' : ''}`} data-vanish={`wish-${item.id}`}>
        {/* 自己的心愿:点一下可以改;对方的只能看 */}
        {mine ? (
          <button type="button" className="wishes-main" onClick={() => openEdit(item)} aria-label={`修改 ${item.title}`}>
            {body}
          </button>
        ) : (
          <div className="wishes-main">{body}</div>
        )}
        {/* 对方的心愿:帮 ta 实现;实现了的(谁的都一样)可以改回来 */}
        {!mine && !item.is_done && (
          <button type="button" className="wishes-grant" onClick={() => toggleDone(item)}>
            帮{other}实现
          </button>
        )}
        {item.is_done && item.done_by === user.id && (
          <button type="button" className="wishes-undo" onClick={() => toggleDone(item)}>
            撤回
          </button>
        )}
      </li>
    )
  }

  return (
    <div className="wishes-page">
      <TopNav title="心愿清单" backTo="/more" />

      {/* 我的 / ta 的 */}
      <div className="wishes-tabs" role="tablist">
        {[
          { value: 'mine', label: '我的' },
          { value: 'theirs', label: `${other}的` },
        ].map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={whose === t.value}
            className={`wishes-tab${whose === t.value ? ' is-on' : ''}`}
            onClick={() => setWhose(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 只能写自己的心愿,所以 + 只在"我的"出现 */}
      {whose === 'mine' && (
        <button className="fab" onClick={openAdd} aria-label="写一个心愿">
          <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M8 2v12M2 8h12" />
          </svg>
        </button>
      )}

      {error && <p className="wishes-error" role="alert">出错了:{error}</p>}

      {!loaded && <SkeletonRows count={4} height={64} className="wishes-list" />}

      {loaded && list.length === 0 && (
        <div className="gfx-empty">
          <Knot width={96} />
          {whose === 'mine' ? '写下第一个心愿吧' : `${other}还没写心愿`}
        </div>
      )}

      {todo.length > 0 && <ul className="wishes-list">{todo.map(renderItem)}</ul>}

      {done.length > 0 && (
        <>
          <h2 className="wishes-section">实现了 · {done.length}</h2>
          <ul className="wishes-list">{done.map(renderItem)}</ul>
        </>
      )}

      {/* 写 / 改心愿的面板 */}
      {editing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setEditing(null)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="心愿" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">{editing.isNew ? '写一个心愿' : '改一下心愿'}</h2>
                <button className="sheet-close" onClick={() => setEditing(null)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>
              <form className="wishes-form" onSubmit={save}>
                <input
                  className="sheet-input"
                  value={title}
                  maxLength={60}
                  placeholder="想要什么、想做什么?"
                  aria-label="心愿"
                  autoFocus
                  onChange={(e) => setTitle(e.target.value)}
                />
                <textarea
                  className="sheet-input wishes-note-input"
                  value={note}
                  maxLength={200}
                  rows={3}
                  placeholder="多说几句(选填)"
                  aria-label="多说几句"
                  onChange={(e) => setNote(e.target.value)}
                />
                {sheetError && <p className="sheet-error" role="alert">{sheetError}</p>}
                <button className="sheet-primary" type="submit" disabled={!title.trim() || saving}>
                  {saving ? '保存中...' : '保存'}
                </button>
                {!editing.isNew && (
                  <button type="button" className="wishes-delete" onClick={remove}>
                    {confirmDelete ? '再点一次,确定删除' : '删除这个心愿'}
                  </button>
                )}
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Wishes
