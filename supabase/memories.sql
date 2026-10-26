-- 回忆:时间线,每条有标题、日期、简介、最多 9 张照片
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 建表。photos 是一串照片在存储桶里的路径(没照片就是空的)
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 60),
  -- 这件事发生的日期(可以补记以前的)
  happened_on date not null default current_date,
  description text check (description is null or char_length(description) <= 1000),
  photos text[] not null default '{}' check (cardinality(photos) <= 9),
  added_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS),规则和心愿清单一样:登录的两个人都能看、加、改、删
alter table public.memories enable row level security;

create policy "登录用户可以查看" on public.memories
  for select to authenticated using (true);
create policy "登录用户可以添加" on public.memories
  for insert to authenticated with check (true);
create policy "登录用户可以修改" on public.memories
  for update to authenticated using (true) with check (true);
create policy "登录用户可以删除" on public.memories
  for delete to authenticated using (true);

-- 3. 实时同步
alter publication supabase_realtime add table public.memories;

-- 4. 放照片的存储桶。文件路径是 "回忆的id/随机名.jpg"
insert into storage.buckets (id, name, public)
values ('memories', 'memories', true)
on conflict (id) do nothing;

create policy "回忆照片:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'memories');
create policy "回忆照片:登录用户可以上传" on storage.objects
  for insert to authenticated with check (bucket_id = 'memories');
create policy "回忆照片:登录用户可以替换" on storage.objects
  for update to authenticated
  using (bucket_id = 'memories') with check (bucket_id = 'memories');
create policy "回忆照片:登录用户可以删除" on storage.objects
  for delete to authenticated using (bucket_id = 'memories');
