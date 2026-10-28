import { supabase } from './supabase'

// 数据库里存的是回忆照片在存储桶里的路径,显示时换成能打开的网址(回忆页和首页都用)
export const photoUrl = (path) => supabase.storage.from('memories').getPublicUrl(path).data.publicUrl
