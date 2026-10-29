import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { todayStr } from '../lib/dates'
import { partsLabel } from '../lib/workouts'
import Avatar from './Avatar'
import './FitnessCard.css'

// 首页"今天的健身":两个人今天练了什么、收到几次加油,点一下去健身页
function FitnessCard() {
  const { user, profile, partner, displayName, partnerName } = useProfile()
  const [rows, setRows] = useState(null) // 今天的打卡;null = 还在加载

  useEffect(() => {
    function load() {
      supabase
        .from('workouts')
        .select('user_id, parts, workout_cheers(id)')
        .eq('day', todayStr())
        .then(({ data }) => setRows(data ?? []))
    }
    load()

    // 实时同步:对方一打卡、一加油,首页马上变
    const channel = supabase
      .channel('home_workouts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workouts' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'workout_cheers' }, load)
      .subscribe()

    // app 在后台过了午夜,回来时换成新的一天
    function onVisible() {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  // 上下的顺序和"今天的状态"一样
  const people = [
    { id: user.id, name: displayName, avatarUrl: profile.avatar_url },
    partner && { id: partner.id, name: partnerName, avatarUrl: partner.avatar_url },
  ].filter(Boolean)
  if (partner && LEFT_USER_ID === partner.id) people.reverse()

  // home-question 只是拿它的"不要蓝字下划线"
  return (
    <Link to="/fitness" className="home-card home-question">
      <h2 className="home-card-title">💪 今天的健身</h2>
      {people.map((p) => {
        const workout = rows?.find((row) => row.user_id === p.id)
        const cheers = workout?.workout_cheers.length ?? 0
        return (
          <span key={p.id} className="fitcard-row">
            <Avatar url={p.avatarUrl} name={p.name} size={24} />
            {rows === null ? (
              <span className="skeleton fitcard-skeleton" aria-hidden="true" />
            ) : workout ? (
              <span className="fitcard-text">练了 {partsLabel(workout.parts)}</span>
            ) : (
              <span className="fitcard-text is-empty">还没练</span>
            )}
            {cheers > 0 && <span className="fitcard-cheers">👏 {cheers}</span>}
          </span>
        )
      })}
    </Link>
  )
}

export default FitnessCard
