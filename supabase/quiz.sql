-- 默契小测验:每一轮 5 题,每题选"我自己"+ 猜"ta 会选哪个";两个人都答完才看得到对方的答案
-- 题目在 app 里(src/lib/quiz.js),数据库只记题号和选了第几个
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系
-- 跑完还要建一个 Webhook(见 docs/SETUP_CHECKLIST.md)

create table if not exists public.quiz_rounds (
  id uuid primary key default gen_random_uuid(),
  questions integer[] not null check (cardinality(questions) between 1 and 10),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_answers (
  round_id uuid not null references public.quiz_rounds (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mine integer[] not null,  -- 每题"我自己"选第几个(0~3)
  guess integer[] not null, -- 每题猜 ta 选第几个
  created_at timestamptz not null default now(),
  primary key (round_id, user_id)
);

alter table public.quiz_rounds enable row level security;
alter table public.quiz_answers enable row level security;

-- 小帮手:我答了这一轮没?(security definer = 用管理员身份查,不然规则里查同一张表会无限循环)
create or replace function public.quiz_answered(r uuid)
returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from quiz_answers where round_id = r and user_id = auth.uid()) $$;

-- 小帮手:每一轮谁答了(只告诉"谁",不告诉答案),用来显示"等 ta 答完"
create or replace function public.quiz_status()
returns table (round_id uuid, user_id uuid)
language sql stable security definer set search_path = public
as $$ select round_id, user_id from quiz_answers $$;

revoke execute on function public.quiz_answered(uuid) from public, anon;
revoke execute on function public.quiz_status() from public, anon;
grant execute on function public.quiz_answered(uuid) to authenticated;
grant execute on function public.quiz_status() to authenticated;

drop policy if exists "两个人都能看每一轮" on public.quiz_rounds;
create policy "两个人都能看每一轮" on public.quiz_rounds
  for select to authenticated using (true);

drop policy if exists "以自己的名义开一轮" on public.quiz_rounds;
create policy "以自己的名义开一轮" on public.quiz_rounds
  for insert to authenticated with check (created_by = auth.uid());

-- 自己答完了,才看得到对方的答案
drop policy if exists "答完才能看对方的测验答案" on public.quiz_answers;
create policy "答完才能看对方的测验答案" on public.quiz_answers
  for select to authenticated using (user_id = auth.uid() or public.quiz_answered(round_id));

drop policy if exists "只能交自己的测验答案" on public.quiz_answers;
create policy "只能交自己的测验答案" on public.quiz_answers
  for insert to authenticated with check (user_id = auth.uid());

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'quiz_rounds') then
    alter publication supabase_realtime add table public.quiz_rounds;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'quiz_answers') then
    alter publication supabase_realtime add table public.quiz_answers;
  end if;
end $$;
