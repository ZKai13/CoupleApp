# 吃了什么

拍食物照片,用 Gemini(免费额度)估算卡路里和蛋白质;按身体资料算每天该吃多少。只给自己用,没有登录。

- 网页:React + Vite,部署在 Vercel(独立的项目,Root Directory 设成 `food-calories`)
- 后端:Supabase 的 `meals` 表 + Edge Function `food-estimate`(Gemini 钥匙只放在 Supabase Secrets)
- 每日目标存在手机浏览器里(localStorage)

## 文件

| 路径 | 做什么 |
| --- | --- |
| `shared/food.js` | 给 Gemini 的提示词 + 整理回答(拆 markdown 围栏、整理数字) |
| `shared/targets.js` | 每天该吃多少(Mifflin-St Jeor 公式) |
| `supabase/meals.sql` | 建 `meals` 表 |
| `supabase/functions/food-estimate/index.ts` | 云端小程序(自动合并产生,要贴到 Supabase 的就是这份) |
| `scripts/estimate.mjs` | 终端机测试:给一张照片问 Gemini |
| `scripts/targets.mjs` | 终端机问答:算每天该吃多少 |
| `src/` | 网页 |

## 指令

| 指令 | 做什么 |
| --- | --- |
| `npm run dev` | 在电脑上跑网页(手机连同一个 Wi-Fi 也能开 `Network:` 那个网址) |
| `npm run estimate -- test-photos/x.jpg` | 用照片测试 Gemini(加 `--raw` 看原始回答) |
| `npm run models` | 列出你的钥匙能用的 Gemini 模型 |
| `npm run targets` | 终端机问答算目标 |
| `npm test` | 跑测试(不用钥匙) |
| `npm run build-function` | 改了 `shared/food.js` 或 `supabase/function-handler.ts` 后,重新合并云端小程序 |
