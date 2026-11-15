-- 记账分类加到 20 个:住房、会员订阅、衣服鞋子、美妆护肤、约会、运动健身、理发美容、电子产品
-- ("话费账单"在 app 里改名叫"水电网费",数据库里还是 bills,以前的账不受影响)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- 数据库只认"名单"里的分类,所以把旧名单换成新名单(要和 src/lib/categories.js 一致)
alter table public.expenses drop constraint if exists expenses_category_check;
alter table public.expenses
  add constraint expenses_category_check
  check (category in (
    'food', 'drink', 'transport', 'shopping', 'clothes', 'beauty', 'fun', 'date', 'home', 'housing',
    'bills', 'subscription', 'gift', 'travel', 'study', 'health', 'sport', 'haircut', 'electronics', 'other'
  ));
