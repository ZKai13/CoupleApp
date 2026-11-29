import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { resizeToSquare } from './image'

// "我们俩的资料"放在这里,所有页面都从这里拿,不用每个页面各自去查
const ProfileContext = createContext(null)

export function ProfileProvider({ user, children }) {
  // 所有人的资料(这个 app 里只有你们两个人,所以就是两行)
  const [profiles, setProfiles] = useState([])
  const [profilesLoaded, setProfilesLoaded] = useState(false) // 第一次拿回来了没
  const [onlineIds, setOnlineIds] = useState([]) // 现在开着 app 的人(Supabase 的 Presence)

  const loadProfiles = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('id, name, avatar_url')
    setProfiles(data ?? [])
    setProfilesLoaded(true)
  }, [])

  useEffect(() => {
    loadProfiles()

    // 实时同步:对方改了名字或头像,这边马上更新
    const channel = supabase
      .channel('profiles_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, loadProfiles)
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [loadProfiles])

  // 在线状态(Presence):app 开着、在前台的时候,告诉大家"我在";切到别的 app 或锁屏就"我走了"。
  // 像教室门口的签到板:进来写名字,出去擦掉。不用存进数据库,所以不用跑 SQL
  useEffect(() => {
    const channel = supabase.channel('online', { config: { presence: { key: user.id } } })
    const here = () => document.visibilityState === 'visible' && channel.track({ at: Date.now() })
    channel
      .on('presence', { event: 'sync' }, () => setOnlineIds(Object.keys(channel.presenceState())))
      .subscribe((status) => status === 'SUBSCRIBED' && here())
    function onVisibility() {
      if (document.visibilityState === 'visible') here()
      else channel.untrack()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      supabase.removeChannel(channel)
    }
  }, [user.id])

  // 只改"我自己"那一行在本地的内容,让界面立刻变,不用等重新下载
  const patchMine = useCallback(
    (fields) => {
      setProfiles((list) =>
        list.some((p) => p.id === user.id)
          ? list.map((p) => (p.id === user.id ? { ...p, ...fields } : p))
          : [...list, { id: user.id, name: null, avatar_url: null, ...fields }],
      )
    },
    [user.id],
  )

  const saveName = useCallback(
    async (name) => {
      const { error } = await supabase
        .from('profiles')
        .upsert({ id: user.id, name, updated_at: new Date().toISOString() })
      if (error) throw error
      patchMine({ name })
    },
    [user.id, patchMine],
  )

  const saveAvatar = useCallback(
    async (file) => {
      const blob = await resizeToSquare(file, 256)

      // 文件夹名必须是自己的账号 id,这是 SQL 里安全规则要求的
      const path = `${user.id}/avatar.jpg`
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(path, blob, { upsert: true, contentType: 'image/jpeg' })
      if (uploadError) throw uploadError

      // 文件名每次都一样,浏览器会缓存旧图,所以网址后面加个时间,强迫它重新下载
      const { data } = supabase.storage.from('avatars').getPublicUrl(path)
      const avatar_url = `${data.publicUrl}?v=${Date.now()}`

      const { error } = await supabase
        .from('profiles')
        .upsert({ id: user.id, avatar_url, updated_at: new Date().toISOString() })
      if (error) throw error
      patchMine({ avatar_url })
    },
    [user.id, patchMine],
  )

  const value = useMemo(() => {
    const profile = profiles.find((p) => p.id === user.id) ?? { name: null, avatar_url: null }
    const partner = profiles.find((p) => p.id !== user.id) ?? null

    return {
      user,
      profile,
      partner,
      profilesLoaded,
      // 对方现在有没有开着 app
      partnerOnline: Boolean(partner && onlineIds.includes(partner.id)),
      // 还没设置名字时,我自己先用邮箱 @ 前面那段;对方先叫"对方"
      displayName: profile.name || user.email.split('@')[0],
      partnerName: partner ? partner.name || '对方' : null,
      // 按账号 id 找资料(比如购物清单里"这是谁加的")
      getProfile: (id) => profiles.find((p) => p.id === id),
      saveName,
      saveAvatar,
    }
  }, [profiles, profilesLoaded, onlineIds, user, saveName, saveAvatar])

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile() {
  return useContext(ProfileContext)
}
