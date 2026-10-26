-- 个人记账:账单加一个"私人"标记,私人的账只有记账的人自己能看
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 加一列:是不是私人账(以前的账都是"我们的",所以默认 false)
alter table public.expenses
  add column is_private boolean not null default false;

-- 2. 换掉"查看"规则:
--    不是私人的 → 两个人都能看;是私人的 → 只有付钱(记账)的人自己能看
drop policy "登录用户可以查看" on public.expenses;

create policy "能看共同的账和自己的私人账" on public.expenses
  for select to authenticated
  using (not is_private or paid_by = auth.uid());
