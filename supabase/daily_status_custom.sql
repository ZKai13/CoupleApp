-- 今天的状态改成"在做什么",而且可以自己写
-- 以前 mood 只能是那 8 个心情;现在放宽成:任何 1~12 个字都可以
--   现成的选项存英文代号(class、study…,见 src/lib/moods.js),自己写的直接存那几个字
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。跑一次就好

alter table public.daily_status drop constraint if exists daily_status_mood_check;

alter table public.daily_status
  add constraint daily_status_mood_check check (char_length(mood) between 1 and 12);
