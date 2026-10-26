import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { formatDate } from '../lib/dates'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Expenses.css'

// 三种分法,站在"我付钱"的角度。value 对应数据库 split 字段
const SPLITS = [
  { value: 'half', label: '对半分' },
  { value: 'other', label: '全算对方的' },
  { value: 'self', label: '全算自己的' },
]

// 今天的日期,格式 2026-10-26(日期输入框要这种格式)
function todayStr() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 分(整数)变成 "12.50" 这样给人看的元
function yuan(cents) {
  return (cents / 100).toFixed(2)
}

function Expenses() {
  const { user, getProfile, partnerName } = useProfile()
  const [allItems, setAllItems] = useState([])
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('') // 输入框里是"元",存进数据库时再换成"分"
  const [split, setSplit] = useState('half')
  const [date, setDate] = useState(todayStr())
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false) // 记一笔的弹窗开了没
  const [tab, setTab] = useState('shared') // 'shared' = 我们的,'mine' = 我的(私人)
  const isMine = tab === 'mine'

  async function loadItems() {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('spent_on', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) setError(error.message)
    else setAllItems(data)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方记了一笔,这边马上看到
    const channel = supabase
      .channel('expenses_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  async function deleteItem(item) {
    const { error } = await supabase.from('expenses').delete().eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  // 当前标签下要显示的账:私人账只有自己看得到(数据库的 RLS 已经挡住了对方)
  const items = allItems.filter((item) => item.is_private === isMine)

  // 这一笔怎么分,用文字说出来(站在看的人的角度)
  function splitText(item) {
    if (item.split === 'half') return '对半分'
    if (item.split === 'self') return '自己花的'
    return `替${item.paid_by === user.id ? partnerName || '对方' : '我'}付`
  }

  // 这个月一共花了多少:日期以 "2026-10" 开头的加起来
  const monthPrefix = todayStr().slice(0, 7)
  const monthTotal = items
    .filter((item) => item.spent_on.startsWith(monthPrefix))
    .reduce((sum, item) => sum + item.amount_cents, 0)

  // 谁欠谁:每一笔里,"对方欠付钱的人"多少钱
  //   我付的:对方欠我 → 加;对方付的:我欠对方 → 减
  // 结果 balance > 0 是对方欠我,< 0 是我欠对方
  // 已经结清的不再算
  const balance = items.filter((item) => !item.settled_at).reduce((sum, item) => {
    const owed =
      item.split === 'half' ? Math.round(item.amount_cents / 2) : item.split === 'other' ? item.amount_cents : 0
    return item.paid_by === user.id ? sum + owed : sum - owed
  }, 0)

  const other = partnerName || '对方'
  const balanceText =
    balance === 0 ? '两清了 ✨' : balance > 0 ? `${other}欠我 RM${yuan(balance)}` : `我欠${other} RM${yuan(-balance)}`

  // 结清:把现在所有没结清的共同账一次标记掉(数据库里的 settle_up 函数负责)
  async function settleUp() {
    if (!window.confirm(`${balanceText}\n\n确定要结清吗?结清后欠款归零,账单会保留。`)) return
    const { error } = await supabase.rpc('settle_up')
    if (error) setError(error.message)
    loadItems()
  }

  const cents = Math.round(parseFloat(amount) * 100)
  const canSave = title.trim() && cents > 0

  async function addExpense(e) {
    e.preventDefault()
    if (!canSave) return

    // paid_by 不用写:数据库会自动填成当前登入的人
    const { error } = await supabase
      .from('expenses')
      .insert({
        title: title.trim(),
        amount_cents: cents,
        // 私人账没有"分给谁",固定记成自己花的
        split: isMine ? 'self' : split,
        is_private: isMine,
        spent_on: date,
      })

    if (error) {
      setError(error.message)
    } else {
      setError('')
      setOpen(false)
      setTitle('')
      setAmount('')
      setSplit('half')
      setDate(todayStr())
    }
  }

  return (
    <div className="expenses-page">
      <TopNav
        left={<span className="top-nav-title">记账</span>}
        right={
          <button className="top-nav-action" onClick={() => setOpen(true)} aria-label="记一笔">
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M8 2v12M2 8h12" />
            </svg>
          </button>
        }
      />

      <div className="expenses-tabs" role="tablist">
        {[
          { value: 'shared', label: '我们的' },
          { value: 'mine', label: '我的' },
        ].map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            className={`expenses-tab${tab === t.value ? ' is-on' : ''}`}
            onClick={() => setTab(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <section className="expenses-summary">
        <div>
          <p className="expenses-summary-label">本月一共花了</p>
          <p className="expenses-summary-total">RM{yuan(monthTotal)}</p>
        </div>
        {/* 私人账不和对方算账,所以只有"我们的"才显示谁欠谁 */}
        {!isMine && (
          <div className="expenses-summary-row">
            <p className="expenses-summary-balance">{balanceText}</p>
            {balance !== 0 && (
              <button className="expenses-settle" onClick={settleUp}>
                结清
              </button>
            )}
          </div>
        )}
      </section>

      {items.length === 0 ? (
        <p className="expenses-empty">
          <span className="expenses-empty-icon">💰</span>
          {isMine ? '还没有私人账单,只有你自己能看到' : '还没有账单'}
        </p>
      ) : (
        <ul className="expenses-list">
          {items.map((item) => {
            const payer = getProfile(item.paid_by)
            return (
              <li key={item.id} className={`expenses-item${item.settled_at ? ' is-settled' : ''}`}>
                <div className="expenses-item-text">
                  <p className="expenses-item-title">{item.title}</p>
                  <p className="expenses-item-meta">
                    <Avatar url={payer?.avatar_url} name={payer?.name} size={20} />
                    {isMine
                      ? formatDate(item.spent_on)
                      : `${item.paid_by === user.id ? '我' : payer?.name || '对方'}付 · ${splitText(item)} · ${formatDate(item.spent_on)}${item.settled_at ? ' · 已结清' : ''}`}
                  </p>
                </div>
                <span className="expenses-item-amount">RM{yuan(item.amount_cents)}</span>

                {/* 只有自己记的才能删 */}
                {item.paid_by === user.id && (
                  <button className="expenses-delete" onClick={() => deleteItem(item)} aria-label="删除这笔账">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M2 2l10 10M12 2L2 12" />
                    </svg>
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {open &&
        // 用 portal 把弹窗放到 body 最外层(样式和"我的资料"弹窗共用)
        createPortal(
          <div className="sheet-scrim" onClick={() => setOpen(false)}>
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-label="记一笔"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-header">
                <h2 className="sheet-title">{isMine ? '记一笔(只有我能看)' : '记一笔(我付的)'}</h2>
                <button className="sheet-close" onClick={() => setOpen(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

      <form className="expenses-form" onSubmit={addExpense}>
            <input
              className="expenses-input"
              placeholder="花在哪了?比如:火锅"
              value={title}
              maxLength={50}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              className="expenses-input"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="金额(RM)"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
    
            {/* 私人账不用选怎么分 */}
            {!isMine && (
            <div className="expenses-splits" role="radiogroup" aria-label="怎么分">
              {SPLITS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={split === s.value}
                  className={`expenses-split${split === s.value ? ' is-on' : ''}`}
                  onClick={() => setSplit(s.value)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            )}
    
            <input
              className="expenses-input"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
    
            {error && <p className="expenses-error">{error}</p>}
    
            <button className="expenses-add" type="submit" disabled={!canSave}>
              记下来
            </button>
          </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Expenses
