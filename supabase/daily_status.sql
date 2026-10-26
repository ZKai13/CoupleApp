-- 今日状态:每个人每天一条(一个表情 + 一句话),两个人都能看到
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 建表
create table public.daily_status (
  -- 谁的状态:自动填成当前登入的人
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 哪一天(由 app 按手机的本地日期填,不用数据库的日期,免得和马来西亚时间差几个小时)
  day date not null,
  -- 表情:要和 src/lib/moods.js 里的 value 一致
  mood text not null check (mood in ('happy', 'miss', 'calm', 'driven', 'tired', 'annoyed', 'sad', 'sick')),
  -- 一句话备注,选填,最多 30 个字
  note text check (note is null or char_length(note) <= 30),
  updated_at timestamptz not null default now(),
  -- 一个人一天只能有一条:同一天再选就是修改
  primary key (user_id, day)
);

-- 2. 打开安全锁(RLS)
alter table public.daily_status enable row level security;

-- 3. 规则
-- 两个人都能看到所有人的状态
create policy "登录用户可以查看" on public.daily_status
  for select to authenticated using (true);

-- 只能写自己的状态,不能冒充对方
create policy "只能记自己的状态" on public.daily_status
  for insert to authenticated with check (user_id = auth.uid());

-- 同一天改主意了,只能改自己的
create policy "只能修改自己的状态" on public.daily_status
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 4. 打开实时同步(对方一选,这边首页马上变)
alter publication supabase_realtime add table public.daily_status;
