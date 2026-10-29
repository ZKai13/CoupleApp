-- 健身打卡可以放照片(最多 4 张)。要先跑过 workouts.sql
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 打卡多一栏:照片在存储桶里的路径
alter table public.workouts add column if not exists photos text[] not null default '{}'
  check (cardinality(photos) <= 4);

-- 2. 放照片的私人存储桶(没有公开网址,app 要领 1 小时的临时网址才看得到)
-- 文件路径是 "上传的人的id/日期-时间.jpg"
insert into storage.buckets (id, name, public)
values ('workouts', 'workouts', false)
on conflict (id) do nothing;

-- 3. 两个人都能看;只能上传、删除自己文件夹里的
create policy "健身照片:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'workouts');
create policy "健身照片:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'workouts' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "健身照片:只能删除自己的" on storage.objects
  for delete to authenticated
  using (bucket_id = 'workouts' and (storage.foldername(name))[1] = auth.uid()::text);
