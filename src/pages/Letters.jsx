import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { daysBetween, formatDate, parseDate, toDateStr, today, todayStr } from '../lib/dates'
import { vanish } from '../lib/vanish'
import TopNav from '../components/TopNav'
import Sheet from '../components/Sheet'
import SkeletonRows from '../components/SkeletonRows'
import { Envelope, Knot, Seal } from '../components/Graphics'
import './Letters.css'


const daysLeft = (str) => daysBetween(today(), parseDate(str))

// 卡片上的短日期:今年的写「12 月 21 日」,别的年份写「2027.8.19」
function shortDate(str) {
  const [y, m, d] = str.split('-').map(Number)
  return y === today().getFullYear() ? `${m} 月 ${d} 日` : `${y}.${m}.${d}`
}

// 几个常用的打开日期:一个月后、半年后、一年后、下一个"在一起"纪念日
function quickDates(mainDate) {
  const base = today()
  const add = (months) => {
    const d = new Date(base)
    d.setMonth(d.getMonth() + months)
    return toDateStr(d)
  }
  const list = [
    { label: '一个月后', value: add(1) },
    { label: '半年后', value: add(6) },
    { label: '一年后', value: add(12) },
  ]
  if (mainDate) {
    const md = mainDate.slice(5)
    let next = `${base.getFullYear()}-${md}`
    if (next <= todayStr()) next = `${base.getFullYear() + 1}-${md}`
    list.push({ label: '下个纪念日', value: next })
  }
  return list
}

// 读信:信纸从信封里滑上来(第一次打开才有信封那一段)
function LetterView({ letter, fromName, toName, animate, onClose, onDelete }) {
  const [phase, setPhase] = useState(animate ? 'envelope' : 'letter')
  useEffect(() => {
    if (phase !== 'envelope') return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const t = setTimeout(() => setPhase('letter'), reduce ? 0 : 700)
    return () => clearTimeout(t)
  }, [phase])

  return (
    <Sheet title={`给${toName}`} onClose={onClose}>
      {phase === 'envelope' ? (
        <div className="letter-opening">
          <Envelope width={180} className="letter-opening-envelope" />
        </div>
      ) : (
        <article className={`letter-paper${animate ? ' is-rising' : ''}`}>
          <p className="letter-body">{letter.body}</p>
          <p className="letter-sign">
            {fromName}
            <span>{formatDate(toDateStr(new Date(letter.created_at)))}</span>
          </p>
        </article>
      )}
      {onDelete && (
        <button className="letter-delete" onClick={onDelete}>
          收回这封信
        </button>
      )}
    </Sheet>
  )
}

// 信的内容只留在内存,不写进手机
const PRIVATE = { memoryOnly: true }

