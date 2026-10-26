-- 心愿清单:每条可以记人均价位和地区,方便筛选
-- 到 Supabase 的 SQL Editor 里整段运行一次

-- 价位分四档(要和 src/pages/Wishlist.jsx 里的 PRICES 一致),没选就是空的。
-- 地区是自己打的文字,比如 Bangsar,最多 40 个字
alter table public.wishlist_items
  add column price_range text check (price_range in ('20-40', '40-60', '60-80', '80+')),
  add column area text check (area is null or char_length(area) <= 40);
