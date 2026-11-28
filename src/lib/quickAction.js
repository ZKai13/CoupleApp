import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'

// 首页快捷入口:网址带 ?do=add 进来,页面准备好(ready)以后做一次 fn(比如打开"记一笔"面板),
// 再把 ?do= 从网址拿掉(这样按返回、重新整理都不会又打开一次)
export function useQuickAction(ready, fn) {
  const [params, setParams] = useSearchParams()
  const action = params.get('do')
  useEffect(() => {
    if (!action || !ready) return
    setParams(
      (p) => {
        p.delete('do')
        return p
      },
      { replace: true },
    )
    fn(action)
  }, [action, ready]) // eslint-disable-line react-hooks/exhaustive-deps
}
