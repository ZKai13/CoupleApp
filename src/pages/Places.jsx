import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { resizeToFit } from '../lib/image'
import { useSignedUrls } from '../lib/storage'
import { TIP_KINDS, placeMapsUrl, rm, searchPlaces, tipsTotal } from '../lib/places'
import { PickMap, PlacesMap } from '../components/PlaceMaps'
import TopNav from '../components/TopNav'
import { Footprints, Icon } from '../components/Graphics'
import SkeletonRows from '../components/SkeletonRows'
// 空状态沿用购物清单;分段条、照片、面板里的按钮、全屏看图沿用心愿清单
import './Shopping.css'
import './Wishlist.css'
import './Places.css'
import { vanish } from '../lib/vanish'

const FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'want', label: '想去' },
  { value: 'been', label: '去过' },
]

const emptyTip = () => ({ kind: 'sight', name: '', price: '', note: '' })

// 照片和心愿清单放在同一个存储桶,固定叫 "地方id/photo.jpg":换照片就是覆盖
const photoPath = (id) => `${id}/photo.jpg`

function Places() {
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false) // 第一次拿回来了没(还没回来就显示骨架屏)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('all')
  const [viewingId, setViewingId] = useState(null) // 正在看哪一个
  const [focus, setFocus] = useState(null) // 地图要飞去哪里:{ lat, lng }
  const [bigPhoto, setBigPhoto] = useState(null) // 全屏看的照片网址

  // 添加 / 编辑面板。editing:正在改的那个;新建时是 { isNew: true }。null = 没开
  const [editing, setEditing] = useState(null)
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [lat, setLat] = useState(null)
  const [lng, setLng] = useState(null)
  const [status, setStatus] = useState('want')
  const [note, setNote] = useState('')
  const [tips, setTips] = useState([])
  const [photoBlob, setPhotoBlob] = useState(null) // 新选的照片(已经缩小好了)
  const [photoPreview, setPhotoPreview] = useState(null) // 面板里显示的照片(新选的,或者原来的)
  const [photoRemoved, setPhotoRemoved] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null) // 搜索结果;null = 还没搜
  const [searching, setSearching] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [formError, setFormError] = useState('')
  const fileInput = useRef(null)

  // 照片放在私人存储桶,每张都要领"临时门票"网址才能显示
  const photoUrls = useSignedUrls('wishlist', items.filter((p) => p.photo).map((p) => p.photo))

  async function loadItems() {
    const { data, error } = await supabase.from('places').select('*').order('created_at', { ascending: false })
    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
  }

  useEffect(() => {
    loadItems()

    // 实时同步:对方加了地方、写了攻略,这边马上看到
    const channel = supabase
      .channel('places_page')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'places' }, loadItems)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  const shown = items.filter((p) => filter === 'all' || p.status === filter)
  const viewing = items.find((p) => p.id === viewingId)
  const countOf = (value) => (value === 'all' ? items.length : items.filter((p) => p.status === value).length)

  function view(place) {
    setViewingId(place.id)
    if (place.lat != null) setFocus({ lat: place.lat, lng: place.lng })
  }

  // 去过 / 想去 切换(查看面板上的按钮)
  async function toggleStatus(place) {
    const next = place.status === 'been' ? 'want' : 'been'
    setItems((list) => list.map((p) => (p.id === place.id ? { ...p, status: next } : p))) // 先在画面上变,不用等网络
    const { error } = await supabase.from('places').update({ status: next }).eq('id', place.id)
    if (error) {
      setError(error.message)
      loadItems()
    }
  }

  function openSheet(place) {
    if (photoBlob && photoPreview) URL.revokeObjectURL(photoPreview)
    setViewingId(null)
    setEditing(place ?? { isNew: true })
    setName(place?.name ?? '')
    setAddress(place?.address ?? '')
    setLat(place?.lat ?? null)
    setLng(place?.lng ?? null)
    setStatus(place?.status ?? 'want')
    setNote(place?.note ?? '')
    setTips(place?.tips?.length ? place.tips.map((t) => ({ ...t, price: t.price ?? '' })) : [emptyTip()])
    setPhotoBlob(null)
    setPhotoPreview(place?.photo ? photoUrls[place.photo] : null)
    setPhotoRemoved(false)
    setQuery('')
    setResults(null)
    setConfirmDelete(false)
    setFormError('')
  }

  function closeSheet() {
    if (photoBlob && photoPreview) URL.revokeObjectURL(photoPreview)
    setEditing(null)
  }

  async function search(e) {
    e.preventDefault()
    if (!query.trim() || searching) return
    setSearching(true)
    setFormError('')
    try {
      setResults(await searchPlaces(query.trim()))
    } catch (err) {
      setFormError(err.message)
    }
    setSearching(false)
  }

  // 选了一个搜索结果:位置移过去;名字、地址没填的话顺便填上
  function pickResult(r) {
    setLat(r.lat)
    setLng(r.lng)
    if (!name.trim()) setName(r.name.slice(0, 60))
    if (r.address) setAddress(r.address.slice(0, 300))
    setResults(null)
  }

  async function pickPhoto(e) {
    const file = e.target.files[0]
    e.target.value = '' // 清掉,这样下次选同一张也会触发
    if (!file) return
    try {
      const blob = await resizeToFit(file, 1080)
      if (photoBlob && photoPreview) URL.revokeObjectURL(photoPreview)
      setPhotoBlob(blob)
      setPhotoPreview(URL.createObjectURL(blob))
      setPhotoRemoved(false)
    } catch (err) {
      setFormError(err.message)
    }
  }

  function removePhoto() {
    if (photoBlob && photoPreview) URL.revokeObjectURL(photoPreview)
    setPhotoBlob(null)
    setPhotoPreview(null)
    setPhotoRemoved(true)
  }

  // 改攻略里的某一条(field 是 kind / name / price / note)
  function setTip(index, field, value) {
    setTips(tips.map((tip, i) => (i === index ? { ...tip, [field]: value } : tip)))
  }

  async function save(e) {
    e.preventDefault()
    if (!name.trim() || saving) return
    setSaving(true)
    setFormError('')

    // 攻略:没写名字的不要;价格变成数字,没写就是 null
    const cleanTips = tips
      .map((t) => ({ kind: t.kind, name: t.name.trim(), price: t.price === '' ? null : Number(t.price), note: t.note.trim() }))
      .filter((t) => t.name)
    if (cleanTips.some((t) => t.price !== null && !(t.price >= 0))) {
      setFormError('价格只能填数字')
      setSaving(false)
      return
    }

    const fields = {
      name: name.trim(),
      address: address.trim() || null,
      lat,
      lng,
      status,
      note: note.trim() || null,
      tips: cleanTips,
    }

    try {
      let id = editing.id
      if (editing.isNew) {
        const { data, error } = await supabase.from('places').insert(fields).select('id').single()
        if (error) throw error
        id = data.id
        // 文字已经存进去了:面板从"新建"变成"编辑这个"。照片上传失败再点保存,不会多出一个一样的
        setEditing({ id })
      }

      let photo = editing.photo ?? null
      if (photoBlob) {
        const { error } = await supabase.storage
          .from('wishlist')
          .upload(photoPath(id), photoBlob, { upsert: true, contentType: 'image/jpeg' })
        if (error) throw error
        photo = `${photoPath(id)}?v=${Date.now()}` // 版本号变了,两边手机都会重新领照片网址
      } else if (photoRemoved) {
        photo = null
        supabase.storage.from('wishlist').remove([photoPath(id)]) // 删不掉也不影响显示
      }

      const { error } = await supabase.from('places').update({ ...fields, photo }).eq('id', id)
      if (error) throw error

      closeSheet()
      loadItems()
      if (lat != null) setFocus({ lat, lng })
    } catch (err) {
      setFormError(err.message)
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    const { error } = await supabase.from('places').delete().eq('id', editing.id)
    if (error) {
      setFormError(error.message)
      return
    }
    if (editing.photo) supabase.storage.from('wishlist').remove([photoPath(editing.id)])
    const id = editing.id
    closeSheet()
    // 删掉的那个地方慢慢模糊、消失,下面的滑上来
    await vanish(`place-${id}`, () => setItems((list) => list.filter((x) => x.id !== id)))
    loadItems()
  }

  // 列表卡片下面那一行:几条攻略、大概要花多少;还没放到地图上的提醒一下
  function summary(place) {
    const parts = []
    if (place.tips.length > 0) parts.push(`${place.tips.length} 条攻略`)
    const total = tipsTotal(place.tips)
    if (total > 0) parts.push(`大概 ${rm(total)}`)
    return parts.join(' · ')
  }

  return (
    <div className="shopping-page places-page">
      <TopNav title="恋爱地图" backTo="/more" />

      <button className="fab" onClick={() => openSheet(null)} aria-label="加一个地方">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      <PlacesMap places={shown} selectedId={viewingId} onSelect={(id) => view(items.find((p) => p.id === id))} focus={focus} />

      <div className="wish-segmented" role="tablist" aria-label="筛选">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            role="tab"
            aria-selected={filter === f.value}
            className={`wish-segment${filter === f.value ? ' is-on' : ''}`}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
            {loaded && ` ${countOf(f.value)}`}
          </button>
        ))}
      </div>

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {!loaded && <SkeletonRows count={3} height={64} lead={12} lines={2} className="places-skeleton" />}

      {loaded && items.length === 0 && !error && (
        <div className="shopping-empty">
          <Footprints className="shopping-empty-heart" />
          点右下角的 + 放上第一个想一起去的地方
        </div>
      )}

      {shown.length > 0 && (
        <ul className="places-list">
          {shown.map((place) => (
            <li key={place.id} data-vanish={`place-${place.id}`}>
              <button className={`places-card${place.id === viewingId ? ' is-on' : ''}`} onClick={() => view(place)}>
                <span className={`places-dot is-${place.status}`} aria-hidden="true">
                  {place.status === 'been' ? '♥' : ''}
                </span>
                <span className="places-card-text">
                  <span className="places-card-name">{place.name}</span>
                  {place.lat == null ? (
                    <span className="places-card-sub is-warn">
                    <Icon name="pin" /> 还没放到地图上
                  </span>
                  ) : (
                    summary(place) && <span className="places-card-sub">{summary(place)}</span>
                  )}
                </span>
                {place.photo && <img className="places-card-photo" src={photoUrls[place.photo]} alt="" loading="lazy" />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* 查看一个地方:照片、地址、攻略(按分类)、大概要花多少 */}
      {viewing &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setViewingId(null)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label={viewing.name} onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">{viewing.name}</h2>
                <span className="places-view-actions">
                  <button className="places-edit" onClick={() => openSheet(viewing)}>
                    编辑
                  </button>
                  <button className="sheet-close" onClick={() => setViewingId(null)} aria-label="关闭">
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M2 2l10 10M12 2L2 12" />
                    </svg>
                  </button>
                </span>
              </div>

              <div className="places-view">
                {viewing.photo && (
                  <button className="wish-photo-button" onClick={() => setBigPhoto(photoUrls[viewing.photo])} aria-label="查看大图">
                    <img className="wish-photo-edit" src={photoUrls[viewing.photo]} alt="" />
                  </button>
                )}

                <div className="places-view-row">
                  <button
                    className={`places-status${viewing.status === 'been' ? ' is-been' : ''}`}
                    onClick={() => toggleStatus(viewing)}
                    aria-pressed={viewing.status === 'been'}
                  >
                    {viewing.status === 'been' ? '去过了 ♥' : '想去 · 点一下标成去过'}
                  </button>
                  <a className="places-maps" href={placeMapsUrl(viewing)} target="_blank" rel="noreferrer">
                    在地图打开
                  </a>
                </div>

                {viewing.address && <p className="places-address">
                <Icon name="pin" /> {viewing.address}
              </p>}
                {viewing.note && <p className="places-note">{viewing.note}</p>}

                {tipsTotal(viewing.tips) > 0 && (
                  <p className="places-total">
                    加起来大概 <strong>{rm(tipsTotal(viewing.tips))}</strong>
                  </p>
                )}

                {TIP_KINDS.map((kind) => {
                  const list = viewing.tips.filter((t) => t.kind === kind.value)
                  if (list.length === 0) return null
                  return (
                    <section key={kind.value} className="places-tips">
                      <h3 className="places-tips-title">
                        <Icon name={kind.value} /> {kind.label}
                      </h3>
                      <ul className="places-tips-list">
                        {list.map((tip, i) => (
                          <li key={i} className="places-tip">
                            <span className="places-tip-text">
                              <span className="places-tip-name">{tip.name}</span>
                              {tip.note && <span className="places-tip-note">{tip.note}</span>}
                            </span>
                            {tip.price != null && <span className="places-tip-price">{tip.price === 0 ? '免费' : rm(tip.price)}</span>}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })}

                {viewing.tips.length === 0 && !viewing.note && (
                  <button className="places-add-tips" onClick={() => openSheet(viewing)}>
                    + 写攻略(景点、美食、住宿、交通)
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}

      {/* 添加 / 编辑一个地方 */}
      {editing &&
        createPortal(
          <div className="sheet-scrim" onClick={closeSheet}>
            <div
              className="sheet"
              role="dialog"
              aria-modal="true"
              aria-label={editing.isNew ? '加一个地方' : '编辑地方'}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="sheet-header">
                <h2 className="sheet-title">{editing.isNew ? '想一起去哪里?' : '编辑'}</h2>
                <button className="sheet-close" onClick={closeSheet} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>

              {/* 搜地点:是一个单独的小表单,按键盘的"搜索"只会搜,不会保存整个地方 */}
              <form className="places-search" onSubmit={search}>
                <input
                  className="sheet-input"
                  type="search"
                  enterKeyHint="search"
                  value={query}
                  placeholder="搜地点,或在地图上点一下"
                  aria-label="搜地点"
                  onChange={(e) => setQuery(e.target.value)}
                />
                <button className="sheet-primary places-search-button" type="submit" disabled={!query.trim() || searching}>
                  {searching ? '...' : '搜索'}
                </button>
              </form>
              {results && (
                <ul className="places-results">
                  {results.length === 0 && <li className="places-results-empty">找不到,换个说法试试,或直接在地图上点</li>}
                  {results.map((r, i) => (
                    <li key={i}>
                      <button type="button" className="places-result" onClick={() => pickResult(r)}>
                        <span className="places-result-name">{r.name}</span>
                        {r.address && <span className="places-result-address">{r.address}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <PickMap
                lat={lat}
                lng={lng}
                onPick={(a, b) => {
                  setLat(a)
                  setLng(b)
                }}
              />

              <form className="wish-form places-form" onSubmit={save}>
                <input
                  className="sheet-input"
                  value={name}
                  maxLength={60}
                  placeholder="名字,比如:槟城"
                  aria-label="名字"
                  onChange={(e) => setName(e.target.value)}
                />
                <input
                  className="sheet-input"
                  value={address}
                  maxLength={300}
                  placeholder="地址或地图链接(选填)"
                  aria-label="地址"
                  onChange={(e) => setAddress(e.target.value)}
                />

                <div className="wish-segmented" role="radiogroup" aria-label="想去还是去过">
                  {FILTERS.slice(1).map((f) => (
                    <button
                      key={f.value}
                      type="button"
                      role="radio"
                      aria-checked={status === f.value}
                      className={`wish-segment${status === f.value ? ' is-on' : ''}`}
                      onClick={() => setStatus(f.value)}
                    >
                      {f.value === 'been' ? '去过 ♥' : f.label}
                    </button>
                  ))}
                </div>

                <input ref={fileInput} type="file" accept="image/*" hidden onChange={pickPhoto} />
                {photoPreview ? (
                  <div>
                    <button type="button" className="wish-photo-button" onClick={() => setBigPhoto(photoPreview)} aria-label="查看大图">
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
                  <button type="button" className="wish-photo-add places-photo-add" onClick={() => fileInput.current.click()}>
                    <Icon name="camera" /> 添加照片
                  </button>
                )}

                <textarea
                  className="sheet-input places-textarea"
                  value={note}
                  maxLength={1000}
                  rows={2}
                  placeholder="备注(选填)"
                  aria-label="备注"
                  onChange={(e) => setNote(e.target.value)}
                />

                <span className="sheet-label places-label">攻略</span>
                {tips.map((tip, i) => (
                  <div key={i} className="places-tip-edit">
                    <select
                      className="sheet-input places-tip-kind"
                      value={tip.kind}
                      aria-label={`第 ${i + 1} 条是什么`}
                      onChange={(e) => setTip(i, 'kind', e.target.value)}
                    >
                      {TIP_KINDS.map((k) => (
                        <option key={k.value} value={k.value}>
                          <Icon name={k.value} /> {k.label}
                        </option>
                      ))}
                    </select>
                    <input
                      className="sheet-input"
                      value={tip.name}
                      maxLength={100}
                      placeholder="名字"
                      aria-label={`第 ${i + 1} 条的名字`}
                      onChange={(e) => setTip(i, 'name', e.target.value)}
                    />
                    <button
                      type="button"
                      className="places-tip-remove"
                      aria-label={`删掉第 ${i + 1} 条`}
                      onClick={() => setTips(tips.filter((_, j) => j !== i))}
                    >
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M2 2l10 10M12 2L2 12" />
                      </svg>
                    </button>
                    <input
                      className="sheet-input places-tip-price"
                      value={tip.price}
                      inputMode="decimal"
                      placeholder="RM"
                      aria-label={`第 ${i + 1} 条的参考价格`}
                      onChange={(e) => setTip(i, 'price', e.target.value.replace(/[^\d.]/g, ''))}
                    />
                    <input
                      className="sheet-input places-tip-note-input"
                      value={tip.note}
                      maxLength={200}
                      placeholder="备注,比如:每人 / 一晚 / 要预约"
                      aria-label={`第 ${i + 1} 条的备注`}
                      onChange={(e) => setTip(i, 'note', e.target.value)}
                    />
                  </div>
                ))}
                <button type="button" className="places-add-tip" onClick={() => setTips([...tips, emptyTip()])}>
                  + 加一条攻略
                </button>

                {formError && <p className="sheet-error" role="alert">{formError}</p>}

                <button className="sheet-primary wish-save" type="submit" disabled={!name.trim() || saving}>
                  {saving ? '保存中...' : editing.isNew ? '放上地图' : '保存'}
                </button>
                {!editing.isNew && (
                  <button type="button" className="wish-delete-link" onClick={remove}>
                    {confirmDelete ? '再点一次,确定删除' : '删除这个地方'}
                  </button>
                )}
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* 全屏看照片,点一下关掉 */}
      {bigPhoto &&
        createPortal(
          <div className="wish-viewer" role="dialog" aria-modal="true" aria-label="大图" onClick={() => setBigPhoto(null)}>
            <img src={bigPhoto} alt="" />
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Places
