import { createClient } from '@supabase/supabase-js'

// 这两个值来自 food-calories/.env(变量名要以 VITE_ 开头,网页才拿得到)。
// anon key 是"公开钥匙",本来就会放在网页里;Gemini 的钥匙不在这里,在 Supabase 的 Secrets
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && anonKey)
export const supabase = configured ? createClient(url, anonKey) : null
