import { createClient } from '@supabase/supabase-js'

// 这两个值来自 .env.local(变量名必须以 VITE_ 开头)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('缺少 Supabase 设置,请检查 .env.local 里的 VITE_SUPABASE_URL 和 VITE_SUPABASE_ANON_KEY')
}

// 整个 app 只用这一个 supabase,别的文件用 import { supabase } from '../lib/supabase'
export const supabase = createClient(supabaseUrl, supabaseAnonKey)
