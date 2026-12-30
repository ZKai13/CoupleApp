-- 行程:两个人各自几点到几点有什么事(上课、剪头发…),并排看;也可以接上 Google Calendar、iCloud 日历(只读)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
-- 接 Google / iCloud 还要部署云端小程序 supabase/functions/calendar-sync

-- ===== 1. 自己加的行程:两个人都看得到,只能改自己的 =====
create table if not exists public.schedule_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  day date not null,                          -- 哪一天;每星期的话 = 从哪一天开始
  start_time time not null,
  end_time time not null,
  weekly boolean not null default false,      -- 每个星期都有
  until date,                                 -- 每星期的到哪一天为止(null = 一直有)
  skip_days date[] not null default '{}',     -- 每星期的有哪几天不用(公共假期、停课)
  created_at timestamptz not null default now(),
  check (end_time > start_time),
  check (until is null or until >= day)
);

alter table public.schedule_events enable row level security;

drop policy if exists "两个人都能看行程" on public.schedule_events;
create policy "两个人都能看行程" on public.schedule_events
  for select to authenticated using (true);

drop policy if exists "只能加自己的行程" on public.schedule_events;
create policy "只能加自己的行程" on public.schedule_events
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能改自己的行程" on public.schedule_events;
create policy "只能改自己的行程" on public.schedule_events
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "只能删自己的行程" on public.schedule_events;
create policy "只能删自己的行程" on public.schedule_events
  for delete to authenticated using (user_id = auth.uid());

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'schedule_events') then
    alter publication supabase_realtime add table public.schedule_events;
  end if;
end $$;

-- ===== 2. 接上的日历:每人可以接很多个(Google 每个日历各有一个网址) =====
-- url 就像日历的钥匙:只有云端小程序读得到,连自己的手机都拿不回来(下面只开放别的栏位)
create table if not exists public.linked_calendars (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('google', 'icloud')),
  url text not null,
  name text not null default '',              -- 日历的名字,从那边拿回来的(Classes、Gym…)
  show_details boolean not null default true, -- 对方看得到名字;false = 只看得到"忙"
  checked_at timestamptz,                     -- 上次去拿的时间
  error text                                  -- 上次没拿到的原因
);

-- 第一版每人只能接一个 Google、一个 iCloud:换成可以接很多个。已经接上的会留着,行程等一下重新去拿
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'linked_calendars' and column_name = 'id') then
    drop table if exists public.linked_events;
    alter table public.linked_calendars drop constraint linked_calendars_pkey;
    alter table public.linked_calendars add column id uuid primary key default gen_random_uuid();
    alter table public.linked_calendars add column name text not null default '';
    update public.linked_calendars set checked_at = null;
  end if;
end $$;
drop function if exists public.replace_linked_events(uuid, text, jsonb);

-- 同一个网址再贴一次 = 更新原本那个,不会变两个
create unique index if not exists linked_calendars_user_url on public.linked_calendars (user_id, url);

alter table public.linked_calendars enable row level security;

revoke all on public.linked_calendars from anon, authenticated;
grant select (id, user_id, source, name, show_details, checked_at, error) on public.linked_calendars to authenticated;
grant update (show_details) on public.linked_calendars to authenticated;
grant delete on public.linked_calendars to authenticated;

drop policy if exists "只看得到自己接的日历" on public.linked_calendars;
create policy "只看得到自己接的日历" on public.linked_calendars
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能改自己接的日历" on public.linked_calendars;
create policy "只能改自己接的日历" on public.linked_calendars
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "只能断开自己接的日历" on public.linked_calendars;
create policy "只能断开自己接的日历" on public.linked_calendars
  for delete to authenticated using (user_id = auth.uid());

-- ===== 3. 从那边拿回来的行程(每次整批换新;断开就跟着全部删掉) =====
create table if not exists public.linked_events (
  calendar_id uuid not null references public.linked_calendars (id) on delete cascade,
  id text not null,
  title text not null default '',
  starts_at timestamptz,                      -- 有时间的
  ends_at timestamptz,
  first_day date,                             -- 整天的
  last_day date,
  busy boolean not null default true,         -- 那边标"有空"的 = false
  is_private boolean not null default false,  -- 那边标"私人"的:对方只看得到"忙"
  primary key (calendar_id, id)
);

alter table public.linked_events enable row level security;
-- 没有开任何规则 = 手机不能直接读这张表,只能透过下面的函数
revoke all on public.linked_events from anon, authenticated;

-- 某几天接上的行程:自己的全部看得到;对方的照 ta 的选择,不给名字的话 title = null
create or replace function public.linked_events_between(p_from timestamptz, p_to timestamptz, p_first date, p_last date)
returns table (id text, user_id uuid, source text, title text, starts_at timestamptz, ends_at timestamptz, first_day date, last_day date, busy boolean)
language sql
stable
security definer
set search_path = ''
as $$
  -- 两个日历里可能有同一件事,前面加上日历的编号才不会撞
  select e.calendar_id || '/' || e.id, c.user_id, c.source,
         case when c.user_id = auth.uid() or (c.show_details and not e.is_private) then e.title end,
         e.starts_at, e.ends_at, e.first_day, e.last_day, e.busy
  from public.linked_events e
  join public.linked_calendars c on c.id = e.calendar_id
  where auth.uid() is not null
    and ((e.starts_at < p_to and e.ends_at > p_from) or (e.first_day <= p_last and e.last_day >= p_first))
  order by e.starts_at;
$$;

revoke all on function public.linked_events_between(timestamptz, timestamptz, date, date) from public, anon;
grant execute on function public.linked_events_between(timestamptz, timestamptz, date, date) to authenticated;

-- 整批换新(旧的删掉、新的放进去,一次做完,不会有一半的时候)。只有云端小程序可以叫
create or replace function public.replace_linked_events(p_calendar uuid, p_name text, p_events jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 先锁住那一行:两个人同时打开时,一个做完才轮到下一个
  perform 1 from public.linked_calendars where id = p_calendar for update;
  if not found then return; end if;
  delete from public.linked_events where calendar_id = p_calendar;
  insert into public.linked_events (calendar_id, id, title, starts_at, ends_at, first_day, last_day, busy, is_private)
  select p_calendar, x.id, coalesce(x.title, ''), x.starts_at, x.ends_at, x.first_day, x.last_day, coalesce(x.busy, true), coalesce(x.is_private, false)
  from jsonb_to_recordset(p_events) as x(id text, title text, starts_at timestamptz, ends_at timestamptz, first_day date, last_day date, busy boolean, is_private boolean)
  on conflict do nothing;
  update public.linked_calendars set checked_at = now(), error = null, name = coalesce(p_name, '') where id = p_calendar;
end;
$$;

revoke all on function public.replace_linked_events(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.replace_linked_events(uuid, text, jsonb) to service_role;
