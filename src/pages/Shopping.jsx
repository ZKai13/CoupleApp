import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../lib/supabase'
import { useProfile } from '../lib/ProfileContext'
import Avatar from '../components/Avatar'
import TopNav from '../components/TopNav'
import SkeletonRows from '../components/SkeletonRows'
import './Shopping.css'
import { Doodle } from '../components/Graphics'
import { vanish } from '../lib/vanish'

function Shopping() {
  const { getProfile } = useProfile()
  const [items, setItems] = useState([])
  const [loaded, setLoaded] = useState(false) // 第一次拿清单回来了没(还没回来就显示骨架屏)
  const [newName, setNewName] = useState('')
  const [adding, setAdding] = useState(false) // 添加面板开了没
  const [lastAdded, setLastAdded] = useState('') // 刚加的那一样,用来告诉你"加上了"
  const [error, setError] = useState('')

  // 从 Supabase 把整张清单拿下来
  async function loadItems() {
    const { data, error } = await supabase
      .from('shopping_items')
      .select('*')
      .order('created_at', { ascending: true })

    if (error) setError(error.message)
    else setItems(data)
    setLoaded(true)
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
    else {
      setNewName('')
      setLastAdded(name)
    }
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
    // 删掉的那一样慢慢模糊、消失,下面的滑上来
    else await vanish(`shop-${item.id}`, () => setItems((list) => list.filter((x) => x.id !== item.id)))
    loadItems()
  }

  // 分成"还没买"和"已买到"两组,买完的沉到下面
  const todo = items.filter((item) => !item.is_bought)
  const done = items.filter((item) => item.is_bought)

  function renderItem(item) {
    const adder = getProfile(item.added_by)

    return (
      <li key={item.id} className={`shopping-item${item.is_bought ? ' is-bought' : ''}`} data-vanish={`shop-${item.id}`}>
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
      <TopNav title="购物清单" backTo="/more" />

      <button className="fab" onClick={() => setAdding(true)} aria-label="添加">
        <svg width="24" height="24" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M8 2v12M2 8h12" />
        </svg>
      </button>

      {error && <p className="shopping-error" role="alert">出错了:{error}</p>}

      {/* 还在加载:先放几行灰条。不然会先闪一下"加一样吧",再跳出真的清单 */}
      {!loaded && <SkeletonRows count={5} height={56} className="shopping-list" />}

      {loaded && items.length === 0 && (
        <div className="shopping-empty">
          <Doodle kind="check" size={40} className="shopping-empty-heart" />
          点右下角的 + 加一样吧
        </div>
      )}

      {todo.length > 0 && <ul className="shopping-list">{todo.map(renderItem)}</ul>}

      {done.length > 0 && (
        <>
          <h2 className="shopping-section-label">已买到 · {done.length}</h2>
          <ul className="shopping-list">{done.map(renderItem)}</ul>
        </>
      )}
      {/* 添加面板:加完不关,输入框清空,可以接着加下一样。加好了点右上角的 × */}
      {adding &&
        createPortal(
          <div className="sheet-scrim" onClick={() => setAdding(false)}>
            <div className="sheet" role="dialog" aria-modal="true" aria-label="添加" onClick={(e) => e.stopPropagation()}>
              <div className="sheet-header">
                <h2 className="sheet-title">要买什么?</h2>
                <button className="sheet-close" onClick={() => setAdding(false)} aria-label="关闭">
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M2 2l10 10M12 2L2 12" />
                  </svg>
                </button>
              </div>
              <form className="shopping-sheet-form" onSubmit={addItem}>
                <input
                  className="sheet-input"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  aria-label="要买什么"
                  autoFocus
                />
                <button className="sheet-primary" type="submit" disabled={!newName.trim()}>
                  添加
                </button>
                {lastAdded && <p className="shopping-added" aria-live="polite">已添加 ✓ {lastAdded}</p>}
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

export default Shopping
