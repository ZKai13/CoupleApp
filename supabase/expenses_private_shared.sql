-- 个人记账改成两个人都看得到:"我的"账本对方也能看(只能看,不能改、不能删)
-- 修改、删除本来就只能动自己记的账(见 expenses.sql、expenses_update.sql),这里只放宽"查看"
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- 旧规则:私人账只有记账的人自己能看(expenses_private.sql)
drop policy if exists "能看共同的账和自己的私人账" on public.expenses;

-- 新规则:登录的两个人,共同账和私人账都看得到
drop policy if exists "两个人都能看所有的账" on public.expenses;
create policy "两个人都能看所有的账" on public.expenses
  for select to authenticated
  using (true);
