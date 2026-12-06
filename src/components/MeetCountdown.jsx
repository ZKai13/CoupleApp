import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import { readCache, useCachedState } from '../lib/cache'
import { haptic } from '../lib/haptic'
import { todayStr } from '../lib/dates'
import { meetDay, meetLabel, nextMeet } from '../lib/meet'
import { Footprints } from './Graphics'
import Sheet from './Sheet'
import './MeetCountdown.css'

// 下次见面:平常星期一到五见面(周末不见);放假、周末约了可以自己设那天(supabase/meetups.sql)
//   variant="home"  首页:只有还要等(1 天以上)才出现一行
//   variant="row"   日历页最上面:一直在,点一下设日子
function MeetCountdown({ variant = 'home' }) {
  const today = todayStr()
  const [manual, setManual] = useCachedState('meet:manual', []) // 自己设的日子(今天或以后)
  // 上次拿到过就先用上次的画出来,不用等网络
  const [ready, setReady] = useState(() => readCache('meet:manual') !== undefined)
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState('')
  const [error, setError] = useState('')

  async function load() {
    const { data, error } = await supabase.from('meetups').select('meet_on').gte('meet_on', today)
    setManual(error ? [] : (data ?? []).map((r) => r.meet_on))
    setReady(true)
  }
  useRealtime('meetups', ['meetups'], load)

  const meet = nextMeet(today, manual)
  if (!ready) return null
  if (variant === 'home' && meet.left < 1) return null

  function openSheet() {
    setPick(meet.manual ? meet.day : '')
    setError('')
    setOpen(true)
  }

  // 设下次见面:先清掉以后的(只留一个),再记这一天
  async function save() {
    if (!pick) return
    await supabase.from('meetups').delete().gte('meet_on', today)
    const { error } = await supabase.from('meetups').insert({ meet_on: pick })
    if (error) return setError(/meetups/.test(error.message) ? '要先运行 meetups.sql' : error.message)
    haptic()
    setOpen(false)
    load()
  }

  async function reset() {
    await supabase.from('meetups').delete().gte('meet_on', today)
    setOpen(false)
    load()
  }

  return (
    <>
      <button type="button" className={`meet meet-${variant}${meet.left === 0 ? ' is-today' : ''}`} onClick={openSheet}>
        <Footprints width={variant === 'home' ? 44 : 52} className="meet-steps" />
        <span className="meet-label">{meetLabel(meet)}</span>
        <span className="meet-day">· {meetDay(meet.day)}</span>
        {variant === 'row' && (
          <svg className="meet-chevron" width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 1l6 6-6 6" />
          </svg>
        )}
      </button>

      {open && (
        <Sheet title="下次见面" onClose={() => setOpen(false)}>
          <div className="meet-form">
            <p className="meet-hint">平常星期一到五见面。放假不见面、周末约了,就选那一天。</p>
            <input type="date" className="sheet-input" min={today} value={pick} onChange={(e) => setPick(e.target.value)} aria-label="下次见面是哪天" />
            {error && <p className="sheet-error">{error}</p>}
            <button className="sheet-primary" disabled={!pick} onClick={save}>
              就这天
            </button>
            {meet.manual && (
              <button className="meet-reset" onClick={reset}>
                照平常(星期一到五)
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}

export default MeetCountdown
