import { useCallback, useEffect, useState } from 'react'
import { configured } from './lib/supabase'
import { loadTodayMeals } from './lib/meals'
import Estimator from './components/Estimator'
import Today from './components/Today'
import Setup from './components/Setup'

// 目标存在这台手机的浏览器里(没有登录,就不放数据库了)
const TARGETS_KEY = 'food-calories:targets'

function loadSaved() {
  try {
    return JSON.parse(localStorage.getItem(TARGETS_KEY))
  } catch {
    return null
  }
}

export default function App() {
  const [saved, setSaved] = useState(loadSaved) // { profile, targets } 或 null
  const [editingTargets, setEditingTargets] = useState(false)
  const [meals, setMeals] = useState([])
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setMeals(await loadTodayMeals())
      setError('')
    } catch (err) {
      setError(`拿不到今天的记录:${err.message}`)
    }
  }, [])

  useEffect(() => {
    if (!configured) return
    refresh()
    // 从后台切回来(可能已经过了午夜、或在别的设备记了):重新拿一次
    const onVisible = () => document.visibilityState === 'visible' && refresh()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refresh])

  function saveTargets(profile, targets) {
    const value = { profile, targets }
    try {
      localStorage.setItem(TARGETS_KEY, JSON.stringify(value))
    } catch {
      // 存不了(私密浏览)也没关系,这次照样用
    }
    setSaved(value)
    setEditingTargets(false)
  }

  if (!configured) {
    return (
      <main className="page">
        <section className="card">
          <h2>还没设定 Supabase</h2>
          <p className="muted">在 food-calories/.env 填 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY(上线后在 Vercel 的 Environment Variables 填),再重新打开。</p>
        </section>
      </main>
    )
  }

  // 第一次打开、或按了"改目标":先设定目标
  if (!saved || editingTargets) {
    return (
      <main className="page">
        <Setup profile={saved?.profile} onSave={saveTargets} onCancel={saved ? () => setEditingTargets(false) : null} />
      </main>
    )
  }

  return (
    <main className="page">
      <header className="header">
        <h1>吃了什么</h1>
        <button className="link" onClick={() => setEditingTargets(true)}>
          改目标
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      <Estimator onSaved={refresh} />
      <Today meals={meals} targets={saved.targets} onChanged={refresh} />
    </main>
  )
}
