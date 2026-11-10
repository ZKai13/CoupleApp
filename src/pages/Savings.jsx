import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { goalProgress } from '../lib/savings'
import { vanish } from '../lib/vanish'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import { Knot, Seal } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import './Savings.css'

// 分 → "1,286.40"(整数就不写 .00,大数字比较好看)
function money(cents) {
  const opts = cents % 100 === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  return (cents / 100).toLocaleString('en-US', opts)
}

function dateLabel(iso) {
  const d = new Date(iso)
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

const toCents = (value) => Math.round(parseFloat(value) * 100)

function Sheet({ title, onClose, children }) {
  return createPortal(
    <div className="sheet-scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-header">
          <h2 className="sheet-title">{title}</h2>
          <button className="sheet-close" onClick={onClose} aria-label="关闭">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 2l10 10M12 2L2 12" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

// 一起存钱:定目标,两个人各自存进去,进度条上看得到谁存了多少
function Savings() {
  const { user, partnerName, getProfile } = useProfile()
  const [goals, setGoals] = useState(null) // null = 还在加载
  const [deposits, setDeposits] = useState([])
  const [loadError, setLoadError] = useState('')
  // 面板:{ kind: 'goal'(新增/改目标)| 'deposit'(存一笔)| 'detail'(看记录), goal }
  const [sheet, setSheet] = useState(null)
  const [form, setForm] = useState({ title: '', target: '', amount: '', out: false })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [stampId, setStampId] = useState(null) // 刚存满的那个目标:印章盖下来

  async function load() {
    const [g, d] = await Promise.all([
      supabase.from('saving_goals').select('*').order('created_at', { ascending: true }),
      supabase.from('saving_deposits').select('*').order('created_at', { ascending: false }),
    ])
    if (g.error || d.error) {
      setLoadError('还没设置好:要先在 Supabase 运行 supabase/savings.sql')
      setGoals([])
      return
    }
    setLoadError('')
    setGoals(g.data)
    setDeposits(d.data)
  }

  useEffect(() => {
    load()
    const channel = supabase
      .channel('savings')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'saving_goals' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'saving_deposits' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const other = partnerName ?? 'ta'
  const active = (goals ?? []).filter((g) => !g.done_at)
  const done = (goals ?? []).filter((g) => g.done_at)

  function open(kind, goal = null) {
    setError('')
    setConfirmDelete(false)
    setForm({
      title: goal?.title ?? '',
      target: goal ? String(goal.target_cents / 100) : '',
      amount: '',
      out: false,
    })
    setSheet({ kind, goal })
  }

  const close = () => setSheet(null)

  // ---- 新增 / 改目标 ----
  const targetCents = toCents(form.target)
  const canSaveGoal = form.title.trim() && targetCents > 0

  async function saveGoal(e) {
    e.preventDefault()
    if (!canSaveGoal || busy) return
    setBusy(true)
    const fields = { title: form.title.trim(), target_cents: targetCents }
    const goal = sheet.goal
    // 改了目标金额:满了没满要重新看
    if (goal) {
      const p = goalProgress({ ...goal, ...fields }, deposits, user.id)
      fields.done_at = p.full ? (goal.done_at ?? new Date().toISOString()) : null
    }
    const { error } = goal
      ? await supabase.from('saving_goals').update(fields).eq('id', goal.id)
      : await supabase.from('saving_goals').insert(fields)
    setBusy(false)
    if (error) return setError(error.message)
    close()
    load()
  }

  async function deleteGoal() {
    if (!confirmDelete) return setConfirmDelete(true)
    const goal = sheet.goal
    const { error } = await supabase.from('saving_goals').delete().eq('id', goal.id)
    if (error) return setError(error.message)
    close()
    await vanish(`goal-${goal.id}`, () => setGoals((list) => list.filter((g) => g.id !== goal.id)))
  }

  // ---- 存一笔 / 拿出来 ----
  const amountCents = toCents(form.amount)

  async function saveDeposit(e) {
    e.preventDefault()
    if (!(amountCents > 0) || busy) return
    setBusy(true)
    const goal = sheet.goal
    const row = { goal_id: goal.id, amount_cents: form.out ? -amountCents : amountCents }
    const { data, error } = await supabase.from('saving_deposits').insert(row).select().single()
    if (error) {
      setBusy(false)
      return setError(error.message)
    }
    const next = [data ?? { ...row, id: `new-${Date.now()}`, user_id: user.id, created_at: new Date().toISOString() }, ...deposits]
    setDeposits(next)
    // 这一笔让它存满了:记下存满的时间、盖印章;拿出来变成没满:拿掉
    const p = goalProgress(goal, next, user.id)
    if (p.full && !goal.done_at) {
      const doneAt = new Date().toISOString()
      await supabase.from('saving_goals').update({ done_at: doneAt }).eq('id', goal.id)
      setGoals((list) => list.map((g) => (g.id === goal.id ? { ...g, done_at: doneAt } : g)))
      setStampId(goal.id)
    } else if (!p.full && goal.done_at) {
      await supabase.from('saving_goals').update({ done_at: null }).eq('id', goal.id)
    }
    setBusy(false)
    close()
    load()
  }

  async function deleteDeposit(d) {
    const { error } = await supabase.from('saving_deposits').delete().eq('id', d.id)
    if (error) return setError(error.message)
    const goal = goals.find((g) => g.id === d.goal_id)
    const next = deposits.filter((x) => x.id !== d.id)
    await vanish(`dep-${d.id}`, () => setDeposits(next))
    // 删掉以后没满了:存满的标记拿掉
    if (goal?.done_at && !goalProgress(goal, next, user.id).full) {
      await supabase.from('saving_goals').update({ done_at: null }).eq('id', goal.id)
      load()
    }
  }

  function card(goal) {
    const p = goalProgress(goal, deposits, user.id)
    return (
      <article
        key={goal.id}
        className={`savings-card${p.full ? ' is-full' : ''}`}
        data-vanish={`goal-${goal.id}`}
        role="button"
        tabIndex={0}
        onClick={() => open('detail', goal)}
        onKeyDown={(e) => e.key === 'Enter' && open('detail', goal)}
      >
        <div className="savings-card-top">
          <h2 className="savings-title">{goal.title}</h2>
          {p.full && <Seal number="100%" unit="存满了" size={64} stamp={stampId === goal.id} className="savings-seal" />}
        </div>
        <p className="savings-amount">
          <span className="savings-currency">RM</span>
          {money(p.total)}
          <span className="savings-target"> / {money(goal.target_cents)}</span>
        </p>
        <div className="savings-track" aria-hidden="true">
          <span className="savings-fill is-me" style={{ width: `${p.mePct}%` }} />
          <span className="savings-fill is-them" style={{ width: `${p.themPct}%` }} />
        </div>
        <div className="savings-bottom">
          <p className="savings-split">
            <span className="savings-dot is-me" />我 {money(p.byMe)}
            <span className="savings-dot is-them" />
            {other} {money(p.byThem)}
          </p>
          {!p.full && (
            <button
              className="savings-add"
              onClick={(e) => {
                e.stopPropagation()
                open('deposit', goal)
              }}
            >
              存一笔
            </button>
          )}
        </div>
      </article>
    )
  }

  const detailGoal = sheet?.kind === 'detail' ? goals.find((g) => g.id === sheet.goal.id) : null
  const detailDeposits = detailGoal ? deposits.filter((d) => d.goal_id === detailGoal.id) : []

  return (
    <div className="savings-page">
      <TopNav title="一起存钱" backTo="/more" />

      <button className="fab" onClick={() => open('goal')} aria-label="新的存钱目标">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {loadError && <p className="savings-error">{loadError}</p>}

      {goals === null ? (
        <SkeletonRows count={2} height={150} className="savings-skeleton" />
      ) : goals.length === 0 ? (
        !loadError && (
          <div className="gfx-empty">
            <Knot width={96} />
            还没有存钱目标
          </div>
        )
      ) : (
        <>
          <div className="savings-list">{active.map(card)}</div>
          {done.length > 0 && (
            <>
              <h2 className="savings-section">存满了</h2>
              <div className="savings-list">{done.map(card)}</div>
            </>
          )}
        </>
      )}

      {sheet?.kind === 'goal' && (
        <Sheet title={sheet.goal ? '改目标' : '新的存钱目标'} onClose={close}>
          <form className="savings-form" onSubmit={saveGoal}>
            <input
              className="sheet-input"
              placeholder="存来做什么?比如:年底去泰国"
              maxLength={30}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
            <input
              className="sheet-input savings-big-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="目标 RM 0"
              aria-label="目标金额"
              value={form.target}
              onChange={(e) => setForm({ ...form, target: e.target.value })}
            />
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary savings-full" disabled={!canSaveGoal || busy}>
              {sheet.goal ? '保存' : '开始存'}
            </button>
            {sheet.goal && (
              <button type="button" className="savings-delete" onClick={deleteGoal}>
                {confirmDelete ? '再按一次就删掉(记录也会一起删)' : '删除这个目标'}
              </button>
            )}
          </form>
        </Sheet>
      )}

      {sheet?.kind === 'deposit' && (
        <Sheet title={sheet.goal.title} onClose={close}>
          <form className="savings-form" onSubmit={saveDeposit}>
            <div className="savings-segmented" role="radiogroup" aria-label="存进去还是拿出来">
              {[
                { value: false, label: '存进去' },
                { value: true, label: '拿出来' },
              ].map((t) => (
                <button
                  key={t.label}
                  type="button"
                  role="radio"
                  aria-checked={form.out === t.value}
                  className={`savings-segment${form.out === t.value ? ' is-on' : ''}`}
                  onClick={() => setForm({ ...form, out: t.value })}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <input
              className="sheet-input savings-big-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="RM 0.00"
              aria-label="金额"
              autoFocus
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
            />
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary savings-full" disabled={!(amountCents > 0) || busy}>
              {form.out ? '拿出来' : '存进去'}
            </button>
          </form>
        </Sheet>
      )}

      {detailGoal && (
        <Sheet title={detailGoal.title} onClose={close}>
          {(() => {
            const p = goalProgress(detailGoal, deposits, user.id)
            return (
              <p className="savings-detail-sum">
                {p.full ? '存满了' : `还差 RM${money(p.left)}`}
                {detailGoal.done_at && ` · ${dateLabel(detailGoal.done_at)}`}
              </p>
            )
          })()}
          {detailDeposits.length === 0 ? (
            <p className="savings-muted">还没有人存</p>
          ) : (
            <ul className="savings-history">
              {detailDeposits.map((d) => {
                const who = getProfile(d.user_id)
                const mine = d.user_id === user.id
                return (
                  <li key={d.id} className="savings-row" data-vanish={`dep-${d.id}`}>
                    <Avatar url={who?.avatar_url} name={who?.name} size={32} />
                    <span className="savings-row-text">
                      <span className="savings-row-title">{d.amount_cents > 0 ? '存进去' : '拿出来'}</span>
                      <span className="savings-muted">{dateLabel(d.created_at)}</span>
                    </span>
                    <span className={`savings-row-amount${d.amount_cents < 0 ? ' is-out' : ''}`}>
                      {d.amount_cents > 0 ? '+' : '−'}
                      {money(Math.abs(d.amount_cents))}
                    </span>
                    {mine && (
                      <button className="savings-x" onClick={() => deleteDeposit(d)} aria-label="删掉这一笔">
                        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <path d="M2 2l10 10M12 2L2 12" />
                        </svg>
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {error && <p className="sheet-error">{error}</p>}
          <div className="savings-detail-actions">
            {!detailGoal.done_at && (
              <button className="sheet-primary" onClick={() => open('deposit', detailGoal)}>
                存一笔
              </button>
            )}
            <button className="savings-secondary" onClick={() => open('goal', detailGoal)}>
              改目标
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

export default Savings
