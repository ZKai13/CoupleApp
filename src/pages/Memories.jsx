import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { takeMemory } from '../lib/memoryHandoff'
import { resizeToFit } from '../lib/image'
import { removePhotos, uploadPhoto, usePhotos } from '../lib/storage'
import TopNav from '../components/TopNav'
// 空状态、页面留白沿用购物清单;面板里的按钮、全屏看图沿用心愿清单
import './Shopping.css'
import './Wishlist.css'
import './Memories.css'
import { Icon } from '../components/Graphics'
import { PlacesMap } from '../components/PlaceMaps'
import { vanish } from '../lib/vanish'
import Sheet, { SheetClose } from '../components/Sheet'
import SegmentPill from '../components/SegmentPill'
import { useEnterAnimation, useSwapIn } from '../lib/motion'
import { haptic } from '../lib/haptic'

const MAX_PHOTOS = 9

// 今天的日期,格式 2026-10-27(新回忆的日期默认是今天)
function todayStr() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// 标签:选填。要和 supabase/memories_tag.sql 对应的 tag 字段一起用
const TAGS = ['日常', '约会', '旅行', '特别时刻', '美食']

// 卡片上的日期:2026.10.27
const dayLabel = (dateStr) => dateStr.replaceAll('-', '.')

// 相册按月分组:[{ month: '2026-11', items }],新的月份在前(items 已经是新的在前)
function byMonth(list) {
  const groups = []
  for (const item of list) {
    const month = item.happened_on.slice(0, 7)
    const last = groups[groups.length - 1]
    if (last?.month === month) last.items.push(item)
    else groups.push({ month, items: [item] })
  }
  return groups
}

const monthTitle = (month) => {
  const [y, m] = month.split('-').map(Number)
  return `${y} 年 ${m} 月`
}

