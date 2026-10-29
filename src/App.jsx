import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { ProfileProvider } from './lib/ProfileContext'
import Login from './pages/Login'
import Home from './pages/Home'
import Shopping from './pages/Shopping'
import Anniversary from './pages/Anniversary'
import Notes from './pages/Notes'
import Feedback from './pages/Feedback'
import More from './pages/More'
import Expenses from './pages/Expenses'
import Analysis from './pages/Analysis'
import Wishlist from './pages/Wishlist'
import Memories from './pages/Memories'
import Question from './pages/Question'
import Moods from './pages/Moods'
import Dates from './pages/Dates'
import Fitness from './pages/Fitness'
import TabBar from './components/TabBar'
import { ensureSubscribed } from './lib/push'

function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // 打开 app 时,看看之前有没有登录过
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    // 登录或退出时,自动更新
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  // 启动时还没确认登录状态:屏幕中间一颗小心
  // 登录了就检查一下通知的收件地址还在不在(要登录了才能存进数据库)
  useEffect(() => {
    if (session) ensureSubscribed()
  }, [session])

  if (loading) return <div className="app-loading" aria-label="加载中">♥</div>

  // 没登入:只能看到登入页
  if (!session) return <Login />

  // 登入后:根据网址显示对应的页面
  return (
    <ProfileProvider user={session.user}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shopping" element={<Shopping />} />
          <Route path="/anniversary" element={<Anniversary />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/feedback" element={<Feedback />} />
          <Route path="/expenses" element={<Expenses />} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/wishlist" element={<Wishlist />} />
          <Route path="/memories" element={<Memories />} />
          <Route path="/question" element={<Question />} />
          <Route path="/moods" element={<Moods />} />
          <Route path="/dates" element={<Dates />} />
          <Route path="/fitness" element={<Fitness />} />
          <Route path="/more" element={<More />} />
          {/* 乱输的网址,一律回到首页 */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        {/* 放在 Routes 外面,每一页都会显示 */}
        <TabBar />
      </BrowserRouter>
    </ProfileProvider>
  )
}

export default App
