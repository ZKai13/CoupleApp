# 下一个 session 从这里接着做

更新:2026-12-06。给新的 Claude Code session 看的交接说明(也给我自己看)。

## 现在的状态

- 经期记录和「更多」面板 B2 都做好了,在 PR 里合并进 `main`(合并完以后,`main` 就是最新的)。
- 测试:98 个单元测试、144 个浏览器测试,全部通过。
- 做过的功能清单见 [TODOLIST.md](TODOLIST.md) 的「已完成」。

### 最近做的两样(新 session 改这两样时可以先看这些文件)

- **经期记录**:`src/pages/Period.jsx`、`src/lib/periods.js`(预测都在这里,`tests/periods.test.js` 测)、`supabase/periods.sql`
  - 只有自己读得到自己的记录;对方首页的「经期第 N 天」只透过数据库函数 `partner_period_today()` 拿「今天、而且勾了分享」的那一天
  - 状态日历(`src/pages/Moods.jsx`)上自己经期的日子有小水滴
- **「更多」面板 B2**:`src/components/MorePanel.jsx` + `MorePanel.css`
  - 功能清单和分组在 `src/lib/moreLinks.js`:`FEATURED`(上面四张大卡片)和 `MORE_GROUPS`(我们俩 / 生活 / 看看,每组有 `tint` 颜色)
  - 大卡片的「现在的状态」在 `src/lib/moreStatus.js`(每日一问轮到谁、下一个纪念日、可以打开的信、经期)
  - 加新功能时:放进 `MORE_GROUPS` 的某一组(或换掉 `FEATURED` 里的一个),再在 `src/App.jsx` 加路由

### 最新:快捷入口自己排 + 「更多」标题列
- 能选的东西和默认值:`src/lib/shortcutList.js`(`tests/shortcuts.test.js` 测);存和拿:`src/lib/shortcuts.js`(profiles 的 `home_shortcuts` / `more_featured`,手机上也存一份)
- 排的面板:`src/components/ShortcutEditor.jsx`;长按:`src/lib/longPress.js`
- 「更多」每个页面都在 `MORE_GROUPS` 某一组里,被选成大卡片的就不在下面那一排重复;设置变成右上角的头像(`UserMenu.jsx`)

### 最新:购物清单改版
- `src/pages/Shopping.jsx`(三个分页都在里面)、小工具 `src/lib/shopping.js`(图标猜测、链接标签、RM 格式、"这一趟";`tests/shopping.test.js` 测)
- 资料都在 `shopping_items`:`kind` = together / want;想买的照片在私人存储桶 `shopping`;设计稿在 Claude 的画布「购物清单 · 三个方向」最下面一排

### 最新:经期分享、月亮、一周小结、吃过了记成回忆
- 行程:`src/pages/Schedule.jsx`、`src/lib/schedule.js`(哪天有什么、都有空);接 Google / iCloud 在 `supabase/functions/calendar-sync`(`expand.js` 读 .ics),网址只有云端小程序读得到;首页那一行在 `src/lib/useNextUp.js`
- 帮对方记经期:`period_sharing.can_help`(默认开);对方只能走 `partner_save_period` / `partner_delete_period` / `partner_save_period_log`,不能直接碰表
- 经期「她的」:`src/pages/Period.jsx` 里的 `PartnerPeriod`;数据库 `supabase/period_sharing.sql`(三个 security definer 函数照开关回传);小提醒 `careTip`、容易怀孕的日子 `isFertile` 在 `src/lib/periods.js`
- 月亮:`src/pages/Moon.jsx`、`src/lib/moons.js`、`supabase/moons.sql`;故意不发通知、不进回顾和日历
- 一周小结:`src/components/WeekRecap.jsx`、`src/lib/weekRecap.js`
- 吃过了 → 回忆:`src/lib/memoryHandoff.js`(Wishlist 放、Memories 拿)
- 首页缓存 `src/lib/cache.js`:刚打开 app 先骨架(用户要的),app 里换页用内存里的,没网络 / 超过 4 秒才用 localStorage 存的。不要改回"一打开就显示上次的"
- 约会 → 回忆:`src/components/DateMemoryCard.jsx`(首页)、`DateMemorySheet.jsx`(放照片的面板,约会页也用)、`src/lib/dateMemory.js`、`supabase/date_memories.sql`(约会多 memory_id,link_date_memory 函数让两个人都能连)
- 下次见面:`src/components/MeetCountdown.jsx`(首页 + 日历页)、`src/lib/meet.js`、`supabase/meetups.sql`;他们平常周末不见面
- 用户说过:健身页和「一起吃一起看」的样子是他要的,不要再提议改

### 最新:小纸条升级(2026-12-30)
- 上线前要先跑 `supabase/notes_chat.sql`,并重新部署 `notify`(照片的通知写"传了一张照片")
- 页面 `src/pages/Notes.jsx`(资料、滚动、送出),画面拆成 `NoteBubble` / `NoteMenu`(长按)/ `NoteComposer`(输入栏)/ `NoteToList`(加进清单);收藏页 `NoteKeeps.jsx`
- 猜名字、日期、放哪里:`src/lib/noteText.js`(`tests/noteText.test.js`);照片的宽高写在文件名里(`…_1080x810.jpg`),没下载好也先留位置
- 在看旧的时候来了新的不算"已读",滑到最下面才算
- 手机的 Enter 是换行,按红色按钮送出;电脑 Enter 送出、Shift+Enter 换行
- 测试:`e2e/notes.spec.js`

