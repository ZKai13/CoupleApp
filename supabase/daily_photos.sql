-- 每天一张:每人每天拍一张"我现在在干嘛",首页并排显示两个人今天的
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
-- 跑完还要建一个 Webhook(见 docs/SETUP_CHECKLIST.md),对方拍了才会收到通知

-- 1. 每一张(一个人一天一张,再拍就换掉)
create table if not exists public.daily_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null,
  path text not null, -- 照片在存储桶 daily 里的路径
  caption text check (caption is null or char_length(caption) <= 60),
  created_at timestamptz not null default now(),
  unique (user_id, day)
);

alter table public.daily_photos enable row level security;

drop policy if exists "两个人都能看每天一张" on public.daily_photos;
create policy "两个人都能看每天一张" on public.daily_photos
  for select to authenticated using (true);

drop policy if exists "只能拍自己的" on public.daily_photos;
create policy "只能拍自己的" on public.daily_photos
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能换自己的" on public.daily_photos;
create policy "只能换自己的" on public.daily_photos
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "只能删自己的每天一张" on public.daily_photos;
create policy "只能删自己的每天一张" on public.daily_photos
  for delete to authenticated using (user_id = auth.uid());

-- 2. 放照片的私人存储桶(没有公开网址,app 要领 1 小时的临时网址才看得到)
-- 文件路径是 "拍的人的id/日期-时间.jpg"
insert into storage.buckets (id, name, public)
values ('daily', 'daily', false)
on conflict (id) do nothing;

drop policy if exists "每天一张:登录用户可以查看" on storage.objects;
create policy "每天一张:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'daily');

drop policy if exists "每天一张:只能上传到自己的文件夹" on storage.objects;
create policy "每天一张:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'daily' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "每天一张:只能删除自己的" on storage.objects;
create policy "每天一张:只能删除自己的" on storage.objects
  for delete to authenticated
  using (bucket_id = 'daily' and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. 实时同步(加过就跳过)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'daily_photos') then
    alter publication supabase_realtime add table public.daily_photos;
  end if;
end $$;
