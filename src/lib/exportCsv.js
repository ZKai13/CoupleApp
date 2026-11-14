// 导出备份:把记账变成 CSV(Excel、Numbers、Google 表格都打得开的表格文件)。
// 纯函数(只把资料变成文字),所以可以写单元测试;真的下载在 downloadText
import { getCategory } from './categories.js'
import { getPayment } from './payments.js'

// 一格里有逗号、引号、换行时,要用引号包起来,里面的引号写两次(CSV 的规定)
function cell(value) {
  const s = String(value ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const money = (cents) => ((cents ?? 0) / 100).toFixed(2)

// names: { [userId]: '名字' }
export function buildExpensesCsv(expenses, settlements, names) {
  const who = (id) => names[id] ?? '对方'
  const ids = Object.keys(names)
  const other = (id) => who(ids.find((x) => x !== id))
  const split = (row) => {
    if (row.is_private) return '自己的'
    if (row.split === 'self') return `${who(row.paid_by)}请客`
    if (row.split === 'other') return `帮${other(row.paid_by)}出`
    return '平分'
  }
  const lines = [['日期', '名称', '分类', '金额 (RM)', '谁付的', '怎么分', '付款方式', '账本', '帮朋友垫的 (RM)']]
  for (const row of expenses) {
    lines.push([
      row.spent_on,
      row.title,
      getCategory(row.category)?.label ?? row.category ?? '',
      money(row.amount_cents),
      who(row.paid_by),
      split(row),
      getPayment(row.payment_method)?.label ?? '',
      row.is_private ? `${who(row.paid_by)}的` : '我们的',
      row.fronted_cents ? money(row.fronted_cents) : '',
    ])
  }
  if (settlements.length) {
    lines.push([], ['还钱的日期', '谁还的', '金额 (RM)'])
    for (const s of settlements) lines.push([String(s.created_at ?? '').slice(0, 10), who(s.payer), money(s.amount_cents)])
  }
  // 开头的 \uFEFF(BOM):告诉 Excel 这是 UTF-8,中文才不会变成乱码
  return '﻿' + lines.map((line) => line.map(cell).join(',')).join('\r\n')
}

// 存成文件:iPhone 上先试"分享"(可以存到"文件"、传 WhatsApp…),不行就直接下载
export async function downloadText(text, filename, type = 'text/csv') {
  const file = new File([text], filename, { type })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return
    } catch (err) {
      if (err.name === 'AbortError') return // 自己按了取消
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.append(a) // 有些浏览器要放进页面里,文件名才算数
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
