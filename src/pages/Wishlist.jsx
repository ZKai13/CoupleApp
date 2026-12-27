import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { useProfile } from '../lib/ProfileContext'
import { resizeToFit } from '../lib/image'
import { parseDate } from '../lib/dates'
import { useSignedUrls } from '../lib/storage'
import { mapsUrl } from '../lib/maps'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
// 空状态、页面的留白沿用购物清单的样式
import './Shopping.css'
import './Wishlist.css'
import { Doodle, Icon } from '../components/Graphics'
import { vanish } from '../lib/vanish'
import Sheet from '../components/Sheet'
import SegmentPill from '../components/SegmentPill'
import { useEnterAnimation, useSwapIn } from '../lib/motion'
import { haptic } from '../lib/haptic'
import { handoffMemory } from '../lib/memoryHandoff'
import { useNavigate } from 'react-router-dom'

// 两类心愿。value 对应数据库 category 字段(要和 supabase/wishlist.sql 里的一致)。
// 以前的"想去"(place)搬去恋爱地图了(supabase/places.sql)
const CATEGORIES = [
  { value: 'food', label: '想吃', doneLabel: '吃过了' },
  { value: 'movie', label: '想看', doneLabel: '看过了' },
]

// 人均价位(只有"想吃"用)。value 对应数据库 price_range 字段(要和 supabase/wishlist_price_area.sql 里的一致)
const PRICES = [
  { value: '20-40', label: 'RM20-40' },
  { value: '40-60', label: 'RM40-60' },
  { value: '60-80', label: 'RM60-80' },
  { value: '80+', label: 'RM80以上' },
]
const priceLabel = (value) => PRICES.find((p) => p.value === value)?.label

// 判断两个地区是不是同一个:大小写、前后空格、多打的空格、全角半角都不算区别。
// 所以 "bangsar"、"Bangsar "、"BANGSAR" 都算同一个
const areaKey = (area) => area.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')

// 电影上映日期怎么显示:11 月 7 日 上映(不是今年的,前面加年份)
function releaseLabel(dateStr) {
  const d = parseDate(dateStr)
  const year = d.getFullYear() === new Date().getFullYear() ? '' : `${d.getFullYear()} 年 `
  return `${year}${d.getMonth() + 1} 月 ${d.getDate()} 日 上映`
}

// 每个心愿的照片存在 wishlist 存储桶里,固定叫 "心愿id/photo.jpg":换照片就是覆盖,不会留下旧文件
const photoPath = (id) => `${id}/photo.jpg`

// 存储桶是私人的,数据库里的 photo_url 只用来表示"有照片"和"第几版"(后面的 ?v=时间)。
// 显示时拿 "路径?v=版本" 去领临时网址:换了照片版本就变,两边手机都会重新领,不会看到旧图
const photoKey = (item) => `${photoPath(item.id)}?v=${item.photo_url.split('?v=')[1] ?? ''}`

