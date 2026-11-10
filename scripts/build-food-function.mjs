// 把 src/lib/food.js、src/lib/receipt.js(提示词 + 整理回答)和 supabase/food-estimate-handler.ts 合并成一个文件:
//   supabase/functions/food-estimate/index.ts
// 为什么要合并:在 Supabase 后台贴代码时只能贴一个文件。合并出来的才是要贴的那份。
// 改了 src/lib/food.js 或 food-estimate-handler.ts 之后,跑一次 npm run build-food-function(npm test 会检查有没有忘记)

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url))

export async function buildFunction() {
  // food.js、receipt.js 里的 export / import 拿掉(合并成一个文件后不需要),其他原封不动
  const strip = (code) => code.replace(/^import .*$\n/gm, '').replace(/^export /gm, '')
  const shared = [await readFile(root('src/lib/food.js'), 'utf8'), await readFile(root('src/lib/receipt.js'), 'utf8')]
    .map(strip)
    .join('\n')
  const handler = await readFile(root('supabase/food-estimate-handler.ts'), 'utf8')
  return `// 自动产生的文件,不要直接改!改 src/lib/food.js、src/lib/receipt.js 或 supabase/food-estimate-handler.ts,再跑 npm run build-food-function
// 部署:Supabase → Edge Functions → food-estimate,把这整个文件贴进去 → Deploy

${shared}
${handler}`
}

// 直接跑这个脚本时才写文件(被测试 import 时不写)
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await mkdir(root('supabase/functions/food-estimate'), { recursive: true })
  await writeFile(root('supabase/functions/food-estimate/index.ts'), await buildFunction())
  console.log('✓ 已更新 supabase/functions/food-estimate/index.ts')
}
