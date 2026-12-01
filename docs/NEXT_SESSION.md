# 下一个 session 从这里接着做

更新:2026-12-01。给新的 Claude Code session 看的交接说明(也给我自己看)。

## 现在的状态

- `main` 已经合并到 PR #32(作品集 README、截图、整理文件)。
- 分支 `claude/great-hopper-e0t2uu` 比 `main` 多一个 commit,**已推上去但还没合并**:
  - 经期记录(`src/pages/Period.jsx`、`src/lib/periods.js`、`supabase/periods.sql`、`tests/periods.test.js`、`e2e/period.spec.js`)
  - 状态日历上自己经期的小水滴(`src/pages/Moods.jsx`)
  - 首页:对方今天选择分享时出现「经期第 N 天」小卡片(`src/pages/Home.jsx`,用 `partner_period_today()`)
  - 测试全部通过:82 个单元测试、119 个浏览器测试

## 我(用户)要做的

- [ ] 到 Supabase → SQL Editor 运行 `supabase/periods.sql`(重复跑也没关系)。没跑之前经期页会显示「还没设置好」,其他功能不受影响
- [ ] 跟新 session 说「合并」,让它开 PR、等 CI 过了再合并经期这批
- [ ] 合并后请她试一次:经期页「今天来了 → 记一下」,看我的首页有没有出现小卡片
- [ ] GitHub 把 repo 改成 Public(Settings → Danger Zone → Change repository visibility),在 About 写一句英文简介和 topics
- [ ] 去 Supabase 确认 Authentication 里的「Allow new users to sign up」是关的
- [ ] 还没测过的手机项目见 [SETUP_CHECKLIST.md](SETUP_CHECKLIST.md)

## 下一个要做的:「更多」面板改成 B2(已经选好设计)

设计在设计画布(Design artifact)上:`More-B2.dc.html`(上面四张大卡片 + 下面每组一排左右滑的方卡片)。

要做的事:
1. `src/lib/moreLinks.js`:
   - 新增 `FEATURED`:每日一问、纪念日、时光胶囊、经期(上面四张大卡片)
   - `MORE_GROUPS` 改成三组(不含上面四个):
     - **我们俩**:默契测验、回忆、小心愿、约会、恋爱地图
     - **生活**:饮食、健身、一起存钱、一起吃一起看、购物清单
     - **看看**:日历、状态日历、每天一张、年度回顾
   - 每组加一个颜色:我们俩 = 胭脂粉、生活 = 绿(`--her`)、看看 = 蓝;颜色用 CSS 变量
   - `MORE_ROUTES` 要包含 `FEATURED` 的路径(`TabBar.jsx` 用它决定「更多」亮不亮)
2. 新的 `src/lib/moreStatus.js`(打开面板时拿一次,出错就不显示那一行字):
   - 每日一问:`pick_daily_question` + `answer_status` → 「小美答好了,等你」(要变粉色)/「等小美回答」/「还没回答」/「都答好了」
   - 纪念日:用 `src/lib/story.js` 的 `storyTimeline` 拿下一个 → 「小美生日 · 23 天」(7 天内变粉色)
   - 时光胶囊:收到、到日子、还没打开的信几封 → 「1 封可以打开了」(变粉色);没有就「还有 N 封在路上」或「写一封信」
   - 经期:`src/lib/periods.js` 的 `periodSummary` → 「经期第 N 天」(变粉色)/「距离下次 N 天」/「推迟了 N 天」/「记一下」
3. `src/components/MorePanel.jsx` + `MorePanel.css`:
   - 上面 2×2 大卡片(图标 + 名字 + 一行状态,有事要做的整张变淡粉色)
   - 下面每组:小标题 + 一排可以左右滑的方卡片(约 104×96,图标在上、名字在下,`overflow-x: auto`、`scroll-snap`、隐藏滚动条、左右贴齐屏幕边)。「一起吃一起看」名字要放得下
   - 面板本身可以往下拉关掉(`lib/sheetGestures.js`):左右滑那一排时不能误触往下拉
   - 保留 `.more-panel-item` 这个 class(`e2e/home.spec.js` 用它找「一起存钱」)
   - 最下面的意见单和设置(`UserMenu`)保留
4. 测试:更新 `e2e/home.spec.js` 的更多面板测试;加一个大卡片显示状态的测试(用 `e2e/mock.js` 的 `rpc` 选项)
5. 截图看浅色 / 深色、小 iPhone(375 宽)

## 之后可以做的(之前讨论过、还没做)

- 首页快捷入口可以自己选(长按选要哪几个、什么顺序,两个人各自设定)
- 一周小结(每个星期天晚上首页一张卡片:这周一起拍了几天、想了几次、花了多少)
- 个人 GitHub 首页 README(要先知道读什么系、想找哪种实习)

## 规则提醒(新 session 也要照做)

- 项目说明在 `.claude/CLAUDE.md`,设计规则在根目录 `DESIGN.md`
- 合并流程:用户说「合并」→ 开 PR → 等 CI 的 `check` 和 `e2e` 都过 → 用 `expectedHeadSha` 合并
- 新的 SQL 文件要能重复跑,告诉用户去 SQL Editor 运行
- 跑 npm 前先 `export PATH="$HOME/.local/node/bin:$PATH"`;如果 `vite: not found`,先 `npm ci`
