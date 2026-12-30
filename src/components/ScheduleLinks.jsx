import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { haptic } from '../lib/haptic'
import SegmentPill from './SegmentPill'
import Sheet from './Sheet'

const SOURCES = [
  {
    id: 'google',
    name: 'Google Calendar',
    steps: ['用电脑打开 Google Calendar 的设置,左边选你的日历', '往下找到 Secret address in iCal format,复制', '贴在这里'],
    placeholder: 'https://calendar.google.com/…',
  },
  {
    id: 'icloud',
    name: 'iCloud 日历',
    steps: ['打开 iPhone 的「日历」,按下面的「日历」,再按你的日历旁边的 ⓘ', '打开「公开日历」,按「共享链接」,拷贝', '贴在这里'],
    placeholder: 'webcal://…icloud.com/…',
  },
]

// 接上 Google / iCloud 的日历。网址像钥匙一样:送去云端小程序就不再回来,手机上不留
export default function ScheduleLinks({ links, other, userId, onChange, onClose }) {
  const [open, setOpen] = useState(null) // 正在接哪一个
  const [url, setUrl] = useState('')
  const [details, setDetails] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(null)

  const source = SOURCES.find((s) => s.id === open)

  async function connect() {
    setBusy(true)
    setError('')
    const { data, error } = await supabase.functions.invoke('calendar-sync', { body: { action: 'connect', source: open, url, show_details: details } })
    if (error || data?.error) {
      setBusy(false)
      return setError(data?.error ?? '接不上,等一下再试')
    }
    await onChange()
    setBusy(false)
    haptic()
    setUrl('')
    setOpen(null)
  }

  async function setShow(link, value) {
    haptic()
    setError('')
    const { error } = await supabase.from('linked_calendars').update({ show_details: value }).eq('user_id', userId).eq('source', link.source)
    if (error) return setError(`没改到:${error.message}`)
    onChange()
  }

  async function disconnect(id) {
    if (confirm !== id) return setConfirm(id)
    setConfirm(null)
    const { error } = await supabase.from('linked_calendars').delete().eq('user_id', userId).eq('source', id)
    if (error) return setError(`没断开:${error.message}`)
    onChange()
  }

  const choose = (value, onPick) => (
    <div className="sch-show">
      <span>{other}看得到</span>
      <div className="segmented seg-track sch-show-seg" role="radiogroup" aria-label={`${other}看得到`}>
        <SegmentPill index={value ? 0 : 1} count={2} />
        <button type="button" role="radio" aria-checked={value} className={`segment${value ? ' is-on' : ''}`} onClick={() => onPick(true)}>
          全部
        </button>
        <button type="button" role="radio" aria-checked={!value} className={`segment${value ? '' : ' is-on'}`} onClick={() => onPick(false)}>
          只看忙不忙
        </button>
      </div>
    </div>
  )

  return (
    <Sheet title={source ? `接上 ${source.name}` : '接上别的日历'} onClose={onClose}>
      {source ? (
        <div className="sch-form">
          <ol className="sch-steps">
            {source.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <input className="sheet-input sch-url" type="url" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={source.placeholder} value={url} onChange={(e) => setUrl(e.target.value)} aria-label="日历网址" />
          {choose(details, setDetails)}
          {error && <p className="sheet-error" role="alert">{error}</p>}
          <button className="sheet-primary sch-full" disabled={busy || !url.trim()} onClick={connect}>
            {busy ? '正在接…' : '接上'}
          </button>
        </div>
      ) : (
        <div className="sch-form">
          {SOURCES.map((s) => {
            const link = links.find((l) => l.source === s.id)
            return (
              <section key={s.id} className="sch-link">
                <div className="sch-link-head">
                  <h3>{s.name}</h3>
                  <button
                    type="button"
                    className={`sch-link-btn${link ? '' : ' is-main'}`}
                    aria-label={link ? `断开 ${s.name}` : `接上 ${s.name}`}
                    onClick={() => {
                      if (link) return disconnect(s.id)
                      setError('')
                      setUrl('')
                      setOpen(s.id)
                    }}
                  >
                    {link ? (confirm === s.id ? '再点一次' : '断开') : '接上'}
                  </button>
                </div>
                {link && choose(link.show_details, (v) => setShow(link, v))}
                {link?.error && <p className="sheet-error">{link.error}</p>}
              </section>
            )
          })}
          {error && <p className="sheet-error" role="alert">{error}</p>}
        </div>
      )}
    </Sheet>
  )
}