// 时光胶囊
function Letters() {
  const { user, partner, partnerName, displayName, getProfile } = useProfile()
  const [tab, setTab] = useState('in')
  const [sealed, setSealed] = useCachedState('page:sealed', null, PRIVATE) // 收到的、还没到日子的(只有信封)
  const [letters, setLetters] = useCachedState('page:letters', [], PRIVATE) // 看得到内容的:我写的 + 收到而且到日子了的
  const [mainDate, setMainDate] = useCachedState('page:mainDate', null)
  const [loadError, setLoadError] = useState('')
  const [reading, setReading] = useState(null) // { letter, animate }
  const [writing, setWriting] = useState(null) // { to, body, openOn }
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function load() {
    const [s, l, a] = await Promise.all([
      supabase.rpc('sealed_letters'),
      supabase.from('letters').select('*').order('open_on', { ascending: false }),
      supabase.from('anniversaries').select('date').eq('is_main', true).maybeSingle(),
    ])
    if (s.error || l.error) {
      setLoadError('还没设置好:要先在 Supabase 运行 supabase/letters.sql')
      return
    }
    setLoadError('')
    setSealed(s.data ?? [])
    setLetters(l.data)
    setMainDate(a.data?.date ?? null)
  }

  useRealtime('letters', ['letters'], load)

  const other = partnerName ?? 'ta'
  const nameOf = (id) => (id === user.id ? displayName : getProfile(id)?.name ?? other)
  const nowStr = todayStr()
  // 收到的:到日子了的(包括写给自己的)
  const received = letters.filter((l) => l.to_user === user.id && l.open_on <= nowStr)
  // 写给自己、还没到日子的:像对方的一样只显示信封
  const sealedSelf = letters.filter((l) => l.to_user === user.id && l.from_user === user.id && l.open_on > nowStr)
  const sent = letters.filter((l) => l.from_user === user.id && l.to_user !== user.id)
  // 排法:能打开的在上面(新的在前),还没到日子的在下面(快到的在前)
  const byOpenOn = (a, b) => a.open_on.localeCompare(b.open_on)
  const inbox = [
    ...[...received].sort(byOpenOn).reverse(),
    ...[...(sealed ?? []), ...sealedSelf].sort(byOpenOn).map((l) => ({ ...l, sealed: true })),
  ]

  async function open(letter) {
    const first = !letter.opened_at
    setReading({ letter, animate: first })
    if (first) {
      const openedAt = new Date().toISOString()
      setLetters((list) => list.map((l) => (l.id === letter.id ? { ...l, opened_at: openedAt } : l)))
      await supabase.from('letters').update({ opened_at: openedAt }).eq('id', letter.id)
    }
  }

  function startWriting() {
    setError('')
    setWriting({ to: partner?.id ?? user.id, body: '', openOn: quickDates(mainDate)[0].value })
  }

  async function send() {
    if (busy || !writing.body.trim() || writing.openOn <= nowStr) return
    setBusy(true)
    const { error } = await supabase.from('letters').insert({ to_user: writing.to, body: writing.body.trim(), open_on: writing.openOn })
    setBusy(false)
    if (error) return setError(error.message)
    setWriting(null)
    setTab(writing.to === user.id ? 'in' : 'out')
    load()
  }

  async function remove(letter) {
    const { error } = await supabase.from('letters').delete().eq('id', letter.id)
    if (error) return setError(error.message)
    setReading(null)
    await vanish(`letter-${letter.id}`, () => setLetters((list) => list.filter((l) => l.id !== letter.id)))
  }

  const list = tab === 'in' ? inbox : sent

  return (
    <div className="letters-page">
      <TopNav title="时光胶囊" back />

      <button className="fab" onClick={startWriting} aria-label="写一封信">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      <div className="segmented letters-tabs" role="tablist">
        {[
          { value: 'in', label: '收到的' },
          { value: 'out', label: '我写的' },
        ].map((t) => (
          <button key={t.value} role="tab" aria-selected={tab === t.value} className={`segment${tab === t.value ? ' is-on' : ''}`} onClick={() => setTab(t.value)}>
            {t.label}
          </button>
        ))}
      </div>

      {loadError && <p className="letters-error">{loadError}</p>}

      {sealed === null ? (
        !loadError && <SkeletonRows count={3} height={88} />
      ) : list.length === 0 ? (
        !loadError && (
          <div className="gfx-empty">
            <Knot width={96} />
            {tab === 'in' ? '还没有信' : `还没写信给${other}`}
          </div>
        )
      ) : (
        // 信封墙:一封信一张卡,两列。还没到日子的压一个"还有 N 天"的章;到日子了信封打开、露出信纸
        <ul className="letters-list stagger-in">
          {list.map((l, i) => {
            const left = daysLeft(l.open_on)
            const ready = tab === 'in' && !l.sealed && !l.opened_at
            const opened = !l.sealed && (tab === 'in' ? Boolean(l.opened_at) : left <= 0)
            return (
              <li key={l.id} data-vanish={`letter-${l.id}`} style={{ '--tilt': `${i % 2 ? 1.5 : -1.5}deg` }}>
                <button
                  className={`letters-row${l.sealed ? ' is-sealed' : ''}${ready ? ' is-ready' : ''}${opened ? ' is-opened' : ''}`}
                  disabled={l.sealed}
                  onClick={() => (tab === 'in' ? open(l) : setReading({ letter: l, animate: false }))}
                >
                  <span className="letters-envelope-wrap">
                    <Envelope width={112} open={ready || opened} className="letters-envelope" />
                    {/* 还没到日子:倒数的章 */}
                    {(l.sealed || (tab === 'out' && left > 0)) && <Seal number={left} unit="天" size={52} className="letters-seal" />}
                  </span>
                  <span className="letters-title">
                    {tab === 'in' ? (l.from_user === user.id ? '写给自己' : `${nameOf(l.from_user)}的信`) : `给${l.to_user === user.id ? '自己' : other}`}
                  </span>
                  <span className="letters-meta">
                    {l.sealed
                      ? `${shortDate(l.open_on)} 才能打开`
                      : tab === 'in'
                        ? ready
                          ? '可以打开了'
                          : `${shortDate(l.open_on)} 打开`
                        : l.opened_at
                          ? `${other}看过了`
                          : left > 0
                            ? `${shortDate(l.open_on)} 打开`
                            : `${other}还没打开`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {reading && (
        <LetterView
          letter={reading.letter}
          fromName={nameOf(reading.letter.from_user)}
          toName={reading.letter.to_user === user.id ? (reading.letter.from_user === user.id ? '未来的自己' : '你') : other}
          animate={reading.animate}
          onClose={() => setReading(null)}
          onDelete={reading.letter.from_user === user.id && !reading.letter.opened_at && reading.letter.to_user !== user.id ? () => remove(reading.letter) : null}
        />
      )}

      {writing && (
        <Sheet title="写一封信" onClose={() => setWriting(null)}>
          <div className="letters-form">
            {partner && (
              <div className="segmented" role="radiogroup" aria-label="写给谁">
                {[
                  { value: partner.id, label: `给${other}` },
                  { value: user.id, label: '给未来的自己' },
                ].map((t) => (
                  <button
                    key={t.value}
                    type="button"
                    role="radio"
                    aria-checked={writing.to === t.value}
                    className={`segment${writing.to === t.value ? ' is-on' : ''}`}
                    onClick={() => setWriting({ ...writing, to: t.value })}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
            <textarea
              className="sheet-input letters-textarea"
              placeholder="想对那天的 ta 说什么?"
              maxLength={5000}
              rows={8}
              value={writing.body}
              onChange={(e) => setWriting({ ...writing, body: e.target.value })}
            />
            <p className="letters-label">哪天可以打开</p>
            <div className="letters-dates">
              {quickDates(mainDate).map((q) => (
                <button
                  key={q.label}
                  type="button"
                  className={`letters-date${writing.openOn === q.value ? ' is-on' : ''}`}
                  onClick={() => setWriting({ ...writing, openOn: q.value })}
                >
                  {q.label}
                </button>
              ))}
              <label className="letters-date letters-date-pick">
                {formatDate(writing.openOn)}
                <input type="date" aria-label="打开的日期" min={nowStr} value={writing.openOn} onChange={(e) => e.target.value && setWriting({ ...writing, openOn: e.target.value })} />
              </label>
            </div>
            {writing.openOn <= nowStr && <p className="sheet-error">要选明天以后的日子</p>}
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary letters-full" disabled={busy || !writing.body.trim() || writing.openOn <= nowStr} onClick={send}>
              封起来
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

export default Letters
