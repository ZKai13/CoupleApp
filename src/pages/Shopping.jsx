import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

function Shopping({ session }) {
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

  return (
    <div style={{ maxWidth: 480, margin: '0 auto', padding: 16 }}>
      <h1>购物清单</h1>

      <form onSubmit={addItem} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="要买什么?"
          style={{ flex: 1, padding: 10, fontSize: 16 }}
        />
        <button type="submit" style={{ padding: '10px 16px', fontSize: 16 }}>添加</button>
      </form>

      {error && <p style={{ color: 'crimson' }}>出错了:{error}</p>}

      {items.length === 0 && <p>清单是空的,先加一个吧</p>}

      <ul style={{ listStyle: 'none', padding: 0 }}>
        {items.map((item) => (
          <li key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0' }}>
            <input
              type="checkbox"
              checked={item.is_bought}
              onChange={() => toggleBought(item)}
              style={{ width: 22, height: 22 }}
            />
            <span
              style={{
                flex: 1,
                fontSize: 18,
                textDecoration: item.is_bought ? 'line-through' : 'none',
                opacity: item.is_bought ? 0.5 : 1,
              }}
            >
              {item.name}
            </span>
            <button onClick={() => deleteItem(item)}>删除</button>
          </li>
        ))}
      </ul>

      <p style={{ marginTop: 32, fontSize: 14, opacity: 0.6 }}>
        {session.user.email} ·{' '}
        <button onClick={() => supabase.auth.signOut()}>退出登录</button>
      </p>
    </div>
  )
}

export default Shopping
