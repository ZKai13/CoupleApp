-- 记账:记谁付了钱,算谁欠谁多少

-- 1. 建表
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 50),
  -- 金额用"分"存(¥12.50 存成 1250),避免小数算出 0.1 + 0.2 = 0.30000000000000004
  amount_cents integer not null check (amount_cents > 0),
  -- 谁付的钱:自动填成当前登入的人
  paid_by uuid not null default auth.uid() references auth.users (id),
  -- 这笔怎么分(站在"付钱的人"的角度):
  --   half  = 对半分(对方欠付钱的人一半)
  --   other = 全算对方的(替对方付的,对方欠全部)
  --   self  = 全算自己的(自己花的,谁也不欠谁)
  split text not null default 'half' check (split in ('half', 'other', 'self')),
  -- 花钱的那一天(可以补记以前的)
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS)
alter table public.expenses enable row level security;

-- 3. 规则
-- 登入的人都能看(两个人才能互相看到账)
create policy "登录用户可以查看" on public.expenses
  for select to authenticated using (true);

-- 只能以"自己"的名义记账,不能冒充对方
create policy "只能记自己付的钱" on public.expenses
  for insert to authenticated with check (paid_by = auth.uid());

-- 只能删除自己记的
create policy "只能删除自己记的账" on public.expenses
  for delete to authenticated using (paid_by = auth.uid());

-- (故意没有"修改"规则:记错了就删掉重记)

-- 4. 打开实时同步
alter publication supabase_realtime add table public.expenses;