### 最新:换页和照片变快(2026-12-27)
- 新页面拿资料:一张清单用 `useCachedList('page:名字')`,其他用 `useCachedState`;比较私人的加 `{ memoryOnly: true }`。拿不到资料时不要 set 成空的,不然会盖掉上次的内容
- 新的照片功能:上传 `uploadPhoto`、删除 `removePhotos`、显示 `usePhotos`(`thumb` 给列表,`full` 给全屏),都在 `src/lib/storage.js`。小图是 `原图.thumb.jpg`,旧照片由上传的人的手机在背景补,每次打开最多 12 张
- 照片存在手机上:`public/sw.js` 的 `photos-v1`。会被覆盖的照片,路径后面一定要带 `?v=版本`
- 测试:`e2e/speed.spec.js`;其他 e2e 测试都关掉 Service Worker
- 用户看过整个 app 重新设计的画稿,决定保持现在的样子(喜欢简约),不要再提议大改

### 最新:打开 app 变快
- `src/App.jsx`:先用手机上存的登入资料(`storedSession`)把首页画出来,凭证过期的话 Supabase 在背景换新的;没网络换不到也不踢回登入页(`e2e/startup.spec.js` 测)
- `public/sw.js`:网页本身(index.html)先用手机上存的、背景下载新的 → 发布新版本后要"再打开一次"才是新版本;新版本的页面文件下载失败会自动重新载入一次(`src/main.jsx` 的 `vite:preloadError`)

### 最新:有新版本时的「刷新」提示
- `src/components/UpdatePrompt.jsx` + `src/lib/appUpdate.js`:打开 3 秒后、每次从背景切回来(最多 5 分钟一次)去看网上的 `index.html` 主程序文件名;不一样就在 Tab 栏上面出现「有新版本了 · 刷新」,按了先把新网页存进 Service Worker 的 `shell-v1` 再重新载入
- 开发模式(npm run dev)不会出现

### 最新:首页不再每次 loading
- `src/lib/cache.js` 的 `useCachedState(key, 起点, { daily })`:用法像 `useState`,但每次拿到的资料都存一份(内存 + localStorage 的 `cache:…`),下次打开先显示存着的,网络回来再换新的。`daily: true` = 过了午夜就不用昨天的
- 首页、今天卡片、想你次数、今天发生了什么、下次见面、一周小结都用它;照片门票(signed URL)也存在 `signedUrls`(`src/lib/storage.js`)
- 退出登录会 `clearCache()` 全部清掉(`e2e/startup.spec.js` 测)
- 别的页面也想"打开就有"时,把 `useState(null)` 换成 `useCachedState('页面:名字', null)` 就好

## 我(用户)要做的
- [x] `shopping_wants.sql`、`period_sharing.sql`、`moons.sql`、`meetups.sql` 已经跑好了(2026-12-01,Claude 透过 Supabase 管理接口跑的)

- [ ] 到 Supabase → SQL Editor 运行 `supabase/periods.sql`(重复跑也没关系)。没跑之前经期页会显示「还没设置好」,其他功能不受影响
- [ ] 请她试一次:经期页「今天来了 → 记一下」,看我的首页有没有出现小卡片
- [ ] 两个人同时开着 app,看头像旁边的在线小绿点
- [ ] GitHub 把 repo 改成 Public(Settings → Danger Zone → Change repository visibility),在 About 写一句英文简介和 topics
- [ ] 去 Supabase 确认 Authentication 里的「Allow new users to sign up」是关的
- [ ] 还没测过的手机项目见 [SETUP_CHECKLIST.md](SETUP_CHECKLIST.md)

## 下一批可以做的(还没开始)

1. **待做清单**:见 [TODOLIST.md](TODOLIST.md) 的「待做清单:更完整、更快、更方便」,从第一批「变快」开始
2. **个人 GitHub 首页 README**:要先跟我问读什么系、想找哪种实习

## 规则提醒(新 session 也要照做)

- 项目说明在 `.claude/CLAUDE.md`,设计规则在根目录 `DESIGN.md`
- 改界面前先在设计画布(Design artifact)上画给我挑,挑好再做
- 合并流程:我说「合并」→ 开 PR → 等 CI 的 `check` 和 `e2e` 都过 → 用 `expectedHeadSha` 合并
- 新的 SQL 文件要能重复跑;Claude 可以透过 Supabase 管理接口(api.supabase.com)自己跑,跑之前先跟我说
- 跑 npm 前先 `export PATH="$HOME/.local/node/bin:$PATH"`;如果 `vite: not found`,先 `npm ci`
- 跟日期有关的测试要小心「今天是几号」(月初、清晨会让测试结果不一样):用固定时间或依今天算
