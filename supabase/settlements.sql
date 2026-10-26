-- 还款记录:谁还了对方多少钱(可以只还一部分)
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 清理上一版"一键结清"留下的东西(没运行过那版也没关系,不会报错)
drop function if exists public.settle_up();
alter table public.expenses drop column if exists settled_at;

-- 2. 建表:一次还款一行
create table public.settlements (
  id uuid primary key default gen_random_uuid(),
  -- 金额用"分"存,和账单一样
  amount_cents integer not null check (amount_cents > 0),
  -- 谁把钱还出去的
  payer uuid not null references auth.users (id),
  -- 谁记的这一笔(自动填成当前登入的人)。两个人都可以替对方记"她已经还我了"
  recorded_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

alter table public.settlements enable row level security;

-- 3. 规则
create policy "登录用户可以查看" on public.settlements
  for select to authenticated using (true);

create policy "只能以自己的名义记录" on public.settlements
  for insert to authenticated with check (recorded_by = auth.uid());

create policy "只能删除自己记的" on public.settlements
  for delete to authenticated using (recorded_by = auth.uid());

-- 4. 打开实时同步
alter publication supabase_realtime add table public.settlements;
