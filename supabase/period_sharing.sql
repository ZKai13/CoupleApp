-- 经期 · 让对方看到:三个开关,默认全开(还没设置过 = 全开);都关掉对方就什么都拿不到。
-- 她第一次打开经期页会看到提示"ta 现在看得到",按"知道了"或改开关以后才算"设置过"。
-- 经期的表本来"只有自己看得到";这里用三个 security definer 函数,照开关只回传允许的部分。
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系(要先跑过 periods.sql)

-- ===== 1. 开关:每个人一行 =====
create table if not exists public.period_sharing (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  share_status boolean not null default true,   -- 经期第几天、下次大约几时
  share_calendar boolean not null default true, -- 月历(来的日子和预测)
  share_logs boolean not null default true,     -- 每天的量和感觉(那天也要勾了"让 ta 知道")
  updated_at timestamptz not null default now()
);

-- 以前建过表(默认是关):改成默认开
alter table public.period_sharing alter column share_status set default true;
alter table public.period_sharing alter column share_calendar set default true;
alter table public.period_sharing alter column share_logs set default true;

alter table public.period_sharing enable row level security;

drop policy if exists "只看得到自己的分享开关" on public.period_sharing;
create policy "只看得到自己的分享开关" on public.period_sharing
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能建自己的分享开关" on public.period_sharing;
create policy "只能建自己的分享开关" on public.period_sharing
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能改自己的分享开关" on public.period_sharing;
create policy "只能改自己的分享开关" on public.period_sharing
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===== 2. 对方开了哪些(只回传开关,不回传经期);还没设置过 = 全开,is_set = false =====
drop function if exists public.partner_period_sharing();
create or replace function public.partner_period_sharing()
returns table (user_id uuid, share_status boolean, share_calendar boolean, share_logs boolean, is_set boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(s.share_status, true),
         coalesce(s.share_calendar, true),
         coalesce(s.share_logs, true),
         s.user_id is not null
  from public.profiles p
  left join public.period_sharing s on s.user_id = p.id
  where p.id <> auth.uid()
  limit 1;
$$;

-- ===== 3. 对方的经期:"第几天"或"月历"开着才回传(没设置过 = 开着) =====
create or replace function public.partner_periods()
returns table (id uuid, start_on date, end_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.start_on, p.end_on
  from public.periods p
  left join public.period_sharing s on s.user_id = p.user_id
  where p.user_id <> auth.uid()
    and (coalesce(s.share_status, true) or coalesce(s.share_calendar, true))
  order by p.start_on;
$$;

-- ===== 4. 对方每天的量和感觉:"量和感觉"开着(没设置过 = 开着),而且那天也勾了"让 ta 知道";只给最近 60 天 =====
create or replace function public.partner_period_logs()
returns table (day date, flow text, symptoms text[])
language sql
stable
security definer
set search_path = ''
as $$
  select l.day, l.flow, l.symptoms
  from public.period_logs l
  left join public.period_sharing s on s.user_id = l.user_id
  where l.user_id <> auth.uid()
    and coalesce(s.share_logs, true)
    and l.share
    and l.day >= public.today_myt() - 60;
$$;

revoke all on function public.partner_period_sharing() from public, anon;
revoke all on function public.partner_periods() from public, anon;
revoke all on function public.partner_period_logs() from public, anon;
grant execute on function public.partner_period_sharing() to authenticated;
grant execute on function public.partner_periods() to authenticated;
grant execute on function public.partner_period_logs() to authenticated;

-- ===== 5. 实时同步:她改了开关,对方马上知道 =====
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'period_sharing') then
    alter publication supabase_realtime add table public.period_sharing;
  end if;
end $$;
