-- 约会 → 回忆:约会过后放照片、写一句话,直接变成一条回忆(意见单 10/31 那条)
-- date_invites 多一栏 memory_id:这个约会记成了哪一条回忆(回忆删掉就变回空的)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系(要先跑过 date_invites.sql、memories.sql)

alter table public.date_invites
  add column if not exists memory_id uuid references public.memories (id) on delete set null;

-- 约会只有发起的人能改(见 date_invites.sql),可是两个人都可以把它记成回忆:
-- 开一个只做这一件事的"窗口":把答应了的约会连到一条已经存在的回忆
create or replace function public.link_date_memory(p_date uuid, p_memory uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.date_invites
     set memory_id = p_memory
   where id = p_date
     and status = 'accepted'
     and exists (select 1 from public.memories m where m.id = p_memory);
$$;

revoke all on function public.link_date_memory(uuid, uuid) from public, anon;
grant execute on function public.link_date_memory(uuid, uuid) to authenticated;
