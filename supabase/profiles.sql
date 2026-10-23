-- ===== 1. 个人资料表:名字、头像 =====
create table public.profiles (
  -- 和登入账号一一对应:一个账号一行
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- 登入的人都能看到(以后能显示对方的名字和头像)
create policy "登录用户可以查看资料" on public.profiles
  for select to authenticated using (true);

-- 但只能新增、修改"自己的"那一行
create policy "只能新增自己的资料" on public.profiles
  for insert to authenticated with check (auth.uid() = id);

create policy "只能修改自己的资料" on public.profiles
  for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- ===== 2. 已经存在的账号(你和女朋友),先帮你们各建一行,名字暂时用邮箱前半段 =====
insert into public.profiles (id, name)
select id, split_part(email, '@', 1) from auth.users
on conflict (id) do nothing;

-- ===== 3. 以后如果有新账号,自动建一行 =====
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name)
  values (new.id, split_part(new.email, '@', 1));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== 4. 头像存储桶 =====
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

-- 每个人只能在"自己名字的文件夹"里放、改、删头像(文件夹名 = 账号 id)
create policy "头像:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'avatars');

create policy "头像:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "头像:只能修改自己的" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "头像:只能删除自己的" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
