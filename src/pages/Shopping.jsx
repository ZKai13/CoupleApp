import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useCachedList } from '../lib/cache'
import { haptic } from '../lib/haptic'
import { useProfile } from '../lib/ProfileContext'
import { useSignedUrls } from '../lib/storage'
import { resizeToFit } from '../lib/image'
import { useSwapIn } from '../lib/motion'
import { useLongPress } from '../lib/longPress'
import { vanish } from '../lib/vanish'
import { boughtRecently, formatRM, itemIcon, linkLabel, normalizeLink, sameName, tripCount } from '../lib/shopping'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import SegmentPill from '../components/SegmentPill'
import MoneyInput from '../components/MoneyInput'
import Sheet from '../components/Sheet'
import { Doodle, Seal, WavyDivider } from '../components/Graphics'
import './Shopping.css'

// 购物清单,三个分页:
//   一起:日用品,一格一格的;点一下 = 买到了,掉到下面「最近买过」;要再买就点回来。全部买齐盖一个章
//   我想买 / ta 想买:想买的东西,一张一张的卡片(照片、价钱、链接);入手了盖章。对方的只能看,可以按"我也喜欢"
// 需要运行 supabase/shopping_wants.sql(没跑之前「一起」照常能用)

const RECENT_MAX = 12 // 「最近买过」最多放几格

const short = (iso) => {
  const d = new Date(iso)
  return `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`
}

