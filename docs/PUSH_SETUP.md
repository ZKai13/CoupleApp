# 通知设置步骤

照顺序做一次就好。全部在 Supabase 网页上操作,大约 15 分钟。

## 1. 跑 SQL

SQL Editor 里依次运行(跑过的就跳过):

1. `supabase/miss_you.sql`
2. `supabase/push.sql`

## 2. 放钥匙(Secrets)

打开电脑上的 `push-secrets.local`(在 CoupleApp 文件夹里,**不要发给别人**)。

Supabase → **Edge Functions** → **Secrets**,把里面三行各加一个:

| Name | Value |
|---|---|
| `VAPID_PUBLIC_KEY` | 文件里 `VAPID_PUBLIC_KEY=` 后面那串 |
| `VAPID_PRIVATE_KEY` | 文件里 `VAPID_PRIVATE_KEY=` 后面那串 |
| `WEBHOOK_SECRET` | 文件里 `WEBHOOK_SECRET=` 后面那串 |

## 3. 建 Edge Function

1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**
2. 名字填 `notify`
3. 把 `supabase/functions/notify/index.ts` 的内容整个贴进去 → **Deploy**
4. 部署好后进到 `notify` 的设置(Details),把 **Enforce JWT Verification**(或 Verify JWT)**关掉** → 保存
   (我们用自己的暗号 `x-webhook-secret` 保护它,不用 JWT)

## 4. 建 3 个 Webhook

Supabase → **Database** → **Webhooks**(有的版本在 **Integrations → Database Webhooks**,第一次要按 Enable)→ **Create a new hook**

每个都这样填,只有名字和表不一样:

| 栏位 | 填什么 |
|---|---|
| Name | `notify_miss` / `notify_notes` / `notify_answers` |
| Table | `miss_you` / `notes` / `daily_answers` |
| Events | 只勾 **Insert** |
| Type | **Supabase Edge Functions** → 选 `notify` |
| Method | POST |
| HTTP Headers | 加一个:Name `x-webhook-secret`,Value 填 `WEBHOOK_SECRET` 那串 |

## 5. 两部手机各开一次

1. **从主屏幕**打开 app(不要用 Safari 开)
2. 首页出现"🔔 开启通知"就按**开启**(或者右上角头像 → 打开**通知**)→ 跳出来的问题按**允许**

## 6. 测试

让对方点一下首页的"🫶 想你",你的手机应该会收到"xx 想你了 🫶"。

收不到的话:Supabase → Edge Functions → `notify` → **Logs**,把里面的红字截图给 Claude。

---

## 加约会邀请(💌 约会)时要再做的

上面 1~6 做过了的话,只要做这三步:

1. **跑 SQL**:SQL Editor 里运行 `supabase/date_invites.sql`
2. **更新 Edge Function**:Edge Functions → `notify` → Code,把 `supabase/functions/notify/index.ts` 的**最新内容**整个贴进去盖掉旧的 → **Deploy**
3. **再建一个 Webhook**,照第 4 步的表格填,只有这几格不一样:

| 栏位 | 填什么 |
|---|---|
| Name | `notify_dates` |
| Table | `date_invites` |
| Events | 勾 **Insert** 和 **Update**(对方回应、你改内容都是 Update) |

测试:你在"更多 → 约会"按 + 发一个邀请,对方手机应该收到"💌 xx 约你出去",点进 app 首页会跳出邀请。
对方按"答应 ♥",你会收到"xx 答应了 ♥"。

---

## 加健身打卡(💪 健身)时要再做的

1. **跑 SQL**:SQL Editor 里运行 `supabase/workouts.sql`
2. **更新 Edge Function**:Edge Functions → `notify` → Code,把 `supabase/functions/notify/index.ts` 的**最新内容**整个贴进去盖掉旧的 → **Deploy**
3. **再建两个 Webhook**,照第 4 步的表格填(暗号还是同一串),只有这几格不一样:

| Name | Table | Events |
|---|---|---|
| `notify_workouts` | `workouts` | 只勾 **Insert** |
| `notify_workout_cheers` | `workout_cheers` | 只勾 **Insert** |

测试:你在"更多 → 健身"按 + 打卡,对方收到"💪 xx 练完了";对方点 👏,你收到"👏 xx 给你加油"。
补打卡以前的日子、改今天的打卡,都不会寄通知。

收不到的话,在 SQL Editor 跑这句看最近几次 webhook 的结果(200 = 成功,401 = 暗号对不上):

```sql
select created, status_code, content from net._http_response order by created desc limit 10;
```

### 健身打卡加照片

只要在 SQL Editor 运行 `supabase/workouts_photos.sql`。想让通知标题带 📷,再把最新的 `notify` 贴进去 Deploy 一次(不做也能用,只是标题没有 📷)。

---

## 加每天早上的提醒(⏰ 纪念日、约会当天)

每天早上 8 点(马来西亚时间)自动提醒:纪念日前一天和当天、在一起的周年和第 100/200/365… 天、今天答应了的约会。两个人都会收到。

1. **更新 Edge Function**:把最新的 `supabase/functions/notify/index.ts` 整个贴进 `notify` → **Deploy**
2. **跑 SQL**:打开 `supabase/reminders.sql`,复制到 SQL Editor,**在 SQL Editor 里**把 `<项目网址>` 和 `<暗号>` 换成真的,再运行。
   (换好的那份不要存回电脑的文件里,暗号不能传上 GitHub)

马上试一次(不用等到早上 8 点):在 SQL Editor 运行下面这句(一样先换掉两个地方)。今天或明天刚好有纪念日 / 约会才会收到通知,没有就什么都不会发生。

```sql
select net.http_post(
  url := '<项目网址>/functions/v1/notify',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', '<暗号>'),
  body := '{"type": "REMIND"}'::jsonb
);
```

看定时任务有没有在跑:

```sql
select * from cron.job_run_details order by start_time desc limit 5;
```

---

## 加每天一张、我现在需要…、默契小测验、时光胶囊时要再做的

1. **跑 SQL**:`daily_photos.sql`、`nudges.sql`、`quiz.sql`、`letters.sql`
2. **更新 Edge Function**:把最新的 `supabase/functions/notify/index.ts` 整个贴进 `notify` → **Deploy**
3. **再建 4 个 Webhook**,照第 4 步的表格填(暗号还是同一串),只有这几格不一样:

| Name | Table | Events |
|---|---|---|
| `notify_daily_photos` | `daily_photos` | 只勾 **Insert** |
| `notify_nudges` | `nudges` | 勾 **Insert** 和 **Update** |
| `notify_quiz` | `quiz_answers` | 只勾 **Insert** |
| `notify_letters` | `letters` | 只勾 **Insert** |

早上 8 点的提醒(reminders.sql)不用改:更新 `notify` 以后,它会自动多提醒"今天可以打开的信"和"今天到期的固定支出"。
