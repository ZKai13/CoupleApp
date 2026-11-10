import { supabase } from './supabase'
import { resizeToFit } from './image'

// 每天一张:拍好的照片传上去、存进 daily_photos。今天已经拍过就换掉(旧照片顺便删掉)
export async function saveDailyPhoto({ userId, day, file, caption, old }) {
  const blob = await resizeToFit(file, 1080)
  const path = `${userId}/${day}-${Date.now()}.jpg`
  const { error: upError } = await supabase.storage.from('daily').upload(path, blob, { contentType: 'image/jpeg' })
  if (upError) throw upError

  // upsert:今天还没有就新增,有了就换掉(一个人一天只有一张)
  const { error } = await supabase
    .from('daily_photos')
    .upsert({ user_id: userId, day, path, caption: caption.trim() || null }, { onConflict: 'user_id,day' })
  if (error) {
    supabase.storage.from('daily').remove([path])
    throw error
  }
  if (old?.path) supabase.storage.from('daily').remove([old.path])
}
