import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { isSubscribed, pushSupported, subscribe, unsubscribe } from '../lib/push'
import { ACCENTS, getAccent, setAccent } from '../lib/accent'
import { buildExpensesCsv, downloadText } from '../lib/exportCsv'
import Avatar from './Avatar'
import './UserMenu.css'

// "我的资料与设置":放在「更多」页最下面的一行(头像 + 名字)。点一下,从底部弹出面板:
// 改头像、改名字、通知开关、退出登录(排成 iPhone 设置的样子)
function UserMenu() {
  const { user, profile, displayName, partner, partnerName, saveName, saveAvatar } = useProfile()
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
  // 快捷指令记账的钥匙(null = 还在拿);copied = 刚复制好,按钮显示"已复制"
  const [token, setToken] = useState(null)
  const [copied, setCopied] = useState(false)
  // 主题颜色(只存在这部手机)、导出中
  const [accent, setAccentState] = useState(getAccent)
  const [exporting, setExporting] = useState(false)

  function openMenu() {
    setName(displayName)
    setError('')
    setSaved(false)
    setOpen(true)
    loadNotify()
    loadToken()
  }

  // 拿自己的记账钥匙;还没有就做一把(数据库会自动生成一串随机的字)。
  // 还没运行 quick_expense.sql 时拿不到,这一块就不显示,其他设置照常能用
  async function loadToken() {
    setCopied(false)
    const { data, error } = await supabase.from('shortcut_tokens').select('token').eq('user_id', user.id).maybeSingle()
    if (error) return setToken(false)
    if (data) return setToken(data.token)
    const { data: made } = await supabase.from('shortcut_tokens').insert({}).select('token').single()
    setToken(made?.token ?? false)
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token)
      setCopied(true)
    } catch {
      setError('复制不了,长按下面那串字自己复制')
    }
  }

  // 换一把新钥匙:旧的马上失效(手机掉了、不小心给别人看到时用),快捷指令里要贴新的
  async function resetToken() {
    await supabase.from('shortcut_tokens').delete().eq('user_id', user.id)
    setToken(null)
    loadToken()
  }

  function pickAccent(value) {
    setAccent(value)
    setAccentState(value)
  }

  // 导出备份:把所有看得到的账(加上还钱记录)存成一个表格文件
  async function exportExpenses() {
    setExporting(true)
    setError('')
    const [items, paid] = await Promise.all([
      supabase.from('expenses').select('*').order('spent_on', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('settlements').select('*').order('created_at', { ascending: false }),
    ])
    if (items.error) {
      setError(`导出不了:${items.error.message}`)
    } else {
      const names = { [user.id]: displayName }
      if (partner) names[partner.id] = partnerName
      const csv = buildExpensesCsv(items.data ?? [], paid.data ?? [], names)
      const today = new Date().toLocaleDateString('sv-SE') // sv-SE 刚好是 2026-11-14 这种格式。文件名用英文:有的浏览器遇到中文文件名会改成 "download"
      await downloadText(csv, `expenses-${today}.csv`)
    }
    setExporting(false)
  }

  // 打开面板时查一下通知的状态。单独查,就算还没运行 push.sql,头像和名字也照常能用
  async function loadNotify() {
    setPushOn(await isSubscribed().catch(() => false))
    const { data } = await supabase
      .from('profiles')
      .select('notify_miss, notify_notes, notify_question, notify_dates, notify_fitness, notify_reminders')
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
      <button className="more-row user-menu-row" onClick={openMenu}>
        <Avatar url={profile?.avatar_url} name={displayName} size={32} />
        <span className="more-row-title">{displayName}</span>
        <span className="more-row-hint">资料、通知</span>
        <svg className="more-row-chevron" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M1 1l6 6-6 6" />
        </svg>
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

              {/* 大头像:点一下就能换 */}
              <div className="profile-hero">
                <button
                  className="profile-avatar"
                  onClick={() => fileInput.current.click()}
                  disabled={busy}
                  aria-label="更换头像"
                >
                  <Avatar url={profile?.avatar_url} name={displayName} size={88} />
                  <span className="profile-avatar-badge" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
                      <path d="M2 5.5h2.5L6 3.5h4l1.5 2H14v7.5H2z" />
                      <circle cx="8" cy="9" r="2.5" />
                    </svg>
                  </span>
                </button>
                <p className="profile-email">{busy ? '处理中...' : user.email}</p>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={handleFile}
                />
              </div>

              <form onSubmit={handleSaveName}>
                <label className="settings-label" htmlFor="profile-name">名字</label>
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

              {/* 通知:一组圆角列表,先打开总开关,再选要收哪几种 */}
              <h3 className="settings-label">通知</h3>
              {!pushSupported() ? (
                <p className="settings-group settings-note">
                  把 app 加到主屏幕,再从主屏幕打开,就可以开通知了(iPhone 要 iOS 16.4 以上)
                </p>
              ) : (
                <div className="settings-group">
                  <div className="settings-row">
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
                  {pushOn &&
                    prefs &&
                    [
                      { key: 'notify_miss', label: '想你、我需要、每天一张' },
                      { key: 'notify_notes', label: '小纸条、时光胶囊' },
                      { key: 'notify_question', label: '每日一问、默契测验' },
                      { key: 'notify_dates', label: '约会' },
                      { key: 'notify_fitness', label: '健身' },
                      { key: 'notify_reminders', label: '早上提醒(纪念日、约会、信、账单)' },
                    ].map((p) => (
                      <div key={p.key} className="settings-row">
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
                </div>
              )}

              {/* 主题颜色:四个小圆点,选一个整个 app 马上换色(每个色块自己带 data-accent,显示自己的颜色) */}
              <h3 className="settings-label">主题颜色</h3>
              <div className="settings-group settings-accents" role="radiogroup" aria-label="主题颜色">
                {ACCENTS.map((a) => (
                  <button
                    key={a.value}
                    type="button"
                    role="radio"
                    aria-checked={accent === a.value}
                    className="settings-accent"
                    onClick={() => pickAccent(a.value)}
                  >
                    <span className="settings-accent-dot" data-accent={a.value} aria-hidden="true" />
                    {a.label}
                  </button>
                ))}
              </div>

              <h3 className="settings-label">备份</h3>
              <div className="settings-group">
                <div className="settings-row">
                  <span>导出全部记账</span>
                  <button className="settings-action" onClick={exportExpenses} disabled={exporting}>
                    {exporting ? '…' : '导出'}
                  </button>
                </div>
              </div>

              {/* 快捷指令记账:Apple Pay / TNG 截图 / 敲手机背面自动记一笔。设定步骤在 SHORTCUTS_SETUP.md */}
              {token !== false && (
                <>
                  <h3 className="settings-label">快捷指令记账</h3>
                  <div className="settings-group">
                    <div className="settings-row">
                      <span className="settings-token">{token ?? '…'}</span>
                      <button className="settings-action" onClick={copyToken} disabled={!token}>
                        {copied ? '已复制' : '复制'}
                      </button>
                    </div>
                    <div className="settings-row">
                      <span>换一把新钥匙</span>
                      <button className="settings-action" onClick={resetToken} disabled={!token}>
                        换
                      </button>
                    </div>
                  </div>
                </>
              )}

              {error && <p className="sheet-error" role="alert">{error}</p>}

              <button className="settings-group settings-logout" onClick={() => supabase.auth.signOut()}>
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
