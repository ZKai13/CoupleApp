import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { daysTogether, daysUntilNext, formatDate, nextMilestone } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Knot, Seal } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import './Anniversary.css'
import { vanish } from '../lib/vanish'

function Anniversary() {
  const { getProfile } = useProfile()
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false) // 第一次拿回来了没(还没回来就显示骨架屏)
  const [error, setError] = useState('')
  // 修改面板:正在改哪一个纪念日(null = 面板没开),以及面板里的输入
  const [editing, setEditing] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDate, setEditDate] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false) // 点过一次"删除",等第二次确认

  async function loadItems() {
    const { data, error } = await supabase
      .from('anniversaries')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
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

  // 点右下角的 +:面板是空的,保存时新增
  function openAdd() {
    setEditing({ isNew: true })
    setEditTitle('')
    setEditDate('')
    setConfirmDelete(false)
  }

  function openEdit(item) {
    setEditing(item)
    setEditTitle(item.title)
    setEditDate(item.date)
    setConfirmDelete(false)
  }

  // 点"保存"才真的改:日期选择器滚动时日期会不停变,不能一滚就存
  async function saveEdit(e) {
    e.preventDefault()
    const title = editTitle.trim()
    if (!title || !editDate || saving) return
    setSaving(true)
    // 新增就 insert,修改就 update
    const { error } = editing.isNew
      ? await supabase.from('anniversaries').insert({ title, date: editDate })
      : await supabase.from('anniversaries').update({ title, date: editDate }).eq('id', editing.id)
    setSaving(false)
    if (error) {
      setError(error.message)
      return
    }
    setEditing(null)
    loadItems()
  }

  // 删除要点两次:第一次按钮变成"再点一次",防止手滑
  async function deleteEditing() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const id = editing.id
    const { error } = await supabase.from('anniversaries').delete().eq('id', id)
    if (error) setError(error.message)
    setEditing(null)
    // 删掉的那一行慢慢模糊、消失,下面的滑上来
    if (!error) await vanish(`anniv-${id}`, () => setItems((list) => list.filter((x) => x.id !== id)))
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
          {/* 还在加载:数字的位置放一块灰(里面一个空格,高度和真数字一样) */}
          {loaded ? days ?? '–' : <span className="skeleton anniv-days-skeleton" aria-hidden="true">&nbsp;</span>}
          <span className="anniv-hero-unit">天</span>
        </p>
        {main && <p className="anniv-hero-date">从 {formatDate(main.date)} 开始</p>}
        {/* 下一个里程碑:盖一个"第 N 天"的印章,旁边写还差几天 */}
        {milestone && (
          <p className="anniv-hero-milestone">
            <Seal number={milestone.target} size={64} stamp />
            <span>再过 {milestone.left} 天</span>
          </p>
        )}
      </section>

      {error && <p className="anniv-error" role="alert">出错了:{error}</p>}

      <h2 className="anniv-section-title">其他纪念日</h2>

      {!loaded && <SkeletonRows count={3} height={64} lines={2} />}

      {loaded && others.length === 0 && (
        <p className="anniv-empty">
          <Knot width={96} className="anniv-empty-knot" />
          点右下角的 + 加一个生日或者重要的日子吧
        </p>
      )}

      <ul className="anniv-list">
        {others.map((item) => {
          // 这个纪念日是谁加的(很早以前直接写进数据库的没有记录,就不显示头像)
          const adder = item.added_by && getProfile(item.added_by)
          return (
            <li key={item.id} className="anniv-item" data-vanish={`anniv-${item.id}`}>
              {/* 点这一块(头像、名字、日期、还有几天)打开修改面板 */}
              <button className="anniv-item-main" onClick={() => openEdit(item)} aria-label={`修改 ${item.title}`}>
                {adder && (
                  <span title={adder.name || ''}>
                    <Avatar url={adder.avatar_url} name={adder.name} size={28} />
                  </span>
                )}
                <span className="anniv-item-text">
                  <span className="anniv-item-title">{item.title}</span>
                  <span className="anniv-item-date">{formatDate(item.date)}</span>
                </span>
                <span className={`anniv-item-left${item.daysLeft === 0 ? ' is-today' : ''}`}>
                  {item.daysLeft === 0 ? '就是今天 ♥' : `还有 ${item.daysLeft} 天`}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      <button className="fab" onClick={openAdd} aria-label="添加纪念日">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {/* 添加 / 修改纪念日:名字和日期 */}
      {editing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setEditing(null)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label={editing.isNew ? "添加纪念日" : "修改纪念日"} onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">{editing.isNew ? "添加纪念日" : "修改纪念日"}</h2>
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
                  placeholder="名字,比如:她的生日"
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
                  {saving ? '保存中...' : editing.isNew ? '添加' : '保存'}
                </button>
                {!editing.isNew && (
                  <button type="button" className="anniv-delete-link" onClick={deleteEditing}>
                    {confirmDelete ? '再点一次,确定删除' : '删除这个纪念日'}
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

export default Anniversary
