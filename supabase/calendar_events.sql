-- 一起的日历:自己加的事(考试周、旅行、很忙的几天…)。纪念日、约会、固定支出、信会自动放进日历,不用另外加
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 30),
  kind text not null default 'other' check (kind in ('exam', 'trip', 'busy', 'other')),
  start_day date not null,
  end_day date not null,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (end_day >= start_day)
);

alter table public.calendar_events enable row level security;

-- 日历是两个人一起的:都看得到,都可以删
drop policy if exists "两个人都能看日历" on public.calendar_events;
create policy "两个人都能看日历" on public.calendar_events
  for select to authenticated using (true);

drop policy if exists "以自己的名义加到日历" on public.calendar_events;
create policy "以自己的名义加到日历" on public.calendar_events
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "两个人都能删日历上的事" on public.calendar_events;
create policy "两个人都能删日历上的事" on public.calendar_events
  for delete to authenticated using (true);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'calendar_events') then
    alter publication supabase_realtime add table public.calendar_events;
  end if;
end $$;
