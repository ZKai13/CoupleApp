// 寄通知的 Edge Function(放在 Supabase 云端的小程序)。
// 数据库的 Webhook 在 miss_you / notes / daily_answers / workouts / workout_cheers / daily_photos / nudges / quiz_answers / letters
// 多了一行、或 date_invites 新增/修改、nudges 被按"收到"时叫它,它负责把通知寄到"对方"的手机。
// 另外每天早上 8 点,定时任务(supabase/reminders.sql)会叫它一次 { type: 'REMIND' }:
// 纪念日、约会(两个人都收到),今天可以打开的信、今天到期的固定支出(只寄给那个人)。
// 部署方法见 docs/PUSH_SETUP.md

import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

// 用管理员身份(service role)查数据库:要看到对方的收件地址,不受 RLS 限制
const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

webpush.setVapidDetails(
  Deno.env.get('SUPABASE_URL')!, // 寄件人身份:一个属于我们的网址
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
)

// 马来西亚今天 0 点(UTC+8),用来算"今天第几次"
function startOfTodayMYT() {
  const now = new Date(Date.now() + 8 * 3600 * 1000)
  now.setUTCHours(0, 0, 0, 0)
  return new Date(now.getTime() - 8 * 3600 * 1000).toISOString()
}

// 马来西亚今天的日期 "2026-10-29":补打卡以前的日子不寄通知
function todayMYT() {
  return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10)
}

// 健身部位,要和 src/lib/workouts.js 一致
const PARTS: Record<string, string> = {
  chest: '胸', back: '背', legs: '腿', shoulders: '肩', arms: '手臂', core: '核心', cardio: '有氧', other: '其他',
}

// 约会时间写成"11月2日 周六 14:00"(马来西亚时间)
function dateLabel(iso: string) {
  const d = new Date(new Date(iso).getTime() + 8 * 3600 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日 周${'日一二三四五六'[d.getUTCDay()]} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
}

// 约会邀请这一行,是谁动的、要寄什么:
// 新增 = 发起的人邀请;状态变成 accepted / change = 对方回应;其他改动(还是 pending)= 发起的人改了内容
function dateInviteEvent(type: string, record: Record<string, unknown>, old: Record<string, unknown> | null) {
  if (type === 'INSERT') return 'invite'
  if (record.status !== old?.status && (record.status === 'accepted' || record.status === 'change')) return 'reply'
  const changed = ['starts_at', 'place', 'title', 'plan'].some((k) => JSON.stringify(record[k]) !== JSON.stringify(old?.[k]))
  return record.status === 'pending' && changed ? 'edit' : null
}

// 我现在需要…:要和 src/lib/nudges.js 一致
const NUDGES: Record<string, { label: string; body: string }> = {
  hug: { label: '想抱抱', body: '去抱抱 ta' },
  call: { label: '想打电话', body: '有空就打给 ta 吧' },
  comfort: { label: '需要安慰', body: 'ta 现在需要你' },
  praise: { label: '想被夸', body: '快夸夸 ta' },
  food: { label: '想吃好吃的', body: '带 ta 去吃点好吃的' },
  space: { label: '想静一静', body: '先给 ta 一点空间' },
}

// "2026-11-20" → "11月20日"
const mdLabel = (day: string) => `${Number(day.slice(5, 7))}月${Number(day.slice(8, 10))}日`

// 在一起第几天的里程碑,要和 src/lib/dates.js 的 MILESTONES 一致
const MILESTONES = [100, 200, 300, 365, 500, 600, 700, 730, 1000, 1095, 1500, 1825]

const ok = () => new Response('ok')

// badge:app 图标右上角要显示的数字(只有小纸条会给)
type Message = { title: string; body: string; url: string; tag?: string; badge?: number }

// 寄到某个人的每一部手机
async function send(userId: string, message: Message) {
  const { data: subs } = await supabase.from('push_subscriptions').select('*').eq('user_id', userId)
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message))
      } catch (err) {
        // 404 / 410 = 这个地址失效了(删了 app、关了通知),从数据库删掉
        const status = (err as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) await supabase.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        else console.error('寄通知失败', status, err)
      }
    }),
  )
}

// "2026-10-30" 加几天(按日期算,不管时区)
function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// 两个日期隔了几天
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000)

