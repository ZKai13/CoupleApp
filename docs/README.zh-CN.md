# 我们的小窝

[English](../README.md)

只给两个人用的情侣 app。我和女朋友每天都在 iPhone 上用:一起记账、写小纸条、拍食物让 AI 估算卡路里、存回忆、倒数纪念日、许愿……两支手机实时同步。可以加到主屏幕,用起来像原生 app,还能收通知。

![四个画面:首页、饮食、小心愿、每天一张](screenshots/cover.jpg)

> 截图用的是假资料(名字是 Leo 和 Mia)。真正的 app 只开放给我们两个人,没有公开的试用帐号。

## 亮点

- **像原生 app 的 PWA**:主屏幕图标、启动画面、安全区排版、app 图标上的未读数字、轻震(用 iOS 18 的开关小技巧),还有从 Supabase Edge Function 寄出的 **Web Push 通知**。
- **两个人实时同步**:用 Supabase Realtime 同步数据库的变化;broadcast 做「对方正在输入…」;Presence 做「对方在线」的小绿点。
- **安全规则写在数据库里,不靠前端**:每张表都开了 **RLS(行级安全)**。「自己答完才看得到对方的答案」「惊喜到了日子(马来西亚时间)才看得到」「只能改自己记的」这些规则,都由 Postgres 的权限规则和 `SECURITY DEFINER` 函数把关。照片放在私人存储桶,用有时限的临时网址显示。
- **AI 记饮食**:拍一餐,Edge Function 请 **Gemini** 估算每一样的克数、卡路里和三大营养素。先用比较快的模型,失败或超时就换下一个。存之前可以点 ½ / 1 / 1½ / 2 份调整。
- **照着真实生活设计的记账**:「我们的 / 我的 / ta 的」三本账、平分或请客、结清、固定支出、20 个分类、月度分析;金额像 TNG 一样输入(打 `1348` 就是 `13.48`)。用 **iOS 快捷指令**可以把 Apple Pay 或付款截图直接送进「待确认」。
- **有设计系统**:「暮色」风格写在 [DESIGN.md](../DESIGN.md):米白的纸、深棕的字、只用一种胭脂红。颜色全部用 CSS 变量,自动跟随深色模式;手绘的 SVG 图形元素(连起两个人的红线、印章、信封、拍立得)。
- **有节制的动画**:只动 transform 和 opacity,都在 300ms 以内,统一的曲线,每一个都照顾「减少动态效果」。删除时慢慢模糊消失、下面的滑上来补位(FLIP)。
- **有测试**:75 个单元测试(`node --test`)检查记账、营养、时间线等计算;113 个 Playwright 浏览器测试在模拟 iPhone 上、用假的 Supabase 把每个功能点一遍,每一页浅色 / 深色都用最难的资料(很长的名字、七位数金额)打开,检查有没有出错、有没有东西超出屏幕。每个 PR 都会在 GitHub Actions 自动跑代码检查、单元测试、打包和浏览器测试。

## 画面

| 首页 | 小纸条 | 记账 | 分析 |
| :-: | :-: | :-: | :-: |
| ![首页](screenshots/light-home.jpg) | ![小纸条](screenshots/light-notes.jpg) | ![记账](screenshots/light-expenses.jpg) | ![分析](screenshots/light-analysis.jpg) |
| **饮食** | **一起存钱** | **纪念日** | **小心愿** |
| ![饮食](screenshots/light-food.jpg) | ![一起存钱](screenshots/light-savings.jpg) | ![纪念日](screenshots/light-anniversary.jpg) | ![小心愿](screenshots/light-wishes.jpg) |
| **每天一张** | **时光胶囊** | **回忆** | **深色模式** |
| ![每天一张](screenshots/light-daily.jpg) | ![时光胶囊](screenshots/light-letters.jpg) | ![回忆](screenshots/light-memories.jpg) | ![深色首页](screenshots/dark-home.jpg) |

## 功能

