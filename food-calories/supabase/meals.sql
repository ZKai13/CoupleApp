-- 食物卡路里 app:吃过的东西,一样一行
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
--
-- 注意:这个 app 没有登录,所以规则是"拿着公开钥匙(anon key)的人都能读、加、删"。
-- 公开钥匙本来就会放在网页里,所以知道你网址的人理论上看得到这张表。只放饮食记录,风险不大。

create table if not exists public.meals (
  id uuid primary key default gen_random_uuid(),
  -- 什么时候吃的
  eaten_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 80),
  grams numeric not null check (grams >= 0),
  kcal numeric not null check (kcal >= 0),
  protein numeric not null default 0 check (protein >= 0),
  carbs numeric not null default 0 check (carbs >= 0),
  fat numeric not null default 0 check (fat >= 0)
);

-- 按时间找"今天吃了什么"会比较快
create index if not exists meals_eaten_at_idx on public.meals (eaten_at desc);

-- 打开安全锁(RLS),再写清楚允许做什么:看、加、删(不需要改)
alter table public.meals enable row level security;

drop policy if exists "大家都能看" on public.meals;
create policy "大家都能看" on public.meals
  for select to anon, authenticated using (true);

drop policy if exists "大家都能加" on public.meals;
create policy "大家都能加" on public.meals
  for insert to anon, authenticated with check (true);

drop policy if exists "大家都能删" on public.meals;
create policy "大家都能删" on public.meals
  for delete to anon, authenticated using (true);
