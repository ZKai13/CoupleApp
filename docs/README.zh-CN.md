# 我们的小窝

[English](../README.md)

只给两个人用的情侣 app:每日一问、小纸条、回忆、心愿清单、记账……可以加到 iPhone 主屏幕,像原生 app 一样用,还能收通知。

界面风格叫「暮色」:米白的纸、深棕的字、一点胭脂红,一根红线把两个人连在一起。

## 功能

| 功能 | 说明 |
| --- | --- |
| 首页 | 两个人的头像被一根红线连起来、在一起第几天、最近的纪念日 / 约会;今天的状态;想你按钮;今日一问(还没答完才出现);那年今天 |
| 💬 每日一问 | 每天一道题(内置 150 道,也能自己出题),自己答完才看得到对方的答案(答完那一刻有揭晓动画);以前的题可以翻回去看 |
| 📝 今天的状态 / 状态日历 | 每人每天选"在做什么"(上课中、复习中…或自己写)+ 一句话;排成月历 |
| 🫶 想你 | 点一下,爱心飞到今天的次数上;首页显示对方今天想了你几次 |
| 💌 小纸条 | 聊天样式,实时同步,未读红点 |
| 🎞️ 回忆 | 时间线,每条最多 9 张照片,标签筛选,全屏左右滑看图 |
| 🌟 小心愿 | 我的 / ta 的心愿;只能写自己的,可以"帮 ta 实现";每个心愿下面可以留言 |
| 🍜 一起吃一起看 | 想吃 / 想看;价位、地区筛选;🎲 今天吃什么;照片和地图位置 |
| 💰 记账 | Apple Pay / TNG 截图 / 敲手机背面自动送进"待确认"(设定见 [SHORTCUTS_SETUP.md](SHORTCUTS_SETUP.md));"我们的"、"我的"、"ta 的"三本账(ta 的只能看);我们的分平分 / 我请客;结清;12 个分类;付款方式;分析页(分类环形图、付款方式、最近 6 个月) |
| 💝 纪念日 | 倒数日、里程碑印章(第 1000 天…)、显示是谁加的 |
| 💌 约会 | 发起约会邀请(时间、地点、行程),对方答应或想改 |
| 🗺️ 恋爱地图 | 想去 / 去过的地方,攻略和参考价格 |
| 💪 健身 | 打卡练了哪些部位、照片,对方可以加油 |
| 🍱 饮食 | 拍食物照片(可以补一句"饭只吃了一半"),Gemini 估算每一样的克数、卡路里、蛋白质、碳水、脂肪;不知道几克就点"半份 / 多一点 / 两份",或直接改克数再存;按身体资料算每天该吃多少,看今天的进度;也看得到对方今天吃了什么 |
| 🛒 购物清单 | 两个人一起加、一起打勾 |
| 📮 意见单 | 想要的新功能写在这里 |
| 🔔 通知 | 对方点想你、写小纸条、回答每日一问、约会、健身时通知你;每种都能单独开关 |
| ⚙️ 设置 | 「更多」页最下面:改名字、换头像、通知设置、退出登录 |

两个人的数据实时同步,对方改了,这边马上看到。各自的"我的"账本对方也看得到,但只能改自己记的。

## 技术

- 前端:React 19 + Vite,路由用 react-router
- 后端:Supabase(登录、数据库、实时同步、照片存储、Edge Function 寄通知)
- 部署:Vercel(推送到 `main` 就会自动部署)
- 样式:纯 CSS,颜色等写在 `src/index.css` 的变量里,跟随手机的浅色 / 深色模式
- 通知:Web Push(`public/sw.js` 收通知,`supabase/functions/notify` 寄通知)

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
| `npm test` | 计算对不对(记账、饮食、测验、日历…),还有"supabase 请求写了却没 await" | 几秒 |
| `npm run e2e` | 模拟手机测试:开本地网页 + 假的 Supabase(`e2e/mock.js`),在模拟 iPhone 上把每个功能点一遍,每一页浅色 / 深色都打开看有没有出错、超出屏幕 | 约 1.5 分钟 |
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
| 记账 | `expenses.sql` → `expenses_private.sql` → `settlements.sql` → `expenses_category.sql` → `expenses_update.sql` → `expenses_payment.sql` → `expenses_category_more.sql` → `expenses_private_shared.sql` → `expenses_fronted.sql` → `expenses_category_20.sql` |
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
| 每日一问 | `daily_questions.sql` |
| 想你 | `miss_you.sql` |
| 饮食、拍收据记账 | `meals.sql`,然后部署 Edge Function `food-estimate`(Secrets 放 `GEMINI_API_KEY`,可选 `GEMINI_MODEL`) |
| 快捷指令自动记账 | `quick_expense.sql`,然后照 [SHORTCUTS_SETUP.md](SHORTCUTS_SETUP.md) 部署 `quick-expense` |
| 通知 | `push.sql`,然后照 [supabase/PUSH_SETUP.md](../supabase/PUSH_SETUP.md) 设置 Edge Function 和 Webhook |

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
  lib/          工具和设置(supabase 连接、日期、分类、题库、通知、照片网址、删除动画 vanish)
supabase/
  *.sql         数据库的 SQL 文件
  functions/    Edge Function(notify 寄通知、quick-expense 快捷指令记账、food-estimate 拍照估算卡路里)
public/         图标、PWA 设置(manifest)、Service Worker(sw.js)
```

## 设计规则

界面风格「暮色」写在 [DESIGN.md](../DESIGN.md):颜色、字号、圆角、组件、图形元素(红线、印章…),最后一节 "Mobile & Motion" 管手机体验和动效,冲突时以那一节为准。给 AI 助手看的项目说明在 [CLAUDE.md](../.claude/CLAUDE.md),后续想做的功能在 [TODOLIST.md](TODOLIST.md)。

## 加到 iPhone 主屏幕

用 Safari 打开部署后的网址 → 点底部的分享按钮 → 添加到主屏幕。之后**从主屏幕打开**,才能开通知(iOS 16.4 以上)。
