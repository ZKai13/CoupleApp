-- 1. 建表:小纸条
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  content text not null check (char_length(content) between 1 and 500),
  -- 谁写的:自动填成当前登入的人
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS)
alter table public.notes enable row level security;

-- 3. 规则
-- 登入的人都能看(两个人才能互相看到)
create policy "登录用户可以查看" on public.notes
  for select to authenticated using (true);

-- 只能以"自己"的名义写,不能冒充对方写
create policy "只能写自己的纸条" on public.notes
  for insert to authenticated with check (added_by = auth.uid());

-- 只能删除自己写的
create policy "只能删除自己的纸条" on public.notes
  for delete to authenticated using (added_by = auth.uid());

-- (故意没有"修改"规则:写出去的纸条不能改,像真的纸条一样)

-- 4. 打开实时同步
alter publication supabase_realtime add table public.notes;
