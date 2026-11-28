-- 饮食存照片:拍的那张照片跟着这一餐存下来(饮食页的列表、"我们的餐桌"照片墙要用)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
-- 不跑也能用:照样记饮食,只是没有照片

-- 1. 同一餐的几样都记同一张照片的路径
alter table public.meals add column if not exists photo_path text;

-- 2. 放饮食照片的私人存储桶。路径是 "吃的人的id/时间.jpg"
insert into storage.buckets (id, name, public)
values ('meals', 'meals', false)
on conflict (id) do nothing;

-- 两个人都看得到对方吃了什么(和饮食记录一样)
drop policy if exists "饮食照片:登录用户可以查看" on storage.objects;
create policy "饮食照片:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'meals');

drop policy if exists "饮食照片:只能上传到自己的文件夹" on storage.objects;
create policy "饮食照片:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'meals' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "饮食照片:只能删除自己的" on storage.objects;
create policy "饮食照片:只能删除自己的" on storage.objects
  for delete to authenticated
  using (bucket_id = 'meals' and (storage.foldername(name))[1] = auth.uid()::text);
