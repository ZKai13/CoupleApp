import { useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { haptic } from '../lib/haptic'
import { vanish } from '../lib/vanish'
import { parseDate, shiftMonth, toDateStr, todayStr } from '../lib/dates'
import { FLOWS, SYMPTOMS, careTip, cycleHistory, dayKind, periodSummary } from '../lib/periods'
import { useMissYou } from '../lib/missYou'
import { useCountUp } from '../lib/motion'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import { Icon } from '../components/Graphics'
import './Period.css'

// "11 月 29 日" / 跨年的写 "2027 年 1 月 3 日"
function dayLabel(str) {
  const d = parseDate(str)
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()} 年 `
  return `${year}${d.getMonth() + 1} 月 ${d.getDate()} 日`
}
const shortDay = (str) => `${Number(str.slice(5, 7))}/${Number(str.slice(8))}`

// 周期圆环:一圈 = 一个周期,红色那段 = 经期那几天,白点 = 今天在周期的哪里
const SIZE = 220
const STROKE = 18
const R = (SIZE - STROKE) / 2
const C = 2 * Math.PI * R
function CycleRing({ summary, children }) {
  const T = summary.avgCycle
  const periodLen = summary.current ? Math.max(summary.current.day, summary.avgLength) : summary.avgLength
  const arc = (Math.min(periodLen, T) / T) * C
  const day = summary.cycleDay ? Math.min(summary.cycleDay, T) : null
  const angle = day ? ((day - 0.5) / T) * 2 * Math.PI : 0
  return (
    <div className="period-ring">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--period-soft)" strokeWidth={STROKE} />
        {summary.cycleDay && (
          <circle
            className="period-ring-arc"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke="var(--period)"
            strokeWidth={STROKE}
            strokeLinecap="round"
            strokeDasharray={`${arc} ${C}`}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        )}
        {day && <circle className="period-ring-today" cx={SIZE / 2 + R * Math.sin(angle)} cy={SIZE / 2 - R * Math.cos(angle)} r={12} />}
      </svg>
      <div className="period-ring-center">{children}</div>
    </div>
  )
}

// 经期只留在内存,不写进手机
const PRIVATE = { memoryOnly: true }

// 经期:记哪天来、哪天结束,每天的量和感觉;算出平均周期,预测下次。
// 对方看得到、也可以帮忙记(supabase/period_sharing.sql 的四个开关,默认全开)。
// 帮忙记的都走数据库函数 partner_save_…,算在 ta 名下;自己的直接写表
function Period() {
  const { user, partner, partnerName } = useProfile()
  const today = todayStr()
  const [periods, setPeriods] = useCachedState('page:periods', null, PRIVATE) // null = 还在拿
  const [logs, setLogs] = useCachedState('page:periodLogs', [], PRIVATE)
  const [loadError, setLoadError] = useState('')
  const [month, setMonth] = useState(today.slice(0, 7))
  const [sheet, setSheet] = useState(null) // { kind: 'log', day, flow, symptoms, share } | { kind: 'period', period?, start, end }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // 让对方看到:我的三个开关;对方的开关和 ta 分享给我的(supabase/period_sharing.sql)
  const [sharing, setSharing] = useCachedState('page:periodSharing', null, PRIVATE) // null = 还没跑 SQL / 还没拿到
  const [theirs, setTheirs] = useCachedState('page:periodTheirs', null, PRIVATE) // { share, periods, logs };null = 对方没设置过分享
  const [view, setView] = useState(null) // 'mine' | 'theirs';null = 自动(自己没记录、对方有分享 → 看对方的)

  async function loadSharing() {
    const safe = (q) => Promise.resolve(q).catch(() => ({ error: true }))
    const [mine, share, ps, ls] = await Promise.all([
      safe(supabase.from('period_sharing').select('*').maybeSingle()),
      safe(supabase.rpc('partner_period_sharing')),
      safe(supabase.rpc('partner_periods')),
      safe(supabase.rpc('partner_period_logs')),
    ])
    if (mine.error) return setSharing(null)
    // 还没设置过 = 全开(isSet: false 时,上面会提示"ta 现在看得到")
    setSharing(mine.data ? { ...mine.data, isSet: true } : { share_status: true, share_calendar: true, share_logs: true, can_help: true, isSet: false })
    const row = Array.isArray(share.data) ? share.data[0] : share.data
    const periods = ps.data ?? []
    setTheirs(row ? { share: row, periods, logs: ls.data ?? [] } : null)
  }

  // "知道了":把现在的开关存起来,算设置过了,提示就不再出现
  async function confirmSharing() {
    haptic()
    const { error } = await supabase
      .from('period_sharing')
      .upsert({ user_id: user.id, share_status: sharing.share_status, share_calendar: sharing.share_calendar, share_logs: sharing.share_logs, can_help: sharing.can_help, updated_at: new Date().toISOString() })
    if (error) return setError(error.message)
    setSharing({ ...sharing, isSet: true })
  }

  async function toggleShare(key) {
    haptic()
    const next = { ...sharing, [key]: !sharing[key], isSet: true }
    setSharing(next)
    const { error } = await supabase
      .from('period_sharing')
      .upsert({ user_id: user.id, share_status: next.share_status, share_calendar: next.share_calendar, share_logs: next.share_logs, can_help: next.can_help, updated_at: new Date().toISOString() })
    if (error) {
      setSharing(sharing)
      setError(error.message)
    }
  }

  async function load() {
    loadSharing()
    const [p, l] = await Promise.all([
      supabase.from('periods').select('*').order('start_on', { ascending: true }),
      supabase.from('period_logs').select('*'),
    ])
    if (p.error || l.error) {
      setLoadError('还没设置好:要先在 Supabase 运行 supabase/periods.sql')
      return
    }
    setLoadError('')
    setPeriods(p.data)
    setLogs(l.data)
  }
  useRealtime('periods', ['periods', 'period_logs', 'period_sharing'], load)

  const mine = periods ?? []
  const other = partnerName ?? 'ta'

  // ---- 看谁的 ----
  const share = theirs?.share
  const seePeriods = Boolean(share && (share.share_status || share.share_calendar))
  const canHelp = Boolean(share?.can_help) && seePeriods
  // 对方的有没有东西可以看:有记录;或 ta 把"第几天""月历"都关了(写"还没打开分享");
  // 或两个人都还没记过、我可以帮 ta 记第一次
  const theirsShown = Boolean(theirs) && (theirs.periods.length > 0 || (share.is_set && !seePeriods) || (canHelp && periods !== null && mine.length === 0))
  const nobodyYet = mine.length === 0 && theirs?.periods.length === 0 && seePeriods
  // 自己没有记录 → 默认看对方的;两个人都有(或都还没有)→ 上面可以切换
  const showTheirs = theirsShown && (view ? view === 'theirs' : periods !== null && mine.length === 0 && !nobodyYet)
  const canSwitch = periods !== null && theirsShown && (mine.length > 0 || nobodyYet)
  const helping = showTheirs && canHelp // 现在记的是对方的

  // 下面的动作都对"现在看的那个人"做
  const list = showTheirs ? theirs.periods : mine
  const shownLogs = showTheirs ? theirs.logs : logs
  const summary = periodSummary(list, today)
  const history = cycleHistory(list, summary)
  const logOf = (day) => shownLogs.find((l) => l.day === day)
  const canLog = !showTheirs || (helping && share.share_logs)

  // 圆环中间的大数字:打开页面时从 0 数上去
  const big = summary.current ? summary.current.day : summary.late || (summary.daysToNext ?? 0)
  const bigRef = useCountUp(periods ? big : 0)

  // ---- 存 ----
  // 加一次或改一次。自己的直接写表;帮对方记的交给数据库函数(它会再检查 ta 有没有让我帮忙)
  function writePeriod(id, start, end) {
    if (helping) return supabase.rpc('partner_save_period', { p_id: id, p_start: start, p_end: end ?? null })
    const table = supabase.from('periods')
    return id ? table.update({ start_on: start, end_on: end }).eq('id', id) : table.insert({ start_on: start, end_on: end })
  }

  // ---- 动作 ----
  function openLog(day) {
    const log = logOf(day)
    setError('')
    setSheet({ kind: 'log', day, flow: log?.flow ?? null, symptoms: log?.symptoms ?? [], share: log?.share ?? true })
  }

  function openPeriod(period) {
    setError('')
    setSheet({ kind: 'period', period, start: period?.start_on ?? '', end: period?.end_on ?? '' })
  }

  async function startToday() {
    if (busy) return
    setBusy(true)
    haptic()
    const { error } = await writePeriod(null, today)
    if (error) {
      setBusy(false)
      return setLoadError(error.code === '23505' ? '今天已经记过了' : error.message)
    }
    await load()
    setBusy(false)
    if (canLog) openLog(today)
  }

  async function endToday() {
    haptic()
    const { period } = summary.current
    const { error } = helping ? await writePeriod(period.id, period.start_on, today) : await supabase.from('periods').update({ end_on: today }).eq('id', period.id)
    if (error) return setLoadError(error.message)
    load()
  }

  async function saveLog() {
    if (busy) return
    setBusy(true)
    const { day, flow, symptoms, share } = sheet
    const { error } = helping
      ? await supabase.rpc('partner_save_period_log', { p_day: day, p_flow: flow, p_symptoms: symptoms })
      : await supabase
          .from('period_logs')
          .upsert({ day, flow, symptoms, share, updated_at: new Date().toISOString() }, { onConflict: 'user_id,day' })
    setBusy(false)
    if (error) return setError(error.message)
    haptic()
    setSheet(null)
    load()
  }

  async function savePeriod() {
    const { period, start, end } = sheet
    if (busy || !start || (end && end < start)) return
    setBusy(true)
    const { error } = await writePeriod(period?.id ?? null, start, end || null)
    setBusy(false)
    if (error) return setError(error.code === '23505' ? '那天已经记过了' : error.message)
    setSheet(null)
    load()
  }

  // 删除要点两次:第一次按钮变成"再点一次",防止手滑
  async function deletePeriod() {
    if (!sheet.confirm) return setSheet({ ...sheet, confirm: true })
    const { period } = sheet
    const last = period.end_on ?? today
    const { error } = helping
      ? await supabase.rpc('partner_delete_period', { p_id: period.id })
      : await supabase.from('periods').delete().eq('id', period.id)
    if (error) return setError(error.message)
    // 那几天记的量和感觉也一起删掉(不然月历上还留着小点、对方首页还可能看到);帮对方删的,数据库函数会一起删
    if (!helping) await supabase.from('period_logs').delete().gte('day', period.start_on).lte('day', last)
    setSheet(null)
    const keepPeriods = (all) => all.filter((p) => p.id !== period.id)
    const keepLogs = (all) => all.filter((l) => l.day < period.start_on || l.day > last)
    if (helping) {
      await vanish(`period-${period.id}`, () => setTheirs((t) => ({ ...t, periods: keepPeriods(t.periods), logs: keepLogs(t.logs) })))
    } else {
      await vanish(`period-${period.id}`, () => setPeriods(keepPeriods))
      setLogs(keepLogs)
    }
  }

  // 圆环下面的按钮:自己的和帮对方记的一样
  const actions = (
    <>
      {summary.current ? (
        <>
          {canLog && (
            <button className="period-primary" onClick={() => openLog(today)}>
              记一下今天
            </button>
          )}
          <button className="period-secondary" onClick={endToday}>
            结束了
          </button>
          {/* 按错了、日子记错了:改这一次的日子,或整个删掉 */}
          <button className="period-fix" onClick={() => openPeriod(summary.current.period)}>
            {summary.current.day === 1 ? '按错了?' : '改一下这一次'}
          </button>
        </>
      ) : (
        <>
          <button className="period-primary" disabled={busy} onClick={startToday}>
            今天来了
          </button>
          <button className="period-secondary" onClick={() => openPeriod(null)}>
            补记以前的
          </button>
        </>
      )}
    </>
  )

  const sheets = (
    <>
      {/* 记某一天:量、感觉、要不要让对方知道 */}
      {sheet?.kind === 'log' && (
        <Sheet title={dayLabel(sheet.day)} onClose={() => setSheet(null)}>
          <div className="period-form">
            <p className="period-form-label">量</p>
            <div className="period-flows" role="radiogroup" aria-label="量">
              {FLOWS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  role="radio"
                  aria-checked={sheet.flow === f.value}
                  className={`period-flow${sheet.flow === f.value ? ' is-on' : ''}`}
                  onClick={() => setSheet({ ...sheet, flow: sheet.flow === f.value ? null : f.value })}
                >
                  <span className="period-drops">
                    {Array.from({ length: f.drops }, (_, i) => (
                      <Icon key={i} name="drop" size={14} />
                    ))}
                  </span>
                  {f.label}
                </button>
              ))}
            </div>
            <p className="period-form-label">感觉</p>
            <div className="period-chips">
              {SYMPTOMS.map((s) => {
                const on = sheet.symptoms.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    className={`period-chip${on ? ' is-on' : ''}`}
                    onClick={() => setSheet({ ...sheet, symptoms: on ? sheet.symptoms.filter((x) => x !== s) : [...sheet.symptoms, s] })}
                  >
                    {s}
                  </button>
                )
              })}
            </div>
            {partner && !helping && (
              <label className="period-share">
                <span>让{other}也知道</span>
                <input type="checkbox" switch="" role="switch" checked={sheet.share} onChange={(e) => setSheet({ ...sheet, share: e.target.checked })} />
              </label>
            )}
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary period-full" disabled={busy} onClick={saveLog}>
              记好了
            </button>
          </div>
        </Sheet>
      )}

      {/* 让对方看到:三个开关(数据库照这个决定给对方什么) */}
      {sheet?.kind === 'share' && sharing && (
        <Sheet title={`让${other}看到`} onClose={() => setSheet(null)}>
          <div className="settings-group">
            {[
              { key: 'share_status', label: '经期第几天、下次大约几时' },
              { key: 'share_calendar', label: '月历', hint: '来的日子和预测的日子' },
              { key: 'share_logs', label: '每天的量和感觉', hint: '每一天记的时候还可以再选' },
              { key: 'can_help', label: '可以帮我记' },
            ].map((row) => (
              <div key={row.key} className="settings-row">
                <span>
                  {row.label}
                  {row.hint && <small className="period-share-hint">{row.hint}</small>}
                </span>
                <button className={`switch${sharing[row.key] ? ' is-on' : ''}`} role="switch" aria-checked={sharing[row.key]} aria-label={row.label} onClick={() => toggleShare(row.key)} />
              </div>
            ))}
          </div>
          <p className="period-share-note">全部关掉,{other}就什么都看不到。随时可以改。</p>
          {error && <p className="sheet-error">{error}</p>}
        </Sheet>
      )}

      {/* 补记 / 改一次经期的开始和结束 */}
      {sheet?.kind === 'period' && (
        <Sheet title={sheet.period ? '改一下' : '补记以前的'} onClose={() => setSheet(null)}>
          <div className="period-form">
            <label className="period-date">
              <span>开始</span>
              <input type="date" className="sheet-input" max={today} value={sheet.start} onChange={(e) => setSheet({ ...sheet, start: e.target.value })} />
            </label>
            <label className="period-date">
              <span>结束</span>
              <input type="date" className="sheet-input" min={sheet.start || undefined} max={today} value={sheet.end} onChange={(e) => setSheet({ ...sheet, end: e.target.value })} />
            </label>
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary period-full" disabled={busy || !sheet.start || (sheet.end && sheet.end < sheet.start)} onClick={savePeriod}>
              保存
            </button>
            {sheet.period && (
              <button className="period-delete" onClick={deletePeriod}>
                {sheet.confirm ? '再点一次,确定删除' : '删除这一次'}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  )

  if (showTheirs) {
    return (
      <div className="period-page">
        <TopNav title={`${other}的经期`} back />
        {canSwitch && <PeriodSwitch view="theirs" other={other} onChange={setView} />}
        {loadError && <p className="period-error">{loadError}</p>}
        <PartnerPeriod other={other} data={theirs} today={today} actions={helping && actions}>
          {share.share_calendar && (
            <>
              <PeriodCalendar month={month} setMonth={setMonth} periods={list} logs={shownLogs} summary={summary} today={today} onPick={canLog ? openLog : null} />
              {helping && <PeriodHistory history={history} summary={summary} onPick={openPeriod} />}
            </>
          )}
        </PartnerPeriod>
        {sheets}
      </div>
    )
  }

  return (
    <div className="period-page">
      <TopNav title="经期" back />
      {canSwitch && <PeriodSwitch view="mine" other={other} onChange={setView} />}
      {loadError && <p className="period-error">{loadError}</p>}
      {/* 默认是开着的:第一次一定让她知道对方看得到,可以马上关 */}
      {partner && sharing && !sharing.isSet && list.length > 0 && (
        <div className="period-notice" role="status">
          <p>{other}现在看得到你的经期(第几天、月历、每天的感觉){sharing.can_help && ',也可以帮你记'}</p>
          <div className="period-notice-actions">
            <button type="button" className="period-notice-btn" onClick={() => setSheet({ kind: 'share' })}>
              改一下
            </button>
            <button type="button" className="period-notice-btn is-ok" onClick={confirmSharing}>
              知道了
            </button>
          </div>
        </div>
      )}

      {/* 最上面:周期圆环 + 中间的大数字 */}
      <CycleRing summary={summary}>
        {periods === null && !loadError ? (
          <span className="skeleton period-big-skeleton" aria-hidden="true" />
        ) : summary.current ? (
          <>
            <span className="period-ring-label">经期</span>
            <span className="period-big">
              <span className="period-big-unit">第</span>
              <span ref={bigRef} className="period-big-number">{big}</span>
              <span className="period-big-unit">天</span>
            </span>
            <span className="period-ring-sub">{summary.current.left > 0 ? `大约还有 ${summary.current.left} 天` : '差不多结束了'}</span>
          </>
        ) : summary.late ? (
          <>
            <span className="period-ring-label">推迟了</span>
            <span className="period-big">
              <span ref={bigRef} className="period-big-number">{big}</span>
              <span className="period-big-unit">天</span>
            </span>
          </>
        ) : summary.nextStart ? (
          <>
            <span className="period-ring-label">距离下次</span>
            <span className="period-big">
              <span ref={bigRef} className="period-big-number">{big}</span>
              <span className="period-big-unit">天</span>
            </span>
            <span className="period-ring-sub">大约 {dayLabel(summary.nextStart)}</span>
          </>
        ) : (
          <span className="period-ring-label">还没有记录</span>
        )}
      </CycleRing>

      {periods !== null && (
        <div className="period-actions">
          {actions}
          {partner && sharing && list.length > 0 && (
            <button className="period-fix" onClick={() => setSheet({ kind: 'share' })}>
              {sharing.share_status || sharing.share_calendar || sharing.share_logs ? `${other}看得到 ›` : `让${other}看到 ›`}
            </button>
          )}
        </div>
      )}

      {/* 三个小数字 */}
      {list.length > 0 && (
        <div className="period-stats">
          <div className="period-stat">
            <span className="period-stat-label">平均周期</span>
            <span className="period-stat-value">{summary.hasHistory ? `${summary.avgCycle} 天` : '—'}</span>
          </div>
          <div className="period-stat">
            <span className="period-stat-label">平均经期</span>
            <span className="period-stat-value">{summary.avgLength} 天</span>
          </div>
          <div className="period-stat">
            <span className="period-stat-label">下次大约</span>
            <span className="period-stat-value">{summary.nextStart ? shortDay(summary.nextStart) : '—'}</span>
          </div>
        </div>
      )}

      <PeriodCalendar month={month} setMonth={setMonth} periods={list} logs={shownLogs} summary={summary} today={today} onPick={openLog} />
      <PeriodHistory history={history} summary={summary} onPick={openPeriod} />

      {sheets}
    </div>
  )
}

// 月历:实心 = 来了,虚线 = 预测,小点 = 那天记了感觉;点一天记那天(onPick 是 null = 只能看)
function PeriodCalendar({ month, setMonth, periods, logs, summary, today, onPick }) {
  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const blanks = new Date(y, m - 1, 1).getDay()
  return (
    <>
      <div className="period-month">
        <span className="period-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="period-month-arrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="period-month-arrow" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="下个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>
      <div className="period-cal">
        {'日一二三四五六'.split('').map((w) => (
          <span key={w} className="period-weekday">
            {w}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = toDateStr(new Date(y, m - 1, i + 1))
          const kind = dayKind(day, periods, summary, today)
          const log = logs.find((l) => l.day === day)
          const className = `period-day${kind ? ` is-${kind}` : ''}${day === today ? ' is-today' : ''}`
          const inside = (
            <>
              {i + 1}
              {log && (log.symptoms.length > 0 || log.flow) && <span className="period-day-dot" />}
            </>
          )
          if (!onPick) {
            return (
              <span key={day} className={className}>
                {inside}
              </span>
            )
          }
          return (
            <button
              key={day}
              className={className}
              disabled={day > today}
              onClick={() => onPick(day)}
              aria-label={`${dayLabel(day)}${kind === 'period' ? ' 经期' : kind === 'predicted' ? ' 预测' : ''}`}
            >
              {inside}
            </button>
          )
        })}
      </div>
    </>
  )
}

// 以前的周期:点一行可以改日子或删掉
function PeriodHistory({ history, summary, onPick }) {
  if (history.length === 0) return null
  return (
    <>
      <h2 className="period-section">以前的周期</h2>
      <ul className="period-history">
        {history.map((c) => (
          <li key={c.period.id} data-vanish={`period-${c.period.id}`}>
            <button className="period-history-row" onClick={() => onPick(c.period)}>
              <span className="period-history-date">{shortDay(c.period.start_on)}</span>
              <span className="period-history-track">
                <span style={{ width: `${Math.min(100, ((c.length ?? summary.avgLength) / c.cycle) * 100)}%` }} />
              </span>
              <span className="period-history-len">
                {c.length ? `${c.length} 天` : '进行中'}
                {!c.ongoing && <span className="period-muted"> · 隔 {c.cycle} 天</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}

// 两个人都有记录、对方也分享了:上面切换看谁的
function PeriodSwitch({ view, other, onChange }) {
  return (
    <div className="segmented period-switch" role="tablist" aria-label="看谁的">
      {[
        { value: 'mine', label: '我的' },
        { value: 'theirs', label: `${other}的` },
      ].map((t) => (
        <button
          key={t.value}
          role="tab"
          aria-selected={view === t.value}
          className={`segment${view === t.value ? ' is-on' : ''}`}
          onClick={() => {
            if (t.value !== view) haptic()
            onChange(t.value)
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

// 对方的经期:只显示 ta 开了的部分;ta 让我帮忙记的话,actions = 记录的按钮,没有就只能看
function PartnerPeriod({ other, data, today, actions, children }) {
  const { user } = useProfile()
  const { share, periods, logs } = data
  const missYou = useMissYou(user.id)
  const summary = periodSummary(periods, today)
  const todayLog = logs.find((l) => l.day === today)
  const tip = share.share_status || share.share_logs ? careTip(todayLog?.symptoms ?? [], summary.current?.day ?? null) : null
  const nothing = !share.share_status && !share.share_calendar && !share.share_logs
  const flowLabel = FLOWS.find((f) => f.value === todayLog?.flow)?.label

  if (nothing) {
    return (
      <div className="period-empty">
        <Icon name="drop" size={28} />
        <p>{other}还没打开分享</p>
      </div>
    )
  }

  return (
    <>
      {share.share_status && (
        <CycleRing summary={summary}>
          {summary.current ? (
            <>
              <span className="period-ring-label">经期</span>
              <span className="period-big">
                <span className="period-big-unit">第</span>
                <span className="period-big-number">{summary.current.day}</span>
                <span className="period-big-unit">天</span>
              </span>
              <span className="period-ring-sub">{summary.current.left > 0 ? `大约还有 ${summary.current.left} 天` : '差不多结束了'}</span>
            </>
          ) : summary.late ? (
            <>
              <span className="period-ring-label">推迟了</span>
              <span className="period-big">
                <span className="period-big-number">{summary.late}</span>
                <span className="period-big-unit">天</span>
              </span>
            </>
          ) : summary.nextStart ? (
            <>
              <span className="period-ring-label">距离下次</span>
              <span className="period-big">
                <span className="period-big-number">{summary.daysToNext}</span>
                <span className="period-big-unit">天</span>
              </span>
              <span className="period-ring-sub">大约 {dayLabel(summary.nextStart)}</span>
            </>
          ) : (
            <span className="period-ring-label">还没有记录</span>
          )}
        </CycleRing>
      )}

      {actions && <div className="period-actions">{actions}</div>}

      {todayLog && (todayLog.flow || todayLog.symptoms.length > 0) && (
        <section className="period-said">
          <h2>{other}今天</h2>
          <div className="period-said-chips">
            {flowLabel && <span>量:{flowLabel}</span>}
            {todayLog.symptoms.map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
        </section>
      )}

      {tip && (
        <section className="period-care">
          <Icon name="heart" size={20} />
          <p>{tip}</p>
        </section>
      )}

      {(summary.current || todayLog) && (
        <div className="period-care-actions">
          <button type="button" className="period-secondary" onClick={() => missYou.send()}>
            想你一下
          </button>
          <Link to="/notes" className="period-secondary">
            写张纸条
          </Link>
        </div>
      )}

      {children}
    </>
  )
}

export default Period
