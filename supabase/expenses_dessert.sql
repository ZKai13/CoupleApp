-- 记账多一个分类:甜品(dessert)。拍一餐顺便记账时可以选
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- 数据库只认"名单"里的分类,所以把旧名单换成新名单(要和 src/lib/categories.js 一致)
alter table public.expenses drop constraint if exists expenses_category_check;
alter table public.expenses
  add constraint expenses_category_check
  check (category in (
    'food', 'dessert', 'drink', 'transport', 'shopping', 'clothes', 'beauty', 'fun', 'date', 'home', 'housing',
    'bills', 'subscription', 'gift', 'travel', 'study', 'health', 'sport', 'haircut', 'electronics', 'other'
  ));
