-- 时光胶囊:写一封信,设一个打开日期。到那天之前,收信的人只看得到信封(看不到内容)
-- "看不到内容"是数据库规则挡的,不是 app 藏起来,所以就算懂技术也偷看不了
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
-- 跑完还要建一个 Webhook(见 docs/SETUP_CHECKLIST.md)

create table if not exists public.letters (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade, -- 可以写给对方,也可以写给未来的自己
  body text not null check (char_length(body) between 1 and 5000),
  open_on date not null, -- 哪一天可以打开(马来西亚时间)
  opened_at timestamptz,  -- 收信的人第一次打开的时间
  created_at timestamptz not null default now()
);

alter table public.letters enable row level security;

-- 马来西亚的今天
create or replace function public.myt_today()
returns date
language sql stable
as $$ select (now() at time zone 'Asia/Kuala_Lumpur')::date $$;

-- 写信的人随时看得到;收信的人到了那天才看得到
drop policy if exists "到了日子才看得到信" on public.letters;
create policy "到了日子才看得到信" on public.letters
  for select to authenticated
  using (from_user = auth.uid() or (to_user = auth.uid() and open_on <= public.myt_today()));

drop policy if exists "以自己的名义写信" on public.letters;
create policy "以自己的名义写信" on public.letters
  for insert to authenticated with check (from_user = auth.uid());

-- 收信的人打开时记下时间
drop policy if exists "收信的人可以打开" on public.letters;
create policy "收信的人可以打开" on public.letters
  for update to authenticated
  using (to_user = auth.uid() and open_on <= public.myt_today())
  with check (to_user = auth.uid());

-- 对方还没打开之前,写信的人可以收回
drop policy if exists "还没打开可以收回" on public.letters;
create policy "还没打开可以收回" on public.letters
  for delete to authenticated using (from_user = auth.uid() and opened_at is null);

-- 还没到日子的信:只告诉收信的人"有一封、谁写的、哪天能开",不给内容
create or replace function public.sealed_letters()
returns table (id uuid, from_user uuid, open_on date, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select id, from_user, open_on, created_at from letters
  where to_user = auth.uid() and from_user <> auth.uid() and open_on > public.myt_today()
  order by open_on
$$;

revoke execute on function public.sealed_letters() from public, anon;
grant execute on function public.sealed_letters() to authenticated;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'letters') then
    alter publication supabase_realtime add table public.letters;
  end if;
end $$;
