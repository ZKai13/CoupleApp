import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import './Shopping.css'

function Shopping() {
  const { getProfile } = useProfile()
  const [items, setItems] = useState([])
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')

  // 从 Supabase 把整张清单拿下来
  async function loadItems() {
    const { data, error } = await supabase
      .from('shopping_items')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) setError(error.message)
    else setItems(data)
  }

  useEffect(() => {
    loadItems()

    // 订阅实时同步:表里有任何变化(包括对方改的),就重新拿一次清单
    const channel = supabase
      .channel('shopping_items_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items' }, loadItems)
      .subscribe()

    // 离开页面时取消订阅
    return () => supabase.removeChannel(channel)
  }, [])

  async function addItem(e) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return

    const { error } = await supabase.from('shopping_items').insert({ name })
    if (error) setError(error.message)
    else setNewName('')
    loadItems()
  }

  async function toggleBought(item) {
    const { error } = await supabase
      .from('shopping_items')
      .update({ is_bought: !item.is_bought })
      .eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  async function deleteItem(item) {
    const { error } = await supabase.from('shopping_items').delete().eq('id', item.id)
    if (error) setError(error.message)
    loadItems()
  }

  // 分成"还没买"和"已买到"两组,买完的沉到下面
  const todo = items.filter((item) => !item.is_bought)
  const done = items.filter((item) => item.is_bought)

  function renderItem(item) {
    const adder = getProfile(item.added_by)

    return (
      <li key={item.id} className={`shopping-item${item.is_bought ? ' is-bought' : ''}`}>
        <input
          className="shopping-check"
          type="checkbox"
          checked={item.is_bought}
          onChange={() => toggleBought(item)}
          aria-label={`标记 ${item.name} 已买`}
        />
        <span className="shopping-item-name">{item.name}</span>
        {/* 这一样是谁加的:小头像,按住/悬停能看到名字 */}
        <span title={adder?.name || ''}>
          <Avatar url={adder?.avatar_url} name={adder?.name} size={28} />
        </span>
        <button
          className="shopping-delete"
          onClick={() => deleteItem(item)}
          aria-label={`删除 ${item.name}`}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M2 2l10 10M12 2L2 12" />
          </svg>
        </button>
      </li>
    )
  }

  return (
    <div className="shopping-page">
      <TopNav
        left={
          <>
            <Link to="/" className="top-nav-back" aria-label="返回首页">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 3L5 8l5 5" />
              </svg>
            </Link>
            <span className="top-nav-title">购物清单</span>
          </>
        }
      />

      <header className="shopping-header">
        <h1 className="shopping-title">要买的东西</h1>
        <p className="shopping-subtitle">
          {todo.length === 0 ? '没有要买的东西啦' : `还有 ${todo.length} 样没买`}
        </p>
      </header>

      <form className="shopping-add" onSubmit={addItem}>
        <input
          className="shopping-add-input"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="要买什么?"
          aria-label="要买什么"
        />
        <button className="shopping-add-orb" type="submit" disabled={!newName.trim()} aria-label="添加">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <path d="M10 4v12M4 10h12" />
          </svg>
        </button>
      </form>

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {items.length === 0 && (
        <div className="shopping-empty">
          <span className="shopping-empty-heart">♥</span>
          清单是空的,先加一样吧
        </div>
      )}

      {todo.length > 0 && <ul className="shopping-list">{todo.map(renderItem)}</ul>}

      {done.length > 0 && (
        <>
          <h2 className="shopping-section-label">已买到 · {done.length}</h2>
          <ul className="shopping-list">{done.map(renderItem)}</ul>
        </>
      )}
    </div>
  )
}

export default Shopping
