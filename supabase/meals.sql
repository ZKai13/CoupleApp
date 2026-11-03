-- 饮食:拍照估算卡路里后存下来的每一样东西,还有每个人的每日目标
-- 两个人都看得到对方吃了什么(和健身一样),但只能加、删自己的
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- ===== 1. 吃过的东西:一样一行(同一餐的几样用同一个时间) =====
create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  -- 谁吃的:自动填成当前登入的人
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  eaten_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  grams numeric not null check (grams >= 0),
  kcal numeric not null check (kcal >= 0),
  protein numeric not null default 0 check (protein >= 0),
  carbs numeric not null default 0 check (carbs >= 0),
  fat numeric not null default 0 check (fat >= 0)
);

-- 按"谁、哪一天"找会比较快
create index if not exists meals_user_eaten_idx on public.meals (user_id, eaten_at desc);

alter table public.meals enable row level security;

drop policy if exists "两个人都能看" on public.meals;
create policy "两个人都能看" on public.meals
  for select to authenticated using (true);

drop policy if exists "只能记自己吃的" on public.meals;
create policy "只能记自己吃的" on public.meals
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能删自己的" on public.meals;
create policy "只能删自己的" on public.meals
  for delete to authenticated using (user_id = auth.uid());

-- ===== 2. 每日目标:一个人一行(饮食页的"设定目标"算好后存这里) =====
create table if not exists public.nutrition_goals (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- 填的身体资料(性别、年龄、身高、体重、目标体重、活动量、速度),下次改目标时带出来
  profile jsonb not null,
  kcal integer not null check (kcal > 0),
  protein integer not null check (protein >= 0),
  carbs integer not null check (carbs >= 0),
  fat integer not null check (fat >= 0),
  updated_at timestamptz not null default now()
);

alter table public.nutrition_goals enable row level security;

drop policy if exists "两个人都能看" on public.nutrition_goals;
create policy "两个人都能看" on public.nutrition_goals
  for select to authenticated using (true);

drop policy if exists "只能设自己的" on public.nutrition_goals;
create policy "只能设自己的" on public.nutrition_goals
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能改自己的" on public.nutrition_goals;
create policy "只能改自己的" on public.nutrition_goals
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ===== 3. 实时同步:对方一记,这边马上看到 =====
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'meals') then
    alter publication supabase_realtime add table public.meals;
  end if;
end $$;
