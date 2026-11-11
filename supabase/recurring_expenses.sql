-- 固定支出:房租、Netflix、电话费…每个月第几号到了,就出现在记账页的"待确认",点一下就记好
-- 每个人只看得到、改得了自己设的(私人账、共同账的都放这里,用 is_private 分)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

create table if not exists public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 50),
  amount_cents integer not null check (amount_cents > 0),
  category text not null default 'other',
  payment_method text,
  split text not null default 'half' check (split in ('half', 'self', 'other')),
  is_private boolean not null default false,
  -- 每个月的第几号(31 号在短的月份当最后一天)
  day_of_month integer not null check (day_of_month between 1 and 31),
  -- 最后处理过(记了或跳过)的月份,例如 '2026-11';这个月处理过就不再出现
  done_month text check (done_month is null or done_month ~ '^\d{4}-\d{2}$'),
  created_at timestamptz not null default now()
);

alter table public.recurring_expenses enable row level security;

drop policy if exists "只能看自己的固定支出" on public.recurring_expenses;
create policy "只能看自己的固定支出" on public.recurring_expenses
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "只能加自己的固定支出" on public.recurring_expenses;
create policy "只能加自己的固定支出" on public.recurring_expenses
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能改自己的固定支出" on public.recurring_expenses;
create policy "只能改自己的固定支出" on public.recurring_expenses
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "只能删自己的固定支出" on public.recurring_expenses;
create policy "只能删自己的固定支出" on public.recurring_expenses
  for delete to authenticated using (user_id = auth.uid());

-- 实时同步(加过就跳过)
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'recurring_expenses') then
    alter publication supabase_realtime add table public.recurring_expenses;
  end if;
end $$;
