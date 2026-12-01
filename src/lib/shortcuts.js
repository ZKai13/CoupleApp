import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { DEFAULT_FEATURED, DEFAULT_HOME, cleanList } from './shortcutList'

// 自己排的快捷入口(每个人各自一套,存在 profiles 的 home_shortcuts / more_featured)
// 手机上也存一份(localStorage):打开 app 马上就是自己排的样子,不用等网络

export { DEFAULT_FEATURED, DEFAULT_HOME, FEATURED_COUNT, HOME_MAX, QUICK_ACTIONS, QUICK_CHOICES } from './shortcutList'

const KEYS = { home: 'home_shortcuts', featured: 'more_featured' }

function readLocal(kind, userId) {
  try {
    return cleanList(kind, JSON.parse(localStorage.getItem(`shortcuts:${kind}:${userId}`)))
  } catch {
    return null
  }
}

function writeLocal(kind, userId, list) {
  try {
    localStorage.setItem(`shortcuts:${kind}:${userId}`, JSON.stringify(list))
  } catch {
    // 私密浏览之类存不了:没关系,下次还是会从数据库拿
  }
}

// 用法:const [ids, save] = useShortcuts('home' | 'featured', user.id)
// save(新的清单) 先马上换掉画面,再存到数据库;回传错误信息(没有就是 null)
export function useShortcuts(kind, userId) {
  const fallback = kind === 'home' ? DEFAULT_HOME : DEFAULT_FEATURED
  const [ids, setIds] = useState(() => readLocal(kind, userId) ?? fallback)

  useEffect(() => {
    let alive = true
    supabase
      .from('profiles')
      .select(KEYS[kind])
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        // 还没运行 shortcuts.sql(没有这一栏)或没网络:就用手机上存的 / 默认的
        if (!alive || error || !data) return
        const list = cleanList(kind, data[KEYS[kind]])
        if (!list) return
        setIds(list)
        writeLocal(kind, userId, list)
      })
    return () => {
      alive = false
    }
  }, [kind, userId])

  const save = useCallback(
    async (list) => {
      const clean = cleanList(kind, list) ?? fallback
      setIds(clean)
      writeLocal(kind, userId, clean)
      const { error } = await supabase.from('profiles').update({ [KEYS[kind]]: clean }).eq('id', userId)
      if (!error) return null
      // 没有这一栏 = 还没运行 SQL:手机上已经存好了,只是另一部手机看不到
      return error.code === '42703' || /column/i.test(error.message ?? '') ? '要先运行 shortcuts.sql 才会存到数据库' : error.message
    },
    [kind, userId], // eslint-disable-line react-hooks/exhaustive-deps
  )

  return [ids, save]
}
