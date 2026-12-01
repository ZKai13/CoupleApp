-- 购物清单改版:「一起」买的(日用品)+「我想买 / ta 想买」的东西
-- 重复跑也没关系。在 Supabase → SQL Editor 贴上整个文件 → Run

-- 1. 新的栏位(旧的清单照常用,都算"一起")
alter table public.shopping_items add column if not exists kind text not null default 'together';
alter table public.shopping_items drop constraint if exists shopping_items_kind_check;
alter table public.shopping_items add constraint shopping_items_kind_check check (kind in ('together', 'want'));

alter table public.shopping_items add column if not exists bought_at timestamptz;  -- 几时买到 / 入手的
alter table public.shopping_items add column if not exists price_cents integer check (price_cents is null or price_cents >= 0); -- 想买的:大概多少钱(仙)
alter table public.shopping_items add column if not exists link text;              -- 想买的:Shopee / Lazada 链接
alter table public.shopping_items add column if not exists note text;              -- 想买的:颜色、尺码
alter table public.shopping_items add column if not exists photo text;             -- 想买的:照片在存储桶 shopping 里的路径
alter table public.shopping_items add column if not exists liked boolean not null default false; -- 对方按了"我也喜欢"
alter table public.shopping_items add column if not exists wished_at timestamptz;  -- 按了"变成心愿"

-- 以前买到的,没有 bought_at:用建立的时间补上(排"最近买过"用)
update public.shopping_items set bought_at = created_at where is_bought and bought_at is null;

-- 2. 放想买东西照片的私人存储桶(要领临时网址才看得到)
insert into storage.buckets (id, name, public)
values ('shopping', 'shopping', false)
on conflict (id) do nothing;

-- 3. 两个人都能看;只能上传、改、删自己文件夹里的
drop policy if exists "购物照片:登录用户可以查看" on storage.objects;
create policy "购物照片:登录用户可以查看" on storage.objects
  for select to authenticated using (bucket_id = 'shopping');

drop policy if exists "购物照片:只能上传到自己的文件夹" on storage.objects;
create policy "购物照片:只能上传到自己的文件夹" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'shopping' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "购物照片:只能改自己的" on storage.objects;
create policy "购物照片:只能改自己的" on storage.objects
  for update to authenticated
  using (bucket_id = 'shopping' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "购物照片:只能删除自己的" on storage.objects;
create policy "购物照片:只能删除自己的" on storage.objects
  for delete to authenticated
  using (bucket_id = 'shopping' and (storage.foldername(name))[1] = auth.uid()::text);
