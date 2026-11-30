-- 经期记录:哪天来、哪天结束,每天的量和感觉。
-- 这是很私密的资料,所以规则比别的表严格:
--   · 只有自己看得到、改得到自己的记录(对方直接读这两张表什么都拿不到)
--   · 对方只能透过 partner_period_today() 看到"今天、而且自己勾了让 ta 知道"的那一天
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- ===== 0. "马来西亚的今天"(惊喜那里已经有了,这里再写一次,没跑过 surprises.sql 也能用) =====
create or replace function public.today_myt()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;

-- ===== 1. 每一次经期:哪天开始、哪天结束(还没结束 = null) =====
create table if not exists public.periods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  start_on date not null,
  end_on date,
  created_at timestamptz not null default now(),
  constraint periods_end_after_start check (end_on is null or end_on >= start_on),
  constraint periods_one_start_per_day unique (user_id, start_on)
);

alter table public.periods enable row level security;

-- 只有自己:看、加、改、删都只能是自己的
drop policy if exists "只看得到自己的经期" on public.periods;
create policy "只看得到自己的经期" on public.periods
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能记自己的经期" on public.periods;
create policy "只能记自己的经期" on public.periods
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能改自己的经期" on public.periods;
create policy "只能改自己的经期" on public.periods
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "只能删自己的经期" on public.periods;
create policy "只能删自己的经期" on public.periods
  for delete to authenticated using (user_id = auth.uid());

-- ===== 2. 每天的记录:量(少 / 中 / 多)、感觉、要不要让对方知道 =====
create table if not exists public.period_logs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  flow text check (flow is null or flow in ('light', 'medium', 'heavy')),
  symptoms text[] not null default '{}' check (cardinality(symptoms) <= 12),
  share boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.period_logs enable row level security;

drop policy if exists "只看得到自己的经期记录" on public.period_logs;
create policy "只看得到自己的经期记录" on public.period_logs
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能写自己的经期记录" on public.period_logs;
create policy "只能写自己的经期记录" on public.period_logs
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能改自己的经期记录" on public.period_logs;
create policy "只能改自己的经期记录" on public.period_logs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "只能删自己的经期记录" on public.period_logs;
create policy "只能删自己的经期记录" on public.period_logs
  for delete to authenticated using (user_id = auth.uid());

-- ===== 3. 对方的首页:今天对方勾了"让 ta 知道"的话,拿到"第几天 + 量 + 感觉" =====
-- security definer = 用表的主人的权限跑(绕过上面"只有自己"的规则),
-- 所以这里一定只回传"今天 + 有分享 + 不是自己"的那一行,别的什么都不给
create or replace function public.partner_period_today()
returns table (user_id uuid, start_on date, flow text, symptoms text[])
language sql
stable
security definer
set search_path = ''
as $$
  select l.user_id, p.start_on, l.flow, l.symptoms
  from public.period_logs l
  join public.periods p
    on p.user_id = l.user_id
   and p.start_on <= l.day
   and (p.end_on is null or p.end_on >= l.day)
  where l.day = public.today_myt()
    and l.share
    and l.user_id <> auth.uid()
  order by p.start_on desc
  limit 1;
$$;

revoke all on function public.partner_period_today() from public, anon;
grant execute on function public.partner_period_today() to authenticated;

-- ===== 4. 实时同步(加过就跳过) =====
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'periods') then
    alter publication supabase_realtime add table public.periods;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'period_logs') then
    alter publication supabase_realtime add table public.period_logs;
  end if;
end $$;
