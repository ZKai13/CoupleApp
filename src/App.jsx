import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { ProfileProvider } from './lib/ProfileContext'
import Home from './pages/Home'
import TabBar from './components/TabBar'
import OfflineBanner from './components/OfflineBanner'
import UpdatePrompt from './components/UpdatePrompt'
import { ensureSubscribed } from './lib/push'

// 首页一打开就要用,和 app 一起下载;其他页面拆成小文件,用到才下载,打开 app 时要下载的东西就少了
const pages = {
  Login: () => import('./pages/Login'),
  Shopping: () => import('./pages/Shopping'),
  Anniversary: () => import('./pages/Anniversary'),
  Notes: () => import('./pages/Notes'),
  NoteKeeps: () => import('./pages/NoteKeeps'),
  NoteSearch: () => import('./pages/NoteSearch'),
  Feedback: () => import('./pages/Feedback'),
  Expenses: () => import('./pages/Expenses'),
  Analysis: () => import('./pages/Analysis'),
  Wishlist: () => import('./pages/Wishlist'),
  Wishes: () => import('./pages/Wishes'),
  Food: () => import('./pages/Food'),
  Savings: () => import('./pages/Savings'),
  DailyPhotos: () => import('./pages/DailyPhotos'),
  Quiz: () => import('./pages/Quiz'),
  Recap: () => import('./pages/Recap'),
  Letters: () => import('./pages/Letters'),
  Calendar: () => import('./pages/Calendar'),
  Schedule: () => import('./pages/Schedule'),
  Memories: () => import('./pages/Memories'),
  Question: () => import('./pages/Question'),
  Moods: () => import('./pages/Moods'),
  Dates: () => import('./pages/Dates'),
  Fitness: () => import('./pages/Fitness'),
  Period: () => import('./pages/Period'),
  Moon: () => import('./pages/Moon'),
  Places: () => import('./pages/Places'),
}
const Login = lazy(pages.Login)
const Shopping = lazy(pages.Shopping)
const Anniversary = lazy(pages.Anniversary)
const Notes = lazy(pages.Notes)
const NoteKeeps = lazy(pages.NoteKeeps)
const NoteSearch = lazy(pages.NoteSearch)
const Feedback = lazy(pages.Feedback)
const Expenses = lazy(pages.Expenses)
const Analysis = lazy(pages.Analysis)
const Wishlist = lazy(pages.Wishlist)
const Wishes = lazy(pages.Wishes)
const Food = lazy(pages.Food)
const Savings = lazy(pages.Savings)
const DailyPhotos = lazy(pages.DailyPhotos)
const Quiz = lazy(pages.Quiz)
const Recap = lazy(pages.Recap)
const Letters = lazy(pages.Letters)
const Calendar = lazy(pages.Calendar)
const Schedule = lazy(pages.Schedule)
const Memories = lazy(pages.Memories)
const Question = lazy(pages.Question)
const Moods = lazy(pages.Moods)
const Dates = lazy(pages.Dates)
const Fitness = lazy(pages.Fitness)
const Period = lazy(pages.Period)
const Moon = lazy(pages.Moon)
const Places = lazy(pages.Places)

// 首页显示好以后,趁手机闲着把其他页面先下载好,之后点进去就不用等
function prefetchPages() {
  const run = () => Object.values(pages).forEach((load) => load().catch(() => {}))
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3000 })
  else setTimeout(run, 1500)
}

// 手机上存着的登入资料(Supabase 存在 localStorage 的 sb-xxx-auth-token)。
// 打开 app 时先用它把首页画出来,不用等网络:登入凭证一小时就过期,
// 以前每次隔一阵子再打开,都要先上网换新的凭证(屏幕只有一颗心)才看得到首页
function storedSession() {
  try {
    const key = Object.keys(localStorage).find((k) => k.startsWith('sb-') && k.endsWith('-auth-token'))
    const saved = key && JSON.parse(localStorage.getItem(key))
    return saved?.user ? saved : null
  } catch {
    return null
  }
}

// 换页时回到最上面(不然在小纸条滑到最下面,回首页会停在中间)。
// 用 useLayoutEffect:在画出新的一页之前就先回到顶端,不会看到跳一下。小纸条自己会再滚到最新那张
function ScrollToTop() {
  const { pathname } = useLocation()
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
    window.dispatchEvent(new Event('tabbar-reset')) // 程序自己滚的:Tab 栏不要当成"往上滑"
  }, [pathname])
  return null
}

function App() {
  const [session, setSession] = useState(storedSession)
  const [loading, setLoading] = useState(() => !storedSession())

  useEffect(() => {
    // 再跟 Supabase 确认一次(凭证过期的话它会在背景换新的;要拿资料的地方会自己等它换好)。
    // 没网络换不到:先继续用手机上存的,不要把人踢回登入页
    supabase.auth.getSession().then(({ data, error }) => {
      if (data.session || !error) setSession(data.session)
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
    if (session) {
      ensureSubscribed()
      prefetchPages()
    }
  }, [session])

  if (loading) return <div className="app-loading" aria-label="加载中">♥</div>

  // 没登入:只能看到登入页
  if (!session) {
    return (
      <Suspense fallback={<div className="app-loading" aria-label="加载中">♥</div>}>
        <Login />
      </Suspense>
    )
  }

  // 登入后:根据网址显示对应的页面
  return (
    <ProfileProvider user={session.user}>
      {/* 没网络 / 还有东西等着送出:最上面一个小提示 */}
      <OfflineBanner />
      {/* 发布了新版本:Tab 栏上面一条"有新版本了 · 刷新" */}
      <UpdatePrompt />
      <BrowserRouter>
        <ScrollToTop />
        {/* 页面还在下载(通常已经提前下载好了):这一下先空着,底部 Tab 栏照常显示 */}
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/shopping" element={<Shopping />} />
            <Route path="/anniversary" element={<Anniversary />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/notes/kept" element={<NoteKeeps />} />
            <Route path="/notes/search" element={<NoteSearch />} />
            <Route path="/feedback" element={<Feedback />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/analysis" element={<Analysis />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/wishes" element={<Wishes />} />
            <Route path="/food" element={<Food />} />
            <Route path="/savings" element={<Savings />} />
            <Route path="/daily" element={<DailyPhotos />} />
            <Route path="/quiz" element={<Quiz />} />
            <Route path="/recap" element={<Recap />} />
            <Route path="/letters" element={<Letters />} />
            <Route path="/calendar" element={<Calendar />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/memories" element={<Memories />} />
            <Route path="/question" element={<Question />} />
            <Route path="/moods" element={<Moods />} />
            <Route path="/dates" element={<Dates />} />
            <Route path="/fitness" element={<Fitness />} />
            <Route path="/period" element={<Period />} />
            <Route path="/moon" element={<Moon />} />
            <Route path="/map" element={<Places />} />
            {/* "更多"现在是底部面板(TabBar 里),以前的网址回首页 */}
            <Route path="/more" element={<Navigate to="/" replace />} />
            {/* 乱输的网址,一律回到首页 */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        {/* 放在 Routes 外面,每一页都会显示 */}
        <TabBar />
      </BrowserRouter>
    </ProfileProvider>
  )
}

export default App
