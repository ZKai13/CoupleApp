-- 给 profiles 表打开实时同步:对方改了名字或头像,这边马上看到
-- (只需要运行这一行,不用重新运行 profiles.sql)
alter publication supabase_realtime add table public.profiles;