function Icon({ d, size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

function Shopping() {
  const { user, partner, partnerName, getProfile } = useProfile()
  // 换页再回来,先显示上次的清单,新的在背景拿;loaded = 有东西可以显示了没(没有就显示骨架屏)
  const [items, setItems, loaded, setLoaded] = useCachedList('page:shopping')
  const [error, setError] = useState('')
  const [tab, setTab] = useState('together') // together / mine / theirs
  const tabsRef = useSwapIn(tab)
  const [query, setQuery] = useState('') // 「一起」上面的输入框:打字 = 加一样,也会在「最近买过」里找
  const [finished, setFinished] = useState(false) // 刚刚把最后一样买到:印章"盖"下去
  const [holding, setHolding] = useState(null) // 长按的那一格(问要不要删)
  const [editing, setEditing] = useState(null) // 想买的东西:正在加 / 改的那一样({} = 新的)

  async function loadItems() {
    const { data, error } = await supabase.from('shopping_items').select('*').order('created_at', { ascending: true })
    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
  }

  useEffect(() => {
    loadItems()
    // 实时同步:对方加了、买到了,这边马上看得到
    const channel = supabase
      .channel('shopping_items_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items' }, loadItems)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [])

  // 还没运行 shopping_wants.sql 的旧资料没有 kind:都算「一起」
  const together = items.filter((i) => (i.kind ?? 'together') === 'together')
  const todo = together.filter((i) => !i.is_bought)
  const recent = together
    .filter((i) => i.is_bought)
    .sort((a, b) => new Date(b.bought_at ?? b.created_at) - new Date(a.bought_at ?? a.created_at))
  const shownRecent = (query.trim() ? recent.filter((i) => i.name.toLowerCase().includes(query.trim().toLowerCase())) : recent).slice(0, RECENT_MAX)
  const doneNow = boughtRecently(together)

  // ---- 一起 ----
  async function addTogether(e) {
    e.preventDefault()
    const name = query.trim()
    if (!name) return
    setQuery('')
    setError('')
    // 「最近买过」里有一样名字一样的:放回来就好,不要多一格
    const old = recent.find((i) => sameName(i.name, name))
    if (old) return markBought(old, false)
    if (todo.some((i) => sameName(i.name, name))) return // 已经在要买里了
    const { error } = await supabase.from('shopping_items').insert({ name })
    if (error) setError(error.message)
    loadItems()
  }

  // 买到了 / 再买一次
  async function markBought(item, bought) {
    haptic()
    const patch = { is_bought: bought, bought_at: bought ? new Date().toISOString() : null }
    const last = bought && todo.length === 1 && todo[0].id === item.id
    // 那一格慢慢淡掉,其他的滑过来补位;然后出现在另一区
    await vanish(`shop-${item.id}`, () => setItems((list) => list.map((x) => (x.id === item.id ? { ...x, ...patch } : x))))
    if (last) setFinished(true)
    if (!bought) setFinished(false)
    let { error } = await supabase.from('shopping_items').update(patch).eq('id', item.id)
    // 还没运行 shopping_wants.sql:没有 bought_at 这一栏,先只存买了没
    if (error && /bought_at/.test(error.message)) ({ error } = await supabase.from('shopping_items').update({ is_bought: bought }).eq('id', item.id))
    if (error) setError(error.message)
    loadItems()
  }

  async function removeItem(item) {
    setHolding(null)
    setEditing(null)
    const { error } = await supabase.from('shopping_items').delete().eq('id', item.id)
    if (error) return setError(error.message)
    if (item.photo) supabase.storage.from('shopping').remove([item.photo.split('?')[0]]) // 删不掉也没关系
    await vanish(`shop-${item.id}`, () => setItems((list) => list.filter((x) => x.id !== item.id)))
    loadItems()
  }

  // ---- 想买的 ----
  const wants = items.filter((i) => i.kind === 'want')
  const owner = tab === 'mine' ? user.id : partner?.id
  const shownWants = wants
    .filter((i) => i.added_by === owner)
    .sort((a, b) => (a.is_bought === b.is_bought ? new Date(b.bought_at ?? b.created_at) - new Date(a.bought_at ?? a.created_at) : a.is_bought ? 1 : -1))
  const wantLeft = shownWants.filter((i) => !i.is_bought)
  const wantTotal = wantLeft.reduce((sum, i) => sum + (i.price_cents ?? 0), 0)
  const photoUrls = useSignedUrls('shopping', wants.filter((i) => i.photo).map((i) => i.photo))

  async function toggleLike(item) {
    haptic()
    setItems((list) => list.map((x) => (x.id === item.id ? { ...x, liked: !item.liked } : x)))
    const { error } = await supabase.from('shopping_items').update({ liked: !item.liked }).eq('id', item.id)
    if (error) setError(error.message)
  }

  // "变成心愿":送到小心愿,暗示对方;价钱、链接写进心愿的"多说几句"
  async function makeWish(item) {
    haptic()
    const note = [item.note, item.price_cents ? formatRM(item.price_cents) : null, item.link].filter(Boolean).join(' · ').slice(0, 200) || null
    const { error } = await supabase.from('wishes').insert({ title: item.name.slice(0, 60), note })
    if (error) return setError(/wishes/.test(error.message) ? '要先运行 wishes.sql 才能变成心愿' : error.message)
    await supabase.from('shopping_items').update({ wished_at: new Date().toISOString() }).eq('id', item.id)
    loadItems()
  }

  const tabs = [
    { value: 'together', label: '一起' },
    { value: 'mine', label: '我想买' },
    ...(partner ? [{ value: 'theirs', label: `${partnerName}想买` }] : []),
  ]

  return (
    <div className="shopping-page">
      <TopNav title="购物清单" back />

      <div ref={tabsRef} className="segmented seg-track shopping-tabs" role="tablist" aria-label="清单">
        <SegmentPill index={tabs.findIndex((t) => t.value === tab)} count={tabs.length} />
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            className={`segment${tab === t.value ? ' is-on' : ''}`}
            onClick={() => {
              if (t.value !== tab) haptic()
              setTab(t.value)
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}
      {!loaded && <SkeletonRows count={4} height={92} className="shopping-skeleton" />}

      {loaded && tab === 'together' && (
        <section className="shopping-together">
          <form className="shopping-add" onSubmit={addTogether}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="加一样,或找以前买过的"
              aria-label="加一样"
              enterKeyHint="done"
            />
          </form>

          <div className="shopping-head">
            <h2>要买</h2>
            {todo.length > 0 && (
              <span className="shopping-left">
                还差 <b>{todo.length}</b> 样
                {doneNow > 0 && <ProgressRing value={doneNow / (doneNow + todo.length)} />}
              </span>
            )}
          </div>

          {todo.length > 0 ? (
            <div className="shopping-grid">
              {todo.map((item) => (
                <Tile key={item.id} item={item} adder={getProfile(item.added_by)} me={user.id} onTap={() => markBought(item, true)} onHold={() => setHolding(item)} />
              ))}
            </div>
          ) : recent.length > 0 ? (
            // 都买齐了:盖一个章
            <div className="shopping-done">
              <Doodle kind="sparkle" size={20} className="shopping-spark is-a" />
              <Doodle kind="sparkle" size={14} className="shopping-spark is-b" />
              <Seal number="买齐了" unit={short(recent[0].bought_at ?? recent[0].created_at)} size={124} stamp={finished} className="shopping-seal" />
              {tripCount(together) > 1 && <p>这次一起买了 {tripCount(together)} 样</p>}
            </div>
          ) : (
            <div className="shopping-empty">
              <Doodle kind="check" size={40} className="shopping-empty-icon" />
              在上面打要买的东西
            </div>
          )}

          {shownRecent.length > 0 && (
            <>
              <WavyDivider className="shopping-wavy" />
              <div className="shopping-head">
                <h2>最近买过</h2>
                <span className="shopping-hint">点一下再买</span>
              </div>
              <div className="shopping-grid">
                {shownRecent.map((item) => (
                  <Tile key={item.id} item={item} old onTap={() => markBought(item, false)} onHold={() => setHolding(item)} />
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {loaded && tab !== 'together' && (
        <section className={`shopping-wants${tab === 'theirs' ? ' is-theirs' : ''}`}>
          {wantLeft.length > 0 && (
            <p className="shopping-total">
              <span>{tab === 'mine' ? '还想买' : `${partnerName}还想买`} {wantLeft.length} 样</span>
              {wantTotal > 0 && (
                <span>
                  加起来<b>{formatRM(wantTotal)}</b>
                </span>
              )}
            </p>
          )}
          {shownWants.length === 0 && (
            <div className="shopping-empty">
              <Doodle kind="heart" size={40} className="shopping-empty-icon" />
              {tab === 'mine' ? '看到想买的,点右下角的 + 记下来' : `${partnerName}还没有想买的`}
            </div>
          )}
          {shownWants.map((item, i) => (
            <WantCard
              key={item.id}
              item={item}
              index={i}
              mine={tab === 'mine'}
              partnerName={partnerName}
              photoUrl={item.photo ? photoUrls[item.photo] : null}
              onOpen={() => setEditing(item)}
              onWish={() => makeWish(item)}
              onLike={() => toggleLike(item)}
            />
          ))}
        </section>
      )}

      {tab === 'mine' && (
        <button className="fab" onClick={() => setEditing({})} aria-label="加一样想买的">
          <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M8 2v12M2 8h12" />
          </svg>
        </button>
      )}

      {/* 长按一格:问要不要删 */}
      {holding && (
        <Sheet title={holding.name} onClose={() => setHolding(null)}>
          <button type="button" className="shopping-delete-btn" onClick={() => removeItem(holding)}>
            从清单删掉
          </button>
        </Sheet>
      )}

      {editing && (
        <WantSheet
          item={editing}
          userId={user.id}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            loadItems()
          }}
          onDelete={() => removeItem(editing)}
        />
      )}
    </div>
  )
}

// 「要买」旁边的小圆环:这一趟买了几成(虚线是还没买的)
function ProgressRing({ value }) {
  const r = 12.5
  const c = 2 * Math.PI * r
  return (
    <svg className="shopping-ring" width="30" height="30" viewBox="0 0 30 30" fill="none" strokeLinecap="round" aria-hidden="true">
      <circle cx="15" cy="15" r={r} className="shopping-ring-track" strokeWidth="1.4" strokeDasharray="3 3" />
      <circle cx="15" cy="15" r={r} className="shopping-ring-fill" strokeWidth="2" strokeDasharray={`${c * value} ${c}`} transform="rotate(-90 15 15)" />
    </svg>
  )
}

// 一格:要买的(粉色,角落是谁加的)/ 最近买过的(虚线)。点一下切换,长按问要不要删
function Tile({ item, adder, me, old = false, onTap, onHold }) {
  const hold = useLongPress(onHold)
  return (
    <button
      type="button"
      className={`shopping-tile${old ? ' is-old' : ''}`}
      data-vanish={`shop-${item.id}`}
      onClick={onTap}
      aria-label={old ? `再买 ${item.name}` : `买到了 ${item.name}`}
      {...hold}
    >
      {!old && adder && <span className={`shopping-tile-who${item.added_by === me ? '' : ' is-them'}`}>{(adder.name || '?').trim().charAt(0)}</span>}
      <Icon d={itemIcon(item.name)} />
      <span className="shopping-tile-name">{item.name}</span>
    </button>
  )
}

// 想买的一张卡片
function WantCard({ item, index, mine, partnerName, photoUrl, onOpen, onWish, onLike }) {
  const Wrapper = mine ? 'button' : 'div'
  return (
    <article className={`shopping-want${item.is_bought ? ' is-got' : ''}`} data-vanish={`shop-${item.id}`}>
      {!item.is_bought && <span className={`shopping-tape${index % 2 ? ' is-right' : ''}`} aria-hidden="true" />}
      <Wrapper {...(mine ? { type: 'button', onClick: onOpen, 'aria-label': `改 ${item.name}` } : {})} className="shopping-want-main">
        <span className="shopping-want-photo">{photoUrl ? <img src={photoUrl} alt="" /> : <Icon d={itemIcon(item.name)} size={32} />}</span>
        <span className="shopping-want-body">
          <span className="shopping-want-name">{item.name}</span>
          {item.note && <span className="shopping-want-note">{item.note}</span>}
          {item.price_cents != null && <span className="shopping-want-price">{formatRM(item.price_cents)}</span>}
        </span>
      </Wrapper>
      {!item.is_bought && (
        <div className="shopping-want-actions">
          {item.link && (
            <a className="shopping-chip" href={item.link} target="_blank" rel="noopener noreferrer">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M10 14l4-4M9 7l2-2a4 4 0 0 1 6 6l-2 2M15 17l-2 2a4 4 0 0 1-6-6l2-2" />
              </svg>
              {linkLabel(item.link)}
            </a>
          )}
          {mine && (
            <button type="button" className="shopping-chip is-wish" onClick={onWish} disabled={Boolean(item.wished_at)}>
              {item.wished_at ? '已经是心愿了' : '变成心愿'}
            </button>
          )}
          {mine && item.liked && (
            <span className="shopping-liked" title={`${partnerName}也喜欢`}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
              </svg>
              {partnerName}也喜欢
            </span>
          )}
          {!mine && (
            <button type="button" className={`shopping-heart${item.liked ? ' is-on' : ''}`} onClick={onLike} aria-pressed={item.liked} aria-label="我也喜欢">
              <svg width="20" height="20" viewBox="0 0 24 24" fill={item.liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
              </svg>
            </button>
          )}
        </div>
      )}
      {item.is_bought && <Seal number="入手了" unit={short(item.bought_at ?? item.created_at)} size={72} className="shopping-got-seal" />}
    </article>
  )
}

// 加 / 改想买的东西
function WantSheet({ item, userId, onClose, onSaved, onDelete }) {
  const isNew = !item.id
  const [name, setName] = useState(item.name ?? '')
  const [price, setPrice] = useState(item.price_cents != null ? (item.price_cents / 100).toFixed(2) : '')
  const [note, setNote] = useState(item.note ?? '')
  const [link, setLink] = useState(item.link ?? '')
  const [photo, setPhoto] = useState(null) // 新选的照片 { blob, url }
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const fileRef = useRef(null)
  const oldPhoto = useSignedUrls('shopping', item.photo ? [item.photo] : [])[item.photo]

  async function pickPhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const blob = await resizeToFit(file, 1200)
      setPhoto({ blob, url: URL.createObjectURL(blob) })
    } catch (error) {
      setErr(error.message)
    }
  }

  async function save(e, extra = {}) {
    e?.preventDefault()
    if (!name.trim()) return
    if (link.trim() && !normalizeLink(link)) return setErr('这个链接好像不对,检查一下')
    setSaving(true)
    setErr('')
    const id = item.id ?? crypto.randomUUID()
    const row = {
      name: name.trim(),
      kind: 'want',
      price_cents: price ? Math.round(Number(price) * 100) : null,
      note: note.trim() || null,
      link: normalizeLink(link),
      ...extra,
    }
    if (photo) {
      const path = `${userId}/${id}.jpg`
      const { error } = await supabase.storage.from('shopping').upload(path, photo.blob, { upsert: true, contentType: 'image/jpeg' })
      if (error) {
        setSaving(false)
        return setErr(/bucket/i.test(error.message) ? '要先运行 shopping_wants.sql 才能放照片' : `照片没传上:${error.message}`)
      }
      row.photo = `${path}?v=${Date.now()}` // 换了照片:网址后面换个版本,才会重新领临时网址
    }
    const { error } = isNew ? await supabase.from('shopping_items').insert({ id, ...row }) : await supabase.from('shopping_items').update(row).eq('id', id)
    setSaving(false)
    if (error) return setErr(/kind|price_cents|column/.test(error.message) ? '要先运行 shopping_wants.sql' : error.message)
    onSaved()
  }

  function toggleGot() {
    haptic()
    save(null, item.is_bought ? { is_bought: false, bought_at: null } : { is_bought: true, bought_at: new Date().toISOString() })
  }

  return (
    <Sheet title={isNew ? '想买什么' : '改一下'} onClose={onClose}>
      <form className="shopping-want-form" onSubmit={save}>
        <button type="button" className="shopping-photo-pick" onClick={() => fileRef.current.click()}>
          {photo?.url || oldPhoto ? (
            <img src={photo?.url || oldPhoto} alt="" />
          ) : (
            <>
              <Icon d="M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z" size={26} />
              放一张照片(或截图)
            </>
          )}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />

        <label className="shopping-field">
          <span>名字</span>
          <input className="sheet-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus={isNew} />
        </label>
        <div className="shopping-field-row">
          <label className="shopping-field shopping-money">
            <span>大概多少</span>
            <em aria-hidden="true">RM</em>
            <MoneyInput className="sheet-input" value={price} onChange={setPrice} placeholder="0.00" />
          </label>
          <label className="shopping-field">
            <span>备注</span>
            <input className="sheet-input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="颜色、尺码" maxLength={80} />
          </label>
        </div>
        <label className="shopping-field">
          <span>链接</span>
          <input className="sheet-input" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" value={link} onChange={(e) => setLink(e.target.value)} placeholder="贴上 Shopee / Lazada 的链接" />
        </label>

        {err && (
          <p className="sheet-error" role="alert">
            {err}
          </p>
        )}
        <button className="sheet-primary" type="submit" disabled={!name.trim() || saving}>
          {saving ? '保存中...' : isNew ? '记下来' : '保存'}
        </button>
        {!isNew && (
          <div className="shopping-want-more">
            <button type="button" className="sheet-secondary" onClick={toggleGot} disabled={saving}>
              {item.is_bought ? '其实还没买' : '入手了'}
            </button>
            <button type="button" className="shopping-delete-btn" onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}>
              {confirmDelete ? '再点一次,确定删除' : '删除'}
            </button>
          </div>
        )}
      </form>
    </Sheet>
  )
}

export default Shopping
