import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { parseDate, toDateStr, today } from '../lib/dates'
import { storyTimeline } from '../lib/story'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Knot } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import './Anniversary.css'
import { vanish } from '../lib/vanish'
import Sheet from '../components/Sheet'
import { useCountUp, useEnterAnimation } from '../lib/motion'

function Anniversary() {
  const { getProfile } = useProfile()
  // 换页再回来,先显示上次的清单,新的在背景拿;loaded = 有东西可以显示了没(没有就显示骨架屏)
  const [items, setItems, loaded, setLoaded] = useCachedList('page:anniversary')
  // 刚新增的那一项:从小一点长出来(打开页面时原本就有的不动)
  useEnterAnimation(items, loaded, 'anniv-')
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
  const others = items.filter((item) => !item.is_main)
  const { days, next, items: story } = storyTimeline(main, others, today())
  const nextDate = next && parseDate(toDateStr(next.date))
  // 倒数的大数字:打开页面时从 0 数上去
  const countRef = useCountUp(loaded && next ? next.left : 0)

  return (
    <div className="anniv-page">
      <TopNav title="纪念日" back />

      {/* 最上面:下一个要到的日子,倒数 */}
      {!loaded ? (
        <div className="skeleton anniv-next-skeleton" aria-hidden="true" />
      ) : (
        next && (
          <section className={`anniv-next${next.left === 0 ? ' is-today' : ''}`}>
            <span className="anniv-next-label">{next.left === 0 ? '就是今天' : '下一个'}</span>
            <span className="anniv-next-title">{next.title}</span>
            {next.left > 0 && (
              <span className="anniv-next-count">
                <span className="anniv-next-small">还有</span>
                <span ref={countRef} className="anniv-next-number">{next.left}</span>
                <span className="anniv-next-unit">天</span>
              </span>
            )}
            <span className="anniv-next-label">
              {nextDate.getMonth() + 1} 月 {nextDate.getDate()} 日 · 星期{'日一二三四五六'[nextDate.getDay()]}
            </span>
          </section>
        )
      )}

      {error && <p className="anniv-error" role="alert">出错了:{error}</p>}

      <div className="anniv-section-head">
        <h2 className="anniv-section-title">我们的故事</h2>
        {days > 0 && <span className="anniv-muted">在一起 {days} 天</span>}
      </div>

      {!loaded && <SkeletonRows count={3} height={56} lines={2} />}

      {loaded && story.length === 0 && (
        <p className="anniv-empty">
          <Knot width={96} className="anniv-empty-knot" />
          点右下角的 + 加一个生日或者重要的日子吧
        </p>
      )}

      {story.length > 0 && (
        <ol className="anniv-story">
          {story.map((s) => {
            // 这个纪念日是谁加的(很早以前直接写进数据库的没有记录,就不显示头像)
            const adder = s.item?.added_by && getProfile(s.item.added_by)
            const body = (
              <>
                <span className="anniv-dot" aria-hidden="true" />
                <span className="anniv-story-date">{s.kind === 'now' ? '今天' : s.dateStr.replaceAll('-', '.')}</span>
                <span className="anniv-story-title">
                  {s.title}
                  {adder && <Avatar url={adder.avatar_url} name={adder.name} size={20} />}
                </span>
                {s.sub && <span className="anniv-story-sub">{s.sub}</span>}
              </>
            )
            return (
              <li key={s.key} className={`anniv-story-item is-${s.kind}`} data-vanish={s.item ? `anniv-${s.item.id}` : undefined}>
                {s.item ? (
                  <button className="anniv-story-main" onClick={() => openEdit(s.item)} aria-label={`修改 ${s.title}`}>
                    {body}
                  </button>
                ) : (
                  <div className="anniv-story-main">{body}</div>
                )}
              </li>
            )
          })}
        </ol>
      )}

      <button className="fab" onClick={openAdd} aria-label="添加纪念日">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {/* 添加 / 修改纪念日:名字和日期 */}
      {editing && (
        <Sheet title={editing.isNew ? "添加纪念日" : "修改纪念日"} onClose={() => setEditing(null)}>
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
        </Sheet>
      )}
    </div>
  )
}

export default Anniversary