| 功能 | 说明 |
| --- | --- |
| 首页 | 红线连起两个人的头像、在一起第几天、下一个纪念日(平常一行,第 100 天、周年这种大日子才变回大数字和印章);对方在线的小绿点;今天的状态;想你按钮(次数写在手绘的心里);快捷入口(记一笔、拍一餐、健身打卡、存一笔、写纸条);「今天发生了」;早上和晚上卡片顺序不一样 |
| 每日一问 | 每天一道题,也能自己出题;自己答完才看得到对方的答案,答完那一刻有揭晓动画 |
| 默契小测验 | 300 道题,不会重复;答完一轮看两个人有多默契 |
| 今天的状态 / 状态日历 | 每人每天选「在做什么」或自己写;月历用色块显示,还有「这个月的我们」 |
| 想你 | 点一下,爱心飞进今天的次数;首页显示对方今天想了你几次 |
| 小纸条 | 聊天样式、实时同步、未读红点、已读、对方正在输入、长按送爱心 |
| 记账 / 分析 | 三本账、平分或请客、结清、固定支出、快捷指令自动记账(设定见 [SHORTCUTS_SETUP.md](SHORTCUTS_SETUP.md));分析页有和上个月比、平均每天、花最多的一天、分类和付款方式 |
| 经期 | 今天来了 / 结束了、每天的量和感觉;平均周期、预测下次、推迟几天;画在状态日历上;可以选择让对方在首页看到「经期第 N 天」(只有自己能看全部记录) |
| 饮食 | 拍照让 Gemini 估算,调份量再存;每日目标的圆环;「我们」分页是两个人的餐桌照片墙;照片可以全屏看 |
| 健身 | 打卡练了哪里、照片,对方可以加油;连续几周、这星期、这个月练了哪里;「我们」分页是两人各占半格的月历 |
| 一起存钱 | 两种颜色的进度圆环(各存了多少)、照这个速度几时存满 |
| 纪念日 / 惊喜 / 回顾 | 倒数卡 + 「我们的故事」时间线;可以准备只有对方在那天才看得到的惊喜和长信;像 Spotify Wrapped 的「我们的前 N 天」和年度回顾 |
| 小心愿 | 各自的许愿卡,对方可以「帮 ta 实现」,实现了会盖章;每个心愿下面可以留言 |
| 一起吃一起看 | 想吃的店、想看的电影,两列瀑布流,抽一家 |
| 恋爱地图 / 约会 | 想去 / 去过的地方和攻略;发起约会邀请,对方答应或想改 |
| 每天一张 / 回忆 / 时光胶囊 | 每人每天一张照片排成拍立得照片墙;按月份的回忆相册和去过的地方地图;封起来、到了日子才能打开的信 |
| 购物清单 / 日历 / 意见单 | 一起打勾的清单;纪念日、约会、考试排在同一个日历;想要的新功能写在意见单 |
| 通知 | 想你、小纸条、每日一问、约会、健身、时光胶囊……每一种都能在设置里单独开关;每天早上 8 点提醒纪念日 |

## 技术

- **前端**:React 19、Vite、React Router;纯 CSS,颜色等写在 `src/index.css` 的变量里,跟随手机的浅色 / 深色模式;地图用 Leaflet / Google Maps
- **后端**:Supabase(Postgres + RLS、登入、实时同步、照片存储、Deno 写的 Edge Function、pg_cron 每天的提醒)
- **AI**:Google Gemini(REST API),只在 Edge Function 里叫,钥匙不会到手机上
- **部署**:Vercel(推送到 `main` 就会自动部署)
- **测试 / CI**:`node --test`、Playwright、oxlint、GitHub Actions
- **通知**:Web Push(`public/sw.js` 收通知,`supabase/functions/notify` 寄通知)

## 在自己电脑上跑起来

1. 安装 Node.js,在项目文件夹里运行 `npm install`
2. 在项目根目录新建 `.env.local`,写入你的 Supabase 设置(在 Supabase 网页的 Project Settings → API 里能找到):

   ```
   VITE_SUPABASE_URL=你的项目网址
   VITE_SUPABASE_ANON_KEY=你的 anon key
   ```

3. 运行 `npm run dev`,打开终端里显示的 `http://localhost:5173`
4. 想在 iPhone 上看:运行 `npm run dev -- --host`,手机和电脑连同一个 Wi-Fi,在 Safari 里打开 `Network:` 那个地址

其他命令:`npm run build`(打包)、`npm run lint`(代码检查)、`npm test`(测试,不用钥匙)。

饮食功能的测试脚本(直接问 Gemini,不经过 app):在 `.env.local` 加 `GEMINI_API_KEY=你的钥匙`,然后 `npm run food:models`(看能用哪些模型)、`npm run food:estimate -- test-photos/照片.jpg`。改了 `src/lib/food.js` 或 `supabase/food-estimate-handler.ts` 后要跑 `npm run build-food-function`(重新产生要贴到 Supabase 的 `supabase/functions/food-estimate/index.ts`)。

## 测试

| 指令 | 测什么 | 多久 |
|---|---|---|
| `npm test` | 75 个单元测试:计算对不对(记账、饮食、测验、日历…),还有"supabase 请求写了却没 await" | 几秒 |
| `npm run e2e` | 模拟手机测试(113 个):开本地网页 + 假的 Supabase(`e2e/mock.js`),在模拟 iPhone 上把每个功能点一遍,每一页浅色 / 深色都打开看有没有出错、超出屏幕 | 约 1.5 分钟 |
| `npm run lint` | 代码检查 | 几秒 |

开 PR 时 GitHub 会自动跑这三样(`.github/workflows/check.yml`),没过就是红叉。
第一次在自己电脑跑 `npm run e2e` 前,先装浏览器:`npx playwright install chromium`。

## 数据库(Supabase)

