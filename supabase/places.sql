-- 恋爱地图:想去 / 去过的地方,放在地图上,每个地方有一条一条的攻略(景点、美食、住宿、交通 + 参考价格)
-- 心愿清单里"想去"的那些会搬过来(照片、位置一起),搬完从心愿清单删掉
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 1. 建表
create table public.places (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  -- 在地图上的位置;从心愿清单搬过来的还没有,要在 app 里补
  lat double precision,
  lng double precision,
  -- 地址、店名或地图链接(搜索地点时自动填,也可以自己改)
  address text check (address is null or char_length(address) <= 300),
  status text not null default 'want' check (status in ('want', 'been')),
  note text check (note is null or char_length(note) <= 1000),
  -- 照片放在 wishlist 存储桶,"地方id/photo.jpg?v=版本";没有就是 null
  photo text,
  -- 攻略:[{ kind: 'sight' | 'food' | 'stay' | 'transport', name, price(RM,可以没有), note }]
  tips jsonb not null default '[]',
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

-- 2. 打开安全锁(RLS):两个人一起整理,都能看、加、改、删
alter table public.places enable row level security;

create policy "登录用户可以查看" on public.places
  for select to authenticated using (true);
create policy "登录用户可以添加" on public.places
  for insert to authenticated with check (true);
create policy "登录用户可以修改" on public.places
  for update to authenticated using (true) with check (true);
create policy "登录用户可以删除" on public.places
  for delete to authenticated using (true);

-- 3. 实时同步
alter publication supabase_realtime add table public.places;

-- 4. 把心愿清单的"想去"搬过来(用同一个 id,照片的路径就不用变),搬完删掉
insert into public.places (id, name, address, status, photo, created_by, created_at)
select
  id,
  name,
  coalesce(location, area),
  case when is_done then 'been' else 'want' end,
  case when photo_url is not null then id || '/photo.jpg?v=' || coalesce(split_part(photo_url, '?v=', 2), '') end,
  added_by,
  created_at
from public.wishlist_items
where category = 'place';

delete from public.wishlist_items where category = 'place';
