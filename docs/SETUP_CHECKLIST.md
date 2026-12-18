# 你要做的设置(攒起来一次做完)

做完一项就把 `[ ]` 改成 `[x]`。照顺序做就好,大约 20 分钟。

## 1. Supabase → SQL Editor(贴上整个文件 → Run,每个都可以重复跑)
- [x] `supabase/expenses_fronted.sql`:帮朋友垫钱
- [x] `supabase/recurring_expenses.sql`:固定支出
- [x] `supabase/savings.sql`:一起存钱
- [x] `supabase/daily_photos.sql`:每天一张(也会建好放照片的私人存储桶 `daily`)
- [x] `supabase/nudges.sql`:我现在需要…
- [x] `supabase/quiz.sql`:默契小测验
- [x] `supabase/letters.sql`:时光胶囊
- [x] `supabase/calendar_events.sql`:日历上自己加的事

没跑的功能不会坏掉:首页的卡片会先藏起来,页面会提示"要先运行 xxx.sql"。

## 2. Supabase → Edge Functions:更新两个云端小程序
每个都是:点进去 → Code → 把文件内容整个贴进去盖掉旧的 → Deploy
- [x] `food-estimate` ← `supabase/functions/food-estimate/index.ts`(拍收据要用;也会有"Google 太忙时自动再试")
- [x] `notify` ← `supabase/functions/notify/index.ts`(新功能的通知、早上提醒今天能开的信和到期的账单)

## 3. Supabase → Database → Webhooks:再建 4 个
照 `docs/PUSH_SETUP.md` 第 4 步的表格填(Type 选 Supabase Edge Functions → `notify`,Method POST,
HTTP Headers 加 `x-webhook-secret` = 和以前同一串暗号),只有下面这几格不一样:

| Name | Table | Events |
|---|---|---|
| `notify_daily_photos` | `daily_photos` | 只勾 **Insert** |
| `notify_nudges` | `nudges` | 勾 **Insert** 和 **Update**(对方按"收到"是 Update) |
| `notify_quiz` | `quiz_answers` | 只勾 **Insert** |
| `notify_letters` | `letters` | 只勾 **Insert** |

- [x] 4 个都建好了

## 4. Supabase → Edge Functions → Secrets
- [x] `GEMINI_MODEL` = `gemini-3.5-flash`(已经做好)
- 以后如果饮食或拍收据显示"模型停用了",就来这里换成新的名字

## 5. 跟 Claude 说「合并」
- [ ] 合并后 Vercel 自动部署,手机上把小窝完全关掉再打开就是新版

## 6. 在手机上试一遍
记账
- [ ] 拍一张收据 → 金额、店名、分类有没有填好
- [ ] 打「Grab」→ 分类自动变成交通
- [ ] 记一笔打开「每月 N 号都记」→ 记账页上面出现「固定支出 1 ›」
- [ ] 记一笔打开「帮别人垫了」→ 上面出现「朋友还欠 RM… ›」

首页
- [ ] 「今天的一张」拍一张 → 对方收到通知、首页看到
- [ ] 「我现在需要…」按一个 → 对方收到通知,按「收到」→ 你收到"收到了 ♥"

更多
- [ ] 一起存钱:建一个目标、存一笔
- [ ] 默契小测验:开一轮,两个人都答完看分数
- [ ] 时光胶囊:写一封信给对方(对方会收到"给你写了一封信")
- [ ] 日历:看看纪念日、约会有没有自动出现,加一个考试周
- [ ] 年度回顾:左右滑看看
- [ ] 约会 → 「没想法?抽一个约会点子」→ 就这个

---

## 新一批(记账分类加到 20 个)
- [x] Supabase → SQL Editor:运行 `supabase/expenses_category_20.sql`(不跑的话,新的分类存不进去)
- [x] Supabase → SQL Editor:运行 `supabase/expenses_dessert.sql`(记账多"甜品"分类)
- [x] Supabase → Edge Functions → `food-estimate`:贴上最新的 `supabase/functions/food-estimate/index.ts` → Deploy(拍收据才会分进新的分类;不做也能用,只是 AI 还不认得新分类)

---

## 新一批(小纸条、app 图标数字、启动画面)
- [x] Supabase → SQL Editor:运行 `supabase/notes_extras.sql`(小纸条的「已读」和长按爱心;不跑的话这两样不会出现,其他照常)
- [x] Supabase → Edge Functions → `notify`:贴上最新的 `supabase/functions/notify/index.ts` → Deploy(app 关着时,图标上的红色数字才会跟着通知更新)
- [ ] 合并之后:把主屏幕上的小窝**删掉再从 Safari 重新加一次**(启动画面是加到主屏幕那一刻存下来的,不重新加看不到)。要重新登录一次、主题颜色重选一次,账和照片都在云端不会不见

---

## 新一批(动画、纪念日通知)
- [x] Supabase → Edge Functions → `notify`:贴上最新的 `supabase/functions/notify/index.ts` → Deploy(纪念日 / 第 100 天早上的通知会换成新的文字,点进去直接到首页看印章;不做也没关系,只是用旧的文字)

## 第 100 天的惊喜(11 月 26 日之前要做好)
- [x] Supabase → SQL Editor:运行 `supabase/surprises.sql`(惊喜的表和放照片的私人存储桶;不跑的话「准备惊喜」存不进去)
- [x] Supabase → Edge Functions → `notify`:贴上最新的 `supabase/functions/notify/index.ts` → Deploy(那天早上她会收到「今天有一个惊喜在等你」,不说内容)
- [ ] 跟 Claude 说「合并」
- [ ] 在**你自己的手机**:更多 → 你的名字 → 惊喜 → 准备惊喜 → 选 11 月 26 日、写话、放照片 → 封起来
- [x] 惊喜的长信栏位(`surprises.sql` 里的 `letter`):已经加好

## 饮食新版(存照片)
- [x] Supabase → SQL Editor:运行 `supabase/meals_photos.sql`(饮食的照片才存得下来;不跑也能记,只是没有照片)

## 经期记录

- [x] 到 Supabase → SQL Editor 运行 `supabase/periods.sql`(重复跑也没关系)

## 快捷入口自己排
- [x] Supabase → SQL Editor:运行 `supabase/shortcuts.sql`(不跑也能排,只是存在这部手机上,换手机或重新加到主屏幕就回到默认)

## 购物清单改版
- [x] Supabase → SQL Editor:运行 `supabase/shopping_wants.sql`(不跑的话「一起」照常能用,「我想买」存不进去)

## 经期分享、月亮
- [x] Supabase → SQL Editor:运行 `supabase/period_sharing.sql`(经期「让对方看到」;要先跑过 periods.sql)
- [x] Supabase → SQL Editor:运行 `supabase/moons.sql`(月亮)
- [x] Supabase → SQL Editor:运行 `supabase/meetups.sql`(下次见面;不跑也会照平常的星期一到五倒数,只是设不了特别的日子)

## 经期默认全开
- [x] Supabase → SQL Editor:再运行一次 `supabase/period_sharing.sql`(改成默认全开;一定要在合并之前跑,不然她会看到"凯看得到",其实还看不到)

## 约会 → 回忆
- [x] Supabase → SQL Editor:运行 `supabase/date_memories.sql`(一定要在合并之前跑:不跑的话回忆照样存得进去,但约会连不上,首页的卡片会一直出现)
