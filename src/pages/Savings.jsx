import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { haptic } from '../lib/haptic'
import { useRealtime } from '../lib/useRealtime'
import { monthDayLabel } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import { goalProgress, projectFull } from '../lib/savings'
import { vanish } from '../lib/vanish'
import { useQuickAction } from '../lib/quickAction'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import MoneyInput from '../components/MoneyInput'
import { Knot, Seal } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import './Savings.css'
import { useEnterAnimation } from '../lib/motion'

// 分 → "1,286.40"(整数就不写 .00,大数字比较好看)
function money(cents) {
  const opts = cents % 100 === 0 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }
  return (cents / 100).toLocaleString('en-US', opts)
}


const toCents = (value) => Math.round(parseFloat(value) * 100)

// 预计存满:今年的写「3 月」,明年以后写「2027 年 3 月」
function etaLabel(date) {
  const m = `${date.getMonth() + 1} 月`
  return date.getFullYear() === new Date().getFullYear() ? m : `${date.getFullYear()} 年 ${m}`
}

// 两种颜色的圆环:先是我存的那段,接着是 ta 存的那段(me / them 是 0~100)
function SplitRing({ size, stroke, me, them, label, children }) {
  // 打开页面时圆环从 0 画到现在的进度:第一下先画 0,下一帧再换成真的长度(CSS transition 负责画过去)
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawn(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const gap = me > 0 && them > 0 ? Math.min(4, c * 0.01) : 0 // 两段中间留一点缝
  const meLen = drawn ? Math.max(0, (Math.min(100, me) / 100) * c - gap) : 0
  const themLen = drawn ? Math.max(0, (Math.min(100 - me, them) / 100) * c - gap) : 0
  const mid = size / 2
  // 长度是 0 也要画出来(不然从 0 开始的那一下没有东西可以"画过去")
  const arc = (len, offset, cls) =>
    (len > 0 || !drawn) && (
      <circle
        className={`savings-ring-arc ${cls}`}
        cx={mid}
        cy={mid}
        r={r}
        fill="none"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${len} ${c}`}
        strokeDashoffset={-offset}
        transform={`rotate(-90 ${mid} ${mid})`}
      />
    )
  return (
    <span className="savings-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
        <circle cx={mid} cy={mid} r={r} fill="none" stroke="var(--surface-strong)" strokeWidth={stroke} />
        {arc(meLen, 0, 'is-me')}
        {/* ta 的那段接在我的那段后面:画的时候跟着我的那段一起往前 */}
        {arc(themLen, (drawn ? (Math.min(100, me) / 100) * c : 0) + gap / 2, 'is-them')}
      </svg>
      {children && <span className="savings-ring-center">{children}</span>}
    </span>
  )
}


// 一起存钱:定目标,两个人各自存进去,进度条上看得到谁存了多少
function Savings() {
  const { user, partnerName, getProfile } = useProfile()
  const [goals, setGoals] = useCachedState('page:savings', null) // null = 还在加载
  // 刚新增的那一项:从小一点长出来(打开页面时原本就有的不动)
  useEnterAnimation(goals ?? [], goals !== null, 'goal-')
  const [deposits, setDeposits] = useCachedState('page:deposits', [])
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
      return
    }
    setLoadError('')
    setGoals(g.data)
    setDeposits(d.data)
  }

  useRealtime('savings', ['saving_goals', 'saving_deposits'], load)

  const other = partnerName ?? 'ta'
  const active = (goals ?? []).filter((g) => !g.done_at)
  const done = (goals ?? []).filter((g) => g.done_at)

  function open(kind, goal = null) {
    setError('')
    setConfirmDelete(false)
    setForm({
      title: goal?.title ?? '',
      target: goal ? (goal.target_cents / 100).toFixed(2) : '',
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

  // 存了、拿了、删了一笔之后:看看满了没,和记下的"存满了"不一样就改过来。
  // 回传 true = 这一下刚好存满(要盖印章)
  async function syncDone(goal, list) {
    const full = goalProgress(goal, list, user.id).full
    if (full === Boolean(goal.done_at)) return false
    const doneAt = full ? new Date().toISOString() : null
    setGoals((all) => all.map((g) => (g.id === goal.id ? { ...g, done_at: doneAt } : g)))
    await supabase.from('saving_goals').update({ done_at: doneAt }).eq('id', goal.id)
    return full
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
    haptic()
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
    if (await syncDone(goal, next)) setStampId(goal.id)
    setBusy(false)
    close()
  }

  async function deleteDeposit(d) {
    const { error } = await supabase.from('saving_deposits').delete().eq('id', d.id)
    if (error) return setError(error.message)
    const goal = goals.find((g) => g.id === d.goal_id)
    const next = deposits.filter((x) => x.id !== d.id)
    await vanish(`dep-${d.id}`, () => setDeposits(next))
    // 删掉以后没满了:存满的标记拿掉
    if (goal) await syncDone(goal, next)
  }

  // 最上面那个大的:最近有人存过的目标(都没存过就用最早的)
  const lastActivity = (g) => Math.max(new Date(g.created_at).getTime(), ...deposits.filter((d) => d.goal_id === g.id).map((d) => new Date(d.created_at).getTime()))
  const featured = active.length ? active.reduce((a, b) => (lastActivity(b) > lastActivity(a) ? b : a)) : null
  const rest = active.filter((g) => g !== featured)

  // 首页快捷入口「存一笔」:存进最上面那个目标;还没有目标就先建一个
  useQuickAction(goals !== null, () => (featured ? open('deposit', featured) : open('goal')))

  function hero(goal) {
    const p = goalProgress(goal, deposits, user.id)
    const eta = projectFull(goal, deposits)
    const pct = Math.floor((p.total / goal.target_cents) * 100)
    return (
      <article
        key={goal.id}
        className="savings-card savings-hero"
        data-vanish={`goal-${goal.id}`}
        role="button"
        tabIndex={0}
        onClick={() => open('detail', goal)}
        onKeyDown={(e) => e.key === 'Enter' && open('detail', goal)}
      >
        <h2 className="savings-title">{goal.title}</h2>
        <SplitRing size={200} stroke={16} me={p.mePct} them={p.themPct} label={`存了 ${Math.max(0, pct)}%`}>
          <span className="savings-muted">存了</span>
          {/* 数字越长字越小,一定放得进圆环 */}
          <span className={`savings-hero-amount${money(p.total).length > 8 ? ' is-long' : money(p.total).length > 5 ? ' is-mid' : ''}`}>
            RM{money(p.total)}
          </span>
          <span className="savings-muted">
            / RM{money(goal.target_cents)} · {Math.max(0, pct)}%
          </span>
        </SplitRing>
        <p className="savings-split">
          {/* 圆点和名字包在一起,名字很长换行时圆点不会落单 */}
          <span className="savings-who">
            <span className="savings-dot is-me" />我 RM{money(p.byMe)}
          </span>
          <span className="savings-who">
            <span className="savings-dot is-them" />
            {other} RM{money(p.byThem)}
          </span>
        </p>
        {eta && (
          <p className="savings-eta">
            照这个速度,大约 <b>{etaLabel(eta)}</b> 就能存满
          </p>
        )}
        <button
          className="sheet-primary savings-full"
          onClick={(e) => {
            e.stopPropagation()
            open('deposit', goal)
          }}
        >
          存一笔
        </button>
      </article>
    )
  }

  function row(goal) {
    const p = goalProgress(goal, deposits, user.id)
    const pct = Math.max(0, Math.floor((p.total / goal.target_cents) * 100))
    return (
      <article
        key={goal.id}
        className={`savings-card savings-row-card${p.full ? ' is-full' : ''}`}
        data-vanish={`goal-${goal.id}`}
        role="button"
        tabIndex={0}
        onClick={() => open('detail', goal)}
        onKeyDown={(e) => e.key === 'Enter' && open('detail', goal)}
      >
        <SplitRing size={52} stroke={6} me={p.mePct} them={p.themPct} />
        <span className="savings-row-text">
          <span className="savings-row-title">{goal.title}</span>
          <span className="savings-muted">
            RM{money(p.total)} / RM{money(goal.target_cents)}
          </span>
        </span>
        {p.full ? (
          <Seal number="100%" unit="存满了" size={56} stamp={stampId === goal.id} className="savings-seal" />
        ) : (
          <span className="savings-row-pct">{pct}%</span>
        )}
      </article>
    )
  }

  const detailGoal = sheet?.kind === 'detail' ? goals.find((g) => g.id === sheet.goal.id) : null
  const detailDeposits = detailGoal ? deposits.filter((d) => d.goal_id === detailGoal.id) : []
  const detailProgress = detailGoal && goalProgress(detailGoal, deposits, user.id)

  return (
    <div className="savings-page">
      <TopNav title="一起存钱" back />

      <button className="fab" onClick={() => open('goal')} aria-label="新的存钱目标">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {loadError && <p className="savings-error">{loadError}</p>}

      {goals === null ? (
        !loadError && <SkeletonRows count={2} height={150} className="savings-skeleton" />
      ) : goals.length === 0 ? (
        !loadError && (
          <div className="gfx-empty">
            <Knot width={96} />
            还没有存钱目标
          </div>
        )
      ) : (
        <>
          {featured && <div className="savings-list">{hero(featured)}</div>}
          {rest.length > 0 && (
            <>
              <h2 className="savings-section">其他目标</h2>
              <div className="savings-list">{rest.map(row)}</div>
            </>
          )}
          {done.length > 0 && (
            <>
              <h2 className="savings-section">存满了</h2>
              <div className="savings-list">{done.map(row)}</div>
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
            <MoneyInput
              className="sheet-input savings-big-input"
              placeholder="目标 RM 0.00"
              aria-label="目标金额"
              value={form.target}
              onChange={(value) => setForm({ ...form, target: value })}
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
            <div className="segmented" role="radiogroup" aria-label="存进去还是拿出来">
              {[
                { value: false, label: '存进去' },
                { value: true, label: '拿出来' },
              ].map((t) => (
                <button
                  key={t.label}
                  type="button"
                  role="radio"
                  aria-checked={form.out === t.value}
                  className={`segment${form.out === t.value ? ' is-on' : ''}`}
                  onClick={() => setForm({ ...form, out: t.value })}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <MoneyInput
              className="sheet-input savings-big-input"
              placeholder="RM 0.00"
              aria-label="金额"
              autoFocus
              value={form.amount}
              onChange={(value) => setForm({ ...form, amount: value })}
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
          <p className="savings-detail-sum">
            {detailProgress.full ? '存满了' : `还差 RM${money(detailProgress.left)}`}
            {detailGoal.done_at && ` · ${monthDayLabel(detailGoal.done_at)}`}
          </p>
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
                      <span className="savings-muted">{monthDayLabel(d.created_at)}</span>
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
