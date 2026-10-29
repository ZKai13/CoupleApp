-- 约会邀请:一个人发起(几时、去哪里、行程),对方"答应"或"想改一下"
-- 到 Supabase 的 SQL Editor 里整段运行一次(要先运行过 push.sql)

-- 1. 建表
create table public.date_invites (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 50),
  starts_at timestamptz not null, -- 几点见面
  place text not null default '' check (char_length(place) <= 200),
  -- 行程:一条一条,每条 { "time": "14:00", "text": "看电影" }
  plan jsonb not null default '[]'::jsonb,
  -- pending = 等对方回应,accepted = 答应了,change = 对方想改一下(写在 reply 里)
  status text not null default 'pending' check (status in ('pending', 'accepted', 'change')),
  reply text check (char_length(reply) <= 200),
  responded_at timestamptz,
  created_at timestamptz not null default now()
);

create index date_invites_starts_at on public.date_invites (starts_at);

-- 2. 打开安全锁(RLS)
alter table public.date_invites enable row level security;

-- 3. 规则:两个人都能看;只能用自己的名义发;发起的人才能改内容、取消
create policy "登录用户可以查看" on public.date_invites
  for select to authenticated using (true);
create policy "只能用自己的名义邀请" on public.date_invites
  for insert to authenticated with check (created_by = auth.uid());
create policy "发起的人才能修改" on public.date_invites
  for update to authenticated using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "发起的人才能取消" on public.date_invites
  for delete to authenticated using (created_by = auth.uid());

-- 4. 对方回应:不能让对方直接改整行(不然连时间地点都能改),所以开一个专门的"窗口",
--    只能改 status / reply 这两格,而且只能回应别人发给自己的邀请
create or replace function public.respond_date_invite(invite_id uuid, answer text, message text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if answer not in ('accepted', 'change') then
    raise exception '只能答应或者想改一下';
  end if;

  update public.date_invites
  set status = answer,
      reply = case when answer = 'change' then nullif(trim(message), '') else null end,
      responded_at = now()
  where id = invite_id
    and created_by <> auth.uid();

  if not found then
    raise exception '找不到这个邀请';
  end if;
end;
$$;

revoke all on function public.respond_date_invite(uuid, text, text) from public, anon;
grant execute on function public.respond_date_invite(uuid, text, text) to authenticated;

-- 5. 通知开关(头像菜单里的"约会"),默认开
alter table public.profiles add column notify_dates boolean not null default true;

-- 6. 实时同步:对方一回应,这边马上看到
alter publication supabase_realtime add table public.date_invites;