// 每天早上的提醒:纪念日(前一天 + 当天)、在一起的周年和里程碑、今天的约会。两个人都会收到
async function remind() {
  const today = todayMYT()
  const tomorrow = addDays(today, 1)
  const md = (day: string) => day.slice(5) // "10-30"
  const messages: Message[] = []

  const { data: anniversaries } = await supabase.from('anniversaries').select('id, title, date, is_main')
  for (const a of anniversaries ?? []) {
    if (a.is_main) {
      // 在一起那天:周年(每年同一天)和第 N 天的里程碑。在一起那天算第 1 天
      const yearsOn = (day: string) => Number(day.slice(0, 4)) - Number(a.date.slice(0, 4))
      if (md(a.date) === md(today) && yearsOn(today) > 0) {
        messages.push({ title: `💝 在一起 ${yearsOn(today)} 周年了`, body: '纪念日快乐 ♥ 打开小窝,有个印章等你', url: '/', tag: 'remind-main' })
      } else if (md(a.date) === md(tomorrow) && yearsOn(tomorrow) > 0) {
        messages.push({ title: `💝 明天是在一起 ${yearsOn(tomorrow)} 周年`, body: '准备好了吗 ♥', url: '/anniversary', tag: 'remind-main' })
      }
      const days = daysBetween(a.date, today) + 1
      if (MILESTONES.includes(days)) {
        messages.push({ title: `💝 今天是在一起第 ${days} 天`, body: '打开小窝看看 ♥ 今天值得盖一个章', url: '/', tag: 'remind-milestone' })
      } else if (MILESTONES.includes(days + 1)) {
        messages.push({ title: `💝 明天是在一起第 ${days + 1} 天`, body: '准备好了吗 ♥', url: '/anniversary', tag: 'remind-milestone' })
      }
    } else if (md(a.date) === md(today)) {
      messages.push({ title: `🎉 今天是「${a.title}」`, body: '别忘了 ♥', url: '/anniversary', tag: `remind-${a.id}` })
    } else if (md(a.date) === md(tomorrow)) {
      messages.push({ title: `📅 明天是「${a.title}」`, body: '准备一下吧 ♥', url: '/anniversary', tag: `remind-${a.id}` })
    }
  }

  // 今天的约会(答应了的):马来西亚时间今天 0 点到明天 0 点
  const { data: dates } = await supabase
    .from('date_invites')
    .select('id, title, starts_at, place')
    .eq('status', 'accepted')
    .gte('starts_at', `${today}T00:00:00+08:00`)
    .lt('starts_at', `${tomorrow}T00:00:00+08:00`)
  for (const d of dates ?? []) {
    const time = dateLabel(d.starts_at).split(' ').pop()
    messages.push({
      title: `💌 今天 ${time} ${d.title || '约会'}`,
      body: d.place ? `📍 ${d.place}` : '今天要约会哦 ♥',
      url: '/dates',
      tag: `remind-date-${d.id}`,
    })
  }

  // 只寄给某一个人的:今天可以打开的信、今天到期的固定支出
  const personal: { userId: string; message: Message }[] = []

  const { data: letters } = await supabase.from('letters').select('id, from_user, to_user').eq('open_on', today).is('opened_at', null)
  const { data: names } = await supabase.from('profiles').select('id, name')
  for (const l of letters ?? []) {
    const fromName = l.from_user === l.to_user ? '以前的你' : names?.find((p) => p.id === l.from_user)?.name || '对方'
    personal.push({ userId: l.to_user, message: { title: '💌 今天可以打开一封信了', body: `${fromName}写的`, url: '/letters', tag: `letter-${l.id}` } })
  }

  // 惊喜:今天有人准备的惊喜(只告诉收的人,不说内容)。还没运行 surprises.sql 时 data 是 null,跳过
  const { data: surprises } = await supabase.from('surprises').select('id, to_user').eq('show_on', today).is('seen_at', null)
  for (const s of surprises ?? []) {
    personal.push({ userId: s.to_user, message: { title: '💝 今天有一个惊喜在等你', body: '打开小窝看看 ♥', url: '/', tag: `surprise-${s.id}` } })
  }

  // 固定支出:每月第几号到了、这个月还没记(31 号在短的月份当最后一天)
  const month = today.slice(0, 7)
  const day = Number(today.slice(8, 10))
  const lastDay = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate()
  const { data: bills } = await supabase.from('recurring_expenses').select('id, user_id, title, amount_cents, day_of_month, done_month')
  for (const b of bills ?? []) {
    if ((b.done_month ?? '') >= month || Math.min(b.day_of_month, lastDay) !== day) continue
    personal.push({
      userId: b.user_id,
      message: { title: `🧾 今天要付${b.title}`, body: `RM${(b.amount_cents / 100).toFixed(2)},付了点进来记一下`, url: '/expenses?inbox=1', tag: `bill-${b.id}` },
    })
  }

  if (messages.length === 0 && personal.length === 0) return
  const { data: people } = await supabase.from('profiles').select('id, notify_reminders')
  for (const person of people ?? []) {
    if (person.notify_reminders === false) continue
    for (const message of messages) await send(person.id, message)
    for (const p of personal) if (p.userId === person.id) await send(person.id, p.message)
  }
}

