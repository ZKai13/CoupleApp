-- 账单分类:吃饭、交通、买东西、娱乐、日用、其他
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 以前的账都没有分类,先全部算"其他"
alter table public.expenses
  add column category text not null default 'other'
  check (category in ('food', 'transport', 'shopping', 'fun', 'home', 'other'));
