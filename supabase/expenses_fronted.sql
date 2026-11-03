-- 帮朋友垫钱:一群人出去、我先付,之后朋友还我
--   amount_cents  = 我们自己的部分(算进花费、算进我们两个谁欠谁,和以前一样)
--   fronted_cents = 帮朋友垫的部分(不算花费,等朋友还)
--   fronted_repaid_at = 朋友还了的时间(还没还 = null)
-- 用法:Supabase 后台 → SQL Editor → 贴上这整段 → Run。重复跑也没关系

alter table public.expenses add column if not exists fronted_cents integer not null default 0;
alter table public.expenses add column if not exists fronted_repaid_at timestamptz;

alter table public.expenses drop constraint if exists expenses_fronted_cents_check;
alter table public.expenses add constraint expenses_fronted_cents_check check (fronted_cents >= 0);

-- 以前金额一定要 > 0。现在全部都是帮朋友付的时候,我们的部分可以是 0(但总共付的一定 > 0)
alter table public.expenses drop constraint if exists expenses_amount_cents_check;
alter table public.expenses add constraint expenses_amount_cents_check
  check (amount_cents >= 0 and amount_cents + fronted_cents > 0);
