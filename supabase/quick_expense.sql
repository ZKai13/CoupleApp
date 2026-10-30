-- 快捷指令自动记账:Apple Pay 一付钱 / TNG 截图 / 敲两下手机背面,就把一笔账送进 app 的"待确认"
-- 流程:iPhone 快捷指令 → Edge Function quick-expense(supabase/functions/quick-expense)→ 存进 pending_expenses
--       → 推通知给自己 → 在记账页点"待确认"补分类、怎么分,才正式记进 expenses
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- ===== 1. 记账钥匙:快捷指令拿它证明"我是谁"(像一把只能开"记账"这扇门的钥匙) =====
create table if not exists public.shortcut_tokens (
  -- 一个人一把
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  -- 钥匙本身:一串随机的字,app 第一次打开"快捷指令记账"时自动做一把
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.shortcut_tokens enable row level security;

-- 只看得到、做得了、删得了自己的钥匙(对方看不到你的钥匙)
drop policy if exists "只能看自己的钥匙" on public.shortcut_tokens;
create policy "只能看自己的钥匙" on public.shortcut_tokens
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能做自己的钥匙" on public.shortcut_tokens;
create policy "只能做自己的钥匙" on public.shortcut_tokens
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能删自己的钥匙" on public.shortcut_tokens;
create policy "只能删自己的钥匙" on public.shortcut_tokens
  for delete to authenticated using (user_id = auth.uid());

-- ===== 2. 待确认的账:快捷指令送进来的,还没算进总额 =====
create table if not exists public.pending_expenses (
  id uuid primary key default gen_random_uuid(),
  -- 谁的(Edge Function 按钥匙填)
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 金额(分)。TNG 截图认不出金额时可以是空的,确认时再填
  amount_cents integer check (amount_cents is null or amount_cents > 0),
  -- 在哪里花的(Apple Pay 会给商家名字;认不出就是空的)
  merchant text check (merchant is null or char_length(merchant) <= 50),
  -- 从哪里来的:applepay / tng / manual
  source text not null default 'manual' check (source in ('applepay', 'tng', 'manual')),
  created_at timestamptz not null default now()
);

alter table public.pending_expenses enable row level security;

-- 只看得到、删得了自己的待确认(新增只能由 Edge Function 用管理员身份做)
drop policy if exists "只能看自己的待确认" on public.pending_expenses;
create policy "只能看自己的待确认" on public.pending_expenses
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能删自己的待确认" on public.pending_expenses;
create policy "只能删自己的待确认" on public.pending_expenses
  for delete to authenticated using (user_id = auth.uid());

-- ===== 3. 实时同步:快捷指令一送进来,记账页马上出现 =====
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'pending_expenses') then
    alter publication supabase_realtime add table public.pending_expenses;
  end if;
end $$;
