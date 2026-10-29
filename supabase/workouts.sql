-- 健身打卡:每人每天一条(练了哪些部位 + 一句话),对方可以加油
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 打卡表
create table public.workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 哪一天(由 app 按手机的本地日期填)
  day date not null,
  -- 练了哪些部位:要和 src/lib/workouts.js 里的 value 一致,至少一个
  parts text[] not null check (
    cardinality(parts) > 0
    and parts <@ array['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'other']
  ),
  note text check (note is null or char_length(note) <= 60),
  created_at timestamptz not null default now(),
  -- 一个人一天只有一条:同一天再打卡就是修改
  unique (user_id, day)
);

-- 2. 加油:对方在某一次打卡下面点 👏 或写一句话(可以加很多次)
create table public.workout_cheers (
  id uuid primary key default gen_random_uuid(),
  workout_id uuid not null references public.workouts (id) on delete cascade,
  from_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 没写字 = 只是拍拍手
  message text check (message is null or char_length(message) <= 60),
  created_at timestamptz not null default now()
);

create index workout_cheers_workout on public.workout_cheers (workout_id);

-- 3. 打开安全锁(RLS)
alter table public.workouts enable row level security;
alter table public.workout_cheers enable row level security;

-- 4. 规则:两个人都能看;打卡只能记、改、删自己的
create policy "登录用户可以查看" on public.workouts
  for select to authenticated using (true);
create policy "只能记自己的打卡" on public.workouts
  for insert to authenticated with check (user_id = auth.uid());
create policy "只能修改自己的打卡" on public.workouts
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
create policy "只能删除自己的打卡" on public.workouts
  for delete to authenticated using (user_id = auth.uid());

-- 加油:用自己的名义加,只能删自己加的
create policy "登录用户可以查看" on public.workout_cheers
  for select to authenticated using (true);
create policy "只能用自己的名义加油" on public.workout_cheers
  for insert to authenticated with check (from_user = auth.uid());
create policy "只能删除自己的加油" on public.workout_cheers
  for delete to authenticated using (from_user = auth.uid());

-- 5. 通知开关:要不要收健身相关的通知
alter table public.profiles add column if not exists notify_fitness boolean not null default true;

-- 6. 实时同步:对方一打卡、一加油,这边马上变
alter publication supabase_realtime add table public.workouts;
alter publication supabase_realtime add table public.workout_cheers;
