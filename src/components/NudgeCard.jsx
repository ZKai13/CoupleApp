import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { NUDGES, nudgeLabel } from '../lib/nudges'
import { timeLabel } from '../lib/dates'
import './NudgeCard.css'

const WINDOW_HOURS = 12 // 只看最近 12 小时的(昨晚的"想抱抱",今天下午就不用再显示)

// 首页"我现在需要…":按一下告诉对方;对方说的显示在最上面,可以回"收到"
function NudgeCard() {
  const { user, partner, partnerName } = useProfile()
  const [rows, setRows] = useState(undefined) // null = 还没运行 nudges.sql,整张卡藏起来
  const [sent, setSent] = useState(null) // 刚按的那个(按钮亮一下"已告诉 ta")
  const sentTimer = useRef(null)

  function load() {
    const since = new Date(Date.now() - WINDOW_HOURS * 3600 * 1000).toISOString()
    supabase
      .from('nudges')
      .select('*')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => setRows(error ? null : data))
  }

  useEffect(() => {
    load()
    const channel = supabase
      .channel('home_nudges')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nudges' }, load)
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
      clearTimeout(sentTimer.current)
    }
  }, [])

  if (rows === null || rows === undefined || !partner) return null

  const other = partnerName ?? 'ta'
  const theirs = rows.find((r) => r.from_user === partner.id && !r.acked_at)
  const mine = rows.find((r) => r.from_user === user.id)

  async function send(kind) {
    setSent(kind)
    clearTimeout(sentTimer.current)
    sentTimer.current = setTimeout(() => setSent(null), 2500)
    const { error } = await supabase.from('nudges').insert({ kind })
    if (!error) load()
  }

  async function ack(row) {
    const ackedAt = new Date().toISOString()
    setRows((list) => list.map((r) => (r.id === row.id ? { ...r, acked_at: ackedAt } : r)))
    await supabase.from('nudges').update({ acked_at: ackedAt }).eq('id', row.id)
  }

  return (
    <section className="home-card nudge-card">
      {theirs && (
        <div className="nudge-incoming">
          <span className="nudge-incoming-text">
            <strong>
              {other} {nudgeLabel(theirs.kind)}
            </strong>
            <span className="nudge-muted">{timeLabel(theirs.created_at)}</span>
          </span>
          <button className="nudge-ack" onClick={() => ack(theirs)}>
            收到
          </button>
        </div>
      )}
      <h2 className="home-card-title">我现在需要…</h2>
      <div className="nudge-grid">
        {NUDGES.map((n) => (
          <button key={n.kind} className={`nudge-chip${sent === n.kind ? ' is-sent' : ''}`} onClick={() => send(n.kind)}>
            {sent === n.kind ? `已告诉${other}` : n.label}
          </button>
        ))}
      </div>
      {mine && (
        <p className="nudge-muted nudge-status">
          你说了「{nudgeLabel(mine.kind)}」· {mine.acked_at ? `${other}收到了` : `${other}还没看到`}
        </p>
      )}
    </section>
  )
}

export default NudgeCard
