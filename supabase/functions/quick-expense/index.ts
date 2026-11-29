// 快捷指令自动记账的 Edge Function(放在 Supabase 云端的小程序)。
// iPhone 的快捷指令把一笔消费 POST 过来:{ token, amount?, merchant?, text?, source }
//   token    = 记账钥匙(app 设置里复制的),用来认出"这是谁"
//   amount   = 金额,像 "RM12.50" 或 "12.50"(Apple Pay 给的)
//   merchant = 商家名字(Apple Pay 给的)
//   text     = 截图里认出来的整段文字(TNG 截图用),这里自己找出金额
//   source   = applepay / tng / manual
// 收到后存进 pending_expenses(待确认),再推通知给自己:点一下去记账页补分类。
// 部署方法见 docs/SHORTCUTS_SETUP.md。注意:这个 Function 要关掉 "Verify JWT"(快捷指令拿不到登录凭证,改用记账钥匙认人)

import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

// 用管理员身份(service role):要按钥匙找人、替那个人存待确认、找他的手机地址
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

webpush.setVapidDetails(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

// 回给快捷指令的话(快捷指令可以把它显示出来)
const reply = (text: string, status = 200) => new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })

// "RM12.50"、"RM 1,286.40"、"12.5" → 分(1250);认不出就是 null
function toCents(value: unknown): number | null {
  if (typeof value === 'number') return value > 0 ? Math.round(value * 100) : null
  if (typeof value !== 'string') return null
  const match = value.replace(/,/g, '').match(/\d+(\.\d{1,2})?/)
  if (!match) return null
  const cents = Math.round(parseFloat(match[0]) * 100)
  return cents > 0 ? cents : null
}

// TNG 截图里的文字:找第一个 "RM 12.50" 这样的金额
function amountFromText(text: string): number | null {
  const match = text.replace(/,/g, '').match(/RM\s*-?\s*(\d+(\.\d{1,2})?)/i)
  return match ? toCents(match[1]) : null
}

// 寄到这个人的每一部手机(和 notify 那个 Function 的寄法一样)
async function sendPush(userId: string, message: { title: string; body: string; url: string; tag: string }) {
  const { data: subs } = await supabase.from('push_subscriptions').select('*').eq('user_id', userId)
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message))
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        else console.error('寄通知失败', status, err)
      }
    }),
  )
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply('只收 POST', 405)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return reply('看不懂送来的内容(要是 JSON)', 400)
  }

  // 1. 用钥匙认人:钥匙不对就什么都不做
  const token = String(body.token ?? '').trim()
  if (!/^[0-9a-f-]{36}$/i.test(token)) return reply('记账钥匙不对', 401)
  const { data: owner } = await supabase.from('shortcut_tokens').select('user_id').eq('token', token).maybeSingle()
  if (!owner) return reply('记账钥匙不对,去 app 的设置里重新复制一次', 401)

  // 2. 整理送来的东西
  const source = ['applepay', 'tng', 'manual'].includes(String(body.source)) ? String(body.source) : 'manual'
  const amount_cents = toCents(body.amount) ?? (typeof body.text === 'string' ? amountFromText(body.text) : null)
  const merchantRaw = typeof body.merchant === 'string' ? body.merchant.trim() : ''
  const merchant = merchantRaw ? merchantRaw.slice(0, 50) : null

  // 3. 存进待确认
  const { error } = await supabase.from('pending_expenses').insert({ user_id: owner.user_id, amount_cents, merchant, source })
  if (error) {
    console.error('存待确认失败', error)
    return reply('没存上,等一下再试', 500)
  }

  // 4. 推通知给自己:点一下去记账页确认
  const money = amount_cents ? `RM ${(amount_cents / 100).toFixed(2)}` : '一笔账'
  await sendPush(owner.user_id, {
    title: `记了 ${money}`,
    body: `${merchant ?? (source === 'tng' ? 'TNG' : '快捷记账')} · 点一下补分类`,
    url: '/expenses?inbox=1',
    tag: 'quick-expense',
  })

  return reply(`记好了 ${money},去 app 确认一下`)
})