Deno.serve(async (req) => {
  // 只有带着正确暗号的请求(我们自己设的 Webhook)才理,别人乱叫一律拒绝
  if (req.headers.get('x-webhook-secret') !== Deno.env.get('WEBHOOK_SECRET')) {
    return new Response('forbidden', { status: 401 })
  }

  const { type, table, record, old_record } = await req.json()

  // 每天早上的定时任务
  if (type === 'REMIND') {
    await remind()
    return ok()
  }
  // 只管"新增";改答案之类的不寄。约会邀请例外:对方回应、发起的人改内容,都是"修改"
  const dateEvent = table === 'date_invites' ? dateInviteEvent(type, record, old_record) : null
  // "我现在需要…"被对方按了"收到"
  const nudgeAck = table === 'nudges' && type === 'UPDATE' && record.acked_at && !old_record?.acked_at
  if (type !== 'INSERT' && !dateEvent && !nudgeAck) return ok()

  const { data: people } = await supabase
    .from('profiles')
    .select('id, name, notify_miss, notify_notes, notify_question, notify_dates, notify_fitness')

  // 谁做的这件事:几张表的栏位名字不一样。约会的回应是对方做的(不是发起的人)
  // "收到"是对方按的(不是说需要的那个人)
  const sender =
    dateEvent === 'reply'
      ? people?.find((p) => p.id !== record.created_by)?.id
      : nudgeAck
        ? people?.find((p) => p.id !== record.from_user)?.id
        : record.from_user ?? record.added_by ?? record.user_id ?? record.created_by
  const from = people?.find((p) => p.id === sender)
  const to = people?.find((p) => p.id !== sender) // 这个 app 只有两个人:不是寄件人的那个就是对方
  if (!to) return ok()
  // 写给未来的自己的信:不用通知
  if (table === 'letters' && record.to_user === record.from_user) return ok()
  const name = from?.name || '对方'

  let message: Message | null = null

  if (table === 'miss_you' && to.notify_miss) {
    // 防刷屏:5 分钟内已经点过就不再寄(这一次本身也算在里面,所以 > 1 才跳过)
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString()
    const { count: recent } = await supabase
      .from('miss_you')
      .select('*', { count: 'exact', head: true })
      .eq('from_user', sender)
      .gte('created_at', fiveMinAgo)
    if ((recent ?? 0) > 1) return ok()

    const { count: today } = await supabase
      .from('miss_you')
      .select('*', { count: 'exact', head: true })
      .eq('from_user', sender)
      .gte('created_at', startOfTodayMYT())
    message = { title: `${name} 想你了 🫶`, body: `今天第 ${today ?? 1} 次`, url: '/', tag: 'miss' }
  }

  if (table === 'notes' && to.notify_notes) {
    // 小纸条:像聊天一样每条都寄,内容直接显示(太长就截断)
    const words = String(record.content ?? '')
    const text = record.photo ? `📷 ${words || '传了一张照片'}` : words
    // 顺便数一下对方还有几张没读:手机收到后显示在 app 图标的红色数字上
    const { data: seen } = await supabase.from('last_seen').select('seen_at').eq('user_id', to.id).eq('feature', 'notes').maybeSingle()
    const { count: unread } = await supabase
      .from('notes')
      .select('*', { count: 'exact', head: true })
      .neq('added_by', to.id)
      .gt('created_at', seen?.seen_at ?? '1970-01-01')
    message = { title: `💌 ${name}`, body: text.length > 100 ? `${text.slice(0, 100)}…` : text, url: '/notes', badge: unread ?? 1 }
  }

  if (table === 'daily_answers' && to.notify_question) {
    // 对方自己答了没:答了就是"也答好了,去看看",没答就是"等你回答"
    const { count: answered } = await supabase
      .from('daily_answers')
      .select('*', { count: 'exact', head: true })
      .eq('day', record.day)
      .eq('user_id', to.id)
    message = answered
      ? { title: `${name} 也答好了 💬`, body: '去看看你们的答案', url: '/question', tag: 'question' }
      : { title: `${name} 答好了今天的问题 💬`, body: '你答完就能看到 ta 的答案', url: '/question', tag: 'question' }
  }

  if (dateEvent && to.notify_dates) {
    const when = dateLabel(String(record.starts_at))
    const where = record.place ? ` · ${record.place}` : ''
    // 收到邀请的人点通知回首页(首页会跳出邀请);发起的人点通知去约会页看回应
    if (dateEvent === 'invite') {
      message = { title: `💌 ${name} 约你出去`, body: `${when}${where}`, url: '/', tag: `date-${record.id}` }
    } else if (dateEvent === 'edit') {
      message = { title: `💌 ${name} 改了约会`, body: `${when}${where}`, url: '/', tag: `date-${record.id}` }
    } else if (record.status === 'accepted') {
      message = { title: `${name} 答应了 ♥`, body: `${when}${where}`, url: '/dates', tag: `date-${record.id}` }
    } else {
      message = { title: `${name} 想改一下约会`, body: String(record.reply || when), url: '/dates', tag: `date-${record.id}` }
    }
  }

  if (table === 'workouts' && to.notify_fitness && record.day === todayMYT()) {
    const parts = (record.parts as string[]).map((p) => PARTS[p] ?? p).join(' · ')
    const photo = (record.photos as string[] | undefined)?.length ? ' 📷' : '' // 有照片就提一下
    message = {
      title: `💪 ${name} 练完了${photo}`,
      body: record.note ? `${parts} · ${record.note}` : `今天练了 ${parts},去给 ta 加油`,
      url: '/fitness',
      tag: `workout-${record.id}`,
    }
  }

  if (table === 'workout_cheers' && to.notify_fitness) {
    message = { title: `👏 ${name} 给你加油`, body: String(record.message || '为你今天的训练鼓掌'), url: '/fitness' }
  }

  if (table === 'daily_photos' && to.notify_miss && record.day === todayMYT()) {
    message = { title: `📷 ${name}的今天的一张`, body: String(record.caption || '看看 ta 在干嘛'), url: '/', tag: 'daily-photo' }
  }

  if (table === 'nudges' && to.notify_miss) {
    const n = NUDGES[String(record.kind)] ?? { label: String(record.kind), body: '' }
    if (nudgeAck) {
      // ta 一次回了好几个"收到"(数据库会一行一行叫我们):只为最新的那一个寄通知,不然会连收好几条
      const { count: newer } = await supabase
        .from('nudges')
        .select('*', { count: 'exact', head: true })
        .eq('from_user', record.from_user)
        .gt('created_at', record.created_at)
        .eq('acked_at', record.acked_at)
      if ((newer ?? 0) > 0) return ok()
      message = { title: `${name} 收到了 ♥`, body: `你说的「${n.label}」`, url: '/', tag: 'nudge-ack' }
    } else {
      // 防刷屏:同一个 5 分钟内按好几次只寄一次
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString()
      const { count: recent } = await supabase
        .from('nudges')
        .select('*', { count: 'exact', head: true })
        .eq('from_user', sender)
        .eq('kind', record.kind)
        .gte('created_at', fiveMinAgo)
      if ((recent ?? 0) > 1) return ok()
      message = { title: `${name} ${n.label}`, body: n.body, url: '/', tag: 'nudge' }
    }
  }

  if (table === 'quiz_answers' && to.notify_question) {
    const { count: answered } = await supabase
      .from('quiz_answers')
      .select('*', { count: 'exact', head: true })
      .eq('round_id', record.round_id)
      .eq('user_id', to.id)
    message = answered
      ? { title: `${name} 也答完了`, body: '去看看你们有多默契', url: '/quiz', tag: 'quiz' }
      : { title: `${name} 答完了默契测验`, body: '轮到你了,答完一起揭晓', url: '/quiz', tag: 'quiz' }
  }

  if (table === 'letters' && to.notify_notes) {
    message = { title: `💌 ${name} 给你写了一封信`, body: `${mdLabel(String(record.open_on))}才能打开`, url: '/letters', tag: `letter-${record.id}` }
  }

  if (!message) return ok()

  // 寄到对方的每一部手机
  await send(to.id, message)
  return ok()
})
