import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { bothDays, recapWeek, weekLines } from '../lib/weekRecap'
import { Knot } from './Graphics'
import './WeekRecap.css'

// 首页的一周小结:星期天傍晚到星期一出现,看刚过完的这一周。按 × 收起来(这一周就不再出现)
const short = (str) => `${Number(str.slice(5, 7))}.${Number(str.slice(8))}`

function WeekRecap() {
  const { user, partner, partnerName } = useProfile()
  const [week] = useState(() => recapWeek())
  const key = week ? `weekRecap:${week.start}` : null
  const [hidden, setHidden] = useState(() => {
    try {
      return key ? localStorage.getItem(key) === 'hidden' : true
    } catch {
      return false
    }
  })
  const [lines, setLines] = useCachedState('home:week', null, { daily: true })

  useEffect(() => {
    if (!week || hidden) return
    let alive = true
    const { start, end } = week
    const startTs = new Date(`${start}T00:00:00`).toISOString()
    const endTs = new Date(new Date(`${end}T00:00:00`).getTime() + 86400000).toISOString()
    const safe = (q) => Promise.resolve(q).catch(() => ({ data: null, count: 0 }))
    const head = (table) => supabase.from(table).select('*', { count: 'exact', head: true })
    Promise.all([
      safe(supabase.from('daily_photos').select('user_id, day').gte('day', start).lte('day', end)),
      safe(head('miss_you').eq('from_user', user.id).gte('created_at', startTs).lt('created_at', endTs)),
      partner ? safe(head('miss_you').eq('from_user', partner.id).gte('created_at', startTs).lt('created_at', endTs)) : { count: 0 },
      safe(supabase.from('expenses').select('amount_cents').eq('is_private', false).gte('spent_on', start).lte('spent_on', end)),
      safe(head('workouts').eq('user_id', user.id).gte('day', start).lte('day', end)),
      partner ? safe(head('workouts').eq('user_id', partner.id).gte('day', start).lte('day', end)) : { count: 0 },
      safe(head('memories').gte('happened_on', start).lte('happened_on', end)),
    ]).then(([photos, missMine, missTheirs, spent, gymMine, gymTheirs, memories]) => {
      if (!alive) return
      setLines(
        weekLines(
          {
            photoDays: bothDays(photos.data ?? []),
            missMine: missMine.count ?? 0,
            missTheirs: missTheirs.count ?? 0,
            spentCents: (spent.data ?? []).reduce((sum, e) => sum + e.amount_cents, 0),
            gymMine: gymMine.count ?? 0,
            gymTheirs: gymTheirs.count ?? 0,
            memories: memories.count ?? 0,
          },
          partnerName ?? 'ta',
        ),
      )
    })
    return () => {
      alive = false
    }
  }, [week, hidden, user.id, partner, partnerName])

  if (!week || hidden || !lines || lines.length === 0) return null

  function close() {
    try {
      localStorage.setItem(key, 'hidden')
    } catch {
      // 存不了也没关系:这次先收起来
    }
    setHidden(true)
  }

  return (
    <section className="week-recap home-later" aria-label="这一周">
      <div className="week-recap-head">
        <Knot width={40} className="week-recap-knot" />
        <span className="week-recap-title">这一周</span>
        <span className="week-recap-range">
          {short(week.start)} – {short(week.end)}
        </span>
        <button className="week-recap-close" onClick={close} aria-label="收起这一周">
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </div>
      <ul className="week-recap-lines">
        {lines.map((l) => (
          <li key={l.key}>
            <span className="week-recap-big">
              {l.big}
              {l.unit && <small>{l.unit}</small>}
            </span>
            <span className="week-recap-text">{l.text}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default WeekRecap