function Wishlist() {
  const { getProfile } = useProfile()
  // 换页再回来,先显示上次的清单,新的在背景拿;loaded = 有东西可以显示了没(没有就显示骨架屏)
  const [items, setItems, loaded, setLoaded] = useCachedList('page:wishlist')
  // 刚新增的那一项:从小一点长出来(打开页面时原本就有的不动)
  useEnterAnimation(items, loaded, 'wish-')
  // 每张照片能打开的临时网址:{ photoKey: 网址 }
  const photoUrls = useSignedUrls('wishlist', items.filter((item) => item.photo_url).map(photoKey))
  const [askMemory, setAskMemory] = useState(null) // 刚标"吃过了"的那一样:问要不要记成回忆
  const navigate = useNavigate()
  const [category, setCategory] = useState('food')
  // 换分页:白色底块滑过去,下面的内容淡进来
  const tabsRef = useSwapIn(category)
  const [priceFilter, setPriceFilter] = useState(null) // 筛选:只看这个价位(null = 不筛)
  const [areaFilter, setAreaFilter] = useState(null) // 筛选:只看这个地区
  const [error, setError] = useState('')
  const [picked, setPicked] = useState(null) // "今天吃什么"抽到的那一家;null = 面板没开
  const [rolling, setRolling] = useState(false) // 正在"摇"(名字快速跳动)
  const timer = useRef(null)

  // 添加/编辑面板。editing:正在改的那条心愿;新建时是 { isNew: true }。null = 面板没开
  const [editing, setEditing] = useState(null)
  const [editName, setEditName] = useState('')
  const [editLocation, setEditLocation] = useState('')
  const [viewing, setViewing] = useState(false) // 全屏看大图
  const [editPrice, setEditPrice] = useState(null)
  const [editArea, setEditArea] = useState('')
  const [editRelease, setEditRelease] = useState('') // 电影的上映日期,格式 2026-11-07;空 = 没填
  const [showLocation, setShowLocation] = useState(false) // 具体位置那一栏默认收起,点"+ 添加位置"才展开
  // 照片先留在手机里,点"保存"才一起上传:这样中途取消不会留下东西
  const [photoBlob, setPhotoBlob] = useState(null) // 新选的照片(已经缩小好了)
  const [photoPreview, setPhotoPreview] = useState(null) // 面板里显示的照片(新选的,或者原来的)
  const [photoRemoved, setPhotoRemoved] = useState(false) // 点了"移除"
  const [sheetError, setSheetError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false) // 点过一次"删除",等第二次确认
  const fileInput = useRef(null)

  const current = CATEGORIES.find((c) => c.value === category)

  async function loadItems() {
    const { data, error } = await supabase
      .from('wishlist_items')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方加了、勾了,这边马上变
    const channel = supabase
      .channel('wishlist_items_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'wishlist_items' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  // 离开页面时,别让"摇一摇"的计时器还在跑
  useEffect(() => () => clearInterval(timer.current), [])

  // 换分类时把筛选清掉:"想吃"的价位筛选,到了"想去"就没意义了
  function changeCategory(value) {
    setCategory(value)
    setPriceFilter(null)
    setAreaFilter(null)
  }

  async function toggleDone(item) {
    const { error } = await supabase
      .from('wishlist_items')
      .update({ is_done: !item.is_done })
      .eq('id', item.id)
    if (error) setError(error.message)
    // 刚标"吃过了 / 看过了":问一句要不要顺手记成回忆
    else if (!item.is_done) setAskMemory(item)
    loadItems()
  }

  // 记成回忆:名字、照片、地方带去回忆页的新建面板
  function toMemory(item) {
    handoffMemory({
      title: item.name,
      tag: item.category === 'food' ? '美食' : '日常',
      description: item.location || null,
      photoUrl: item.photo_url ? photoUrls[photoKey(item)] : null,
    })
    setAskMemory(null)
    navigate('/memories')
  }

  // ---- 添加/编辑面板 ----
  // 新选的照片在手机上是一个临时网址,用完要释放,不然一直占着内存
  function releasePreview() {
    if (photoBlob && photoPreview) URL.revokeObjectURL(photoPreview)
  }

  function openSheet(item) {
    releasePreview()
    setEditing(item ?? { isNew: true })
    setEditName(item?.name ?? '')
    setEditLocation(item?.location ?? '')
    setShowLocation(Boolean(item?.location))
    setEditPrice(item?.price_range ?? null)
    setEditArea(item?.area ?? '')
    setEditRelease(item?.release_date ?? '')
    setViewing(false)
    setPhotoBlob(null)
    setPhotoPreview(item?.photo_url ? photoUrls[photoKey(item)] : null)
    setPhotoRemoved(false)
    setSheetError('')
    setConfirmDelete(false)
  }

  function closeSheet() {
    releasePreview()
    setViewing(false)
    setEditing(null)
  }

  async function pickPhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = '' // 清掉,这样下次选同一张也会触发
    if (!file) return
    setSheetError('')
    try {
      const blob = await resizeToFit(file, 1080)
      releasePreview()
      setPhotoBlob(blob)
      setPhotoPreview(URL.createObjectURL(blob))
      setPhotoRemoved(false)
    } catch (err) {
      setSheetError(err.message)
    }
  }

  function removePhoto() {
    releasePreview()
    setPhotoBlob(null)
    setPhotoPreview(null)
    setPhotoRemoved(true)
  }

  // 把缩小好的照片传上去,返回它的网址
  async function uploadPhoto(id) {
    const path = photoPath(id)
    const { error } = await supabase.storage.from('wishlist').upload(path, photoBlob, { upsert: true, contentType: 'image/jpeg' })
    if (error) throw error
    // 存进数据库的是"有照片 + 第几版"的标记(桶是私人的,这个网址本身打不开)。
    // 文件名每次都一样,所以后面加个时间当版本号,两边手机看到版本变了就会重新领网址
    const { data } = supabase.storage.from('wishlist').getPublicUrl(path)
    return `${data.publicUrl}?v=${Date.now()}`
  }

  async function saveSheet(e) {
    e.preventDefault()
    const name = editName.trim()
    if (!name || busy) return
    setBusy(true)
    setSheetError('')

    try {
      // 电影不需要位置
      const fields = {
        name,
        location: category === 'movie' ? null : editLocation.trim() || null,
        area: category === 'movie' || !editArea.trim() ? null : areaLabel(editArea.trim()),
        price_range: category === 'food' ? editPrice : null,
        release_date: category === 'movie' ? editRelease || null : null,
      }

      if (editing.isNew) {
        // 先新增,拿到数据库给的编号;有照片的话,再用这个编号当文件夹名上传
        const { data, error } = await supabase
          .from('wishlist_items')
          .insert({ ...fields, category })
          .select('id')
          .single()
        if (error) throw error
        if (photoBlob) {
          const photo_url = await uploadPhoto(data.id)
          const { error: photoError } = await supabase.from('wishlist_items').update({ photo_url }).eq('id', data.id)
          if (photoError) throw photoError
        }
      } else {
        let photo_url = editing.photo_url ?? null
        if (photoBlob) {
          photo_url = await uploadPhoto(editing.id)
        } else if (photoRemoved) {
          photo_url = null
          supabase.storage.from('wishlist').remove([photoPath(editing.id)]) // 文件删不掉也没关系,不影响显示
        }
        const { error } = await supabase.from('wishlist_items').update({ ...fields, photo_url }).eq('id', editing.id)
        if (error) throw error
      }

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
    const { error } = await supabase.from('wishlist_items').delete().eq('id', editing.id)
    if (error) {
      setSheetError(error.message)
      return
    }
    if (editing.photo_url) supabase.storage.from('wishlist').remove([photoPath(editing.id)])
    const id = editing.id
    closeSheet()
    // 删掉的那张心愿卡慢慢模糊、消失,下面的滑上来
    await vanish(`wish-${id}`, () => setItems((list) => list.filter((x) => x.id !== id)))
    loadItems()
  }

  // 只看现在这一类;分成"还没做"和"做过了"两组
  const inCategory = items.filter((item) => item.category === category)
  // 以前用过的地区(去重):做成筛选按钮,也做成面板里的快捷选项
  // (同一个地区只留一个,用最早那条心愿的写法;其他写法归到它名下)
  const areaLabels = new Map()
  inCategory.forEach((item) => {
    if (item.area && !areaLabels.has(areaKey(item.area))) areaLabels.set(areaKey(item.area), item.area)
  })
  const areas = [...areaLabels.values()]
  const areaLabel = (area) => areaLabels.get(areaKey(area)) ?? area
  // 按筛选条件,只留下符合的
  const visible = inCategory.filter(
    (item) => (!priceFilter || item.price_range === priceFilter) && (!areaFilter || (item.area && areaKey(item.area) === areaKey(areaFilter))),
  )
  const todo = visible.filter((item) => !item.is_done)
  if (category === 'movie') {
    todo.sort((a, b) => (a.release_date ?? '9999').localeCompare(b.release_date ?? '9999'))
  }
  const done = visible.filter((item) => item.is_done)

  // 今天吃什么:从"想吃"里还没吃过的随机抽一家。
  // 先让名字快速跳几下(像抽签),最后停在抽中的那一家;再抽一次时不会抽到同一家
  function draw(previousId) {
    const pool = todo.length > 1 ? todo.filter((item) => item.id !== previousId) : todo
    const winner = pool[Math.floor(Math.random() * pool.length)]
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    clearInterval(timer.current)
    if (reduce) {
      setPicked(winner)
      return
    }
    setRolling(true)
    let ticks = 0
    timer.current = setInterval(() => {
      ticks += 1
      if (ticks >= 8) {
        clearInterval(timer.current)
        setPicked(winner)
        setRolling(false)
      } else {
        setPicked(todo[Math.floor(Math.random() * todo.length)])
      }
    }, 70)
  }

  function closePicked() {
    clearInterval(timer.current)
    setRolling(false)
    setPicked(null)
  }

  // 一张卡片:有照片就铺在最上面(价位 / 做过了 贴在照片右上角);下面是名字、位置;最底下一行是谁加的 + "标记吃过了"
  function renderItem(item) {
    const adder = getProfile(item.added_by)
    const price = priceLabel(item.price_range)
    const tag = item.is_done ? current.doneLabel : price
    const meta = [!item.photo_url && price, item.area && areaLabel(item.area), item.release_date && releaseLabel(item.release_date)].filter(Boolean)

    return (
      <li key={item.id} className={`wish-card${item.is_done ? ' is-done' : ''}`} data-vanish={`wish-${item.id}`}>
        <button className="wish-card-main" onClick={() => openSheet(item)}>
          {item.photo_url && (
            <span className="wish-photo-wrap">
              <img className="wish-photo" src={photoUrls[photoKey(item)]} alt="" loading="lazy" />
              {tag && <span className={`wish-tag${item.is_done ? ' is-done' : ''}`}>{tag}</span>}
            </span>
          )}
          <span className="wish-name">{item.name}</span>
          {meta.length > 0 && <span className="wish-meta">{meta.join(' · ')}</span>}
          {item.location && <span className="wish-location">{item.location}</span>}
        </button>
        <div className="wish-card-foot">
          <span title={adder?.name || ''}>
            <Avatar url={adder?.avatar_url} name={adder?.name} size={24} />
          </span>
          <button
            className={`wish-done${item.is_done ? ' is-on' : ''}`}
            aria-pressed={item.is_done}
            aria-label={item.is_done ? `${current.doneLabel}(再点一下取消)` : `标记${current.doneLabel}`}
            onClick={() => toggleDone(item)}
          >
            {item.is_done ? current.doneLabel : `标记${current.doneLabel}`}
          </button>
        </div>
      </li>
    )
  }

  // 瀑布流:两列,每张放进"目前比较短"的那一列(有照片的卡片算高一点)
  function masonry(list) {
    const cols = [[], []]
    const heights = [0, 0]
    for (const item of list) {
      const i = heights[0] <= heights[1] ? 0 : 1
      cols[i].push(item)
      heights[i] += (item.photo_url ? 2 : 1) + (item.location ? 0.3 : 0)
    }
    return (
      <div className="wish-masonry">
        {cols.map((col, i) => (
          <ul key={i} className="wish-list">
            {col.map(renderItem)}
          </ul>
        ))}
      </div>
    )
  }

  const doneCount = inCategory.filter((item) => item.is_done).length

  return (
    <div className="shopping-page wish-page">
      <TopNav title="一起吃一起看" back />

      <div ref={tabsRef} className="seg-track wish-segmented" role="tablist">
          <SegmentPill index={CATEGORIES.findIndex((c) => c.value === category)} count={CATEGORIES.length} />
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            role="tab"
            aria-selected={category === c.value}
            className={`wish-segment${category === c.value ? ' is-on' : ''}`}
            onClick={() => {
                // 换到别的分页:轻轻震一下
                if (c.value !== category) haptic()
                changeCategory(c.value)
              }}
          >
            <Icon name={c.value} /> {c.label}
          </button>
        ))}
      </div>

      {/* 右下角悬浮的"+"(和记账页一样):单手拿手机,大拇指一点就能加一个 */}
      <button className="fab" onClick={() => openSheet(null)} aria-label={`添加${current.label}`}>
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {/* 筛选:价位(只有想吃)、地区。点一下只看这一类,再点一下取消;"今天吃什么"也只从筛出来的里面抽 */}
      {category !== 'movie' && inCategory.length > 0 && (
        <div className="wish-filters">
          {category === 'food' && (
            <div className="wish-chips" role="group" aria-label="价位">
              <button className={`wish-chip${!priceFilter ? ' is-on' : ''}`} onClick={() => setPriceFilter(null)}>
                全部
              </button>
              {PRICES.map((p) => (
                <button
                  key={p.value}
                  className={`wish-chip${priceFilter === p.value ? ' is-on' : ''}`}
                  aria-pressed={priceFilter === p.value}
                  onClick={() => setPriceFilter(priceFilter === p.value ? null : p.value)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {areas.length > 0 && (
            <div className="wish-chips" role="group" aria-label="地区">
              <button className={`wish-chip${!areaFilter ? ' is-on' : ''}`} onClick={() => setAreaFilter(null)}>
                全部
              </button>
              {areas.map((a) => (
                <button
                  key={a}
                  className={`wish-chip${areaFilter === a ? ' is-on' : ''}`}
                  aria-pressed={areaFilter === a}
                  onClick={() => setAreaFilter(areaFilter === a ? null : a)}
                >
                  {a}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 一起做过几个;"抽一家" = 今天吃什么(只从筛出来、还没吃的里面抽) */}
      {inCategory.length > 0 && (
        <div className="wish-summary">
          <span>
            一起{current.doneLabel.replace('过了', '过')} <b>{doneCount}</b> {category === 'food' ? '家' : '部'}
          </span>
          {category === 'food' && todo.length > 0 && (
            <button className="wish-draw" onClick={() => draw(null)}>
              <Icon name="dice" size={18} />
              抽一家
            </button>
          )}
        </div>
      )}

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {/* 还在加载:两张灰色卡片,上面是照片的位置,下面是名字和地点 */}
      {!loaded && (
        <ul className="wish-list" aria-hidden="true">
          {[0, 1].map((i) => (
            <li key={i} className="wish-card">
              <span className="skeleton wish-photo-skeleton" />
              <span className="wish-skeleton-text">
                <span className="skeleton skeleton-line" style={{ width: i ? '45%' : '60%' }} />
                <span className="skeleton skeleton-line is-sub" />
              </span>
            </li>
          ))}
        </ul>
      )}

      {loaded && inCategory.length === 0 && (
        <div className="shopping-empty">
          <Doodle kind="sparkle" size={40} className="shopping-empty-heart" />
          点右下角的 + 加一个吧
        </div>
      )}

      {inCategory.length > 0 && visible.length === 0 && <div className="shopping-empty">没有符合的</div>}

      {todo.length > 0 && masonry(todo)}

      {done.length > 0 && (
        <>
          <h2 className="wish-section-label">
            {current.doneLabel} · {done.length}
          </h2>
          {masonry(done)}
        </>
      )}

      {/* 添加/编辑面板:名字、照片、位置(编辑时还有删除) */}
      {editing && (
        <Sheet title={<><Icon name={current.value} /> {current.label}</>} label={editing.isNew ? '添加心愿' : '编辑心愿'} onClose={closeSheet}>
          <form className="wish-form" onSubmit={saveSheet}>
            {/* 手机上点"添加照片"会让你选:拍一张,或者从相册里选 */}
            <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
            {photoPreview ? (
              <div>
                {/* 照片按原来的比例完整显示;点一下,全屏看大图 */}
                <button type="button" className="wish-photo-button" onClick={() => setViewing(true)} aria-label="查看大图">
                  <img className="wish-photo-edit" src={photoPreview} alt="" />
                </button>
                <div className="wish-photo-actions">
                  <button type="button" className="wish-link" onClick={() => fileInput.current.click()}>
                    更换照片
                  </button>
                  <button type="button" className="wish-link" onClick={removePhoto}>
                    移除
                  </button>
                </div>
              </div>
            ) : (
              <button type="button" className="wish-photo-add" onClick={() => fileInput.current.click()}>
                <Icon name="camera" /> 添加照片
              </button>
            )}

            <input
              className="sheet-input"
              value={editName}
              maxLength={50}
              placeholder="名字"
              aria-label="名字"
              onChange={(e) => setEditName(e.target.value)}
            />
            {/* 上映日期:只有电影。选填 */}
            {category === 'movie' && (
              <div>
                <p className="wish-field-label">上映日期</p>
                <div className="wish-date-row">
                  <input
                    className="sheet-input"
                    type="date"
                    value={editRelease}
                    aria-label="上映日期"
                    onChange={(e) => setEditRelease(e.target.value)}
                  />
                  {editRelease && (
                    <button type="button" className="wish-link" onClick={() => setEditRelease('')}>
                      清除
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 人均价位:只有想吃。点一个选上,再点一下取消 */}
            {category === 'food' && (
              <div>
                <p className="wish-field-label">人均价位</p>
                <div className="wish-chips wish-chips-wrap" role="radiogroup" aria-label="人均价位">
                  {PRICES.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      role="radio"
                      aria-checked={editPrice === p.value}
                      className={`wish-chip${editPrice === p.value ? ' is-on' : ''}`}
                      onClick={() => setEditPrice(editPrice === p.value ? null : p.value)}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 地区:第一次自己打,以后以前用过的会变成小按钮,点一下就选上(写法也不会不一致) */}
            {category !== 'movie' && (
              <div>
                <input
                  className="sheet-input"
                  value={editArea}
                  maxLength={40}
                  placeholder="地区"
                  aria-label="地区"
                  onChange={(e) => setEditArea(e.target.value)}
                />
                {areas.length > 0 && (
                  <div className="wish-chips wish-chips-wrap wish-area-suggest">
                    {areas.map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={`wish-chip${editArea.trim() && areaKey(editArea) === areaKey(a) ? ' is-on' : ''}`}
                        onClick={() => setEditArea(editArea.trim() && areaKey(editArea) === areaKey(a) ? '' : a)}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 想去、想吃才有位置;电影没有 */}
            {category !== 'movie' && (
              <>
                {showLocation ? (
                  <input
                    className="sheet-input"
                    value={editLocation}
                    maxLength={300}
                    placeholder="店名、地址,或粘贴地图链接"
                    aria-label="位置"
                    onChange={(e) => setEditLocation(e.target.value)}
                  />
                ) : (
                  <button type="button" className="wish-link wish-link-left" onClick={() => setShowLocation(true)}>
                    + 添加位置(选填)
                  </button>
                )}
                {/* 只有填了位置才有地图按钮("想吃火锅"这种还没想好去哪家的,就不显示) */}
                {editLocation.trim() && (
                  <a
                    className="sheet-secondary wish-maps"
                    href={mapsUrl(editLocation)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    在地图打开
                  </a>
                )}
              </>
            )}

            {sheetError && <p className="sheet-error" role="alert">{sheetError}</p>}

            <button className="sheet-primary wish-save" type="submit" disabled={!editName.trim() || busy}>
              {busy ? '保存中...' : editing.isNew ? '添加' : '保存'}
            </button>
            {!editing.isNew && (
              <button type="button" className="wish-delete-link" onClick={deleteEditing}>
                {confirmDelete ? '再点一次,确定删除' : '删除这个心愿'}
              </button>
            )}
          </form>
        </Sheet>
      )}

      {/* 全屏看大图:黑底,照片完整显示,点哪里都关闭 */}
      {viewing &&
        photoPreview &&
        createPortal(
          <div className="wish-viewer" role="dialog" aria-modal="true" aria-label="大图" onClick={() => setViewing(false)}>
            <img src={photoPreview} alt="" />
            <button className="wish-viewer-close" aria-label="关闭" onClick={() => setViewing(false)}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M2 2l10 10M12 2L2 12" />
              </svg>
            </button>
          </div>,
          document.body,
        )}

      {/* 今天吃什么:抽中的那一家 */}
      {picked && (
        <Sheet label="今天吃什么" onClose={closePicked} header={false}>
          <p className="wish-result" aria-live="polite">
            {picked.name}
          </p>
          <div className="wish-result-actions">
            <button className="sheet-secondary" onClick={() => draw(picked.id)} disabled={rolling || todo.length < 2}>
              再抽一次
            </button>
            <button className="sheet-primary" onClick={closePicked} disabled={rolling}>
              就这个
            </button>
          </div>
        </Sheet>
      )}

      {/* 刚标"吃过了 / 看过了":要不要顺手记成回忆 */}
      {askMemory && (
        <Sheet title="记成回忆?" onClose={() => setAskMemory(null)}>
          <p className="wish-memory-text">{askMemory.name}的名字和照片会先帮你填好</p>
          <div className="wish-result-actions">
            <button className="sheet-secondary" onClick={() => setAskMemory(null)}>
              不用
            </button>
            <button className="sheet-primary" onClick={() => toMemory(askMemory)}>
              记成回忆
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

export default Wishlist
