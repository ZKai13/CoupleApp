import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { NUDGES, nudgeLabel } from '../lib/nudges'
import { timeLabel } from '../lib/dates'
import Sheet from './Sheet'
import './NudgeCard.css'

const WINDOW_HOURS = 12 // 只看最近 12 小时的(昨晚的"想抱抱",今天下午就不用再显示)

// 最近 12 小时的"需要";null = 还没运行 nudges.sql,整个功能藏起来
function useNudges(channelName) {
  const [rows, setRows] = useState(undefined)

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
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'nudges' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [channelName])

  return { rows, setRows, load }
}

// 首页最上面:对方说"需要安慰"之类的,还没按收到就一直在,按了就收起来
export function NudgeBanner() {
  const { partner, partnerName } = useProfile()
  const { rows, setRows } = useNudges('home_nudge_banner')
  if (!rows || !partner) return null
  const theirs = rows.find((r) => r.from_user === partner.id && !r.acked_at)
  if (!theirs) return null

  async function ack() {
    const ackedAt = new Date().toISOString()
    setRows((list) => list.map((r) => (r.id === theirs.id ? { ...r, acked_at: ackedAt } : r)))
    await supabase.from('nudges').update({ acked_at: ackedAt }).eq('id', theirs.id)
  }

  return (
    <div className="nudge-incoming">
      <span className="nudge-incoming-text">
        <strong>
          {partnerName ?? 'ta'} {nudgeLabel(theirs.kind)}
        </strong>
        <span className="nudge-muted">{timeLabel(theirs.created_at)}</span>
      </span>
      <button className="nudge-ack" onClick={ack}>
        收到
      </button>
    </div>
  )
}

// "想你"旁边的小圆按钮:按了从下面出来六个"需要",选一个就告诉对方
export function NudgeButton() {
  const { user, partner, partnerName } = useProfile()
  const { rows, load } = useNudges('home_nudge_button')
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(null)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  if (!rows || !partner) return null
  const other = partnerName ?? 'ta'
  const mine = rows.find((r) => r.from_user === user.id)

  async function send(kind) {
    setSent(kind)
    const { error } = await supabase.from('nudges').insert({ kind })
    if (!error) load()
    // 按钮亮一下"已告诉 ta",再自己收起来
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setSent(null)
      setOpen(false)
    }, 900)
  }

  return (
    <>
      <button className="nudge-open" onClick={() => setOpen(true)} aria-label="我现在需要">
        需要
      </button>
      {open && (
        <Sheet title="我现在需要…" onClose={() => setOpen(false)}>
          <div className="nudge-grid">
            {NUDGES.map((n) => (
              <button key={n.kind} className={`nudge-chip${sent === n.kind ? ' is-sent' : ''}`} disabled={Boolean(sent)} onClick={() => send(n.kind)}>
                {sent === n.kind ? `已告诉${other}` : n.label}
              </button>
            ))}
          </div>
          {mine && (
            <p className="nudge-muted nudge-status">
              上一次说了「{nudgeLabel(mine.kind)}」· {mine.acked_at ? `${other}收到了` : `${other}还没看到`}
            </p>
          )}
        </Sheet>
      )}
    </>
  )
}
