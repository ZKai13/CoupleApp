-- 我现在需要…:一排按钮(想抱抱、需要安慰…),按了对方收到通知,对方可以回"收到"
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
-- 跑完还要建一个 Webhook(见 docs/SETUP_CHECKLIST.md)

create table if not exists public.nudges (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 要和 src/lib/nudges.js 的 kind 一致
  kind text not null check (kind in ('hug', 'call', 'comfort', 'praise', 'food', 'space')),
  -- 对方按"收到"的时间(还没按 = null)
  acked_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.nudges enable row level security;

drop policy if exists "两个人都能看需要" on public.nudges;
create policy "两个人都能看需要" on public.nudges
  for select to authenticated using (true);

drop policy if exists "只能以自己的名义说需要" on public.nudges;
create policy "只能以自己的名义说需要" on public.nudges
  for insert to authenticated with check (from_user = auth.uid());

-- 只有收到的人(不是说的人)能按"收到"
drop policy if exists "收到的人可以回收到" on public.nudges;
create policy "收到的人可以回收到" on public.nudges
  for update to authenticated using (from_user <> auth.uid()) with check (from_user <> auth.uid());

drop policy if exists "只能删自己说的需要" on public.nudges;
create policy "只能删自己说的需要" on public.nudges
  for delete to authenticated using (from_user = auth.uid());

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'nudges') then
    alter publication supabase_realtime add table public.nudges;
  end if;
end $$;
