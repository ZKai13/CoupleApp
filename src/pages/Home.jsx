import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { daysTogether, daysUntilNext, formatDate } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Home.css'

function Home() {
  const { profile, partner, displayName, partnerName } = useProfile()
  const [items, setItems] = useState(null) // null = 还在加载

  // 拿下所有纪念日:其中 is_main 的是"在一起那天",其余的找出最近的一个
  useEffect(() => {
    supabase
      .from('anniversaries')
      .select('title, date, is_main')
      .then(({ data }) => setItems(data ?? []))
  }, [])

  const main = items?.find((item) => item.is_main)

  // 把其他纪念日按"还有几天"排好,第一个就是最近的
  const next = items
    ?.filter((item) => !item.is_main)
    .map((item) => ({ ...item, left: daysUntilNext(item.date) }))
    .sort((a, b) => a.left - b.left)[0]

  return (
    <div className="home-page">
      <TopNav showProfile left={<span className="home-nav-title">首页</span>} />

      {/* 情侣卡:头像、名字、在一起多少天 */}
      <section className="home-card">
        <div className="home-couple">
          <span className="home-couple-avatars">
            <Avatar url={profile.avatar_url} name={displayName} size={48} />
            {partner && <Avatar url={partner.avatar_url} name={partnerName} size={48} />}
          </span>
          <div>
            <p className="home-couple-names">
              {partner ? `${displayName} & ${partnerName}` : displayName}
            </p>
            <p className="home-muted">{main ? `从 ${formatDate(main.date)}开始` : ' '}</p>
          </div>
        </div>

        <p className="home-muted">在一起</p>
        <p className="home-days">
          <span className="home-days-number">{main ? daysTogether(main.date) : '–'}</span> 天
        </p>
      </section>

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
    </div>
  )
}

export default Home
