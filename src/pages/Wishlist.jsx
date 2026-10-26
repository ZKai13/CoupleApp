import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
// 清单的样子(勾选框、一行一行的列表、添加栏)和购物清单一模一样,直接用它的样式
import './Shopping.css'
import './Wishlist.css'

// 三类心愿。value 对应数据库 category 字段(要和 supabase/wishlist.sql 里的一致)
const CATEGORIES = [
  { value: 'place', icon: '📍', label: '想去', placeholder: '想去哪里?', doneLabel: '去过了' },
  { value: 'food', icon: '🍜', label: '想吃', placeholder: '想吃哪家?', doneLabel: '吃过了' },
  { value: 'movie', icon: '🎬', label: '想看', placeholder: '想看什么?', doneLabel: '看过了' },
]

function Wishlist() {
  const { getProfile } = useProfile()
  const [items, setItems] = useState([])
  const [category, setCategory] = useState('food')
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')
  const [picked, setPicked] = useState(null) // "今天吃什么"抽到的那一家;null = 面板没开
  const [rolling, setRolling] = useState(false) // 正在"摇"(名字快速跳动)
  const timer = useRef(null)

  const current = CATEGORIES.find((c) => c.value === category)

  async function loadItems() {
    const { data, error } = await supabase
      .from('wishlist_items')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) setError(error.message)
    else setItems(data)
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

  async function addItem(e) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return

    const { error } = await supabase.from('wishlist_items').insert({ name, category })
    if (error) setError(error.message)
    else setNewName('')
    loadItems()
  }

  async function toggleDone(item) {
    const { error } = await supabase
      .from('wishlist_items')
      .update({ is_done: !item.is_done })
      .eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  async function deleteItem(item) {
    const { error } = await supabase.from('wishlist_items').delete().eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  // 只看现在这一类;分成"还没做"和"做过了"两组
  const inCategory = items.filter((item) => item.category === category)
  const todo = inCategory.filter((item) => !item.is_done)
  const done = inCategory.filter((item) => item.is_done)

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

  function renderItem(item) {
    const adder = getProfile(item.added_by)

    return (
      <li key={item.id} className={`shopping-item${item.is_done ? ' is-bought' : ''}`}>
        <input
          className="shopping-check"
          type="checkbox"
          checked={item.is_done}
          onChange={() => toggleDone(item)}
          aria-label={`标记 ${item.name} ${current.doneLabel}`}
        />
        <span className="shopping-item-name">{item.name}</span>
        <span title={adder?.name || ''}>
          <Avatar url={adder?.avatar_url} name={adder?.name} size={28} />
        </span>
        <button className="shopping-delete" onClick={() => deleteItem(item)} aria-label={`删除 ${item.name}`}>
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </li>
    )
  }

  return (
    <div className="shopping-page">
      <TopNav title="心愿清单" backTo="/more" />

      <div className="wish-segmented" role="tablist">
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            role="tab"
            aria-selected={category === c.value}
            className={`wish-segment${category === c.value ? ' is-on' : ''}`}
            onClick={() => setCategory(c.value)}
          >
            {c.icon} {c.label}
          </button>
        ))}
      </div>

      <form className="shopping-add wish-add" onSubmit={addItem}>
        <input
          className="shopping-add-input"
          value={newName}
          maxLength={50}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={current.placeholder}
          aria-label={current.placeholder}
        />
        <button className="shopping-add-orb" type="submit" disabled={!newName.trim()} aria-label="添加">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M10 4v12M4 10h12" />
          </svg>
        </button>
      </form>

      {/* 只有"想吃"、并且有还没吃的,才出现抽签按钮 */}
      {category === 'food' && todo.length > 0 && (
        <button className="wish-draw" onClick={() => draw(null)}>
          🎲 今天吃什么
        </button>
      )}

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {inCategory.length === 0 && (
        <div className="shopping-empty">
          <span className="shopping-empty-heart">♥</span>
          先加一个吧
        </div>
      )}

      {todo.length > 0 && <ul className="shopping-list">{todo.map(renderItem)}</ul>}

      {done.length > 0 && (
        <>
          <h2 className="shopping-section-label">
            {current.doneLabel} · {done.length}
          </h2>
          <ul className="shopping-list">{done.map(renderItem)}</ul>
        </>
      )}

      {picked &&
        createPortal(
          <div className="sheet-scrim" onClick={closePicked}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="今天吃什么" onClick={(e) => e.stopPropagation()}>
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
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Wishlist
