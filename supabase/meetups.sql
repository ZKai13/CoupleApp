-- 下次见面:平常星期一到五会见面(周末不见),首页周末倒数到星期一。
-- 放假、考试周不见面,或周末刚好约了:在这里记"下次见面是哪天",照那天倒数;过了那天就回到平常的规则。
-- 两个人共用。用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

create table if not exists public.meetups (
  id uuid primary key default gen_random_uuid(),
  meet_on date not null unique,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.meetups enable row level security;

drop policy if exists "见面:登录用户可以看" on public.meetups;
create policy "见面:登录用户可以看" on public.meetups for select to authenticated using (true);

drop policy if exists "见面:登录用户可以记" on public.meetups;
create policy "见面:登录用户可以记" on public.meetups for insert to authenticated with check (created_by = auth.uid());

drop policy if exists "见面:登录用户可以删" on public.meetups;
create policy "见面:登录用户可以删" on public.meetups for delete to authenticated using (true);

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'meetups') then
    alter publication supabase_realtime add table public.meetups;
  end if;
end $$;
