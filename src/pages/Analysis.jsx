import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { shiftMonth } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import { CATEGORIES } from '../lib/categories'
import { PAYMENTS } from '../lib/payments'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import CategoryIcon from '../components/CategoryIcon'
import './Analysis.css'

// 这一页用到的小工具(和记账页的写法一样,只是这里用不到别的功能,就不和它共用了)
function thisMonth() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}


// 分(整数)变成 "12.50" 这样给人看的元
function yuan(cents) {
  return (cents / 100).toFixed(2)
}

// 大数字:加千分位,1286.4 → "1,286.40"
function money(cents) {
  return (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// 竖条图上的金额:短一点放得下,1200 元写成 1.2K
function compact(cents) {
  const v = cents / 100
  return v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(Math.round(v))
}

// 环形图的几何:半径 80、线宽 28,画在 200×200 的画布上
const RADIUS = 80
const STROKE = 28
const CIRCLE = 2 * Math.PI * RADIUS
const GAP = 2 // 相邻两块之间留 2 的空隙(用页面底色隔开,不画描边)

function Analysis() {
  const { user } = useProfile()
  const [rows, setRows, loaded, setLoaded] = useCachedList('page:analysis', { memoryOnly: true }) // loaded = 有东西可以显示了没
  const [tab, setTab] = useState('shared') // 'shared' = 我们的,'mine' = 我的(私人)
  const [month, setMonth] = useState(thisMonth())
  const [picked, setPicked] = useState(null) // 点中了环形图里的哪一块:分类的 value,或灰色那块 'rest'(null = 没点)
  const isMine = tab === 'mine'

  useEffect(() => {
    // 只拿分析要用的几列。对方的私人账现在也读得到,所以多拿 paid_by,"我的"只算自己记的
    function load() {
      supabase
        .from('expenses')
        .select('amount_cents, category, payment_method, spent_on, is_private, paid_by')
        .then(({ data }) => {
          if (data) setRows(data)
          setLoaded(true)
        })
    }
    load()

    // 实时同步:记账页那边改了,这边也跟着变
    const channel = supabase
      .channel('analysis_expenses')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const scoped = rows.filter((row) => (isMine ? row.is_private && row.paid_by === user.id : !row.is_private))
  const monthOf = (m) => scoped.filter((row) => row.spent_on.startsWith(m))
  const sum = (list) => list.reduce((total, row) => total + row.amount_cents, 0)

  const currentRows = monthOf(month)
  const total = sum(currentRows)
  const prevTotal = sum(monthOf(shiftMonth(month, -1)))
  const isCurrentMonth = month === thisMonth()

  // 每个分类花了多少。列表一个分类一行,按金额从多到少排。
  // slice:这个分类在环形图里属于哪一块(没有自己颜色的都归到 'rest' 那块灰色的)
  const spent = CATEGORIES.map((c) => ({
    ...c,
    cents: sum(currentRows.filter((row) => row.category === c.value)),
    slice: c.slot ? c.value : 'rest',
    color: c.slot ? `var(--chart-${c.value})` : 'var(--chart-rest)',
  })).filter((c) => c.cents > 0)
  const byAmount = [...spent].sort((a, b) => b.cents - a.cents)

  // 环形图:有颜色的按调色板的顺序排(相邻的颜色才保证色盲也分得开),剩下的合成最后一块灰色"其他"
  // 注意:spent 里每一样存的是 cents(不是账单的 amount_cents),所以自己加,不能用上面的 sum
  const restCents = spent.filter((c) => !c.slot).reduce((total, c) => total + c.cents, 0)
  const slices = [
    ...spent.filter((c) => c.slot).sort((a, b) => a.slot - b.slot),
    ...(restCents > 0 ? [{ value: 'rest', label: '其他', cents: restCents, color: 'var(--chart-rest)' }] : []),
  ]
  let offset = 0
  slices.forEach((s) => {
    s.length = (s.cents / total) * CIRCLE
    s.start = offset
    offset += s.length
  })
  // 环中间显示:点中的那一块;没点就显示最大的一块
  const focus = slices.find((s) => s.value === picked) ?? [...slices].sort((a, b) => b.cents - a.cents)[0]

  // 每种付款方式花了多少。以前没记过的账归到"没记",这样几行加起来才等于总数
  const payments = [...PAYMENTS, { value: null, label: '没记' }]
    .map((p) => ({ ...p, cents: sum(currentRows.filter((row) => (row.payment_method ?? null) === p.value)) }))
    .filter((p) => p.cents > 0)
    .sort((a, b) => b.cents - a.cents)
  const maxPayment = payments[0]?.cents ?? 0

  // 最近 6 个月(到现在看的这个月为止)
  const months = [5, 4, 3, 2, 1, 0].map((back) => {
    const m = shiftMonth(month, -back)
    return { month: m, cents: sum(monthOf(m)) }
  })
  const maxMonth = Math.max(...months.map((m) => m.cents))

  function changeMonth(delta) {
    setMonth(shiftMonth(month, delta))
    setPicked(null)
  }

  function changeTab(value) {
    setTab(value)
    setPicked(null)
  }

  const diff = total - prevTotal

  // 两个小数字:平均每天花多少(这个月算到今天,以前的月份算整个月)、花最多的那一天
  const [y, mo] = month.split('-').map(Number)
  const daysCounted = isCurrentMonth ? new Date().getDate() : new Date(y, mo, 0).getDate()
  const perDay = total / daysCounted
  const byDay = {}
  currentRows.forEach((row) => (byDay[row.spent_on] = (byDay[row.spent_on] ?? 0) + row.amount_cents))
  const topDay = Object.entries(byDay).sort((a, b) => b[1] - a[1])[0]
  const maxCategory = byAmount[0]?.cents ?? 0

  return (
    <div className="analysis-page">
      <TopNav title="分析" backTo="/expenses" />

      <div className="analysis-month">
        <span className="analysis-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="analysis-month-arrow" onClick={() => changeMonth(-1)} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button className="analysis-month-arrow" onClick={() => changeMonth(1)} disabled={isCurrentMonth} aria-label="下个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>

      <div className="analysis-tabs" role="tablist">
        {[
          { value: 'shared', label: '我们的' },
          { value: 'mine', label: '我的' },
        ].map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            className={`analysis-tab${tab === t.value ? ' is-on' : ''}`}
            onClick={() => changeTab(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 这一页的主角:这个月一共花了多少,和上个月比 */}
      <section className="analysis-hero">
        {loaded ? (
          <p className="analysis-total">
            <span className="analysis-currency">RM</span>
            {money(total)}
          </p>
        ) : (
          <p className="analysis-total skeleton analysis-total-skeleton" aria-hidden="true">&nbsp;</p>
        )}
        {/* 和上个月比:多花了是红色往上的箭头,少花了是绿色往下 */}
        {prevTotal > 0 && total > 0 && diff !== 0 && (
          <p className={`analysis-compare ${diff > 0 ? 'is-up' : 'is-down'}`}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={diff > 0 ? 'M6 10V2M2.5 5.5L6 2l3.5 3.5' : 'M6 2v8M2.5 6.5L6 10l3.5-3.5'} />
            </svg>
            比上个月{diff > 0 ? '多' : '少'} RM{money(Math.abs(diff))}
          </p>
        )}
        {loaded && total > 0 && (
          <div className="analysis-stats">
            <div className="analysis-stat">
              <span className="analysis-stat-label">平均每天</span>
              <span className="analysis-stat-value">RM{money(Math.round(perDay))}</span>
            </div>
            {topDay && (
              <div className="analysis-stat">
                <span className="analysis-stat-label">
                  花最多的一天 · {Number(topDay[0].slice(5, 7))}/{Number(topDay[0].slice(8))}
                </span>
                <span className="analysis-stat-value">RM{money(topDay[1])}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 还在加载:一个灰色的环 + 几行灰条,不然会先闪一下"这个月还没有账单" */}
      {!loaded ? (
        <section className="analysis-section" aria-hidden="true">
          <h2 className="analysis-heading">花在哪了</h2>
          <div className="analysis-donut">
            <svg viewBox="0 0 200 200">
              <circle className="analysis-ring-skeleton" cx="100" cy="100" r={RADIUS} fill="none" strokeWidth={STROKE} />
            </svg>
          </div>
          <SkeletonRows count={3} height={48} lead={10} className="analysis-legend analysis-legend-skeleton" />
        </section>
      ) : total === 0 ? (
        <p className="analysis-empty">这个月还没有账单</p>
      ) : (
        <>
          <section className="analysis-section">
            <h2 className="analysis-heading">花在哪了</h2>

            <div className="analysis-donut">
              <svg viewBox="0 0 200 200" role="img" aria-label={`分类占比:${byAmount.map((s) => `${s.label} RM${yuan(s.cents)}`).join(',')}`}>
                {slices.map((s) => (
                  <circle
                    key={s.value}
                    className="analysis-slice"
                    cx="100"
                    cy="100"
                    r={RADIUS}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={STROKE}
                    // 画出这一块弧:先画 length 这么长,再空一大段;起点往回挪 start,从 12 点钟方向开始
                    strokeDasharray={`${Math.max(s.length - (slices.length > 1 ? GAP : 0), 0.01)} ${CIRCLE}`}
                    strokeDashoffset={-(s.start + (slices.length > 1 ? GAP / 2 : 0))}
                    transform="rotate(-90 100 100)"
                    opacity={picked && picked !== s.value ? 0.3 : 1}
                    onClick={() => setPicked(picked === s.value ? null : s.value)}
                  />
                ))}
              </svg>
              {focus && (
                <div className="analysis-donut-center">
                  <span className="analysis-donut-name">
                    {focus.label}
                  </span>
                  <span className="analysis-donut-percent">{Math.round((focus.cents / total) * 100)}%</span>
                </div>
              )}
            </div>

            {/* 列表就是图的"表格版":每个分类的名字、占比、金额都写出来,不用靠颜色去猜 */}
            <ul className="analysis-legend">
              {/* 点一行 = 点它在环形图里的那一块(灰色那块的几个分类会一起亮) */}
              {byAmount.map((s) => (
                <li key={s.value}>
                  <button
                    className={`analysis-legend-row${picked === s.slice ? ' is-on' : ''}`}
                    aria-pressed={picked === s.slice}
                    onClick={() => setPicked(picked === s.slice ? null : s.slice)}
                  >
                    {/* 分类图标(和记账页一样的圆角方块);名字下面一条细条,最多的那个是满的 */}
                    <span className="analysis-legend-icon" style={{ background: `var(--cat-${s.value}, var(--cat-other))` }}>
                      <CategoryIcon value={s.value} size={18} />
                    </span>
                    <span className="analysis-legend-main">
                      <span className="analysis-legend-name">
                        {s.label}
                        <span className="analysis-legend-percent">{Math.round((s.cents / total) * 100)}%</span>
                      </span>
                      <span className="analysis-legend-track">
                        <span style={{ width: `${(s.cents / maxCategory) * 100}%`, background: s.color }} />
                      </span>
                    </span>
                    <span className="analysis-legend-amount">RM{money(s.cents)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section className="analysis-section">
            <h2 className="analysis-heading">用什么付的</h2>
            <ul className="analysis-bars">
              {payments.map((p) => (
                <li key={p.label} className="analysis-bar-row">
                  <span className="analysis-bar-label">{p.label}</span>
                  <span className="analysis-bar-track">
                    <span
                      className={`analysis-bar${p.value === null ? ' is-muted' : ''}`}
                      style={{ width: `${(p.cents / maxPayment) * 100}%` }}
                    />
                  </span>
                  <span className="analysis-bar-amount">RM{money(p.cents)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {maxMonth > 0 && (
        <section className="analysis-section">
          <h2 className="analysis-heading">最近 6 个月</h2>
          <div className="analysis-columns">
            {months.map((m, i) => {
              const isLast = i === months.length - 1
              return (
                <div key={m.month} className="analysis-column">
                  {/* 只在现在看的这个月上面写金额,其余的不写(每根都写数字会乱) */}
                  <span className="analysis-column-value">{isLast ? `RM${compact(m.cents)}` : ''}</span>
                  <span className="analysis-column-slot">
                    <span
                      className={`analysis-column-bar${isLast ? ' is-on' : ''}`}
                      style={{ height: `${(m.cents / maxMonth) * 100}%` }}
                    />
                  </span>
                  <span className="analysis-column-label">{Number(m.month.slice(5))} 月</span>
                </div>
              )
            })}
          </div>
          {/* 给读屏软件的表格版:竖条图的数字全在这里 */}
          <table className="analysis-sr">
            <caption>最近 6 个月花了多少</caption>
            <tbody>
              {months.map((m) => (
                <tr key={m.month}>
                  <th scope="row">{m.month}</th>
                  <td>RM{yuan(m.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}

export default Analysis
