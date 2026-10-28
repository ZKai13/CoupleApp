import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { daysTogether, daysUntilNext, formatDate } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import StatusCard from '../components/StatusCard'
import './Home.css'

// 分(整数)变成 "12.50" 这样给人看的元
function yuan(cents) {
  return (cents / 100).toFixed(2)
}

function Home() {
  const { profile, partner, displayName, partnerName } = useProfile()
  const [items, setItems] = useState(null) // null = 还在加载
  const [spentTab, setSpentTab] = useState('shared') // 卡片上现在看哪一边:shared = 我们的,mine = 我的
  const [spent, setSpent] = useState(null) // 这个月的账:{ shared: 我们的总额, mine: 我自己的总额 },单位是分

  // 拿下所有纪念日:其中 is_main 的是"在一起那天",其余的找出最近的一个
  useEffect(() => {
    function loadItems() {
      supabase
        .from('anniversaries')
        .select('title, date, is_main')
        .then(({ data }) => setItems(data ?? []))
    }

    loadItems()

    // 实时同步:对方加了或改了纪念日,首页的"下一个纪念日"马上跟着变
    const channel = supabase
      .channel('home_anniversaries')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'anniversaries' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 拿这个月所有的账(私人账数据库只会给自己,所以"我的"不会混进对方的)
  useEffect(() => {
    const now = new Date()
    const first = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`

    function loadSpent() {
      supabase
        .from('expenses')
        .select('amount_cents, is_private')
        .gte('spent_on', first)
        .then(({ data }) => {
          const sum = (list) => list.reduce((total, item) => total + item.amount_cents, 0)
          const rows = data ?? []
          setSpent({
            shared: sum(rows.filter((item) => !item.is_private)),
            mine: sum(rows.filter((item) => item.is_private)),
          })
        })
    }

    loadSpent()

    // 实时同步:记了新账,首页的数字马上跟着变
    const channel = supabase
      .channel('home_expenses')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'expenses' }, loadSpent)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  const main = items?.find((item) => item.is_main)

  // 把其他纪念日按"还有几天"排好,第一个就是最近的
  const next = items
    ?.filter((item) => !item.is_main)
    .map((item) => ({ ...item, left: daysUntilNext(item.date) }))
    .sort((a, b) => a.left - b.left)[0]

  return (
    <div className="home-page">
      <TopNav title="首页" showProfile />

      {/* 情侣卡:头像、名字、在一起多少天 */}
      <section className="home-card">
        <div className="home-couple">
          <span className="home-couple-avatars">
            <Avatar url={profile.avatar_url} name={displayName} size={48} />
            {partner && <Avatar url={partner.avatar_url} name={partnerName} size={48} />}
          </span>
          <p className="home-couple-names">
            {partner ? `${displayName} & ${partnerName}` : displayName}
          </p>
        </div>

        <p className="home-muted">在一起</p>
        <p className="home-days">
          <span className="home-days-number">{main ? daysTogether(main.date) : '–'}</span> 天
        </p>
      </section>

      {/* 今天的状态:我和对方各选了什么 */}
      <StatusCard />

      {/* 下一个纪念日 */}
      <section className="home-card">
        <h2 className="home-card-title">📅 下一个纪念日</h2>
        {next ? (
          <div className="home-next">
            <div>
              <p className="home-next-title">{next.title}</p>
              <p className="home-muted">{formatDate(next.date)}</p>
            </div>
            <p className="home-next-left">
              {next.left === 0 ? '就是今天!' : `还有 ${next.left} 天`}
            </p>
          </div>
        ) : (
          <p className="home-muted">{items === null ? ' ' : '还没有纪念日,去"更多"里添加吧'}</p>
        )}
      </section>

      {/* 本月花了多少:右上角切换"我们的 / 我的",点数字去记账页 */}
      <section className="home-card">
        <div className="home-spent-header">
          <h2 className="home-card-title">💰 本月花了</h2>
          <div className="home-toggle" role="tablist">
            {[
              { value: 'shared', label: '我们的' },
              { value: 'mine', label: '我的' },
            ].map((t) => (
              <button
                key={t.value}
                role="tab"
                aria-selected={spentTab === t.value}
                className={`home-toggle-item${spentTab === t.value ? ' is-on' : ''}`}
                onClick={() => setSpentTab(t.value)}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <Link to="/expenses" className="home-spent-link">
          <p className="home-spent">RM{spent ? yuan(spent[spentTab]) : '–'}</p>
        </Link>
      </section>
    </div>
  )
}

export default Home
