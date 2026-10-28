-- 回忆、心愿清单的照片改成私人:不登录、没有"临时门票"(signed URL)就打不开
-- 到 Supabase 的 SQL Editor 里整段运行一次(要先 push 新版本的 app,不然旧版本会显示不出照片)

-- public = false:不再有"知道网址就能看"的公开网址。
-- 登录的人仍然可以看(memories.sql、wishlist_photo_location.sql 里"登录用户可以查看"的规则),
-- app 会用这个权限去领 1 小时有效的临时网址
update storage.buckets
set public = false
where id in ('memories', 'wishlist');
