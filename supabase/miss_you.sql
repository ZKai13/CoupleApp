-- 想你按钮:每点一下记一行,首页显示"今天想了你 N 次"
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 建表:谁、什么时候点的
create table public.miss_you (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 首页只查"今天"的,按时间建个索引,以后点了很多次也查得快
create index miss_you_created_at on public.miss_you (created_at);

-- 2. 打开安全锁(RLS)
alter table public.miss_you enable row level security;

-- 3. 规则:两个人都能看到;只能用自己的名义点(不能替对方点)
create policy "登录用户可以查看" on public.miss_you
  for select to authenticated using (true);
create policy "只能用自己的名义想你" on public.miss_you
  for insert to authenticated with check (from_user = auth.uid());

-- 4. 实时同步:对方一点,这边首页马上变
alter publication supabase_realtime add table public.miss_you;
