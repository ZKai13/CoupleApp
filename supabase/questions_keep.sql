-- 每日一问:没人打开 app 的那几天也留着题目,以后可以翻回去补答
-- 到 Supabase 的 SQL Editor 里整段运行(可以重复跑,不会改到已经有的题目和答案)

-- app 把"缺了哪几天、那天题库是哪一题"传过来,这里只补还没有的日子。
-- 只能补第一题之后、到今天为止的;已经有题目的日子会跳过(on conflict do nothing)
create or replace function public.fill_daily_questions(days date[], texts text[])
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception '请先登录';
  end if;

  insert into public.daily_questions (day, text)
    select x.d, left(x.t, 100)
    from unnest(days, texts) as x(d, t)
    where x.d <= current_date
      and x.d > (select min(q.day) from public.daily_questions q)
      and x.t <> ''
    on conflict (day) do nothing;
end
$$;

-- 只给登录的人用
revoke execute on function public.fill_daily_questions(date[], text[]) from public, anon;
grant execute on function public.fill_daily_questions(date[], text[]) to authenticated;
