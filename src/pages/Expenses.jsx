import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import { insertOrQueue, isNetworkError, loadCache, queued, saveCache } from '../lib/outbox'
import { useProfile } from '../lib/ProfileContext'
import { dayHeading, daysBetween, parseDate, shiftMonth, timeLabel, toDateStr, today, todayStr } from '../lib/dates'
import { CATEGORIES, countCategoryUse, getCategory, guessCategory, topCategories } from '../lib/categories'
import { resizeToFit, toBase64 } from '../lib/image'
import { dueDate, dueRecurring, monthStr } from '../lib/recurring'
import { PAYMENTS, getPayment, loadLastPayment, saveLastPayment } from '../lib/payments'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import CategoryIcon from '../components/CategoryIcon'
import { Icon, Knot } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
import './Expenses.css'
import { vanish } from '../lib/vanish'

// 三种分法,站在"我付钱"的角度。value 对应数据库 split 字段:
//   half = 平分(对方欠我一半);self = 我请客(谁也不欠谁);other = 帮对方出(对方欠我全部,例如帮 ta 买东西、垫 ta 的车费)
const splitOptions = (other) => [
  { value: 'half', label: '平分' },
  { value: 'self', label: '我请客' },
  { value: 'other', label: `帮${other}出` },
]


// 日期小标签上的字:今天 / 昨天 / 10 月 23 日
function dateChipLabel(dateStr) {
  const d = parseDate(dateStr)
  const diff = daysBetween(d, today())
  if (diff === 0) return '今天'
  if (diff === 1) return '昨天'
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`
}

// 帮朋友垫钱时"我们"占几份:我的账本 = 我一个(1 份),我们的账本 = 两个人(2 份)
const shareFor = (tab) => (tab === 'mine' ? 1 : 2)

// 刚记、还在存的那一笔(或没网络、还在待寄信箱里的):还不能改、不能删
function isTemp(item) {
  return Boolean(item.pending)
}

// 分(整数)变成 "12.50" 这样给人看的元
function yuan(cents) {
  return (cents / 100).toFixed(2)
}

// 大数字用:加上千分位,比如 128640 分 → "1,286.40"
function money(cents) {
  return (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}


function Expenses() {
  const { user, partner, getProfile, partnerName } = useProfile()
  // 一打开先放上次存在手机上的账(马上看得到,没网络也看得到),新的拿回来再换掉
  const [allItems, setAllItems] = useState(() => loadCache('expenses') ?? [])
  const [settlements, setSettlements] = useState([]) // 还款记录
  const [loaded, setLoaded] = useState(() => loadCache('expenses') !== null) // 有东西可以显示了没(没有就显示骨架屏)
  const [settleOpen, setSettleOpen] = useState(false) // 结清弹窗开了没
  const [settleAmount, setSettleAmount] = useState('') // 这次还多少(元)
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState('') // 输入框里是"元",存进数据库时再换成"分"
  const [split, setSplit] = useState('half')
  // 帮朋友垫钱:amount 填"总共付了多少",ourPart 填"我们的部分";只有我们的部分算进花费,剩下的是朋友欠的
  const [fronted, setFronted] = useState(false)
  const [ourPart, setOurPart] = useState('') // 元
  const [people, setPeople] = useState(null) // 几个人平分(null = 我们的部分是自己填的)
  const [repaid, setRepaid] = useState(false) // 改一笔时:朋友还了没
  const [owedOpen, setOwedOpen] = useState(false) // "朋友还欠"清单开了没
  // 搜索 / 筛选:打字搜名字,或者只看某个分类、某种付款方式、谁付的。有在筛的时候,看的是所有月份
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [fCat, setFCat] = useState(null)
  const [fPay, setFPay] = useState(null)
  const [fPayer, setFPayer] = useState(null) // 'me' | 'them'
  const [category, setCategory] = useState('food')
  const [categoryTouched, setCategoryTouched] = useState(false) // 自己选过分类了:打名字时就不再帮忙猜
  // 拍收据:AI 读出来的每一样(帮朋友垫钱时勾出我们的),读的过程中 scanning = true
  const [receipt, setReceipt] = useState(null) // { total, items: [{ name, price }] }
  const [ours, setOurs] = useState([]) // 收据上勾了哪几样是我们的(index)
  const [scanning, setScanning] = useState(false)
  const receiptInputRef = useRef(null)
  const [allCategories, setAllCategories] = useState(false) // 分类有没有点开"更多"
  const [payment, setPayment] = useState(loadLastPayment)
  const [month, setMonth] = useState(todayStr().slice(0, 7)) // 现在看的是哪个月,比如 '2026-10'
  const [date, setDate] = useState(todayStr())
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false) // 记一笔的弹窗开了没
  const [toDelete, setToDelete] = useState(null) // 等着确认要不要删的那一笔:{ kind, record, name }
  const [editing, setEditing] = useState(null) // 正在改哪一笔(null = 是在记新的一笔)
  const [tab, setTab] = useState('shared') // 'shared' = 我们的,'mine' = 我的,'theirs' = 对方的(只能看)
  const isMine = tab === 'mine'
  const isShared = tab === 'shared'
  const isTheirs = tab === 'theirs'
  // 快捷指令送进来、还没确认的账(只有自己的,数据库的 RLS 挡住了对方的)
  const [pending, setPending] = useState([])
  const pendingIdRef = useRef(null) // 现在面板里正在确认的是哪一笔待确认(记好了就把它删掉)
  // 固定支出(房租、Netflix…):null = 还没运行 recurring_expenses.sql,整个功能先藏起来
  const [recurring, setRecurring] = useState(null)
  const [recurringId, setRecurringId] = useState(null) // 面板现在记的是哪一笔固定支出
  const [repeat, setRepeat] = useState(false) // 记一笔时打开了"每个月都记"
  const [recurringOpen, setRecurringOpen] = useState(false) // 固定支出清单开了没
  const [searchParams, setSearchParams] = useSearchParams() // 通知点进来会带 ?inbox=1

  async function loadItems() {
    // 纸片正在飞:先别换列表(换了那一行会重新画,飞到一半目标就不见了),飞完再拿
    if (flyingRef.current) {
      reloadLaterRef.current = true
      return
    }
    // 手机知道自己没网络:不用去拿(会一直重试好几秒),直接用手机上的
    if (!navigator.onLine) {
      const have = loadCache('expenses') ?? []
      const ids = new Set(have.map((r) => r.id))
      const waiting = queued('expenses').filter((r) => !ids.has(r.id)).map((r) => ({ ...r, paid_by: user.id, pending: true, queued: true }))
      setAllItems([...waiting, ...have])
      setLoaded(true)
      return
    }
    // 四样一起拿(不用一样等完才拿下一样)
    const [items, paid, inbox, fixed] = await Promise.all([
      supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').order('created_at', { ascending: false }),
      // 待确认:还没运行 quick_expense.sql 时会出错,当作没有就好
      supabase.from('pending_expenses').select('*').order('created_at', { ascending: false }),
      // 固定支出:还没运行 recurring_expenses.sql 时会出错,就当没有这个功能
      supabase.from('recurring_expenses').select('*').order('day_of_month', { ascending: true }),
    ])
    // 没网络:先拿上次存在手机上的账出来看;有网络就顺便存一份新的
    let rows = items.data
    if (items.error) {
      if (isNetworkError(items.error)) rows = loadCache('expenses') ?? []
      else setError(items.error.message)
    } else saveCache('expenses', rows)
    // 还在待寄信箱里的(没网络时记的):也放进列表,标"等待送出"
    if (rows) {
      const have = new Set(rows.map((r) => r.id))
      const waiting = queued('expenses')
        .filter((r) => !have.has(r.id))
        .map((r) => ({ ...r, paid_by: user.id, pending: true, queued: true }))
      setAllItems([...waiting, ...rows])
    }
    if (paid.data) setSettlements(paid.data)
    setPending(inbox.data ?? [])
    setRecurring(fixed.error ? null : fixed.data)
    setLoaded(true)
  }

  // 待寄信箱补送完(有网络了):重新拿一次,"等待送出"的换成真的
  useEffect(() => {
    window.addEventListener('outbox-change', loadItems)
    return () => window.removeEventListener('outbox-change', loadItems)
  }, [])

  // 实时同步:对方记了一笔,这边马上看到(一次改好几张表也只重拿一次)
  useRealtime('expenses_changes', ['expenses', 'settlements', 'pending_expenses', 'recurring_expenses'], loadItems)

  // 点了"确认删除"才真的删:账单和还款走各自的表
  async function confirmDelete() {
    const { kind, record } = toDelete
    const { error } = await supabase
      .from(kind === 'settlement' ? 'settlements' : 'expenses')
      .delete()
      .eq('id', record.id)
    if (error) setError(error.message)
    setToDelete(null)
    // 删掉的那一行慢慢模糊、消失,下面的滑上来
    if (!error) {
      const rowKey = kind === 'settlement' ? `pay-${record.id}` : `item-${record.id}`
      // 这一天只剩这一笔:整天(日期标题 + 卡片)一起模糊消失,不然标题会一下子不见
      const group = days.find((g) => g.rows.some((row) => (row.item ?? row.pay).id === record.id))
      const key = group?.rows.length === 1 ? `day-${group.day}` : rowKey
      await vanish(key, () =>
        kind === 'settlement'
          ? setSettlements((list) => list.filter((x) => x.id !== record.id))
          : setAllItems((list) => list.filter((x) => x.id !== record.id)),
      )
    }
    loadItems()
  }

  // 当前分页要显示的账:我们的 = 共同账;我的 / 对方的 = 各自的私人账(两个人都看得到,但只能改自己的)
  const items = allItems.filter((item) =>
    isShared ? !item.is_private : item.is_private && item.paid_by === (isMine ? user.id : partner?.id),
  )

  // 现在看的这个月:只留日期以 "2026-10" 开头的账
  const currentMonth = todayStr().slice(0, 7)
  const isCurrentMonth = month === currentMonth
  // 有在搜索 / 筛选:看所有月份里符合的;没有:看这个月的
  const q = query.trim().toLowerCase()
  const filtering = searchOpen && Boolean(q || fCat || fPay || fPayer)
  const matchesFilter = (item) =>
    (!q || item.title.toLowerCase().includes(q) || getCategory(item.category).label.includes(q)) &&
    (!fCat || item.category === fCat) &&
    (!fPay || item.payment_method === fPay) &&
    (!fPayer || (fPayer === 'me') === (item.paid_by === user.id))
  const found = filtering ? items.filter(matchesFilter) : []
  const foundTotal = found.reduce((sum, item) => sum + item.amount_cents, 0)
  // 筛选用的选项:只列出这本账里真的有用过的分类、付款方式
  const usedCats = CATEGORIES.filter((c) => items.some((item) => item.category === c.value))
  const usedPays = PAYMENTS.filter((p) => items.some((item) => item.payment_method === p.value))

  function closeSearch() {
    setSearchOpen(false)
    setQuery('')
    setFCat(null)
    setFPay(null)
    setFPayer(null)
  }

  const monthItems = items.filter((item) => item.spent_on.startsWith(month))
  const monthTotal = monthItems.reduce((sum, item) => sum + item.amount_cents, 0)

  // 这个月谁付了多少(只有"我们的"才显示)
  const paidByMe = monthItems.filter((item) => item.paid_by === user.id).reduce((sum, item) => sum + item.amount_cents, 0)
  const paidByOther = monthTotal - paidByMe

  // 分类色条:每个分类占这个月的几成。有图表色的分类各一段,其余合成一段灰色"其他"(和分析页一样)
  const catSums = {}
  for (const item of monthItems) {
    const c = getCategory(item.category)
    const key = c.slot ? c.value : 'rest'
    catSums[key] = (catSums[key] ?? 0) + item.amount_cents
  }
  const catBar = Object.entries(catSums)
    .sort((a, b) => b[1] - a[1])
    .map(([key, cents]) => ({
      key,
      label: key === 'rest' ? '其他' : getCategory(key).label,
      pct: (cents / monthTotal) * 100,
      color: key === 'rest' ? 'var(--chart-rest)' : `var(--chart-${key})`,
    }))

  // 谁欠谁:每一笔里,"对方欠付钱的人"多少钱
  //   我付的:对方欠我 → 加;对方付的:我欠对方 → 减
  // 结果 balance > 0 是对方欠我,< 0 是我欠对方
  const spendBalance = items.reduce((sum, item) => {
    const owed =
      item.split === 'half' ? Math.round(item.amount_cents / 2) : item.split === 'other' ? item.amount_cents : 0
    return item.paid_by === user.id ? sum + owed : sum - owed
  }, 0)
  // 还款会抵掉欠款:我还给对方 → 我欠的变少(+);对方还给我 → 对方欠的变少(-)
  const balance = settlements.reduce(
    (sum, pay) => (pay.payer === user.id ? sum + pay.amount_cents : sum - pay.amount_cents),
    spendBalance,
  )

  const other = partnerName || '对方'
  const balanceText =
    balance === 0 ? '两清了' : balance > 0 ? `${other}欠我 RM${yuan(balance)}` : `我欠${other} RM${yuan(-balance)}`

  // 打开结清弹窗:金额默认填"全部欠款",可以改成只还一部分
  function openSettle() {
    setSettleAmount(yuan(Math.abs(balance)))
    setSettleOpen(true)
  }

  const settleCents = Math.round(parseFloat(settleAmount) * 100)
  const canSettle = settleCents > 0 && settleCents <= Math.abs(balance)

  async function addSettlement(e) {
    e.preventDefault()
    if (!canSettle) return

    // balance > 0 是对方欠我,所以是对方还钱;否则是我还钱
    const payer = balance > 0 ? partner?.id : user.id
    const { error } = await supabase
      .from('settlements')
      .insert({ amount_cents: settleCents, payer })

    if (error) setError(error.message)
    else {
      setError('')
      setSettleOpen(false)
    }
    loadItems()
  }

  // 列表:账单和还款按日期混在一起,新的在上面。私人账里没有还款
  const rows = [
    ...(filtering ? found : monthItems).map((item) => ({ kind: 'expense', day: item.spent_on, created: item.created_at, item })),
    ...(!isShared || filtering
      ? []
      : settlements.filter((pay) => pay.created_at.startsWith(month)).map((pay) => ({ kind: 'settlement', day: pay.created_at.slice(0, 10), created: pay.created_at, pay }))),
  ].sort((a, b) => (a.day === b.day ? b.created.localeCompare(a.created) : b.day.localeCompare(a.day)))

  // 按天分组:rows 已经是新的在前,所以同一天的账本来就挨在一起。
  // 每一天算一下"当天花了多少"(还款不算花钱)
  const days = []
  for (const row of rows) {
    let group = days[days.length - 1]
    if (!group || group.day !== row.day) {
      group = { day: row.day, rows: [], total: 0 }
      days.push(group)
    }
    group.rows.push(row)
    if (row.kind === 'expense') group.total += row.item.amount_cents
  }

  const cents = Math.round(parseFloat(amount) * 100)
  const ourCents = Math.round(parseFloat(ourPart) * 100)
  // 垫钱时:我们的部分要填,而且要比总共少(剩下的才是朋友欠的);可以是 0(全是帮朋友付的)
  const frontedOk = !fronted || (ourCents >= 0 && ourCents < cents)
  const canSave = title.trim() && cents > 0 && frontedOk

  // 我们占几份:我们的账本 = 两个人,我的账本 = 我一个
  const ourShare = shareFor(tab)
  const minPeople = ourShare + 1

  // 几个人平分:总共 ÷ 人数 × 我们占几份,算出"我们的部分"
  function splitAmong(n, total = cents, share = ourShare) {
    setPeople(n)
    setOurPart(total > 0 ? yuan(Math.round((total * share) / n)) : '')
  }

  function changeAmount(value) {
    setAmount(value)
    // 选了人数又改总额:我们的部分跟着重新算
    if (fronted && people) splitAmong(people, Math.round(parseFloat(value) * 100))
  }

  // 打名字:还没自己选分类的话,按以前的账和常见关键字帮忙选
  function changeTitle(value) {
    setTitle(value)
    if (categoryTouched) return
    const guess = guessCategory(value, allItems)
    if (guess) setCategory(guess)
  }

  function pickCategory(value) {
    setCategory(value)
    setCategoryTouched(true)
  }

  // 拍收据 → 云端小程序(和饮食页同一个,task: 'receipt')问 Gemini → 填好金额、名字、日期、分类
  async function scanReceipt(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // 清空,下次选同一张也会触发
    if (!file) return
    setError('')
    setScanning(true)
    try {
      // 收据的字小,缩得比食物照片少一点才看得清
      const blob = await resizeToFit(file, 1600)
      const { data, error } = await supabase.functions.invoke('food-estimate', {
        body: { task: 'receipt', image: await toBase64(blob), mimeType: 'image/jpeg' },
      })
      if (error) {
        const detail = await error.context?.json?.().catch(() => null)
        throw new Error(detail?.error ?? '读不了这张收据,等一下再试')
      }
      if (!data.total && !data.merchant) throw new Error('看不出是收据,换一张试试')
      if (data.total) changeAmount(data.total.toFixed(2))
      if (data.merchant) setTitle(data.merchant)
      // 收据上的日期:不是未来的才用
      if (data.date && data.date <= todayStr()) setDate(data.date)
      if (!categoryTouched || data.category !== 'other') {
        setCategory(data.category)
        setCategoryTouched(true)
      }
      setReceipt({ total: Math.round(data.total * 100), items: data.items })
      setOurs([])
    } catch (err) {
      setError(err.message)
    } finally {
      setScanning(false)
    }
  }

  // 帮朋友垫钱时,在收据上勾我们点的:我们的部分 = 勾的加起来,再按比例分摊税和服务费
  function toggleOurs(index) {
    const next = ours.includes(index) ? ours.filter((i) => i !== index) : [...ours, index]
    setOurs(next)
    setPeople(null)
    const itemsSum = receipt.items.reduce((sum, item) => sum + Math.round(item.price * 100), 0)
    const picked = next.reduce((sum, i) => sum + Math.round(receipt.items[i].price * 100), 0)
    const total = cents > 0 ? cents : receipt.total
    setOurPart(picked ? yuan(Math.round((picked * total) / (itemsSum || 1))) : '')
  }

  function toggleFronted() {
    if (fronted) {
      setFronted(false)
      setOurPart('')
      setPeople(null)
    } else {
      setFronted(true)
      splitAmong(Math.max(minPeople, 3))
    }
  }

  // 我垫的、朋友还没还的(我们的账本和我的账本都算,钱是我出的)
  const owedItems = allItems.filter(
    (item) => item.paid_by === user.id && !isTemp(item) && item.fronted_cents > 0 && !item.fronted_repaid_at,
  )
  const owedTotal = owedItems.reduce((sum, item) => sum + item.fronted_cents, 0)

  // 朋友还了:标记已还,这一行慢慢消失
  async function markRepaid(item) {
    const repaidAt = new Date().toISOString()
    const { error } = await supabase.from('expenses').update({ fronted_repaid_at: repaidAt }).eq('id', item.id)
    if (error) return setError(error.message)
    const last = owedItems.length === 1
    await vanish(`owed-${item.id}`, () =>
      setAllItems((list) => list.map((x) => (x.id === item.id ? { ...x, fronted_repaid_at: repaidAt } : x))),
    )
    if (last) setOwedOpen(false)
  }

  function resetForm() {
    setError('')
    setTitle('')
    setAmount('')
    setSplit('half')
    setFronted(false)
    setOurPart('')
    setPeople(null)
    setRepaid(false)
    setReceipt(null)
    setOurs([])
    setRepeat(false)
    setRecurringId(null)
    setCategoryTouched(false)
    setCategory('food')
    setAllCategories(false)
    setPayment(loadLastPayment())
    setDate(todayStr())
  }

  // 点 + 号:空白的表单,记新的一笔
  function openAdd() {
    if (isTheirs) setTab('mine') // 对方的账本只能看,记新的一笔默认记到我的
    resetForm()
    setEditing(null)
    pendingIdRef.current = null
    setOpen(true)
  }

  // 点一笔"待确认":把快捷指令送来的金额、商家、日期填进"记一笔",补分类、怎么分再按记下来
  function openPending(p) {
    if (isTheirs) setTab('mine')
    resetForm()
    setEditing(null)
    if (p.amount_cents) setAmount(yuan(p.amount_cents))
    setTitle(p.merchant ?? (p.source === 'tng' ? 'TNG' : ''))
    // 商家名字认得出分类的话,顺便选好
    const guess = p.merchant && guessCategory(p.merchant, allItems)
    if (guess) setCategory(guess)
    setDate(toDateStr(new Date(p.created_at)))
    if (p.source === 'tng') setPayment('tng')
    pendingIdRef.current = p.id
    setOpen(true)
  }

  // 到期的固定支出:按上次记的内容填好,金额变了(涨价)改一下再记
  const dueFixed = dueRecurring(recurring)

  function openRecurring(r) {
    resetForm()
    setEditing(null)
    pendingIdRef.current = null
    setTab(r.is_private ? 'mine' : 'shared')
    setAmount(yuan(r.amount_cents))
    setTitle(r.title)
    setCategory(r.category)
    setCategoryTouched(true)
    if (r.payment_method) setPayment(r.payment_method)
    setSplit(r.is_private ? 'half' : r.split) // 私人账不用选怎么分(存的时候固定记成自己花的)
    setDate(dueDate(r))
    setRecurringId(r.id)
    setOpen(true)
  }

  // 这个月不记了(例如这个月没续订):跳过,下个月再出现
  async function skipRecurring(r) {
    const month = monthStr(new Date())
    const { error } = await supabase.from('recurring_expenses').update({ done_month: month }).eq('id', r.id)
    if (error) return setError(error.message)
    await vanish(`fixed-${r.id}`, () =>
      setRecurring((list) => list.map((x) => (x.id === r.id ? { ...x, done_month: month } : x))),
    )
  }

  // 不再是固定支出了(退订、搬家)
  async function deleteRecurring(r) {
    const { error } = await supabase.from('recurring_expenses').delete().eq('id', r.id)
    if (error) return setError(error.message)
    const last = recurring.length === 1
    await vanish(`fixed-list-${r.id}`, () => setRecurring((list) => list.filter((x) => x.id !== r.id)))
    if (last) setRecurringOpen(false)
  }

  // 这笔不记了(比如是转账、重复了)
  async function dismissPending(p) {
    const { error } = await supabase.from('pending_expenses').delete().eq('id', p.id)
    if (error) return setError(error.message)
    await vanish(`pending-${p.id}`, () => setPending((list) => list.filter((x) => x.id !== p.id)))
  }

  // 从通知点进来(?inbox=1):直接打开最新的那一笔待确认
  useEffect(() => {
    if (searchParams.get('inbox') && loaded) {
      if (pending.length > 0) openPending(pending[0])
      else if (dueFixed.length > 0) openRecurring(dueFixed[0])
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, loaded])

  // 点自己记的某一笔:把原来的内容填进表单,存的时候改掉这一笔
  function openEdit(item) {
    setError('')
    setTitle(item.title)
    // 垫过钱的:金额框放回"总共付了多少",我们的部分另外放
    const front = item.fronted_cents ?? 0
    setAmount(yuan(item.amount_cents + front))
    setFronted(front > 0)
    setOurPart(front > 0 ? yuan(item.amount_cents) : '')
    // 当初是"几个人平分"算出来的:把人数找回来(找不到就是自己填的)
    const share = item.is_private ? 1 : 2
    const total = item.amount_cents + front
    let n = null
    for (let k = share + 1; front > 0 && k <= 30; k++) {
      if (Math.round((total * share) / k) === item.amount_cents) {
        n = k
        break
      }
    }
    setPeople(n)
    setRepaid(Boolean(item.fronted_repaid_at))
    setSplit(item.split)
    setReceipt(null)
    setOurs([])
    setCategoryTouched(true)
    setCategory(item.category)
    setAllCategories(false)
    // 以前的账没记过付款方式(null),改的时候就先用上次的,存了就补上了
    setPayment(item.payment_method ?? loadLastPayment())
    setDate(item.spent_on)
    setEditing(item)
    setOpen(true)
  }

  // ---- 记完一笔:金额从面板"飞"进列表里它的那一行 ----
  const submitRef = useRef(null) // 面板里的"记下来"按钮(飞的起点:手指刚按的地方)
  const flyRef = useRef(null) // 等着飞的那一笔:{ id, from: 起点位置, text: 金额文字, before: 其他行原来的位置 }
  const flyingRef = useRef(false) // 正在飞 + 落地亮一下的那段时间
  const reloadLaterRef = useRef(false) // 飞的时候有人要重新拿列表:飞完再拿

  useEffect(() => {
    const fly = flyRef.current
    if (!fly) return
    const row = document.querySelector(`[data-expense-id="${fly.id}"]`)
    // 列表里还没出现这一笔(比如记的是别的月份):等下一次列表更新;记在别的月份就永远不会出现,直接算了
    if (!row) {
      if (!allItems.some((item) => item.id === fly.id)) return
      flyRef.current = null
      return
    }
    flyRef.current = null
    const target = row.querySelector('.expenses-item-amount')

    // 飞完、亮完:如果中间有人要重新拿列表,现在拿
    function done() {
      flyingRef.current = false
      if (reloadLaterRef.current) {
        reloadLaterRef.current = false
        loadItems()
      }
    }

    // 落地:那一行轻轻亮一下(淡胭脂色底,慢慢褪掉),亮完才算结束
    function land() {
      target.style.visibility = ''
      row.classList.remove('is-landed')
      void row.offsetWidth // 让浏览器先忘掉上一次的动画,才能再播一次
      row.classList.add('is-landed')
      setTimeout(done, 900)
    }

    flyingRef.current = true

    // 开了"减少动态效果":不飞,只亮一下
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      land()
      return
    }

    // 本来就在列表里的行和日期标题:新的一行插进来把它们挤下去了,
    // 让它们从原来的位置滑下来,而不是一下子跳过去(FLIP:先记位置、再算差多少、最后补动画)
    document.querySelectorAll('[data-flip]').forEach((el) => {
      const old = fly.before[el.dataset.flip]
      if (old === undefined) return
      const delta = old - el.getBoundingClientRect().top
      if (Math.abs(delta) < 1) return
      el.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], {
        duration: 350,
        easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
      })
    })

    row.scrollIntoView({ block: 'nearest' })
    const to = target.getBoundingClientRect()

    // 一张写着金额的小纸片,从"记下来"按钮(手指刚按的地方)飞到那一行的金额上
    const ghost = document.createElement('span')
    ghost.className = 'expenses-fly'
    ghost.textContent = fly.text
    document.body.appendChild(ghost)
    const size = ghost.getBoundingClientRect()
    ghost.style.left = `${fly.from.left + fly.from.width / 2 - size.width / 2}px`
    ghost.style.top = `${fly.from.top + fly.from.height / 2 - size.height / 2}px`
    const start = ghost.getBoundingClientRect()
    const dx = to.right - start.right
    const dy = to.top + to.height / 2 - (start.top + start.height / 2)

    target.style.visibility = 'hidden' // 飞到之前,那一行的金额先藏起来
    const anim = ghost.animate(
      [
        { transform: 'translate(0, 0) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(0.6)` },
      ],
      // 在屏幕上移动:用 ease-in-out(DESIGN.md / emil-design-eng)
      { duration: 520, easing: 'cubic-bezier(0.77, 0, 0.175, 1)', fill: 'forwards' },
    )
    anim.onfinish = () => {
      ghost.remove()
      land()
    }
    return () => {
      // 飞到一半离开了这一页:把纸片收掉
      anim.cancel()
      ghost.remove()
      flyingRef.current = false
    }
  }, [allItems])

  async function addExpense(e) {
    e.preventDefault()
    if (!canSave) return

    const fields = {
      title: title.trim(),
      // 只有"我们的部分"算进花费、算进谁欠谁;帮朋友垫的另外记
      amount_cents: fronted ? ourCents : cents,
      category,
      payment_method: payment,
      // 私人账没有"分给谁",固定记成自己花的
      split: isMine ? 'self' : split,
      spent_on: date,
    }
    // 垫钱的栏位:有用到才送(还没运行 expenses_fronted.sql 时,平常记账不会因此出错)
    if (fronted || editing?.fronted_cents > 0) {
      fields.fronted_cents = fronted ? cents - ourCents : 0
      fields.fronted_repaid_at = fronted && repaid ? (editing?.fronted_repaid_at ?? new Date().toISOString()) : null
    }

    // 记新的一笔:不等网络,先把它放进列表、马上开始飞(和面板收起同时发生)。
    // 数据库在后面慢慢存;存失败了再把这一行拿掉、面板打开,填的内容都还在
    if (!editing) {
      const from = submitRef.current?.getBoundingClientRect()
      // 记下列表里每一行、每个日期标题现在在哪,新的一行插进来以后,它们从这里"滑"到新位置
      const before = {}
      document.querySelectorAll('[data-flip]').forEach((el) => {
        before[el.dataset.flip] = el.getBoundingClientRect().top
      })
      // id 在手机上先给好:没网络时先放进待寄信箱,之后补送也不会变成两笔
      const tempId = crypto.randomUUID()
      const temp = { ...fields, id: tempId, is_private: isMine, paid_by: user.id, created_at: new Date().toISOString(), pending: true }
      if (from) flyRef.current = { id: tempId, from, text: `RM${yuan(fields.amount_cents)}`, before }
      setAllItems((list) => [temp, ...list])
      setOpen(false)

      // paid_by 不用写,数据库会自动填成当前登入的人。没网络:先存在手机上,有网络自动补送
      const { error, queued: isQueued } = await insertOrQueue('expenses', { ...fields, id: tempId, is_private: isMine })
      if (isQueued) setAllItems((list) => list.map((item) => (item.id === tempId ? { ...item, queued: true } : item)))
      if (error) {
        flyRef.current = null
        setAllItems((list) => list.filter((item) => item.id !== tempId))
        setError(error.message)
        setOpen(true)
        return
      }
      saveLastPayment(payment)
      countCategoryUse(category)
      // 固定支出:从"待确认"记的 → 这个月处理好了,顺便记住新的金额(涨价了下个月就对);
      // 打开了"每个月都记" → 新增一笔固定支出,这个月(记的那天的月份)算已经记了
      const fixedFields = {
        title: fields.title,
        amount_cents: cents,
        category,
        payment_method: payment,
        split: fields.split,
        is_private: isMine,
      }
      // 固定支出的更新、待确认的删除:互不相关,一起送出去
      const followUps = []
      if (recurringId) {
        followUps.push(supabase.from('recurring_expenses').update({ ...fixedFields, done_month: monthStr(new Date()) }).eq('id', recurringId))
      } else if (repeat) {
        followUps.push(
          supabase.from('recurring_expenses').insert({ ...fixedFields, day_of_month: parseDate(date).getDate(), done_month: date.slice(0, 7) }),
        )
      }
      resetForm()
      // 这一笔是从"待确认"来的:记好了,待确认那条就删掉
      if (pendingIdRef.current) {
        const pendingId = pendingIdRef.current
        pendingIdRef.current = null
        setPending((list) => list.filter((x) => x.id !== pendingId))
        followUps.push(supabase.from('pending_expenses').delete().eq('id', pendingId))
      }
      await Promise.all(followUps)
      loadItems() // 换成数据库里真的那一笔(正在飞的话会等飞完)
      return
    }

    // 改旧的:update 这一笔
    const { error } = await supabase.from('expenses').update({ ...fields, is_private: isMine }).eq('id', editing.id)
    if (error) {
      setError(error.message)
    } else {
      saveLastPayment(payment)
      setOpen(false)
      resetForm()
      setEditing(null)
      loadItems()
    }
  }

  return (
    <div className="expenses-page">
      {/* 大标题 + 月份:没有分隔线,直接写在页面上(参考 Record 那个 app 的账本页) */}
      <TopNav
        title="记账"
        right={
          <>
            <button
              type="button"
              className={`top-nav-action${searchOpen ? ' is-on' : ''}`}
              aria-label="搜索"
              aria-expanded={searchOpen}
              onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="8" cy="8" r="5.5" />
                <path d="M12 12l4 4" />
              </svg>
            </button>
            <Link to="/analysis" className="top-nav-action" aria-label="分析">
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M3 15V9M9 15V3M15 15v-4" />
              </svg>
            </Link>
          </>
        }
      />
      <div className="expenses-month">
        <span className="expenses-month-label">{month.replace('-', ' 年 ')} 月</span>
        <button className="expenses-month-arrow" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="上个月">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 3L5 8l5 5" />
          </svg>
        </button>
        <button
          className="expenses-month-arrow"
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={isCurrentMonth}
          aria-label="下个月"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 3l5 5-5 5" />
          </svg>
        </button>
      </div>

      {/* 右下角悬浮的"+":单手拿手机,大拇指一点就能记一笔 */}
      <button className="fab" onClick={openAdd} aria-label="记一笔">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      <div className="expenses-tabs" role="tablist">
        {[
          { value: 'shared', label: '我们的' },
          { value: 'mine', label: '我的' },
          ...(partner ? [{ value: 'theirs', label: `${partnerName ?? 'ta'}的` }] : []),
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

      {/* 搜索 / 筛选:打字、点选分类、付款方式、谁付的 */}
      {searchOpen && (
        <section className="expenses-search">
          <input
            className="expenses-input expenses-search-input"
            type="search"
            placeholder="搜名字,例如:火锅"
            aria-label="搜索账单"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="expenses-filters">
            {isShared &&
              [
                { value: 'me', label: '我付的' },
                { value: 'them', label: `${other}付的` },
              ].map((f) => (
                <button key={f.value} type="button" className={`expenses-filter${fPayer === f.value ? ' is-on' : ''}`} onClick={() => setFPayer(fPayer === f.value ? null : f.value)}>
                  {f.label}
                </button>
              ))}
            {usedPays.map((p) => (
              <button key={p.value} type="button" className={`expenses-filter${fPay === p.value ? ' is-on' : ''}`} onClick={() => setFPay(fPay === p.value ? null : p.value)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="expenses-filters">
            {usedCats.map((c) => (
              <button key={c.value} type="button" className={`expenses-filter${fCat === c.value ? ' is-on' : ''}`} onClick={() => setFCat(fCat === c.value ? null : c.value)}>
                <CategoryIcon value={c.value} size={14} />
                {c.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 有在筛:上面换成"找到几笔、一共多少"(所有月份) */}
      {filtering && (
        <section className="expenses-summary">
          <p className="expenses-summary-label">所有月份 · 找到 {found.length} 笔</p>
          <p className="expenses-summary-total">
            <span className="expenses-summary-currency">RM</span>
            {money(foundTotal)}
          </p>
        </section>
      )}

      {/* 本月一共花了多少:大圆体数字;下面是谁付了多少、分类色条、谁欠谁(DESIGN.md 记账页) */}
      {!filtering && (
      <section className="expenses-summary">
        <p className="expenses-summary-label">{isCurrentMonth ? '本月' : '这个月'}一共花了</p>
        {/* 还在加载:总额先用灰块占位(里面一个空格,高度和真数字一样),不然会先闪一下 RM0.00 */}
        {loaded ? (
          <p className="expenses-summary-total">
            <span className="expenses-summary-currency">RM</span>
            {money(monthTotal)}
          </p>
        ) : (
          <p className="expenses-summary-total skeleton expenses-total-skeleton" aria-hidden="true">&nbsp;</p>
        )}

        {loaded && isShared && monthTotal > 0 && (
          <p className="expenses-summary-split">
            <span>我 RM{yuan(paidByMe)}</span>
            <span className="expenses-summary-split-bar" aria-hidden="true" />
            <span>
              {other} RM{yuan(paidByOther)}
            </span>
          </p>
        )}

        {/* 分类色条:点一下去分析页看详细 */}
        {loaded && monthTotal > 0 && (
          <Link to="/analysis" className="expenses-catbar" aria-label={catBar.map((c) => `${c.label} ${Math.round(c.pct)}%`).join('、')}>
            {catBar.map((c) => (
              <span key={c.key} style={{ width: `${c.pct}%`, background: c.color }} />
            ))}
          </Link>
        )}

        {isShared && !loaded && <span className="skeleton expenses-balance-skeleton" aria-hidden="true" />}
        {/* 私人账不和对方算账,所以只有"我们的"才显示谁欠谁 */}
        {isShared && loaded && (
          <div className="expenses-summary-row">
            <p className="expenses-summary-balance">{balanceText}</p>
            {balance !== 0 && (
              <button className="expenses-settle" onClick={openSettle}>
                结清
              </button>
            )}
          </div>
        )}

        {/* 一行小字:帮朋友垫的钱还没还完、有固定支出,点开看是哪几笔 */}
        {loaded && !isTheirs && (owedTotal > 0 || recurring?.length > 0) && (
          <div className="expenses-links">
            {owedTotal > 0 && (
              <button className="expenses-owed" onClick={() => setOwedOpen(true)}>
                朋友还欠 RM{yuan(owedTotal)}
                <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 1l6 6-6 6" />
                </svg>
              </button>
            )}
            {recurring?.length > 0 && (
              <button className="expenses-owed" onClick={() => setRecurringOpen(true)}>
                固定支出 {recurring.length}
                <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 1l6 6-6 6" />
                </svg>
              </button>
            )}
          </div>
        )}
      </section>
      )}

      {/* 待确认:快捷指令(Apple Pay / TNG 截图 / 敲手机背面)送进来的,点一下补完再记 */}
      {!filtering && pending.length + dueFixed.length > 0 && (
        <section className="expenses-inbox">
          <h2 className="expenses-inbox-title">待确认 · {pending.length + dueFixed.length}</h2>
          <ul className="expenses-day-card">
            {/* 到期的固定支出排前面 */}
            {dueFixed.map((r) => (
              <li key={r.id} className="expenses-item" data-vanish={`fixed-${r.id}`}>
                <button type="button" className="expenses-inbox-main" onClick={() => openRecurring(r)}>
                  <span className="expenses-item-body">
                    <span className="expenses-item-title">{r.title}</span>
                    <span className="expenses-item-meta">每月 {r.day_of_month} 号{r.is_private ? ' · 只有我' : ''}</span>
                  </span>
                  <span className="expenses-item-amount">RM{yuan(r.amount_cents)}</span>
                </button>
                <button type="button" className="expenses-inbox-dismiss" onClick={() => skipRecurring(r)} aria-label="这个月不记">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </li>
            ))}
            {pending.map((p) => (
              <li key={p.id} className="expenses-item" data-vanish={`pending-${p.id}`}>
                <button type="button" className="expenses-inbox-main" onClick={() => openPending(p)}>
                  <span className="expenses-item-body">
                    <span className="expenses-item-title">{p.merchant ?? (p.source === 'tng' ? 'TNG' : '快捷记账')}</span>
                    <span className="expenses-item-meta">
                      {p.source === 'applepay' ? 'Apple Pay' : p.source === 'tng' ? 'TNG 截图' : '快捷记账'} · {timeLabel(p.created_at)}
                    </span>
                  </span>
                  <span className="expenses-item-amount">{p.amount_cents ? `RM${yuan(p.amount_cents)}` : '金额?'}</span>
                </button>
                <button type="button" className="expenses-inbox-dismiss" onClick={() => dismissPending(p)} aria-label="这笔不记了">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 还在加载:两天的样子,每天一个小标题 + 一张卡片里几行账 */}
      {!loaded ? (
        <div className="expenses-days" aria-hidden="true">
          {[3, 2].map((count) => (
            <section key={count} className="expenses-day">
              <div className="expenses-day-header">
                <span className="skeleton expenses-day-skeleton" />
              </div>
              <SkeletonRows count={count} height={64} lead={40} lines={2} className="expenses-day-card" />
            </section>
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="expenses-empty">
          <Knot width={96} className="expenses-empty-icon" />
          {filtering ? '没有符合的账' : '这个月还没有账单'}
        </p>
      ) : (
        <div className="expenses-days">
          {days.map((group) => (
            <section key={group.day} className="expenses-day" data-vanish={`day-${group.day}`}>
              <div className="expenses-day-header" data-flip={`day-${group.day}`}>
                <span>{dayHeading(group.day)}</span>
                <span>花了 RM{yuan(group.total)}</span>
              </div>
              <ul className="expenses-day-card">
          {group.rows.map((row) => {
            if (row.kind === 'settlement') {
              const pay = row.pay
              const payerIsMe = pay.payer === user.id
              return (
                <li key={pay.id} className="expenses-item is-settled" data-flip={`pay-${pay.id}`} data-vanish={`pay-${pay.id}`}>
                  {/* 自己记的还款,点一下可以删除(还款没有"修改") */}
                  <div
                    className={`expenses-item-text${pay.recorded_by === user.id ? ' is-editable' : ''}`}
                    {...(pay.recorded_by === user.id && {
                      role: 'button',
                      tabIndex: 0,
                      'aria-label': '删除这笔还款',
                      onClick: () => setToDelete({ kind: 'settlement', record: pay, name: payerIsMe ? `我还了${other}` : `${other}还了我` }),
                      onKeyDown: (e) =>
                        e.key === 'Enter' &&
                        setToDelete({ kind: 'settlement', record: pay, name: payerIsMe ? `我还了${other}` : `${other}还了我` }),
                    })}
                  >
                    <span className="expenses-item-icon cat-settle">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--body)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 9h14l-3-3M20 15H6l3 3" />
                      </svg>
                    </span>
                    <div className="expenses-item-body">
                      <p className="expenses-item-title">还款</p>
                      <p className="expenses-item-meta">
                        {payerIsMe ? `我还了${other}` : `${other}还了我`} · {timeLabel(row.created)}
                      </p>
                    </div>
                  </div>
                  <span className="expenses-item-amount">RM{yuan(pay.amount_cents)}</span>
                  <Avatar url={getProfile(pay.payer)?.avatar_url} name={getProfile(pay.payer)?.name} size={32} />
                </li>
              )
            }
            const item = row.item
            const payer = getProfile(item.paid_by)
            // 刚记的那一笔还在存(还没有数据库给的 id):先不能点,存好就可以了
            const editable = item.paid_by === user.id && !isTemp(item)
            return (
              <li key={item.id} className="expenses-item" data-expense-id={item.id} data-flip={`item-${item.id}`} data-vanish={`item-${item.id}`}>
                {/* 自己记的,点一下可以修改 */}
                <div
                  className={`expenses-item-text${editable ? ' is-editable' : ''}`}
                  {...(editable && {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `修改${item.title}`,
                    onClick: () => openEdit(item),
                    onKeyDown: (e) => e.key === 'Enter' && openEdit(item),
                  })}
                >
                  {/* 分类图标单独占一列,名字和日期在它右边上下对齐 */}
                  <span className={`expenses-item-icon cat-${item.category}`}>
                    <CategoryIcon value={item.category} />
                  </span>
                  <div className="expenses-item-body">
                    <p className="expenses-item-title">{item.title}</p>
                    <p className="expenses-item-meta">
                      {item.queued && <span className="expenses-queued">等待送出 · </span>}
                      {getPayment(item.payment_method) && `${getPayment(item.payment_method).label} · `}
                      {/* 帮对方出的:对方要还全部,列表上写出来 */}
                      {item.split === 'other' && !item.is_private && (item.paid_by === user.id ? `帮${other}出 · ` : `${other}帮我出 · `)}
                      {item.fronted_cents > 0 && `垫 RM${yuan(item.fronted_cents)}${item.fronted_repaid_at ? ' 已还' : ''} · `}
                      {timeLabel(item.created_at)}
                    </p>
                  </div>
                </div>
                <span className="expenses-item-amount">RM{yuan(item.amount_cents)}</span>

                {/* 最右边是付钱的人的头像。要删除:点进去修改,在里面删 */}
                <Avatar url={payer?.avatar_url} name={payer?.name} size={32} />
              </li>
            )
          })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {toDelete &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setToDelete(null)}>
            <div
              className="sheet"
              role="alertdialog"
              aria-modal="true"
              aria-label="确认删除"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-header">
                <h2 className="sheet-title">要删掉这笔吗?</h2>
                <button className="sheet-close" onClick={() => setToDelete(null)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              <div className="expenses-form">
                <p className="expenses-delete-name">
                  {toDelete.name} · RM{yuan(toDelete.record.amount_cents)}
                </p>
                <p className="expenses-delete-warn">删掉以后找不回来,欠款和统计也会跟着重新算。</p>
                <button className="expenses-danger" onClick={confirmDelete}>
                  确认删除
                </button>
                <button className="expenses-cancel" onClick={() => setToDelete(null)}>
                  先不删
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {owedOpen &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setOwedOpen(false)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="朋友还欠" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">朋友还欠 RM{yuan(owedTotal)}</h2>
                <button className="sheet-close" onClick={() => setOwedOpen(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>
              <ul className="expenses-owed-list">
                {owedItems.map((item) => (
                  <li key={item.id} className="expenses-owed-row" data-vanish={`owed-${item.id}`}>
                    <span className="expenses-item-body">
                      <span className="expenses-item-title">{item.title}</span>
                      <span className="expenses-item-meta">
                        {dateChipLabel(item.spent_on)} · 付了 RM{yuan(item.amount_cents + item.fronted_cents)}
                      </span>
                    </span>
                    <span className="expenses-item-amount">RM{yuan(item.fronted_cents)}</span>
                    <button className="expenses-owed-done" onClick={() => markRepaid(item)}>
                      已还
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>,
          document.body,
        )}

      {recurringOpen && (
        <Sheet title="固定支出" onClose={() => setRecurringOpen(false)}>
          <ul className="expenses-owed-list">
            {(recurring ?? []).map((r) => (
              <li key={r.id} className="expenses-owed-row" data-vanish={`fixed-list-${r.id}`}>
                <span className={`expenses-item-icon cat-${r.category}`}>
                  <CategoryIcon value={r.category} />
                </span>
                <span className="expenses-item-body">
                  <span className="expenses-item-title">{r.title}</span>
                  <span className="expenses-item-meta">
                    每月 {r.day_of_month} 号{r.is_private ? ' · 只有我' : ''}
                  </span>
                </span>
                <span className="expenses-item-amount">RM{yuan(r.amount_cents)}</span>
                <button className="expenses-inbox-dismiss" onClick={() => deleteRecurring(r)} aria-label={`不再固定记${r.title}`}>
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {settleOpen &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setSettleOpen(false)}>
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-label="结清"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-header">
                <h2 className="sheet-title">结清</h2>
                <button className="sheet-close" onClick={() => setSettleOpen(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              <form className="expenses-form" onSubmit={addSettlement}>
                <p className="expenses-settle-text">
                  {balance > 0 ? `${other}还我多少?` : `我还${other}多少?`}
                  <span className="expenses-settle-hint">一共欠 RM{yuan(Math.abs(balance))}</span>
                </p>
                <input
                  className="expenses-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="金额(RM)"
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(e.target.value)}
                />
                <button className="expenses-add" type="submit" disabled={!canSettle}>
                  记下这笔还款
                </button>
              </form>
            </div>
          </div>,
          document.body,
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
                <h2 className="sheet-title">{editing ? '改一笔' : '记一笔'}</h2>
                <button className="sheet-close" onClick={() => setOpen(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

      <form className="expenses-form" onSubmit={addExpense}>
            {/* 记到哪一本:我们的(一起算谁欠谁)还是我的(只有我看得到)。
                直接切换页面的分页,记好后纸片就飞进那一本(从"待确认"点进来时最常用到)。
                改一笔时也能换:存好以后它就搬到那一本 */}
            {(
              <div className="expenses-segmented" role="radiogroup" aria-label="记到哪一本">
                {[
                  { value: 'shared', label: '我们的' },
                  { value: 'mine', label: '只有我' },
                ].map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={tab === t.value}
                    className={`expenses-segment${tab === t.value ? ' is-on' : ''}`}
                    onClick={() => {
                      // 私人账本来固定是"自己花的",搬到我们的账本时先改回平分
                      if (editing?.is_private && t.value === 'shared' && split === 'self') setSplit('half')
                      setTab(t.value)
                      // 我们占的份数变了(我们 = 2 份,只有我 = 1 份):平分的金额跟着重新算
                      const share = shareFor(t.value)
                      if (fronted && people) splitAmong(Math.max(share + 1, people), cents, share)
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            {/* 金额最大、放最上面:每次记账最先、也一定要填的就是它。右边可以拍收据让 AI 填 */}
            <div className="expenses-amount-row">
              <input
                className={`expenses-input is-amount${scanning ? ' is-scanning' : ''}`}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder={scanning ? '读收据中…' : 'RM 0.00'}
                aria-label="金额"
                value={amount}
                disabled={scanning}
                onChange={(e) => changeAmount(e.target.value)}
              />
              {!editing && (
                <button
                  type="button"
                  className="expenses-scan"
                  aria-label="拍收据"
                  disabled={scanning}
                  onClick={() => receiptInputRef.current?.click()}
                >
                  {scanning ? <span className="expenses-scan-spinner" aria-hidden="true" /> : <Icon name="camera" size={24} />}
                </button>
              )}
              <input ref={receiptInputRef} type="file" accept="image/*" hidden onChange={scanReceipt} />
            </div>

            {/* 帮朋友垫钱:金额是总共付的,下面填我们自己的部分 */}
            <div className="expenses-front">
              <div className="expenses-front-row">
                <span>帮别人垫了</span>
                <button
                  type="button"
                  className={`switch${fronted ? ' is-on' : ''}`}
                  role="switch"
                  aria-checked={fronted}
                  aria-label="帮别人垫了"
                  onClick={toggleFronted}
                />
              </div>
              {fronted && (
                <>
                  <div className="expenses-front-row">
                    <span>几个人平分</span>
                    <div className="expenses-stepper">
                      <button
                        type="button"
                        aria-label="少一个人"
                        disabled={people !== null && people <= minPeople}
                        onClick={() => splitAmong(people === null ? minPeople : Math.max(minPeople, people - 1))}
                      >
                        −
                      </button>
                      <span className={`expenses-stepper-num${people === null ? ' is-custom' : ''}`}>{people ?? '自定'}</span>
                      <button
                        type="button"
                        aria-label="多一个人"
                        disabled={people !== null && people >= 30}
                        onClick={() => splitAmong(people === null ? minPeople : people + 1)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                  {/* 拍了收据:直接勾出我们点的 */}
                  {receipt?.items.length > 1 && (
                    <ul className="expenses-receipt-items" aria-label="勾出我们的">
                      {receipt.items.map((item, i) => (
                        <li key={i}>
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={ours.includes(i)}
                            className={`expenses-receipt-item${ours.includes(i) ? ' is-on' : ''}`}
                            onClick={() => toggleOurs(i)}
                          >
                            <span className="expenses-receipt-check" aria-hidden="true" />
                            <span className="expenses-receipt-name">{item.name}</span>
                            <span className="expenses-receipt-price">{item.price.toFixed(2)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <label className="expenses-front-row">
                    <span>{isMine ? '我的部分' : '我们的部分'}</span>
                    <input
                      className="expenses-input expenses-front-input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      placeholder="RM 0.00"
                      value={ourPart}
                      onChange={(e) => {
                        setOurPart(e.target.value)
                        setPeople(null) // 自己填的,就不是平分了
                      }}
                    />
                  </label>
                  {cents > 0 && ourPart !== '' && (
                    <p className={`expenses-front-owed${frontedOk ? '' : ' is-bad'}`}>
                      {frontedOk ? `朋友要还 RM${yuan(cents - ourCents)}` : '要比总共付的少'}
                    </p>
                  )}
                  {editing && (
                    <div className="expenses-segmented" role="radiogroup" aria-label="朋友还了没">
                      {[
                        { value: false, label: '还没还' },
                        { value: true, label: '已还' },
                      ].map((r) => (
                        <button
                          key={r.label}
                          type="button"
                          role="radio"
                          aria-checked={repaid === r.value}
                          className={`expenses-segment${repaid === r.value ? ' is-on' : ''}`}
                          onClick={() => setRepaid(r.value)}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 名字 + 日期小标签同一行。日期大多是"今天",所以只显示一个小标签,点了才打开日期选择 */}
            <div className="expenses-title-row">
              <input
                className="expenses-input"
                placeholder="花在哪了?比如:火锅"
                value={title}
                maxLength={50}
                onChange={(e) => changeTitle(e.target.value)}
              />
              <label className="expenses-date-chip">
                {dateChipLabel(date)}
                {/* 真正的日期框盖在标签上面、看不见,但手指点到的是它,所以会直接弹出日期选择 */}
                <input type="date" aria-label="日期" value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
            </div>

            {/* 平时只摆最常用的 5 个 + "更多",格子不会越来越多;点"更多"才展开全部 */}
            <div className="expenses-categories" role="radiogroup" aria-label="分类">
              {(allCategories ? CATEGORIES : topCategories(5, category)).map((c) => (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={category === c.value}
                  className={`expenses-split expenses-category${category === c.value ? ' is-on' : ''}`}
                  onClick={() => pickCategory(c.value)}
                >
                  <CategoryIcon value={c.value} size={16} />
                  {c.label}
                </button>
              ))}
              <button
                type="button"
                className="expenses-split expenses-category expenses-category-more"
                aria-expanded={allCategories}
                onClick={() => setAllCategories(!allCategories)}
              >
                {allCategories ? '收起' : '更多'}
              </button>
            </div>

            {/* 私人账不用选怎么分 */}
            {!isMine && (
            <div className="expenses-segmented" role="radiogroup" aria-label="怎么分">
              {splitOptions(other).map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  aria-checked={split === s.value}
                  className={`expenses-segment${split === s.value ? ' is-on' : ''}`}
                  onClick={() => setSplit(s.value)}
                >
                  {s.label}
                </button>
              ))}
            </div>
            )}

            {/* 用什么付的:和"怎么分"一样的分段条 */}
            <div className="expenses-segmented" role="radiogroup" aria-label="付款方式">
              {PAYMENTS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  role="radio"
                  aria-checked={payment === p.value}
                  className={`expenses-segment${payment === p.value ? ' is-on' : ''}`}
                  onClick={() => setPayment(p.value)}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* 每个月都记:只有新的一笔、而且已经运行了 recurring_expenses.sql 才出现 */}
            {!editing && !recurringId && recurring && (
              <div className="expenses-front">
                <div className="expenses-front-row">
                  <span>每月 {parseDate(date).getDate()} 号都记</span>
                  <button
                    type="button"
                    className={`switch${repeat ? ' is-on' : ''}`}
                    role="switch"
                    aria-checked={repeat}
                    aria-label="每个月都记"
                    onClick={() => setRepeat(!repeat)}
                  />
                </div>
              </div>
            )}

            {error && <p className="expenses-error">{error}</p>}
    
            <button ref={submitRef} className="expenses-add" type="submit" disabled={!canSave}>
              {editing ? '保存修改' : '记下来'}
            </button>

            {/* 删除只放在"改一笔"里面,不会在列表里误点到 */}
            {editing && (
              <button
                className="expenses-delete-link"
                type="button"
                onClick={() => {
                  setOpen(false)
                  setToDelete({ kind: 'expense', record: editing, name: editing.title })
                }}
              >
                删除这笔账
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

export default Expenses
