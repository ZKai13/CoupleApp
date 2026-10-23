import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { daysTogether } from '../lib/dates'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Home.css'

// 还没做的功能(对应 TODOLIST.md)。做好一个,就把它挪出这里,变成上面可以点的卡片
const COMING_SOON = [
  { icon: '📅', title: '日历' },
  { icon: '🌟', title: '心愿清单' },
  { icon: '🎲', title: '今天吃什么' },
  { icon: '😊', title: '今日心情' },
  { icon: '💰', title: '记账' },
  { icon: '📷', title: '相册' },
]

function Home() {
  const { user, profile, partner, displayName, partnerName } = useProfile()
  const [todoCount, setTodoCount] = useState(null)
  const [latestNote, setLatestNote] = useState(undefined) // undefined = 还在加载,null = 还没有纸条
  const [startDate, setStartDate] = useState(null)
  const [feedbackCount, setFeedbackCount] = useState(null)
  const [unread, setUnread] = useState(0) // 对方写的、我还没看的小纸条有几张

  // 只数一下"还没买"有几样,不用把整张清单拿下来
  useEffect(() => {
    supabase
      .from('shopping_items')
      .select('*', { count: 'exact', head: true })
      .eq('is_bought', false)
      .then(({ count }) => setTodoCount(count))
  }, [])

  // 在一起那天,用来在卡片上显示"在一起第 N 天"
  useEffect(() => {
    supabase
      .from('anniversaries')
      .select('date')
      .eq('is_main', true)
      .maybeSingle()
      .then(({ data }) => setStartDate(data?.date ?? null))
  }, [])

  // 最新的一张小纸条(当作卡片预览)和未读数量。对方发了新的,这里马上更新
  useEffect(() => {
    function loadNotesInfo() {
      supabase
        .from('notes')
        .select('content, added_by')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data }) => setLatestNote(data))

      supabase.rpc('unread_notes_count').then(({ data }) => setUnread(data ?? 0))
    }

    loadNotesInfo()

    const channel = supabase
      .channel('home_notes_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notes' }, loadNotesInfo)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  const notesHint =
    latestNote === undefined
      ? ' '
      : latestNote === null
        ? '写第一张吧'
        : `${latestNote.added_by === user.id ? '我' : partnerName || '对方'}:${latestNote.content}`

  // 意见单里还有几条没处理
  useEffect(() => {
    supabase
      .from('feedback')
      .select('*', { count: 'exact', head: true })
      .eq('is_done', false)
      .then(({ count }) => setFeedbackCount(count))
  }, [])

  const feedbackHint =
    feedbackCount === null ? ' ' : feedbackCount === 0 ? '没有待处理的' : `${feedbackCount} 条待处理`

  const togetherHint = startDate ? `在一起第 ${daysTogether(startDate)} 天` : ' '

  const shoppingHint =
    todoCount === null ? ' ' : todoCount === 0 ? '没有要买的啦' : `还有 ${todoCount} 样没买`

  return (
    <div className="home-page">
      <TopNav
        left={
          <span className="top-nav-brand">
            <span className="top-nav-heart">♥</span> 我们的小窝
          </span>
        }
      />

      <header className="home-header">
        {/* 我和对方:两个头像并排,下面写名字 */}
        <div className="home-couple">
          <span className="home-couple-avatars">
            <Avatar url={profile.avatar_url} name={displayName} size={48} />
            {partner && <Avatar url={partner.avatar_url} name={partnerName} size={48} />}
          </span>
          <span className="home-couple-names">
            {partner ? `${displayName} & ${partnerName}` : displayName}
          </span>
        </div>
        <h1 className="home-title">今天想做什么?</h1>
        <p className="home-subtitle">选一个,我们一起开始吧</p>
      </header>

      <div className="home-grid">
        <Link to="/shopping" className="home-card">
          <span className="home-card-icon">🛒</span>
          <span className="home-card-title">购物清单</span>
          <span className="home-card-hint">{shoppingHint}</span>
        </Link>

        <Link to="/anniversary" className="home-card">
          <span className="home-card-icon">💝</span>
          <span className="home-card-title">纪念日</span>
          <span className="home-card-hint">{togetherHint}</span>
        </Link>

        <Link to="/notes" className="home-card">
          <span className="home-card-icon">💌</span>
          {unread > 0 && (
            <span className="home-card-dot" aria-label={`${unread} 张未读`}>
              {unread > 99 ? '99+' : unread}
            </span>
          )}
          <span className="home-card-title">小纸条</span>
          <span className="home-card-hint">{notesHint}</span>
        </Link>

        <Link to="/feedback" className="home-card">
          <span className="home-card-icon">📮</span>
          <span className="home-card-title">意见单</span>
          <span className="home-card-hint">{feedbackHint}</span>
        </Link>

        {COMING_SOON.map((feature) => (
          <div key={feature.title} className="home-card is-soon" aria-disabled="true">
            <span className="home-card-icon">{feature.icon}</span>
            <span className="home-card-title">{feature.title}</span>
            <span className="home-card-badge">即将推出</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default Home
