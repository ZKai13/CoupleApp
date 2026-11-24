-- 惊喜:一个人事先写好一段话(可以加一张照片),指定某一天给对方看。
-- 那天之前对方完全看不到(连照片也拿不到);那天对方打开首页,先跳出全屏的惊喜。
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

-- 1. 惊喜
create table if not exists public.surprises (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null default auth.uid() references auth.users (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  show_on date not null, -- 哪一天给对方看(马来西亚时间)
  message text not null check (char_length(message) between 1 and 1000),
  photo_path text, -- 照片在存储桶 surprises 里的路径(可以没有)
  seen_at timestamptz, -- 对方看过的时间
  created_at timestamptz not null default now()
);

-- 长信(可以不写):放在"前 N 天"回顾的最后一页,最多 5000 字(后来加的,已经建好表的也会补上)
alter table public.surprises add column if not exists letter text check (letter is null or char_length(letter) <= 5000);

alter table public.surprises enable row level security;

-- "今天"用马来西亚时间算(数据库的时钟是 UTC,早上 8 点前会差一天)
create or replace function public.today_myt()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kuala_Lumpur')::date;
$$;

-- 写的人:随时看得到、改得到、删得到自己写的
drop policy if exists "写的人看得到自己的惊喜" on public.surprises;
create policy "写的人看得到自己的惊喜" on public.surprises
  for select to authenticated using (from_user = auth.uid());

drop policy if exists "只能用自己的名字准备惊喜" on public.surprises;
create policy "只能用自己的名字准备惊喜" on public.surprises
  for insert to authenticated with check (from_user = auth.uid() and to_user <> auth.uid());

drop policy if exists "只能改自己准备的惊喜" on public.surprises;
create policy "只能改自己准备的惊喜" on public.surprises
  for update to authenticated using (from_user = auth.uid()) with check (from_user = auth.uid());

drop policy if exists "只能删自己准备的惊喜" on public.surprises;
create policy "只能删自己准备的惊喜" on public.surprises
  for delete to authenticated using (from_user = auth.uid());

-- 收的人:到了那一天才看得到
drop policy if exists "到了那天才看得到给我的惊喜" on public.surprises;
create policy "到了那天才看得到给我的惊喜" on public.surprises
  for select to authenticated using (to_user = auth.uid() and show_on <= public.today_myt());

-- 收的人不能改内容,只能用这个函数记"我看过了"
create or replace function public.mark_surprise_seen(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.surprises set seen_at = now()
  where id = p_id and to_user = auth.uid() and show_on <= public.today_myt() and seen_at is null;
$$;

revoke execute on function public.mark_surprise_seen(uuid) from public, anon;
grant execute on function public.mark_surprise_seen(uuid) to authenticated;

-- 2. 放惊喜照片的私人存储桶。路径是 "写的人的id/时间.jpg"
insert into storage.buckets (id, name, public)
values ('surprises', 'surprises', false)
on conflict (id) do nothing;

-- 看照片:自己传的随时看;对方要等惊喜那天到了才拿得到
drop policy if exists "惊喜:到了那天才看得到照片" on storage.objects;
create policy "惊喜:到了那天才看得到照片" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'surprises'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.surprises s
        where s.photo_path = name and s.to_user = auth.uid() and s.show_on <= public.today_myt()
      )
    )
  );

drop policy if exists "惊喜:只能上传到自己的文件夹" on storage.objects;
create policy "惊喜:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'surprises' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "惊喜:只能删除自己的照片" on storage.objects;
create policy "惊喜:只能删除自己的照片" on storage.objects
  for delete to authenticated
  using (bucket_id = 'surprises' and (storage.foldername(name))[1] = auth.uid()::text);