function Memories() {
  // 换页再回来,先显示上次的清单,新的在背景拿;loaded = 有东西可以显示了没(没有就显示骨架屏)
  const [items, setItems, loaded, setLoaded] = useCachedList('page:memories')
  // 刚新增的那一项:从小一点长出来(打开页面时原本就有的不动)
  useEnterAnimation(items, loaded, 'mem-')
  const [error, setError] = useState('')
  // 正在看哪一条(存编号而不是整条:对方改了这条,实时同步后这里看到的也是新的)。
  // 从首页"那年今天"点进来时,网址是 /memories?open=编号,一进来就打开那条
  const [searchParams] = useSearchParams()
  const [viewingId, setViewingId] = useState(() => searchParams.get('open'))
  const [tagFilter, setTagFilter] = useState(null) // 筛选:只看这个标签(null = 全部)
  const [view, setView] = useState('album') // 'album' = 相册,'map' = 地图(恋爱地图里"去过"的地方)
  // 换分页:白色底块滑过去,下面的内容淡进来
  const tabsRef = useSwapIn(view)
  const [places, setPlaces] = useState(null) // 去过的地方;null = 还没拿(第一次切到地图才拿)
  const navigate = useNavigate()

  // 添加/编辑面板。editing:正在改的那条;新建时是 { isNew: true }。null = 没开
  const [editing, setEditing] = useState(null)
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [description, setDescription] = useState('')
  const [tag, setTag] = useState(null)
  // 面板里的照片。已有的:{ path, url };新选的(还没上传):{ blob, url }
  const [photos, setPhotos] = useState([])
  const [sheetError, setSheetError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [viewer, setViewer] = useState(null) // 全屏看图:{ urls, index }
  const fileInput = useRef(null)
  const viewerRef = useRef(null)
  // 照片放在私人存储桶,每张都要领"临时门票"网址才能显示:{ 路径: 网址 }。格子里用小图,全屏才用原图
  const { full: photoUrls, thumb: thumbUrls } = usePhotos('memories', items.flatMap((item) => item.photos))

  async function loadItems() {
    const { data, error } = await supabase
      .from('memories')
      .select('*')
      .order('happened_on', { ascending: false })
      .order('created_at', { ascending: false })

    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方加了回忆,这边马上看到
    const channel = supabase
      .channel('memories_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memories' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 第一次切到地图:拿恋爱地图里去过的地方
  useEffect(() => {
    if (view !== 'map' || places) return
    supabase
      .from('places')
      .select('id, name, lat, lng, status')
      .eq('status', 'been')
      .then(({ data, error }) => {
        if (error) setError(error.message)
        setPlaces(data ?? [])
      })
  }, [view, places])

  // 打开全屏后,直接滑到点的那一张
  useEffect(() => {
    if (viewer && viewerRef.current) viewerRef.current.scrollLeft = viewer.index * viewerRef.current.clientWidth
  }, [viewer])

  // 新选的照片在手机上是临时网址,用完要释放
  function releaseTemp(list) {
    list.forEach((p) => p.blob && URL.revokeObjectURL(p.url))
  }

  function openSheet(item) {
    releaseTemp(photos)
    setEditing(item ?? { isNew: true })
    setTitle(item?.title ?? '')
    setDate(item?.happened_on ?? todayStr())
    setDescription(item?.description ?? '')
    setTag(item?.tag ?? null)
    setPhotos((item?.photos ?? []).map((path) => ({ path, url: thumbUrls[path] })))
    setSheetError('')
    setConfirmDelete(false)
  }

  // 从「一起吃一起看」按"记成回忆"过来:打开新建面板,名字、标签、照片都先填好
  useEffect(() => {
    const draft = takeMemory()
    if (!draft) return
    openSheet(null)
    setTitle(draft.title ?? '')
    setTag(draft.tag ?? null)
    setDescription(draft.description ?? '')
    if (draft.photoUrl) {
      fetch(draft.photoUrl)
        .then((r) => r.blob())
        .then((file) => resizeToFit(file, 1080))
        .then((blob) => setPhotos([{ blob, url: URL.createObjectURL(blob) }]))
        .catch(() => {}) // 照片拿不到就算了,自己再选
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function closeSheet() {
    releaseTemp(photos)
    setPhotos([])
    setViewer(null)
    setEditing(null)
  }

  async function pickPhotos(e) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_PHOTOS - photos.length)
    e.target.value = '' // 清掉,这样下次选同一张也会触发
    if (files.length === 0) return
    setSheetError('')
    try {
      const added = []
      for (const file of files) {
        const blob = await resizeToFit(file, 1080)
        added.push({ blob, url: URL.createObjectURL(blob) })
      }
      setPhotos((prev) => [...prev, ...added])
    } catch (err) {
      setSheetError(err.message)
    }
  }

  function removePhoto(index) {
    const p = photos[index]
    if (p.blob) URL.revokeObjectURL(p.url)
    setPhotos(photos.filter((_, i) => i !== index))
  }

  async function saveSheet(e) {
    e.preventDefault()
    const name = title.trim()
    if (!name || !date || busy) return
    setBusy(true)
    setSheetError('')

    try {
      const fields = { title: name, happened_on: date, description: description.trim() || null, tag }
      let id = editing.id
      if (editing.isNew) {
        // 先新增,拿到数据库给的编号,再用它当文件夹名上传照片
        const { data, error } = await supabase.from('memories').insert(fields).select('id').single()
        if (error) throw error
        id = data.id
        // 文字已经存进去了:面板从"新建"变成"编辑这条"。
        // 这样如果下面照片上传失败,再点保存只会更新这条,不会又多建一条一样的
        setEditing({ id, photos: [] })
      }

      // 新照片上传,拼出最终的路径列表(顺序就是面板里的顺序)
      const paths = []
      for (const p of photos) {
        if (p.path) {
          paths.push(p.path)
          continue
        }
        const path = `${id}/${Date.now()}-${paths.length}.jpg`
        await uploadPhoto('memories', path, p.blob)
        paths.push(path)
      }

      const { error } = await supabase.from('memories').update({ ...fields, photos: paths }).eq('id', id)
      if (error) throw error

      // 被移除的照片从存储桶删掉;删不掉也不影响显示
      const removed = (editing.photos ?? []).filter((path) => !paths.includes(path))
      removePhotos('memories', removed)

      closeSheet()
      loadItems()
    } catch (err) {
      setSheetError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // 删除要点两次:第一次按钮变成"再点一次",防止手滑
  async function deleteEditing() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const { error } = await supabase.from('memories').delete().eq('id', editing.id)
    if (error) {
      setSheetError(error.message)
      return
    }
    removePhotos('memories', editing.photos ?? [])
    const id = editing.id
    setViewingId(null)
    closeSheet()
    // 删掉的那条回忆慢慢模糊、消失,下面的滑上来
    await vanish(`mem-${id}`, () => setItems((list) => list.filter((x) => x.id !== id)))
    loadItems()
  }

  // 找不到(比如被对方删了)就是 undefined,查看面板自然就不显示
  const viewing = items.find((item) => item.id === viewingId)

  // 筛选只列出真的用过的标签(按 TAGS 的顺序),没用过的不占位置
  const usedTags = TAGS.filter((t) => items.some((item) => item.tag === t))
  // 选中的标签最后一条被删了(或改了标签),就当作没筛,自动回到"全部"
  const activeTag = usedTags.includes(tagFilter) ? tagFilter : null
  const visible = activeTag ? items.filter((item) => item.tag === activeTag) : items

  return (
    <div className="shopping-page mem-page">
      <TopNav title="回忆" back />

      <div ref={tabsRef} className="seg-track wish-segmented mem-tabs" role="tablist" aria-label="怎么看">
          <SegmentPill index={['album', 'map'].indexOf(view)} count={2} />
        {[
          { value: 'album', label: '相册' },
          { value: 'map', label: '地图' },
        ].map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={view === t.value}
            className={`wish-segment${view === t.value ? ' is-on' : ''}`}
            onClick={() => {
                // 换到别的分页:轻轻震一下
                if (t.value !== view) haptic()
                setView(t.value)
              }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {/* 还在加载:先放六格灰色的方块 */}
      {view === 'album' && !loaded && (
        <ul className="mem-grid mem-grid-skeleton" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="skeleton mem-skeleton" />
          ))}
        </ul>
      )}

      {view === 'album' && loaded && items.length === 0 && !error && (
        <div className="shopping-empty">
          <span className="gfx-polaroid shopping-empty-heart memories-empty-polaroid">
            <span className="gfx-polaroid-blank" />
          </span>
          点右下角的 + 记下第一件事吧
        </div>
      )}

      {view === 'album' && usedTags.length > 0 && (
        <div className="wish-chips mem-filters" role="group" aria-label="标签">
          <button className={`wish-chip${!activeTag ? ' is-on' : ''}`} onClick={() => setTagFilter(null)}>
            全部
          </button>
          {usedTags.map((t) => (
            <button
              key={t}
              className={`wish-chip${activeTag === t ? ' is-on' : ''}`}
              aria-pressed={activeTag === t}
              onClick={() => setTagFilter(activeTag === t ? null : t)}
            >
              {t}
            </button>
          ))}
        </div>
      )}

      {view === 'map' ? (
        <div className="mem-map">
          {places === null ? (
            <span className="skeleton mem-map-skeleton" aria-hidden="true" />
          ) : (
            <>
              <PlacesMap places={places} selectedId={null} onSelect={(id) => navigate(`/map?open=${id}`)} />
              <span className="mem-map-count">一起去过 {places.length} 个地方</span>
            </>
          )}
        </div>
      ) : (
        byMonth(visible).map((group, gi) => (
          // 第一个月份以外的:滑到附近才排版(content-visibility),省下打开时的工夫
          <section key={group.month} className={`mem-month${gi > 0 ? ' is-later' : ''}`}>
            <div className="mem-month-head">
              <h2 className="mem-month-title">{monthTitle(group.month)}</h2>
              <span className="mem-month-count">{group.items.length} 个回忆</span>
            </div>
            {/* 依序贴上的动画只给第一个月份(看得到的那些);下面的直接出现,不然二三十张同时动画会顿一下 */}
            <ul className={`mem-grid${gi === 0 ? ' stagger-in' : ''}`}>
              {group.items.map((item) => (
                <li key={item.id} data-vanish={`mem-${item.id}`}>
                  <button
                    className={`mem-tile${item.photos.length ? '' : ' is-text'}`}
                    onClick={() => setViewingId(item.id)}
                    aria-label={`${dayLabel(item.happened_on)} ${item.title}`}
                  >
                    {item.photos.length > 0 && <img src={thumbUrls[item.photos[0]]} alt="" loading="lazy" decoding="async" />}
                    {item.photos.length > 1 && <span className="mem-count">{item.photos.length}</span>}
                    <span className="mem-tile-label">
                      <span className="mem-tile-date">{item.happened_on.slice(5).replace('-', '/')}</span>
                      <span className="mem-tile-title">{item.title}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <button className="fab" onClick={() => openSheet(null)} aria-label="添加回忆">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {/* 查看一条回忆:点卡片先打开这里,想改再点"编辑"。编辑面板开着时先不显示它 */}
      {viewing &&
        !editing && (
        <Sheet
          label={viewing.title}
          onClose={() => setViewingId(null)}
          header={
            <div className="sheet-header mem-view-header">
              <span className="mem-top">
                <span className="mem-date">{dayLabel(viewing.happened_on)}</span>
                {viewing.tag && <span className="mem-tag">{viewing.tag}</span>}
              </span>
              <span className="mem-view-actions">
                <button className="mem-view-edit" onClick={() => openSheet(viewing)}>
                  编辑
                </button>
                <SheetClose onClose={() => setViewingId(null)} />
              </span>
            </div>
          }
        >
          <h2 className="mem-view-title">{viewing.title}</h2>

          {viewing.photos.length > 0 && (
            // 只有一张就放大一整行,多张就三个一排
            <div className={`mem-thumbs mem-view-photos${viewing.photos.length === 1 ? ' is-single' : ''}`}>
              {viewing.photos.map((path, i) => (
                <button
                  key={path}
                  className="mem-thumb mem-thumb-img"
                  onClick={() => setViewer({ urls: viewing.photos.map((p) => photoUrls[p]), index: i })}
                  aria-label="查看大图"
                >
                  <img src={(viewing.photos.length === 1 ? photoUrls : thumbUrls)[path]} alt="" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}

          {viewing.description && <p className="mem-view-desc">{viewing.description}</p>}
        </Sheet>
      )}

      {editing && (
        <Sheet title={editing.isNew ? '新回忆' : '编辑回忆'} label={editing.isNew ? '添加回忆' : '编辑回忆'} onClose={closeSheet}>
          <form className="wish-form" onSubmit={saveSheet}>
            {/* 一次可以选好几张 */}
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={pickPhotos} />
            <div className="mem-thumbs">
              {photos.map((p, i) => (
                <div key={p.path ?? p.url} className="mem-thumb">
                  <button
                    type="button"
                    className="mem-thumb-img"
                    onClick={() => setViewer({ urls: photos.map((x) => x.url), index: i })}
                    aria-label="查看大图"
                  >
                    <img src={p.url} alt="" />
                  </button>
                  <button type="button" className="mem-thumb-remove" onClick={() => removePhoto(i)} aria-label="移除这张照片">
                    <svg width="10" height="10" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                      <path d="M2 2l10 10M12 2L2 12" />
                    </svg>
                  </button>
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <button type="button" className="mem-thumb mem-thumb-add" onClick={() => fileInput.current.click()} aria-label="添加照片">
                  <Icon name="camera" size={22} />
                </button>
              )}
            </div>

            <input
              className="sheet-input"
              value={title}
              maxLength={60}
              placeholder="标题"
              aria-label="标题"
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              className="sheet-input"
              type="date"
              value={date}
              aria-label="日期"
              onChange={(e) => setDate(e.target.value)}
            />
            <div className="wish-chips wish-chips-wrap" role="radiogroup" aria-label="标签">
              {TAGS.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={tag === t}
                  className={`wish-chip${tag === t ? ' is-on' : ''}`}
                  onClick={() => setTag(tag === t ? null : t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <textarea
              className="sheet-input mem-textarea"
              value={description}
              maxLength={1000}
              rows={3}
              placeholder="简介"
              aria-label="简介"
              onChange={(e) => setDescription(e.target.value)}
            />

            {sheetError && <p className="sheet-error" role="alert">{sheetError}</p>}

            <button className="sheet-primary wish-save" type="submit" disabled={!title.trim() || !date || busy}>
              {busy ? '保存中...' : editing.isNew ? '添加' : '保存'}
            </button>
            {!editing.isNew && (
              <button type="button" className="wish-delete-link" onClick={deleteEditing}>
                {confirmDelete ? '再点一次,确定删除' : '删除这条回忆'}
              </button>
            )}
          </form>
        </Sheet>
      )}

      {/* 全屏看图:左右滑看下一张 */}
      {viewer &&
        createPortal(
          <div className="wish-viewer mem-viewer" role="dialog" aria-modal="true" aria-label="大图">
            <div className="mem-viewer-strip" ref={viewerRef}>
              {/* 用第几张当 key:还没领到网址的照片 url 是空的,不能拿来当 key */}
              {viewer.urls.map((url, i) => (
                <div key={i} className="mem-viewer-slide" onClick={() => setViewer(null)}>
                  <img src={url} alt="" />
                </div>
              ))}
            </div>
            <button className="wish-viewer-close" aria-label="关闭" onClick={() => setViewer(null)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Memories
