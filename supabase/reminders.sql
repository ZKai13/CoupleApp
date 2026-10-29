-- 每天早上 8 点(马来西亚时间)的提醒:纪念日前一天 / 当天、在一起的周年和里程碑、今天的约会
-- 做法:Supabase 的定时任务(pg_cron)每天叫一次 notify 函数,带着 { "type": "REMIND" }
--
-- 运行前先改两个地方(只在 SQL Editor 里改,改好的这份不要存回电脑、不要传上 GitHub):
--   <项目网址>  = Project Settings → API 里的 Project URL(和 .env.local 里的 VITE_SUPABASE_URL 一样),比如 https://abcd1234.supabase.co
--   <暗号>      = push-secrets.local 里 WEBHOOK_SECRET 那一串(和 Webhook 用的同一串)
-- 然后整段运行一次

-- 1. 通知开关:要不要收提醒
alter table public.profiles add column if not exists notify_reminders boolean not null default true;

-- 2. 打开定时任务和"从数据库发网络请求"的功能
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 3. 每天 UTC 0:00 = 马来西亚早上 8:00
-- (已经建过、想改的话,先运行 select cron.unschedule('daily-reminders'); 再运行下面这段)
select cron.schedule(
  'daily-reminders',
  '0 0 * * *',
  $$
  select net.http_post(
    url := '<项目网址>/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', '<暗号>'),
    body := '{"type": "REMIND"}'::jsonb
  );
  $$
);
