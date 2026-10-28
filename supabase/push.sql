-- 通知(第一批:想你、小纸条、每日一问"对方答好了")
-- 到 Supabase 的 SQL Editor 里整段运行一次(要先运行过 miss_you.sql、daily_questions.sql)

-- 1. 每部手机的"收件地址"(开了通知的手机才有)。一个人可以有好几部
create table public.push_subscriptions (
  -- 地址本身就是独一无二的,直接当主键
  endpoint text primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 加密用的两把小钥匙(手机给的,寄通知时要用)
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

-- 只能管自己的手机。寄通知的 Edge Function 用的是管理员身份,不受这些规则限制
create policy "只能看自己的" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
create policy "只能加自己的" on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
create policy "只能改自己的" on public.push_subscriptions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "只能删自己的" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

-- 2. 每种通知要不要收(放在个人资料里,换手机也跟着走)。默认都开
alter table public.profiles
  add column notify_miss boolean not null default true,
  add column notify_notes boolean not null default true,
  add column notify_question boolean not null default true;
