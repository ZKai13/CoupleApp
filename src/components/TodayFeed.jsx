import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useRealtime } from '../lib/useRealtime'
import { useCachedState } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { buildFeed } from '../lib/todayFeed'
import { statusLabel } from '../lib/moods'
import { partsLabel } from '../lib/workouts'
import { nudgeLabel } from '../lib/nudges'
import { timeLabel, todayStr } from '../lib/dates'
import Avatar from './Avatar'
import { Knot } from './Graphics'
import './TodayFeed.css'

const SHOW = 5 // 平常只显示最新的几条,其他按"全部"才展开

// 首页"今天发生了什么":两个人今天做了什么,排成一条时间线
function TodayFeed() {
  const { user, displayName, partnerName, getProfile } = useProfile()
  const [data, setData] = useCachedState('home:feed', null, { daily: true })
  const [all, setAll] = useState(false)

  async function load() {
    const day = todayStr()
    const midnight = new Date()
    midnight.setHours(0, 0, 0, 0)
    const since = midnight.toISOString()
    // 表还没建(还没运行那个 SQL)的就当作没有,不影响其他的
    const rows = (res) => (res.error ? [] : (res.data ?? []))
    const [photos, statuses, expenses, workouts, notes, miss, nudges, answers, letters, deposits, goals] = await Promise.all([
      supabase.from('daily_photos').select('id, user_id, created_at').eq('day', day),
      supabase.from('daily_status').select('user_id, mood, updated_at').eq('day', day),
      supabase.from('expenses').select('id, paid_by, title, amount_cents, created_at').eq('is_private', false).gte('created_at', since),
      supabase.from('workouts').select('id, user_id, parts, created_at').eq('day', day),
      supabase.from('notes').select('added_by, created_at').gte('created_at', since),
      supabase.from('miss_you').select('from_user, created_at').gte('created_at', since),
      supabase.from('nudges').select('id, from_user, kind, created_at').gte('created_at', since),
      supabase.rpc('answer_status', { since: day }),
      // 对方今天写的信(还没到日子,只知道"有一封")+ 我自己写的
      supabase.rpc('sealed_letters'),
      supabase.from('saving_deposits').select('id, user_id, goal_id, amount_cents, created_at').gte('created_at', since),
      supabase.from('saving_goals').select('id, title'),
    ])
    setData({
      photos: rows(photos),
      statuses: rows(statuses),
      expenses: rows(expenses),
      workouts: rows(workouts),
      notes: rows(notes),
      miss: rows(miss),
      nudges: rows(nudges),
      answers: rows(answers).filter((a) => a.day === day),
      letters: rows(letters).filter((l) => l.created_at >= since),
      deposits: rows(deposits),
      goals: rows(goals),
    })
  }

  useRealtime(
    'home_feed',
    ['daily_photos', 'daily_status', 'expenses', 'workouts', 'notes', 'miss_you', 'nudges', 'daily_answers', 'saving_deposits'],
    load,
  )

  if (!data) return null
  const feed = buildFeed(data, {
    name: (id) => (id === user.id ? displayName : (getProfile(id)?.name ?? partnerName ?? 'ta')),
    status: (v) => statusLabel(v),
    parts: (p) => partsLabel(p),
    nudge: (k) => nudgeLabel(k),
    goal: (id) => data.goals.find((g) => g.id === id)?.title ?? '存钱',
  })
  if (feed.length === 0) return null
  const shown = all ? feed : feed.slice(0, SHOW)

  return (
    <section className="home-card today-feed home-later">
      <h2 className="home-card-title">
        <Knot width={26} />
        今天发生了
      </h2>
      <ol className="today-feed-list">
        {shown.map((item, i) => (
          <li
            key={item.key}
            // 按"全部"多出来的那几条:一条接一条淡入,看得出是新冒出来的
            className={`today-feed-item${i >= SHOW ? ' is-extra' : ''}`}
            style={i >= SHOW ? { '--i': i - SHOW } : undefined}
          >
            <Avatar url={getProfile(item.who)?.avatar_url} name={item.name} size={26} />
            <span className="today-feed-text">
              <strong>{item.name}</strong> {item.text}
            </span>
            {item.at && <span className="today-feed-time">{timeLabel(item.at)}</span>}
          </li>
        ))}
      </ol>
      {feed.length > SHOW && (
        <button type="button" className="today-feed-more" onClick={() => setAll(!all)}>
          {all ? '收起' : `全部 ${feed.length} 条`}
        </button>
      )}
    </section>
  )
}

export default TodayFeed
