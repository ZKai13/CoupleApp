import { useState } from 'react'
import { supabase } from '../lib/supabase'
import './Login.css'

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    // 把英文错误翻成人话;其他错误照原样显示,方便排查
    if (error) {
      setError(
        error.message === 'Invalid login credentials'
          ? '邮箱或密码不对,再试一次吧'
          : `登录失败:${error.message}`,
      )
    }
    setLoading(false)
  }

  return (
    <main className="login-page">
      <div className="login-card">
        <div className="login-logo">♥</div>
        <h1 className="login-title">我们的小窝</h1>
        <p className="login-subtitle">只属于我们两个人</p>

        <form className="login-form" onSubmit={handleSubmit}>
          <input
            className="login-input"
            type="email"
            placeholder="邮箱"
            aria-label="邮箱"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            className="login-input"
            type="password"
            placeholder="密码"
            aria-label="密码"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button className="login-button" type="submit" disabled={loading}>
            {loading ? '登录中...' : '登录'}
          </button>
        </form>

        {error && <p className="login-error" role="alert">{error}</p>}
      </div>
    </main>
  )
}

export default Login
