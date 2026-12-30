-- 小纸条升级:回复某一张、多几种回应、发照片、收藏
-- 在 Supabase → SQL Editor 贴上整个文件 → Run。可以重复跑(要先跑过 notes.sql 和 notes_extras.sql)

-- 1. 回复哪一张(那张被删掉了就变成空的,回复本身还在)、照片在存储桶 notes 里的路径
alter table public.notes add column if not exists reply_to uuid references public.notes (id) on delete set null;
alter table public.notes add column if not exists photo text;
create index if not exists notes_reply_to_idx on public.notes (reply_to);
-- 往上滑载更早的:照时间找会快很多
create index if not exists notes_created_at_idx on public.notes (created_at desc);

-- 文字 1~500 字;有照片的话可以不写字
alter table public.notes drop constraint if exists notes_content_check;
alter table public.notes add constraint notes_content_check
  check (char_length(content) <= 500 and (char_length(content) >= 1 or photo is not null));

-- 2. 回应多几种:爱心、笑、抱抱、哭哭、哇(以前的都是爱心)
alter table public.note_hearts add column if not exists kind text not null default 'heart';
alter table public.note_hearts drop constraint if exists note_hearts_kind_check;
alter table public.note_hearts add constraint note_hearts_kind_check check (kind in ('heart', 'smile', 'hug', 'cry', 'wow'));

drop policy if exists "只能换自己的回应" on public.note_hearts;
create policy "只能换自己的回应" on public.note_hearts
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 3. 收藏:两个人共用一本,谁都可以放进去、拿出来
create table if not exists public.note_keeps (
  note_id uuid primary key references public.notes (id) on delete cascade,
  kept_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.note_keeps enable row level security;

drop policy if exists "登录用户可以查看" on public.note_keeps;
create policy "登录用户可以查看" on public.note_keeps
  for select to authenticated using (true);

drop policy if exists "以自己的名义收藏" on public.note_keeps;
create policy "以自己的名义收藏" on public.note_keeps
  for insert to authenticated with check (kept_by = auth.uid());

drop policy if exists "两个人都能取消收藏" on public.note_keeps;
create policy "两个人都能取消收藏" on public.note_keeps
  for delete to authenticated using (true);

do $$
begin
  alter publication supabase_realtime add table public.note_keeps;
exception when duplicate_object then null;
end $$;

-- 4. 照片:私人存储桶,只能放进、删掉自己文件夹里的
insert into storage.buckets (id, name, public)
values ('notes', 'notes', false)
on conflict (id) do nothing;

drop policy if exists "纸条照片:登录用户可以查看" on storage.objects;
create policy "纸条照片:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'notes');

drop policy if exists "纸条照片:只能上传到自己的文件夹" on storage.objects;
create policy "纸条照片:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "纸条照片:只能删除自己的" on storage.objects;
create policy "纸条照片:只能删除自己的" on storage.objects
  for delete to authenticated
  using (bucket_id = 'notes' and (storage.foldername(name))[1] = auth.uid()::text);
