import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { insertOrQueue, useOutbox } from './outbox'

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
  // 没网络:先放进待寄信箱,有网络自动补送。画面上照样 +1(改由下面"待寄的次数"算)
  const send = useCallback(async () => {
    setSenders((list) => [...list, userId])
    const { error, queued } = await insertOrQueue('miss_you', {})
    if (error) load()
    // 放进待寄信箱了:这一下改由 waiting 来算,先把刚刚 +1 的拿掉,不然会算两次
    else if (queued) setSenders((list) => list.filter((_, i) => i !== list.lastIndexOf(userId)))
  }, [userId, load])

  // 还在待寄信箱里、今天按的:也算进"今天几次"
  const today = startOfToday()
  const waiting = useOutbox('miss_you').filter((x) => x.row.created_at >= today).length
  // 补送出去了(待寄的变少):重新拿一次,改成数据库里的数字
  const lastWaiting = useRef(waiting)
  useEffect(() => {
    if (waiting < lastWaiting.current) load()
    lastWaiting.current = waiting
  }, [waiting, load])

  return {
    mine: senders.filter((id) => id === userId).length + waiting,
    theirs: senders.filter((id) => id !== userId).length,
    send,
  }
}
