-- 「月亮」:我们俩的亲密记录。只有登录的两个人看得到(公开注册已关)。
-- 不发通知、不进年度回顾、不进日历,只在「月亮」这一页。
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

create table if not exists public.moons (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  -- 大概什么时候:morning / afternoon / night / late
  slot text check (slot is null or slot in ('morning', 'afternoon', 'night', 'late')),
  -- 保护:condom / other / none;没写 = null
  protection text check (protection is null or protection in ('condom', 'other', 'none')),
  -- 几个月亮(1~5,选填)
  rating smallint check (rating is null or rating between 1 and 5),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.moons enable row level security;

drop policy if exists "月亮:登录用户可以看" on public.moons;
create policy "月亮:登录用户可以看" on public.moons
  for select to authenticated using (true);

drop policy if exists "月亮:登录用户可以记" on public.moons;
create policy "月亮:登录用户可以记" on public.moons
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "月亮:登录用户可以改" on public.moons;
create policy "月亮:登录用户可以改" on public.moons
  for update to authenticated using (true) with check (true);

drop policy if exists "月亮:登录用户可以删" on public.moons;
create policy "月亮:登录用户可以删" on public.moons
  for delete to authenticated using (true);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'moons') then
    alter publication supabase_realtime add table public.moons;
  end if;
end $$;
