-- 每日一问:每天一道题,两个人各自回答,自己答完才能看到对方的答案
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 自己出的题:排队等着被抽中。出题的人自己看得到,对方看不到(留个惊喜)
create table public.question_pool (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 1 and 100),
  added_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- 哪天被出过(null = 还在排队)
  used_on date,
  created_at timestamptz not null default now()
);

-- 2. 每天的题(一天一行)。题库里的题 asked_by 是空的,自己出的题记着是谁出的
create table public.daily_questions (
  -- 哪一天(由 app 按手机的本地日期填,和今日状态一样)
  day date primary key,
  text text not null,
  asked_by uuid references auth.users (id) on delete set null
);

-- 3. 回答:一个人一天一条
create table public.daily_answers (
  day date not null references public.daily_questions (day) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  answer text not null check (char_length(answer) between 1 and 500),
  updated_at timestamptz not null default now(),
  primary key (day, user_id)
);

-- 4. 小帮手函数。security definer = 用"管理员身份"去查,不受下面的安全规则限制,
--    这样规则里才能问"这个人答了没",又不会把答案内容露出来
create function public.answered_by(d date, who uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.daily_answers a where a.day = d and a.user_id = who)
$$;

create function public.answered_by_other(d date, me uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.daily_answers a where a.day = d and a.user_id <> me)
$$;

-- 从某天开始,每天谁答了(只有"谁",没有答案内容),用来显示"对方已经答了"
create function public.answer_status(since date)
returns table (day date, user_id uuid)
language sql stable security definer set search_path = public
as $$
  select a.day, a.user_id from public.daily_answers a where a.day >= since
$$;

-- 拿某天的题:还没有就出一道。先用自己出的题(最早出的先用),没有就用 app 传来的题库题。
-- 两个人同时打开也只会出一道(day 是主键,第二个插不进去)
create function public.pick_daily_question(d date, fallback text)
returns public.daily_questions
language plpgsql security definer set search_path = public
as $$
declare
  q public.daily_questions;
  custom public.question_pool;
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;
  -- 只能出"今天"的题(前后差一天是给时区留的余地)
  if d not between current_date - 1 and current_date + 1 then
    raise exception '日期不对';
  end if;

  select * into q from public.daily_questions where day = d;
  if found then
    return q;
  end if;

  select * into custom from public.question_pool
    where used_on is null order by created_at limit 1 for update skip locked;

  if custom.id is not null then
    insert into public.daily_questions (day, text, asked_by)
      values (d, custom.text, custom.added_by)
      on conflict (day) do nothing
      returning * into q;
    if q.day is not null then
      update public.question_pool set used_on = d where id = custom.id;
    end if;
  else
    insert into public.daily_questions (day, text)
      values (d, left(fallback, 100))
      on conflict (day) do nothing
      returning * into q;
  end if;

  -- 刚好被对方抢先出了题:拿对方出的那道
  if q.day is null then
    select * into q from public.daily_questions where day = d;
  end if;
  return q;
end
$$;

-- 这些函数只给登录的人用
revoke execute on function public.answered_by(date, uuid) from public, anon;
revoke execute on function public.answered_by_other(date, uuid) from public, anon;
revoke execute on function public.answer_status(date) from public, anon;
revoke execute on function public.pick_daily_question(date, text) from public, anon;
grant execute on function public.answered_by(date, uuid) to authenticated;
grant execute on function public.answered_by_other(date, uuid) to authenticated;
grant execute on function public.answer_status(date) to authenticated;
grant execute on function public.pick_daily_question(date, text) to authenticated;

-- 5. 打开安全锁(RLS)
alter table public.question_pool enable row level security;
alter table public.daily_questions enable row level security;
alter table public.daily_answers enable row level security;

-- 自己出的题:只能看、加、删自己的;已经出过的不能删
create policy "只能看自己出的题" on public.question_pool
  for select to authenticated using (added_by = auth.uid());
create policy "只能用自己的名字出题" on public.question_pool
  for insert to authenticated with check (added_by = auth.uid());
create policy "只能删自己还没出过的题" on public.question_pool
  for delete to authenticated using (added_by = auth.uid() and used_on is null);

-- 每天的题:两个人都能看;新增只能通过上面的 pick_daily_question
create policy "登录用户可以查看" on public.daily_questions
  for select to authenticated using (true);

-- 回答:自己的随时能看;对方的,要自己也答了这天才能看
create policy "答完才能看对方的" on public.daily_answers
  for select to authenticated
  using (user_id = auth.uid() or public.answered_by(day, auth.uid()));
create policy "只能写自己的回答" on public.daily_answers
  for insert to authenticated with check (user_id = auth.uid());
-- 对方还没答之前可以改;对方答了就锁住(不能看了对方的再改自己的)
create policy "对方答之前可以改" on public.daily_answers
  for update to authenticated
  using (user_id = auth.uid() and not public.answered_by_other(day, auth.uid()))
  with check (user_id = auth.uid());

-- 6. 实时同步
alter publication supabase_realtime add table public.daily_answers;
