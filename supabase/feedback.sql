-- 意见单:想要的新功能、哪里不好用,都可以写在这里

-- 1. 建表
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  content text not null check (char_length(content) between 1 and 500),
  -- 做完了就打勾
  is_done boolean not null default false,
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS)
alter table public.feedback enable row level security;

-- 3. 规则
-- 登入的人都能看
create policy "登录用户可以查看" on public.feedback
  for select to authenticated using (true);

-- 只能以"自己"的名义写
create policy "只能写自己的意见" on public.feedback
  for insert to authenticated with check (added_by = auth.uid());

-- 任何一方都能打勾"已完成"(做功能的人需要勾)
create policy "登录用户可以修改" on public.feedback
  for update to authenticated using (true) with check (true);

-- 但只能删除自己写的
create policy "只能删除自己的意见" on public.feedback
  for delete to authenticated using (added_by = auth.uid());

-- 4. 打开实时同步
alter publication supabase_realtime add table public.feedback;