建表和权限规则都写在 [supabase/](../supabase/) 文件夹的 SQL 文件里。新建一个 Supabase 项目后,到 SQL Editor 里,按功能把这些文件逐个运行一次(同一行里按顺序跑):

| 功能 | SQL 文件 |
| --- | --- |
| 账号和头像 | `profiles.sql` → `profiles_realtime.sql` |
| 购物清单 | `shopping_items.sql` |
| 纪念日 | `anniversaries.sql` |
| 小纸条和未读红点 | `notes.sql` → `unread.sql` |
| 意见单 | `feedback.sql` |
| 记账 | `expenses.sql` → `expenses_private.sql` → `settlements.sql` → `expenses_category.sql` → `expenses_update.sql` → `expenses_payment.sql` → `expenses_category_more.sql` → `expenses_private_shared.sql` → `expenses_fronted.sql` → `expenses_category_20.sql` → `expenses_dessert.sql` |
| 固定支出 | `recurring_expenses.sql` |
| 一起存钱 | `savings.sql` |
| 每天一张 | `daily_photos.sql`(会建私人存储桶 `daily`),通知要建 Webhook `notify_daily_photos` |
| 我现在需要… | `nudges.sql`,通知要建 Webhook `notify_nudges`(Insert + Update) |
| 默契小测验 | `quiz.sql`,通知要建 Webhook `notify_quiz` |
| 时光胶囊 | `letters.sql`,通知要建 Webhook `notify_letters` |
| 日历 | `calendar_events.sql` |
| 想吃想看(以前叫心愿清单) | `wishlist.sql` → `wishlist_price_area.sql` → `wishlist_release_date.sql` → `wishlist_photo_location.sql` |
| 心愿清单 + 留言 | `wishes.sql`(重复跑也没关系) |
| 回忆 | `memories.sql` → `memories_tag.sql` |
| 照片改成私人 | `private_photos.sql`(要在心愿清单和回忆之后) |
| 今天的状态 | `daily_status.sql` → `daily_status_custom.sql` |
| 每日一问 | `daily_questions.sql`、`questions_keep.sql` |
| 想你 | `miss_you.sql` |
| 经期记录 | `periods.sql`(只有自己看得到;对方只透过 `partner_period_today()` 看到分享的那一天) |
| 饮食、拍收据记账 | `meals.sql`,然后部署 Edge Function `food-estimate`(Secrets 放 `GEMINI_API_KEY`,可选 `GEMINI_MODEL`) |
| 快捷指令自动记账 | `quick_expense.sql`,然后照 [SHORTCUTS_SETUP.md](SHORTCUTS_SETUP.md) 部署 `quick-expense` |
| 通知 | `push.sql`,然后照 [PUSH_SETUP.md](PUSH_SETUP.md) 设置 Edge Function 和 Webhook |

### 安全

- 每张表都开了 RLS(行级安全),数据库自己会检查"你是谁";没登录的人什么都读不到
- 公开注册已关闭,账号要在 Supabase 后台手动添加
- 回忆和心愿清单的照片放在私人存储桶,显示时用 1 小时有效的临时网址
- 每日一问"答完才能看对方的"这条规则写在数据库里,改前端也偷看不到
- 通知的私钥和 Webhook 暗号只放在 Supabase 的 Secrets 里;本地的 `push-secrets.local` 不会上传到 GitHub

## 项目结构

```
src/
  pages/        每个页面一对 .jsx 和 .css(Home、Expenses、Question……)
  components/   公用的小零件(底部 Tab 栏、顶部栏、头像、今天的状态、Graphics 图形元素)
  lib/          工具和设置(supabase 连接、日期、分类、题库、通知、照片网址、删除动画 vanish、共用动画 motion)
supabase/
  *.sql         数据库的 SQL 文件
  functions/    Edge Function(notify 寄通知、quick-expense 快捷指令记账、food-estimate 拍照估算卡路里)
public/         图标、PWA 设置(manifest)、Service Worker(sw.js)
```

## 设计规则

界面风格「暮色」写在 [DESIGN.md](../DESIGN.md):颜色、字号、圆角、组件、图形元素(红线、印章…),最后一节 "Mobile & Motion" 管手机体验和动效,冲突时以那一节为准。给 AI 助手看的项目说明在 [.claude/CLAUDE.md](../.claude/CLAUDE.md),后续想做的功能在 [TODOLIST.md](TODOLIST.md),还没做完的设置在 [SETUP_CHECKLIST.md](SETUP_CHECKLIST.md)。

## 怎么做出来的

我是初学者,和 AI 写代码助手(Claude Code)一起做的。每个功能的流程是:先在设计画布上画几种方案、挑一个、做进 app、写单元测试和浏览器测试,CI 通过了才用 PR 合并。

## 加到 iPhone 主屏幕

用 Safari 打开部署后的网址 → 点底部的分享按钮 → 添加到主屏幕。之后**从主屏幕打开**,才能开通知(iOS 16.4 以上)。
