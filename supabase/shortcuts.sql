-- 自己排的快捷入口:首页那一排小药丸、「更多」最上面四张大卡片
-- 每个人存自己的(profiles 本来就只能改自己那一行)。重复跑也没关系。
-- 存的是 id 的清单,例如 {expense,meal,fitness};null = 还没排过,用默认的

alter table public.profiles add column if not exists home_shortcuts text[];
alter table public.profiles add column if not exists more_featured text[];
