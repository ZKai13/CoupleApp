import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import { LEFT_USER_ID } from '../lib/config'
import { useSignedUrls } from '../lib/storage'
import { dayHeading } from '../lib/dates'
import { vanish } from '../lib/vanish'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import { Knot } from '../components/Graphics'
import { DailyPhotoViewer } from '../components/DailyPhoto'
import '../components/DailyPhoto.css'
import './DailyPhotos.css'

// 每天一张:以前每一天,两个人的照片并排(最近的在上面)
function DailyPhotos() {
  const { user, partner, getProfile } = useProfile()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [viewing, setViewing] = useState(null)

  useEffect(() => {
    function load() {
      supabase
        .from('daily_photos')
        .select('*')
        .order('day', { ascending: false })
        .limit(200)
        .then(({ data, error }) => {
          if (error) setError('还没设置好:要先在 Supabase 运行 supabase/daily_photos.sql')
          setRows(data ?? [])
        })
    }
    load()
    const channel = supabase
      .channel('daily_photos_page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'daily_photos' }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  const urls = useSignedUrls('daily', (rows ?? []).map((r) => r.path))

  // 按天分组:左边固定是 LEFT_USER_ID(和首页红线两端一样)
  const leftId = LEFT_USER_ID
  const rightId = user.id === leftId ? partner?.id : user.id
  const days = []
  for (const row of rows ?? []) {
    let group = days[days.length - 1]
    if (!group || group.day !== row.day) {
      group = { day: row.day }
      days.push(group)
    }
    group[row.user_id === leftId ? 'left' : 'right'] = row
  }

  async function remove(photo) {
    const { error } = await supabase.from('daily_photos').delete().eq('id', photo.id)
    if (error) return setError(error.message)
    supabase.storage.from('daily').remove([photo.path])
    setViewing(null)
    await vanish(`daily-${photo.id}`, () => setRows((list) => list.filter((r) => r.id !== photo.id)))
  }

  return (
    <div className="daily-page">
      <TopNav title="每天一张" backTo="/" />
      {error && <p className="daily-error">{error}</p>}

      {rows === null ? (
        <SkeletonRows count={3} height={180} />
      ) : days.length === 0 ? (
        !error && (
          <div className="gfx-empty">
            <Knot width={96} />
            还没有照片
          </div>
        )
      ) : (
        days.map((g) => (
          <section key={g.day} className="daily-day">
            <h2 className="daily-day-title">{dayHeading(g.day)}</h2>
            <div className="daily-pair">
              {[
                [leftId, g.left],
                [rightId, g.right],
              ].map(([id, photo], i) => (
                <button
                  key={id ?? i}
                  type="button"
                  className={`daily-slot${i === 1 ? ' is-right' : ''}`}
                  data-vanish={photo ? `daily-${photo.id}` : undefined}
                  disabled={!photo}
                  onClick={() => setViewing(photo)}
                >
                  <span className="gfx-polaroid daily-polaroid">
                    {photo && urls[photo.path] ? <img src={urls[photo.path]} alt="" loading="lazy" /> : <span className="gfx-polaroid-blank" />}
                  </span>
                  <span className="daily-name">{photo?.caption || (photo ? getProfile(id)?.name : '没拍')}</span>
                </button>
              ))}
            </div>
          </section>
        ))
      )}

      {viewing && (
        <DailyPhotoViewer
          photo={viewing}
          url={urls[viewing.path]}
          name={getProfile(viewing.user_id)?.name ?? ''}
          onClose={() => setViewing(null)}
          onDelete={viewing.user_id === user.id ? () => remove(viewing) : null}
        />
      )}
    </div>
  )
}

export default DailyPhotos
