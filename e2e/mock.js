// 假的 Supabase:模拟手机测试不碰真的资料库。
// 网页向 http://localhost:54321 发的每一个请求,都由这里回答:
//   资料表(rest/v1)用记忆体里的 tables 当资料库,支援 select / insert / update / delete、简单的筛选;
//   rpc、云端小程序(functions)、照片(storage)可以自己指定要回什么。
// 每个写入的动作都记在 log 里,测试可以检查"到底有没有送出去、送了什么"。
import { readFileSync } from 'node:fs'

export const ME = '6a33711c-e9cc-498f-b3cb-d7b0bdff195a' // 左边那个人(LEFT_USER_ID)
export const HER = '22222222-2222-2222-2222-222222222222'
export const PHOTO = new URL('./fixtures/food.jpg', import.meta.url).pathname

const HEADERS = {
  'content-type': 'application/json',
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-expose-headers': '*',
}

// 今天 / 几天前,本地时间
const pad = (n) => String(n).padStart(2, '0')
export const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const daysAgo = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d
}
export const minutesAgo = (m) => new Date(Date.now() - m * 60000).toISOString()

// PostgREST 的筛选:?col=eq.x、gte.、lt.、lte.、neq.、is.null、in.(a,b)
function matches(row, params) {
  for (const [key, value] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns', 'or'].includes(key)) continue
    const dot = value.indexOf('.')
    const op = value.slice(0, dot)
    const want = value.slice(dot + 1)
    const have = row[key] == null ? 'null' : String(row[key])
    if (op === 'eq' && have !== want) return false
    if (op === 'neq' && have === want) return false
    if (op === 'gte' && !(have >= want)) return false
    if (op === 'gt' && !(have > want)) return false
    if (op === 'lt' && !(have < want)) return false
    if (op === 'lte' && !(have <= want)) return false
    // 搜索:ilike.%火锅%(\\% 是普通的 %);not.is.null = 有填的
    if (op === 'ilike' && !have.toLowerCase().includes(want.slice(1, -1).replace(/\\(.)/g, '$1').toLowerCase())) return false
    if (op === 'not' && want === 'is.null' && row[key] == null) return false
    if (op === 'is' && want === 'null' && row[key] != null) return false
    if (op === 'in' && !want.replace(/[()]/g, '').split(',').includes(have)) return false
  }
  return true
}

/**
 * 登录成 who(ME 或 HER),装好假的 Supabase。
 * @param page Playwright 的 page
 * @param tables { 表名: [行, ...] },会被测试改动(像真的资料库)
 * @param opts.rpc { 名字: (参数) => 回答 }
 * @param opts.functions { 名字: (body) => 回答 }
 * @param opts.defaults { 表名: { 栏位: 预设值 } } 新增时数据库会自动填的(例如 from_user)
 * @param opts.missing [表名] 当作"还没运行 SQL"(回 404)
 * @returns log:[[动作, 表, 内容, 网址参数], ...]
 */
