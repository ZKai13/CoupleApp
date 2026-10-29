# 恋爱地图换成 Google Maps 的设置步骤

没做这些之前,恋爱地图会继续用 OpenStreetMap 的地图,不会坏。做完、Vercel 重新部署以后,自动换成 Google。

## 1. 开 Google Cloud 账号、绑卡

1. 打开 https://console.cloud.google.com ,用你的 Google 账号登录
2. 左上角选项目的地方 → **New Project**,名字随便(比如 `couple-app`)→ Create
3. 左边菜单 → **Billing** → 照提示绑一张卡(Google 要确认是真人;每个月有免费额度,两个人用一般不会超过)

## 2. 打开要用的两个功能

左边菜单 → **APIs & Services** → **Library**,搜下面两个,各按一次 **Enable**:

- **Maps JavaScript API**(显示地图)
- **Places API (New)**(搜地点;注意是有 **(New)** 的那个)

## 3. 拿 API key,并且锁起来(一定要锁)

1. **APIs & Services** → **Credentials** → **Create credentials** → **API key**,复制那串 key
2. 点这个 key 进去编辑:
   - **Application restrictions** → 选 **Websites**,加两条:
     - `https://你的vercel网址/*`(比如 `https://couple-app-xxx.vercel.app/*`)
     - `http://localhost:5173/*`(电脑上 `npm run dev` 测试用)
   - **API restrictions** → 选 **Restrict key**,只勾 **Maps JavaScript API** 和 **Places API (New)**
   - **Save**

> 为什么要锁:地图在手机浏览器里跑,key 一定会出现在网页里,别人看得到。锁了以后,别的网站拿去用也会被 Google 拒绝,不会花到你的钱。

## 4. 建一个 Map ID(地图标记、深色模式要用)

左边菜单 → **Google Maps Platform** → **Map Management** → **Create Map ID**
- Name:随便
- Map type:**JavaScript**,选 **Vector**
- Save,复制那串 **Map ID**

## 5.(建议)设一个花费提醒

**Billing** → **Budgets & alerts** → **Create budget**,金额填 RM 5 左右。万一有花费,Google 会寄 email 告诉你。

## 6. 把 key 和 Map ID 放进 app

**电脑上**:打开项目根目录的 `.env.local`(和 Supabase 的设置放在一起),加两行:

```
VITE_GOOGLE_MAPS_KEY=你的key
VITE_GOOGLE_MAP_ID=你的MapID
```

(`.env.local` 不会传上 GitHub,放这里是安全的)

**Vercel 上**:Vercel → 你的项目 → **Settings** → **Environment Variables**,加同样的两个(Name 和 Value 跟上面一样)→ 然后 **Deployments** → 最新那个右边的 **⋯** → **Redeploy**。

> 只改了环境变量,Vercel 不会自己重新部署,一定要按 Redeploy 才会生效。

## 测试

打开恋爱地图:看到 Google 的地图(左下角有 Google 字样)就成功了。按 + 搜一家你们常去的店,看看找不找得到。

地图出不来、显示灰色或 "This page can't load Google Maps correctly":
- 多半是第 3 步网址没加对,或第 2 步的功能没打开
- 在电脑浏览器打开 app,按 F12 → Console,把红字截图给 Claude
