-- 心愿清单:电影可以记上映日期
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 日期没填就是空的。"if not exists" 的意思是:已经有这一栏了就跳过,重复运行也不会出错
alter table public.wishlist_items
  add column if not exists release_date date;
