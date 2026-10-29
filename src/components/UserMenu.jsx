import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { isSubscribed, pushSupported, subscribe, unsubscribe } from '../lib/push'
import Avatar from './Avatar'
import './UserMenu.css'

// 右上角的头像按钮。点一下,从底部弹出"我的资料":改头像、改名字、退出登录
function UserMenu() {
  const { user, profile, displayName, saveName, saveAvatar } = useProfile()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const fileInput = useRef(null)
  // 通知:这部手机有没有在收(null = 还在查),以及每种通知要不要收
  const [pushOn, setPushOn] = useState(null)
  const [prefs, setPrefs] = useState(null)
  const [pushBusy, setPushBusy] = useState(false)

  function openMenu() {
    setName(displayName)
    setError('')
    setSaved(false)
    setOpen(true)
    loadNotify()
  }

  // 打开面板时查一下通知的状态。单独查,就算还没运行 push.sql,头像和名字也照常能用
  async function loadNotify() {
    setPushOn(await isSubscribed().catch(() => false))
    const { data } = await supabase
      .from('profiles')
      .select('notify_miss, notify_notes, notify_question, notify_dates, notify_fitness')
      .eq('id', user.id)
      .maybeSingle()
    setPrefs(data)
  }

  async function togglePush() {
    setPushBusy(true)
    setError('')
    try {
      if (pushOn) await unsubscribe()
      else await subscribe()
      setPushOn(!pushOn)
    } catch (err) {
      setError(err.message)
    }
    setPushBusy(false)
  }

  async function togglePref(key) {
    const value = !prefs[key]
    setPrefs({ ...prefs, [key]: value }) // 先在画面上切换,不用等网络
    const { error } = await supabase.from('profiles').update({ [key]: value }).eq('id', user.id)
    if (error) {
      setPrefs({ ...prefs, [key]: !value })
      setError(error.message)
    }
  }

  // 弹出时:按 Esc 可以关,背后的页面不让滚动
  useEffect(() => {
    if (!open) return

    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'

    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [open])

  async function handleSaveName(e) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return

    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await saveName(trimmed)
      setSaved(true)
    } catch (err) {
      setError(`名字没存上:${err.message}`)
    }
    setBusy(false)
  }

  async function handleFile(e) {
    const file = e.target.files[0]
    e.target.value = '' // 清掉,这样下次选同一张图也会触发
    if (!file) return

    setBusy(true)
    setError('')
    try {
      await saveAvatar(file)
    } catch (err) {
      setError(`头像没传上:${err.message}`)
    }
    setBusy(false)
  }

  const nameChanged = name.trim() !== '' && name.trim() !== displayName

  return (
    <>
      <button className="user-menu-button" onClick={openMenu} aria-label="打开我的资料">
        <Avatar url={profile?.avatar_url} name={displayName} size={40} />
      </button>

      {open &&
        // 用 portal 把弹窗放到 body 最外层,不会被顶部栏的样式影响
        createPortal(
          <div className="sheet-scrim" onClick={() => setOpen(false)}>
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-label="我的资料"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-header">
                <h2 className="sheet-title">我的资料</h2>
                <button className="sheet-close" onClick={() => setOpen(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              <div className="sheet-avatar-row">
                <Avatar url={profile?.avatar_url} name={displayName} size={72} />
                <div>
                  <button
                    className="sheet-secondary"
                    onClick={() => fileInput.current.click()}
                    disabled={busy}
                  >
                    {busy ? '处理中...' : '更换头像'}
                  </button>
                  <p className="sheet-hint">{user.email}</p>
                </div>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handleFile}
                />
              </div>

              <form onSubmit={handleSaveName}>
                <label className="sheet-label" htmlFor="profile-name">名字</label>
                <div className="sheet-name-row">
                  <input
                    id="profile-name"
                    className="sheet-input"
                    value={name}
                    maxLength={20}
                    onChange={(e) => {
                      setName(e.target.value)
                      setSaved(false)
                    }}
                  />
                  <button className="sheet-primary" type="submit" disabled={busy || !nameChanged}>
                    保存
                  </button>
                </div>
                {saved && <p className="sheet-ok">已保存 ✓</p>}
              </form>

              {/* 通知:先打开总开关,再选要收哪几种 */}
              <div className="notify">
                {!pushSupported() ? (
                  <p className="sheet-hint">把 app 加到主屏幕,再从主屏幕打开,就可以开通知了(iPhone 要 iOS 16.4 以上)</p>
                ) : (
                  <>
                    <div className="notify-row">
                      <span>通知</span>
                      <button
                        className={`switch${pushOn ? ' is-on' : ''}`}
                        role="switch"
                        aria-checked={Boolean(pushOn)}
                        aria-label="通知"
                        disabled={pushOn === null || pushBusy}
                        onClick={togglePush}
                      />
                    </div>
                    {pushOn && prefs && (
                      <>
                        {[
                          { key: 'notify_miss', label: '🫶 想你' },
                          { key: 'notify_notes', label: '💌 小纸条' },
                          { key: 'notify_question', label: '💬 每日一问' },
                          { key: 'notify_dates', label: '💌 约会' },
                          { key: 'notify_fitness', label: '💪 健身' },
                        ].map((p) => (
                          <div key={p.key} className="notify-row">
                            <span>{p.label}</span>
                            <button
                              className={`switch${prefs[p.key] ? ' is-on' : ''}`}
                              role="switch"
                              aria-checked={prefs[p.key]}
                              aria-label={p.label}
                              onClick={() => togglePref(p.key)}
                            />
                          </div>
                        ))}
                      </>
                    )}
                  </>
                )}
              </div>

              {error && <p className="sheet-error" role="alert">{error}</p>}

              <button className="sheet-secondary is-block" onClick={() => supabase.auth.signOut()}>
                退出登录
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export default UserMenu
