import { useEffect, useState } from 'react'
import { IDEA_KINDS, drawIdea } from '../lib/dateIdeas'
import Sheet from '../components/Sheet'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { toDateStr, today } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Icon, Knot } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import { InviteDetails, InviteRespond } from '../components/DateInvite'
// 空状态、页面的留白沿用购物清单的样式
import './Shopping.css'
import './Dates.css'
import { vanish } from '../lib/vanish'

const emptyStep = () => ({ time: '', text: '' })

function Dates() {
  const { user, getProfile, partnerName } = useProfile()
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false) // 第一次拿回来了没(还没回来就显示骨架屏)
  const [error, setError] = useState('')
  const [viewingId, setViewingId] = useState(null) // 正在看(回应)对方发来的哪一个

  // 发起 / 修改面板:editing = { isNew } 或要改的那一个邀请(null = 面板没开)
  const [editing, setEditing] = useState(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [place, setPlace] = useState('')
  const [plan, setPlan] = useState([]) // 行程:[{ time, text }]
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false) // 点过一次"取消约会",等第二次确认
  const [formError, setFormError] = useState('')
  // 约会点子抽签:null = 没开;{ kind, idea, n }(n 每抽一次加 1,让卡片重新翻一次)
  const [ideas, setIdeas] = useState(null)

  async function loadItems() {
    const { data, error } = await supabase.from('date_invites').select('*').order('starts_at')
    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方回应了、改了,这边马上跟着变
    const channel = supabase
      .channel('dates_page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'date_invites' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  function openAdd() {
    setEditing({ isNew: true })
    setTitle('')
    setDate('')
    setTime('')
    setPlace('')
    setPlan([emptyStep()])
    setConfirmDelete(false)
    setFormError('')
  }

  function openEdit(item) {
    const d = new Date(item.starts_at)
    setEditing(item)
    setTitle(item.title)
    setDate(toDateStr(d))
    setTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`)
    setPlace(item.place)
    setPlan(item.plan.length > 0 ? item.plan : [emptyStep()])
    setConfirmDelete(false)
    setFormError('')
  }

  function draw(kind, exceptId = null) {
    setIdeas((prev) => ({ kind, idea: drawIdea(kind, exceptId), n: (prev?.n ?? 0) + 1 }))
  }

  // 就这个:打开发起约会,名字和建议的行程先填好
  function chooseIdea(idea) {
    setIdeas(null)
    openAdd()
    setTitle(idea.title)
    if (idea.plan) setPlan(idea.plan.map((text) => ({ time: '', text })))
  }

  // 改行程里的某一条(field 是 'time' 或 'text')
  function setStep(index, field, value) {
    setPlan(plan.map((step, i) => (i === index ? { ...step, [field]: value } : step)))
  }

  async function save(e) {
    e.preventDefault()
    setSaving(true)
    setFormError('')

    // 行程:没写内容的那几条不要;按时间排好,没写时间的放最后
    const steps = plan
      .map((step) => ({ time: step.time, text: step.text.trim() }))
      .filter((step) => step.text)
      .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'))

    const fields = {
      title: title.trim(),
      // "2026-11-02T14:00" 没写时区,会当成手机的本地时间,再换成数据库用的标准时间
      starts_at: new Date(`${date}T${time}`).toISOString(),
      place: place.trim(),
      plan: steps,
    }

    // 改了内容就要对方重新回应,所以状态回到"等回应"
    const { error } = editing.isNew
      ? await supabase.from('date_invites').insert(fields)
      : await supabase
          .from('date_invites')
          .update({ ...fields, status: 'pending', reply: null, responded_at: null })
          .eq('id', editing.id)

    setSaving(false)
    if (error) setFormError(error.message)
    else {
      setEditing(null)
      loadItems()
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const id = editing.id
    const { error } = await supabase.from('date_invites').delete().eq('id', id)
    if (error) setFormError(error.message)
    else {
      setEditing(null)
      // 删掉的那张慢慢模糊、消失,下面的滑上来
      await vanish(`date-${id}`, () => setItems((list) => list.filter((x) => x.id !== id)))
      loadItems()
    }
  }

  // 今天以后的(包括今天)是"接下来的",按时间先后;以前的反过来,最近的在最上面
  const todayStart = today()
  const upcoming = items.filter((item) => new Date(item.starts_at) >= todayStart)
  const past = items.filter((item) => new Date(item.starts_at) < todayStart).reverse()
  const viewing = items.find((item) => item.id === viewingId)

  // 卡片右上角的小字:现在是什么状态
  function statusLabel(item) {
    const mine = item.created_by === user.id
    if (item.status === 'accepted') return { text: '答应了 ♥', on: true }
    if (item.status === 'change') return { text: mine ? `${partnerName ?? '对方'} 想改一下` : '你想改一下', on: mine }
    return { text: mine ? `等 ${partnerName ?? '对方'} 回应` : '等你回应', on: !mine }
  }

  function renderCard(item) {
    const mine = item.created_by === user.id
    const author = getProfile(item.created_by)
    const status = statusLabel(item)

    return (
      <li key={item.id} data-vanish={`date-${item.id}`}>
        {/* 自己发的点开是修改;对方发的点开是回应 */}
        <button className="dates-card" onClick={() => (mine ? openEdit(item) : setViewingId(item.id))}>
          <span className="dates-card-top">
            <Avatar url={author?.avatar_url} name={author?.name} size={24} />
            <span className={`dates-status${status.on ? ' is-on' : ''}`}>{status.text}</span>
          </span>
          <InviteDetails invite={item} linkPlace={false} />
          {item.status === 'change' && item.reply && <span className="dates-reply">
                <Icon name="chat" size={14} /> {item.reply}
              </span>}
        </button>
      </li>
    )
  }

  return (
    <div className="shopping-page dates-page">
      <TopNav title="约会" backTo="/more" />

      <button className="fab" onClick={openAdd} aria-label="发起约会">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {/* 没想法:抽一张约会点子 */}
      <button className="dates-idea-entry" onClick={() => draw('all')}>
        <span className="dates-idea-entry-text">没想法?抽一个约会点子</span>
        <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 1l6 6-6 6" />
        </svg>
      </button>

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {!loaded && <SkeletonRows count={2} height={140} lead={0} lines={2} className="dates-skeleton" />}

      {loaded && items.length === 0 && !error && (
        <div className="shopping-empty">
          <Knot width={96} className="shopping-empty-heart" />
          点右下角的 + 约 {partnerName ?? 'ta'} 出去吧
        </div>
      )}

      {upcoming.length > 0 && <ul className="dates-list">{upcoming.map(renderCard)}</ul>}

      {past.length > 0 && (
        <>
          <h2 className="shopping-section-label">以前的 · {past.length}</h2>
          <ul className="dates-list is-past">{past.map(renderCard)}</ul>
        </>
      )}

      {ideas && (
        <Sheet title="约会点子" onClose={() => setIdeas(null)}>
          <div className="dates-idea-kinds" role="radiogroup" aria-label="种类">
            {IDEA_KINDS.map((k) => (
              <button
                key={k.value}
                role="radio"
                aria-checked={ideas.kind === k.value}
                className={`dates-idea-kind${ideas.kind === k.value ? ' is-on' : ''}`}
                onClick={() => draw(k.value)}
              >
                {k.label}
              </button>
            ))}
          </div>
          {/* key 每抽一次都变:卡片重新翻一次 */}
          <article key={ideas.n} className="dates-idea-card">
            <span className="dates-idea-tag">{IDEA_KINDS.find((k) => k.value === ideas.idea.kind)?.label}</span>
            <h3 className="dates-idea-title">{ideas.idea.title}</h3>
            <p className="dates-idea-note">{ideas.idea.note}</p>
            {ideas.idea.plan && (
              <ol className="dates-idea-plan">
                {ideas.idea.plan.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </article>
          <div className="dates-idea-actions">
            <button className="dates-idea-again" onClick={() => draw(ideas.kind, ideas.idea.id)}>
              再抽一张
            </button>
            <button className="sheet-primary" onClick={() => chooseIdea(ideas.idea)}>
              就这个
            </button>
          </div>
        </Sheet>
      )}

      {/* 对方发来的:看内容 + 回应(还没过的才能回应) */}
      {viewing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setViewingId(null)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="约会邀请" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">{partnerName ?? '对方'} 约你出去</h2>
                <button className="sheet-close" onClick={() => setViewingId(null)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>
              <InviteDetails invite={viewing} />
              {new Date(viewing.starts_at) >= todayStart && (
                <InviteRespond key={viewing.id} invite={viewing} onDone={() => setViewingId(null)} />
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* 发起 / 修改约会 */}
      {editing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setEditing(null)}>
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-label={editing.isNew ? '发起约会' : '修改约会'}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-header">
                <h2 className="sheet-title">{editing.isNew ? `约 ${partnerName ?? 'ta'} 出去` : '修改约会'}</h2>
                <button className="sheet-close" onClick={() => setEditing(null)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              <form className="dates-form" onSubmit={save}>
                <input
                  className="sheet-input"
                  value={title}
                  maxLength={50}
                  placeholder="主题,比如:周末看电影"
                  aria-label="主题"
                  onChange={(e) => setTitle(e.target.value)}
                />

                <span className="sheet-label dates-label">几时</span>
                <div className="dates-when">
                  <input className="sheet-input" type="date" value={date} aria-label="日期" onChange={(e) => setDate(e.target.value)} />
                  <input
                    className="sheet-input dates-time"
                    type="time"
                    value={time}
                    aria-label="时间"
                    onChange={(e) => setTime(e.target.value)}
                  />
                </div>

                <input
                  className="sheet-input"
                  value={place}
                  maxLength={200}
                  placeholder="去哪里(店名、地址或地图链接)"
                  aria-label="去哪里"
                  onChange={(e) => setPlace(e.target.value)}
                />

                <span className="sheet-label dates-label">行程</span>
                {plan.map((step, i) => (
                  <div key={i} className="dates-step">
                    <input
                      className="sheet-input dates-time"
                      type="time"
                      value={step.time}
                      aria-label={`第 ${i + 1} 条的时间`}
                      onChange={(e) => setStep(i, 'time', e.target.value)}
                    />
                    <input
                      className="sheet-input"
                      value={step.text}
                      maxLength={100}
                      placeholder="做什么"
                      aria-label={`第 ${i + 1} 条做什么`}
                      onChange={(e) => setStep(i, 'text', e.target.value)}
                    />
                    <button
                      type="button"
                      className="dates-step-remove"
                      aria-label={`删掉第 ${i + 1} 条`}
                      onClick={() => setPlan(plan.filter((_, j) => j !== i))}
                    >
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M2 2l10 10M12 2L2 12" />
                      </svg>
                    </button>
                  </div>
                ))}
                <button type="button" className="dates-add-step" onClick={() => setPlan([...plan, emptyStep()])}>
                  + 加一条
                </button>

                <button className="sheet-primary" type="submit" disabled={!date || !time || saving}>
                  {saving ? '送出中...' : editing.isNew ? '发出邀请' : '保存'}
                </button>
                {/* 改了内容,对方要重新回应一次 */}
                {!editing.isNew && editing.status !== 'pending' && (
                  <p className="dates-note">保存后 {partnerName ?? '对方'} 会收到通知,要重新回应一次</p>
                )}
                {formError && <p className="sheet-error" role="alert">{formError}</p>}
                {!editing.isNew && (
                  <button type="button" className="dates-delete" onClick={remove}>
                    {confirmDelete ? '再点一次,确定取消' : '取消这个约会'}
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

export default Dates
