-- 记账分类加多:饮料零食、礼物、旅行、学习、医疗、话费账单
-- 到 Supabase 的 SQL Editor 里整段运行一次(要先运行过 expenses_category.sql)

-- 数据库只认"名单"里的分类,所以把旧名单换成新名单(旧的账不受影响)
alter table public.expenses drop constraint if exists expenses_category_check;
alter table public.expenses
  add constraint expenses_category_check
  check (category in (
    'food', 'drink', 'transport', 'shopping', 'fun', 'home',
    'gift', 'travel', 'study', 'health', 'bills', 'other'
  ));
