// 检查:每一个 supabase 资料库请求都真的有"送出去"。
// supabase.from(...).update(...) 这种写法只是"准备好"一个请求,
// 要 await、.then(...)、放进 Promise.all、return 或存进变量,才会真的送到资料库。
// 以前"需要"按收到没反应,就是少了 await(写好了信,没投进邮筒)。这个测试会抓出这种错。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// 找出"一整句只有 supabase 请求、前面没有 await / return / = 、后面也没有 .then"的地方
export function findUnsentRequests(code) {
  const lines = code.split('\n')
  const found = []
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    // 一句的开头:supabase.from( / supabase.rpc( ,或者 supabase 自己一行、下一行接 .from( / .rpc(
    const startsHere =
      /^supabase\.(from|rpc)\(/.test(t) || (t === 'supabase' && /^\.(from|rpc)\(/.test(lines[i + 1]?.trim() ?? ''))
    if (!startsHere) continue

    // 前一行(跳过空行和注释)如果还没结束(以 [ ( , = ? : 结尾,或是 await / return),表示这是别的式子的一部分
    let j = i - 1
    while (j >= 0 && (lines[j].trim() === '' || lines[j].trim().startsWith('//'))) j--
    const prev = j >= 0 ? lines[j].trim() : ''
    if (/[[(,=?:]$/.test(prev) || /\b(await|return)$/.test(prev)) continue

    // 把这一句接下来的 .xxx() 行都接起来,看有没有 .then(
    let statement = t
    let k = i + 1
    while (k < lines.length && lines[k].trim().startsWith('.')) statement += lines[k++].trim()
    if (statement.includes('.then(')) continue
    found.push(i + 1)
  }
  return found
}

async function listFiles(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await listFiles(path)))
    else if (/\.(jsx?|tsx?)$/.test(entry.name)) out.push(path)
  }
  return out
}

test('检查器本身:抓得到没送出的请求,也不会误报', () => {
  const bad = `
  async function ack() {
    supabase.from('nudges').update({ acked_at: x }).eq('id', id)
  }`
  assert.deepEqual(findUnsentRequests(bad), [3])

  const good = `
  await supabase.from('a').update(x).eq('id', 1)
  const { data } = await supabase
    .from('a')
    .select('*')
  supabase
    .from('b')
    .select('*')
    .then(() => {})
  const all = await Promise.all([
    supabase.from('c').select('*'),
    supabase.rpc('d'),
  ])
  return supabase.from('e').select('*')
  supabase.storage.from('photos').remove([p])`
  assert.deepEqual(findUnsentRequests(good), [])
})

test('src 和 supabase 里面没有"写了却没送出"的资料库请求', async () => {
  const root = new URL('..', import.meta.url).pathname
  const problems = []
  for (const dir of ['src', 'supabase']) {
    for (const file of await listFiles(join(root, dir))) {
      for (const line of findUnsentRequests(await readFile(file, 'utf8'))) problems.push(`${file.slice(root.length)}:${line}`)
    }
  }
  assert.deepEqual(problems, [], '这些地方的 supabase 请求没有 await / .then,不会真的送出去')
})
