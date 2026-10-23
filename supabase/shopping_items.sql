-- 1. 建表:购物清单
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_bought boolean not null default false,
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS):打开后,没有规则允许的事一律不让做
alter table public.shopping_items enable row level security;

-- 3. 规则:只有登录的人,才能看、加、改、删
create policy "登录用户可以查看" on public.shopping_items
  for select to authenticated using (true);

create policy "登录用户可以添加" on public.shopping_items
  for insert to authenticated with check (true);

create policy "登录用户可以修改" on public.shopping_items
  for update to authenticated using (true) with check (true);

create policy "登录用户可以删除" on public.shopping_items
  for delete to authenticated using (true);

-- 4. 打开实时同步:表一有变化,就通知正在看的手机
alter publication supabase_realtime add table public.shopping_items;
