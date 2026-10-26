-- 回忆:每条可以选一个标签(日常、旅行、特别时刻、美食)
-- 到 Supabase 的 SQL Editor 里整段运行一次(要先运行过 memories.sql)
alter table public.memories
  add column tag text check (tag is null or char_length(tag) <= 10);
