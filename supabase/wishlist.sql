-- 心愿清单:想去的地方、想吃的店、想看的电影
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 建表
create table public.wishlist_items (
  id uuid primary key default gen_random_uuid(),
  -- 哪一类:要和 src/pages/Wishlist.jsx 里的 CATEGORIES 一致
  category text not null check (category in ('place', 'food', 'movie')),
  name text not null check (char_length(name) between 1 and 50),
  -- 完成了没:去过了 / 吃过了 / 看过了
  is_done boolean not null default false,
  -- 谁加的:自动填成当前登入的人
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS)
alter table public.wishlist_items enable row level security;

-- 3. 规则:和购物清单一样,登录的两个人都能看、加、改、删
create policy "登录用户可以查看" on public.wishlist_items
  for select to authenticated using (true);

create policy "登录用户可以添加" on public.wishlist_items
  for insert to authenticated with check (true);

create policy "登录用户可以修改" on public.wishlist_items
  for update to authenticated using (true) with check (true);

create policy "登录用户可以删除" on public.wishlist_items
  for delete to authenticated using (true);

-- 4. 打开实时同步
alter publication supabase_realtime add table public.wishlist_items;
