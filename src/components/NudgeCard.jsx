import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { haptic } from '../lib/haptic'
import { useRealtime } from '../lib/useRealtime'
import { useProfile } from '../lib/ProfileContext'
import { NUDGES, nudgeLabel } from '../lib/nudges'
import { timeLabel } from '../lib/dates'
import Sheet from './Sheet'
import { vanish } from '../lib/vanish'
import './NudgeCard.css'

const WINDOW_HOURS = 12 // 只看最近 12 小时的(昨晚的"想抱抱",今天下午就不用再显示)

// 最近 12 小时的"需要";rows 是 null = 还没运行 nudges.sql,整个功能藏起来。
// 首页调用一次,把结果传给 NudgeBanner 和 NudgeButton(两个共用,不用各拿一次)
export function useNudges() {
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
  useRealtime('home_nudges', ['nudges'], load)

  return { rows, setRows, load }
}

// 首页最上面:对方说"需要安慰"之类的,还没按收到就一直在,按了就收起来
export function NudgeBanner({ nudges }) {
  const { partner, partnerName } = useProfile()
  const { rows, setRows } = nudges
  if (!rows || !partner) return null
  // ta 还没被回"收到"的全部(新的在前)。ta 可能连按了好几个,要一次全部回
  const waiting = rows.filter((r) => r.from_user === partner.id && !r.acked_at)
  if (waiting.length === 0) return null
  const latest = waiting[0]
  // 好几个就一起写:想抱抱、想打电话(同一个按了几次只写一次)
  const kinds = [...new Set(waiting.map((r) => nudgeLabel(r.kind)))].join('、')

  async function ack() {
    haptic()
    const ackedAt = new Date().toISOString()
    const ids = waiting.map((r) => r.id)
    const mark = (value) => (list) => list.map((r) => (ids.includes(r.id) ? { ...r, acked_at: value } : r))
    // 存进数据库 + 提示慢慢淡出(下面的滑上来补位),两件事一起做。
    // 注意:supabase 的请求要 await(或 .then)才会真的送出去,只写一行不会送!
    const [{ error }] = await Promise.all([
      supabase.from('nudges').update({ acked_at: ackedAt }).in('id', ids),
      vanish('nudge-banner', () => setRows(mark(ackedAt))),
    ])
    // 没存成功(例如没网络):放回来,可以再按一次
    if (error) setRows(mark(null))
  }

  return (
    <div className="nudge-incoming" data-vanish="nudge-banner">
      <span className="nudge-incoming-text">
        <strong>
          {partnerName ?? 'ta'} {kinds}
        </strong>
        <span className="nudge-muted">{timeLabel(latest.created_at)}</span>
      </span>
      <button className="nudge-ack" onClick={ack}>
        收到
      </button>
    </div>
  )
}

// "想你"旁边的小圆按钮:按了从下面出来六个"需要",选一个就告诉对方
export function NudgeButton({ nudges }) {
  const { user, partner, partnerName } = useProfile()
  const { rows, setRows } = nudges
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(null)
  const [failed, setFailed] = useState(false) // 没送出去(例如没网络)
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  if (!rows || !partner) return null
  const other = partnerName ?? 'ta'
  const mine = rows.find((r) => r.from_user === user.id)

  async function send(kind) {
    haptic()
    setSent(kind)
    setFailed(false)
    const { data, error } = await supabase.from('nudges').insert({ kind }).select().single()
    if (error) {
      // 没送出去:不要假装"已告诉",让人可以再按一次
      setSent(null)
      setFailed(true)
      return
    }
    // 直接把新的那一条放进列表("上一次说了…"马上更新),不用再去拿一次
    if (data) setRows((list) => [data, ...(list ?? [])])
    // 按钮亮一下"已告诉 ta",再自己收起来(按一下 × :面板会往下滑走,不是突然不见)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setSent(null)
      const close = document.querySelector('.nudge-sheet .sheet-close')
      if (close) close.click()
      else setOpen(false)
    }, 900)
  }

  return (
    <>
      <button className="nudge-open" onClick={() => setOpen(true)} aria-label="我现在需要">
        需要
      </button>
      {open && (
        <Sheet title="我现在需要…" className="nudge-sheet" onClose={() => setOpen(false)}>
          <div className="nudge-grid">
            {NUDGES.map((n) => (
              <button key={n.kind} className={`nudge-chip${sent === n.kind ? ' is-sent' : ''}`} disabled={Boolean(sent)} onClick={() => send(n.kind)}>
                {sent === n.kind ? `已告诉${other}` : n.label}
              </button>
            ))}
          </div>
          {failed && <p className="sheet-error nudge-status">没送出去,检查一下网络再按一次</p>}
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
