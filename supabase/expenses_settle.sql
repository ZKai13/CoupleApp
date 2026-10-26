-- 结清:点一下"结清",把现在所有没结清的共同账标记成已结清,谁欠谁就归零
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 加一列:什么时候结清的(空 = 还没结清)
alter table public.expenses
  add column settled_at timestamptz;

-- 2. 结清函数。
--    账单的"修改"规则是故意不开放的(只能改自己的都不行),
--    而结清要改两个人的账,所以用 security definer:函数用"管理员身份"执行,
--    但函数里只做一件固定的事,不会被乱用。私人账不会被碰到。
create function public.settle_up()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.expenses
  set settled_at = now()
  where settled_at is null and not is_private;
$$;

-- 3. 只有登录的人能用
revoke all on function public.settle_up() from public, anon;
grant execute on function public.settle_up() to authenticated;
