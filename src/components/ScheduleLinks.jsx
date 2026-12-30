import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { haptic } from '../lib/haptic'
import SegmentPill from './SegmentPill'
import Sheet from './Sheet'

const SOURCES = [
  {
    id: 'google',
    name: 'Google Calendar',
    steps: ['用电脑打开 Google Calendar 的设置,左边选一个日历', '往下找到 Secret address in iCal format,复制', '贴在这里。有好几个就一行一个'],
    placeholder: 'https://calendar.google.com/…',
  },
  {
    id: 'icloud',
    name: 'iCloud 日历',
    steps: ['打开 iPhone 的「日历」,按下面的「日历」,再按你的日历旁边的 ⓘ', '打开「公开日历」,按「共享链接」,拷贝', '贴在这里。有好几个就一行一个'],
    placeholder: 'webcal://…icloud.com/…',
  },
]

const linkName = (link) => link.name || SOURCES.find((s) => s.id === link.source).name

// 接上 Google / iCloud 的日历,可以接很多个。网址像钥匙一样:送去云端小程序就不再回来,手机上不留
export default function ScheduleLinks({ links, other, userId, onChange, onClose }) {
  const [open, setOpen] = useState(null) // 正在接哪一家
  const [picked, setPicked] = useState(null) // 正在看哪一个接上的(id)
  const [text, setText] = useState('')
  const [details, setDetails] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)

  const source = SOURCES.find((s) => s.id === open)
  const link = links.find((l) => l.id === picked)
  // 一行一个;重复贴的只算一次
  const urls = [...new Set(text.split(/\s+/).filter(Boolean))]

  async function connect() {
    setBusy(true)
    setError('')
    const { data, error } = await supabase.functions.invoke('calendar-sync', { body: { action: 'connect', urls, show_details: details } })
    if (error || !data?.results) {
      setBusy(false)
      return setError(data?.error ?? '接不上,等一下再试')
    }
    await onChange()
    setBusy(false)
    // 接到的就好了;没接到的留在格子里,说是第几个
    const failed = data.results.map((r, i) => ({ ...r, url: urls[i], at: i + 1 })).filter((r) => r.error)
    if (failed.length > 0) {
      setText(failed.map((r) => r.url).join('\n'))
      const why = failed.map((r) => (urls.length > 1 ? `第 ${r.at} 个:${r.error}` : r.error)).join('\n')
      return setError(failed.length < urls.length ? `接上了 ${urls.length - failed.length} 个,剩下的留在上面\n${why}` : why)
    }
    haptic()
    setText('')
    setOpen(null)
  }

  async function setShow(value) {
    haptic()
    setError('')
    const { error } = await supabase.from('linked_calendars').update({ show_details: value }).eq('user_id', userId).eq('id', link.id)
    if (error) return setError(`没改到:${error.message}`)
    onChange()
  }

  async function disconnect() {
    if (!confirm) return setConfirm(true)
    const { error } = await supabase.from('linked_calendars').delete().eq('user_id', userId).eq('id', link.id)
    if (error) return setError(`没断开:${error.message}`)
    await onChange()
    setPicked(null)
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
  const problem = error && (
    <p className="sheet-error sch-link-error" role="alert">
      {error}
    </p>
  )

  return (
    <Sheet title={source ? `接上 ${source.name}` : link ? linkName(link) : '接上别的日历'} onClose={onClose}>
      {source ? (
        <div className="sch-form">
          <ol className="sch-steps">
            {source.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <textarea className="sheet-input sch-urls" rows={3} wrap="off" inputMode="url" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder={source.placeholder} value={text} onChange={(e) => setText(e.target.value)} aria-label="日历网址" />
          {choose(details, setDetails)}
          {problem}
          <button className="sheet-primary sch-full" disabled={busy || urls.length === 0} onClick={connect}>
            {busy ? '正在接…' : urls.length > 1 ? `接上 ${urls.length} 个` : '接上'}
          </button>
        </div>
      ) : link ? (
        <div className="sch-form">
          {choose(link.show_details, setShow)}
          {link.error && <p className="sheet-error">{link.error}</p>}
          {problem}
          <button className="sch-delete" onClick={disconnect}>
            {confirm ? '再点一次,确定断开' : '断开'}
          </button>
        </div>
      ) : (
        <div className="sch-form">
          {links.length > 0 && (
            <div className="settings-group">
              {links.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className="settings-row sch-link"
                  onClick={() => {
                    setError('')
                    setConfirm(false)
                    setPicked(l.id)
                  }}
                >
                  <span className="sch-link-name">{linkName(l)}</span>
                  <span className={`sch-link-state${l.error ? ' is-error' : ''}`}>{l.error ? '没更新到' : l.show_details ? '全部' : '忙不忙'}</span>
                  <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M1 1l6 6-6 6" />
                  </svg>
                </button>
              ))}
            </div>
          )}
          <div className="sch-link-add">
            {SOURCES.map((s) => (
              <button
                key={s.id}
                type="button"
                className="sch-link-btn"
                onClick={() => {
                  setError('')
                  setText('')
                  setOpen(s.id)
                }}
              >
                接 {s.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  )
}