export async function mockSupabase(page, tables, opts = {}) {
  const who = opts.as ?? ME
  const log = []
  if (!tables.profiles) {
    tables.profiles = [
      { id: ME, name: '凯', avatar_url: null },
      { id: HER, name: '小美', avatar_url: null },
    ]
  }
  // 已经登录(把登录资料放进 localStorage,app 一打开就是登录状态)
  await page.addInitScript((id) => {
    localStorage.setItem(
      'sb-localhost-auth-token',
      JSON.stringify({
        access_token: 'e2e',
        token_type: 'bearer',
        expires_in: 999999,
        expires_at: Math.floor(Date.now() / 1000) + 999999,
        refresh_token: 'r',
        user: { id, aud: 'authenticated', role: 'authenticated', email: 'e2e@example.com' },
      }),
    )
  }, who)

  await page.route('http://localhost:54321/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const method = req.method()
    const path = url.pathname
    const body = () => JSON.parse(req.postData() || '{}')
    const reply = (status, data, extra = {}) =>
      route.fulfill({ status, headers: { ...HEADERS, ...extra }, body: data === undefined ? '' : JSON.stringify(data) })

    if (method === 'OPTIONS') return reply(200)

    // 照片:签名网址都回同一张测试照片
    if (path.startsWith('/storage/v1/object/sign/') && method === 'GET') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'image/jpeg', 'access-control-allow-origin': '*' }, body: readFileSync(PHOTO) })
    }
    if (path.startsWith('/storage/v1/object/sign/')) {
      return reply(200, body().paths.map((p) => ({ path: p, signedURL: `/object/sign/x/${p}?token=t`, error: null })))
    }
    if (path.startsWith('/storage/v1/')) {
      log.push(['storage', method, path])
      return reply(200, { Key: 'x' })
    }
    if (path.startsWith('/functions/v1/')) {
      const name = path.split('/').pop()
      log.push(['function', name, body()])
      const fn = opts.functions?.[name]
      return reply(200, fn ? fn(body()) : {})
    }
    if (path.startsWith('/rest/v1/rpc/')) {
      const name = path.split('/').pop()
      log.push(['rpc', name, body()])
      const fn = opts.rpc?.[name]
      return reply(200, fn ? fn(body()) : null)
    }

    const table = path.replace('/rest/v1/', '')
    if (opts.missing?.includes(table)) return reply(404, { message: 'relation does not exist', code: '42P01' })
    if (!(table in tables)) tables[table] = []
    const rows = tables[table]
    const params = [...url.searchParams]

    if (method === 'POST') {
      const data = body()
      const list = Array.isArray(data) ? data : [data]
      const conflict = url.searchParams.get('on_conflict')?.split(',')
      const out = list.map((values) => {
        const row = { id: `id-${Math.random().toString(36).slice(2, 8)}`, created_at: new Date().toISOString(), ...(opts.defaults?.[table] ?? {}), ...values }
        if (conflict) {
          const i = rows.findIndex((r) => conflict.every((k) => String(r[k]) === String(row[k])))
          if (i >= 0) return (rows[i] = { ...rows[i], ...values })
        }
        if (rows.some((r) => r.id === row.id)) return { duplicate: true }
        rows.unshift(row)
        return row
      })
      if (out.some((r) => r.duplicate)) return reply(409, { code: '23505', message: 'duplicate key' })
      log.push(['insert', table, data])
      const single = (req.headers().accept || '').includes('object')
      return reply(201, single ? out[0] : out)
    }
    if (method === 'PATCH') {
      const values = body()
      log.push(['update', table, values, url.search])
      tables[table] = rows.map((r) => (matches(r, params) ? { ...r, ...values } : r))
      return reply(200, [])
    }
    if (method === 'DELETE') {
      log.push(['delete', table, url.search])
      tables[table] = rows.filter((r) => !matches(r, params))
      return reply(200, [])
    }
    let found = rows.filter((r) => matches(r, params))
    // 小纸条要一页一页拿,所以认真照时间排、只给要的那几张(其他表照测试写的顺序,不用动)
    if (table === 'notes' && url.searchParams.get('limit')) {
      const newestFirst = url.searchParams.get('order')?.endsWith('.desc')
      found.sort((a, b) => a.created_at.localeCompare(b.created_at) * (newestFirst ? -1 : 1))
      found = found.slice(0, Number(url.searchParams.get('limit')))
    }
    const range = { 'content-range': `0-${found.length}/${found.length}` }
    if (method === 'HEAD') return reply(200, undefined, range)
    const single = (req.headers().accept || '').includes('object')
    return reply(200, single ? (found[0] ?? null) : found, range)
  })
  return log
}

// 只看某种动作:inserts(log, 'notes')
export const inserts = (log, table) => log.filter((l) => l[0] === 'insert' && l[1] === table).map((l) => l[2])
export const updates = (log, table) => log.filter((l) => l[0] === 'update' && l[1] === table)

// 测试里收集网页的错误(app 不应该有任何错误)
export function collectErrors(page) {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}
