-- 1. 建表:纪念日
create table public.anniversaries (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  date date not null,
  -- 是不是"在一起"那一天(整张表里只能有一个)
  is_main boolean not null default false,
  added_by uuid default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 保证 is_main = true 的只有一行
create unique index only_one_main_anniversary
  on public.anniversaries (is_main) where is_main;

-- 2. 打开安全锁(RLS)
alter table public.anniversaries enable row level security;

-- 3. 规则:只有登录的人,才能看、加、改、删
create policy "登录用户可以查看" on public.anniversaries
  for select to authenticated using (true);

create policy "登录用户可以添加" on public.anniversaries
  for insert to authenticated with check (true);

create policy "登录用户可以修改" on public.anniversaries
  for update to authenticated using (true) with check (true);

create policy "登录用户可以删除" on public.anniversaries
  for delete to authenticated using (true);

-- 4. 打开实时同步
alter publication supabase_realtime add table public.anniversaries;

-- 5. 放进第一条:你们在一起的那天
insert into public.anniversaries (title, date, is_main)
values ('在一起', '2026-08-19', true);
