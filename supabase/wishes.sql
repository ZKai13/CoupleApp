-- 心愿清单:我和女朋友各自的心愿(想要的东西、想做的事…)
-- 每个人只写自己的心愿;对方可以按"帮 ta 实现",心愿就移到"实现了"
-- (以前的"心愿清单"是想吃、想看,现在叫"想吃想看",还在 wishlist_items 表里,不用动)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段(包括最下面的留言)→ Run。跑一次就好

-- 1. 建表
create table public.wishes (
  id uuid primary key default gen_random_uuid(),
  -- 心愿本身
  title text not null check (char_length(title) between 1 and 60),
  -- 多说几句(选填)
  note text check (note is null or char_length(note) <= 200),
  -- 实现了没、谁帮忙实现的、哪一天
  is_done boolean not null default false,
  done_by uuid references auth.users (id),
  done_at timestamptz,
  -- 这是谁的心愿:自动填成当前登入的人
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS):没写规则的事,谁都做不了
alter table public.wishes enable row level security;

-- 3. 规则
-- 两个人都看得到所有心愿
create policy "登录用户可以查看" on public.wishes
  for select to authenticated using (true);

-- 只能写"自己的"心愿(added_by 一定是自己)
create policy "只能添加自己的心愿" on public.wishes
  for insert to authenticated with check (added_by = auth.uid());

-- 两个人都能改:自己改心愿内容,对方按"帮 ta 实现"
create policy "登录用户可以修改" on public.wishes
  for update to authenticated using (true) with check (true);

-- 只能删自己的心愿
create policy "只能删除自己的心愿" on public.wishes
  for delete to authenticated using (added_by = auth.uid());

-- 4. 打开实时同步:对方一写、一实现,这边马上看到
alter publication supabase_realtime add table public.wishes;

-- ===== 心愿留言:两个人都可以在任何一个心愿下面留言 =====

-- 5. 建表
create table public.wish_comments (
  id uuid primary key default gen_random_uuid(),
  -- 留在哪一个心愿下面;心愿删掉,留言跟着一起删
  wish_id uuid not null references public.wishes (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  -- 谁留的:自动填成当前登入的人
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 6. 安全锁 + 规则:两个人都能看、都能留言;只能删自己的留言
alter table public.wish_comments enable row level security;

create policy "登录用户可以查看" on public.wish_comments
  for select to authenticated using (true);

create policy "只能用自己的名字留言" on public.wish_comments
  for insert to authenticated with check (added_by = auth.uid());

create policy "只能删除自己的留言" on public.wish_comments
  for delete to authenticated using (added_by = auth.uid());

-- 7. 实时同步:对方一留言,这边马上看到
alter publication supabase_realtime add table public.wish_comments;
