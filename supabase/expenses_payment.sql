-- 用什么付的钱:现金、TNG、Maybank、Ryt Bank
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 以前的账没记过付款方式,所以允许是空的(null = 没记)。
-- 新记的账在 app 里一定会选一个
alter table public.expenses
  add column payment_method text
  check (payment_method in ('cash', 'tng', 'maybank', 'ryt'));
