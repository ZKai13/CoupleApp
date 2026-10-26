-- 心愿清单:每条可以加一张照片和一个位置
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 给心愿表多两栏:照片的网址、位置(店名/地址/地图链接,都是文字)
alter table public.wishlist_items
  add column photo_url text,
  add column location text check (location is null or char_length(location) <= 300);

-- 2. 新建一个放照片的"存储桶"(像一个共享文件夹)。public = 有网址就能显示图片
insert into storage.buckets (id, name, public)
values ('wishlist', 'wishlist', true)
on conflict (id) do nothing;

-- 3. 谁能动这个文件夹里的东西:登录的两个人都可以看、传、换、删
--    (文件路径是 "心愿的id/photo.jpg",换照片就是覆盖同一个文件,不会留下垃圾)
create policy "心愿照片:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'wishlist');

create policy "心愿照片:登录用户可以上传" on storage.objects
  for insert to authenticated with check (bucket_id = 'wishlist');

create policy "心愿照片:登录用户可以替换" on storage.objects
  for update to authenticated
  using (bucket_id = 'wishlist')
  with check (bucket_id = 'wishlist');

create policy "心愿照片:登录用户可以删除" on storage.objects
  for delete to authenticated using (bucket_id = 'wishlist');
