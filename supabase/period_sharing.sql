-- 经期 · 让对方看到、帮我记:四个开关,默认全开(还没设置过 = 全开);都关掉对方就什么都拿不到。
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

-- 第四个开关:对方可以帮我记(加、改、删)
alter table public.period_sharing add column if not exists can_help boolean not null default true;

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
returns table (user_id uuid, share_status boolean, share_calendar boolean, share_logs boolean, can_help boolean, is_set boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(s.share_status, true),
         coalesce(s.share_calendar, true),
         coalesce(s.share_logs, true),
         coalesce(s.can_help, true),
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

-- ===== 4. 对方每天的量和感觉:"量和感觉"开着(没设置过 = 开着),而且那天也勾了"让 ta 知道";只给最近 60 天
--       (可以帮忙记的话,以前的也给:不然点开旧的一天是空白的,一存就把 ta 原本记的盖掉了) =====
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
    and (coalesce(s.can_help, true) or l.day >= public.today_myt() - 60);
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

-- ===== 6. 帮对方记 =====
-- 表的规则没有放宽:对方还是不能直接碰这两张表,只能透过下面三个函数。
-- 每个函数都先问"ta 有没有让我帮忙",而且记下来的一定算在 ta 名下(user_id = ta)

-- 我可以帮谁记:ta 开着"可以帮我记",而且那一部分我本来就看得到;不行就回传 null
create or replace function public.period_help_owner(p_logs boolean)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from public.profiles p
  left join public.period_sharing s on s.user_id = p.id
  where auth.uid() is not null
    and p.id <> auth.uid()
    and coalesce(s.can_help, true)
    and case when p_logs then coalesce(s.share_logs, true)
             else coalesce(s.share_status, true) or coalesce(s.share_calendar, true) end
  limit 1;
$$;

-- 记一次(p_id 是 null)或改一次的开始、结束
create or replace function public.partner_save_period(p_id uuid, p_start date, p_end date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := public.period_help_owner(false);
begin
  if owner is null then raise exception 'ta 没有打开"可以帮我记"'; end if;
  if p_id is null then
    insert into public.periods (user_id, start_on, end_on) values (owner, p_start, p_end);
  else
    update public.periods set start_on = p_start, end_on = p_end where id = p_id and user_id = owner;
    if not found then raise exception '这一次已经不在了'; end if;
  end if;
end;
$$;

-- 删掉一次,连那几天的量和感觉(ta 没有分享的那几天留着,不替 ta 删)
create or replace function public.partner_delete_period(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := public.period_help_owner(false);
  gone public.periods;
begin
  if owner is null then raise exception 'ta 没有打开"可以帮我记"'; end if;
  delete from public.periods where id = p_id and user_id = owner returning * into gone;
  if gone.id is null then return; end if;
  if public.period_help_owner(true) is not null then
    delete from public.period_logs
    where user_id = owner and share
      and day between gone.start_on and coalesce(gone.end_on, public.today_myt());
  end if;
end;
$$;

-- 记某一天的量和感觉。那天 ta 自己记了、但没有让我知道 → 不盖掉
create or replace function public.partner_save_period_log(p_day date, p_flow text, p_symptoms text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid := public.period_help_owner(true);
begin
  if owner is null then raise exception 'ta 没有打开"可以帮我记"'; end if;
  insert into public.period_logs (user_id, day, flow, symptoms, share, updated_at)
  values (owner, p_day, p_flow, coalesce(p_symptoms, '{}'), true, now())
  on conflict (user_id, day) do update
    set flow = excluded.flow, symptoms = excluded.symptoms, updated_at = now()
    where public.period_logs.share;
  if not found then raise exception '这一天 ta 自己记过了'; end if;
end;
$$;

revoke all on function public.period_help_owner(boolean) from public, anon, authenticated;
revoke all on function public.partner_save_period(uuid, date, date) from public, anon;
revoke all on function public.partner_delete_period(uuid) from public, anon;
revoke all on function public.partner_save_period_log(date, text, text[]) from public, anon;
grant execute on function public.partner_save_period(uuid, date, date) to authenticated;
grant execute on function public.partner_delete_period(uuid) to authenticated;
grant execute on function public.partner_save_period_log(date, text, text[]) to authenticated;
