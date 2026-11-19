-- 小纸条:"已读"、长按送一颗爱心
-- 在 Supabase → SQL Editor 贴上整个文件 → Run。可以重复跑
-- ("小美正在写…"不用数据库,不用跑任何东西)

-- 1. 对方上次看小纸条是什么时候(用来显示"已读")。
--    last_seen 表每个人只能看自己的那一行,所以用 security definer 的函数帮忙查对方的时间(只给时间,不给别的)
create or replace function public.partner_seen_at(p_feature text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(seen_at) from public.last_seen
  where feature = p_feature and user_id <> auth.uid();
$$;

revoke execute on function public.partner_seen_at(text) from public, anon;
grant execute on function public.partner_seen_at(text) to authenticated;

-- 2. 爱心:谁给哪张纸条按了爱心(一个人一张纸条最多一颗)
create table if not exists public.note_hearts (
  note_id uuid not null references public.notes (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (note_id, user_id)
);

alter table public.note_hearts enable row level security;

drop policy if exists "登录用户可以查看" on public.note_hearts;
create policy "登录用户可以查看" on public.note_hearts
  for select to authenticated using (true);

drop policy if exists "只能用自己的名字按爱心" on public.note_hearts;
create policy "只能用自己的名字按爱心" on public.note_hearts
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "只能收回自己的爱心" on public.note_hearts;
create policy "只能收回自己的爱心" on public.note_hearts
  for delete to authenticated using (user_id = auth.uid());

-- 3. 实时同步:对方一按,这边马上看到(已经加过就跳过)
do $$
begin
  alter publication supabase_realtime add table public.note_hearts;
exception when duplicate_object then null;
end $$;
