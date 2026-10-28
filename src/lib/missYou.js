import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

// 今天 0 点(手机的本地时间),变成数据库认得的时间格式
function startOfToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString()
}

// "想你"按钮:今天两个人各点了几次 + 点一下的动作。
// 自己写的 hook(名字以 use 开头),把查数据库、实时同步这些事包起来,首页只管拿结果来用
export function useMissYou(userId) {
  const [senders, setSenders] = useState([]) // 今天每一次是谁点的:[userId, userId, ...]

  const load = useCallback(() => {
    supabase
      .from('miss_you')
      .select('from_user')
      .gte('created_at', startOfToday())
      .then(({ data }) => setSenders((data ?? []).map((row) => row.from_user)))
  }, [])

  useEffect(() => {
    load()

    // 实时同步:对方一点,这边的次数马上 +1
    const channel = supabase
      .channel('home_miss_you')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'miss_you' }, load)
      .subscribe()

    // 放在后台过了午夜,回来时要从 0 重新算
    function onVisible() {
      if (document.visibilityState === 'visible') load()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      supabase.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  // 点一下:先在画面上 +1(不用等网络),再存进数据库;存失败就重新读一次,把数字改回对的
  const send = useCallback(async () => {
    setSenders((list) => [...list, userId])
    const { error } = await supabase.from('miss_you').insert({})
    if (error) load()
  }, [userId, load])

  return {
    mine: senders.filter((id) => id === userId).length,
    theirs: senders.filter((id) => id !== userId).length,
    send,
  }
}
