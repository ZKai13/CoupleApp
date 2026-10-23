-- 未读红点:记录"每个人,上次看某个功能是什么时候"

-- 1. 建表(一个人 + 一个功能 = 一行)
create table public.last_seen (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  feature text not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, feature)
);

alter table public.last_seen enable row level security;

-- 2. 规则:每个人只能看、写"自己的"记录
create policy "只能查看自己的" on public.last_seen
  for select to authenticated using (user_id = auth.uid());

create policy "只能新增自己的" on public.last_seen
  for insert to authenticated with check (user_id = auth.uid());

create policy "只能修改自己的" on public.last_seen
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3. 函数一:"我刚看过了",把上次看的时间更新成现在(时间用数据库的时钟)
create function public.mark_seen(p_feature text)
returns void
language sql
set search_path = ''
as $$
  insert into public.last_seen (user_id, feature, seen_at)
  values (auth.uid(), p_feature, now())
  on conflict (user_id, feature) do update set seen_at = now();
$$;

-- 4. 函数二:有几张"对方写的、而且在我上次看之后"的小纸条
create function public.unread_notes_count()
returns integer
language sql
stable
set search_path = ''
as $$
  select count(*)::int
  from public.notes n
  where n.added_by <> auth.uid()
    and n.created_at > coalesce(
      (select seen_at from public.last_seen
        where user_id = auth.uid() and feature = 'notes'),
      'epoch'::timestamptz
    );
$$;

-- 5. 现有的账号:先当作"现在刚看过",不然已有的旧纸条会全部算未读
insert into public.last_seen (user_id, feature)
select id, 'notes' from auth.users
on conflict (user_id, feature) do nothing;
