-- 一起存钱:定一个目标(例如"年底去泰国 RM3,000"),两个人各自存进去,看进度
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- ===== 1. 存钱目标 =====
create table if not exists public.saving_goals (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 30),
  target_cents integer not null check (target_cents > 0),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 存满的那一刻(还没满 = null)
  done_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.saving_goals enable row level security;

-- 目标是两个人一起的:都看得到、都可以改、都可以删
drop policy if exists "两个人都能看存钱目标" on public.saving_goals;
create policy "两个人都能看存钱目标" on public.saving_goals
  for select to authenticated using (true);

drop policy if exists "以自己的名义新增存钱目标" on public.saving_goals;
create policy "以自己的名义新增存钱目标" on public.saving_goals
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "两个人都能改存钱目标" on public.saving_goals;
create policy "两个人都能改存钱目标" on public.saving_goals
  for update to authenticated using (true) with check (true);

drop policy if exists "两个人都能删存钱目标" on public.saving_goals;
create policy "两个人都能删存钱目标" on public.saving_goals
  for delete to authenticated using (true);

-- ===== 2. 每一次存进去(负数 = 拿出来) =====
create table if not exists public.saving_deposits (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.saving_goals (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount_cents integer not null check (amount_cents <> 0),
  created_at timestamptz not null default now()
);

alter table public.saving_deposits enable row level security;

drop policy if exists "两个人都能看存了多少" on public.saving_deposits;
create policy "两个人都能看存了多少" on public.saving_deposits
  for select to authenticated using (true);

-- 只能以自己的名义存,只能删自己存的
drop policy if exists "只能以自己的名义存钱" on public.saving_deposits;
create policy "只能以自己的名义存钱" on public.saving_deposits
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能删自己存的" on public.saving_deposits;
create policy "只能删自己存的" on public.saving_deposits
  for delete to authenticated using (user_id = auth.uid());

-- ===== 3. 实时同步(加过就跳过) =====
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'saving_goals') then
    alter publication supabase_realtime add table public.saving_goals;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'saving_deposits') then
    alter publication supabase_realtime add table public.saving_deposits;
  end if;
end $$;
