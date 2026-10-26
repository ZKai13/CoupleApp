# 我们的小窝

只给两个人用的情侣 app:购物清单、纪念日、小纸条、记账……可以加到 iPhone 主屏幕,像原生 app 一样用。

## 功能

| 功能 | 说明 |
| --- | --- |
| 首页 | 在一起第几天、下一个纪念日、本月花了多少(可切换"我们的 / 我的") |
| 记账 | "我们的"和"我的"两本账;对半分 / 替对方付 / 自己花;结清(可只还一部分);分类;切换月份和统计;改账、删账 |
| 小纸条 | 聊天样式,实时同步,未读红点 |
| 购物清单 | 两个人一起加、一起打勾 |
| 纪念日 | 倒数日、在一起的天数 |
| 意见单 | 想要的新功能写在这里 |
| 个人资料 | 改名字、换头像、退出登录 |

两个人的数据实时同步,对方改了,这边马上看到。"我的"私人账只有自己看得到。

## 技术

- 前端:React 19 + Vite,路由用 react-router
- 后端:Supabase(登录、数据库、实时同步)
- 部署:Vercel(推送到 `main` 就会自动部署)
- 样式:纯 CSS,颜色等写在 `src/index.css` 的变量里,支持深色模式

## 在自己电脑上跑起来

1. 安装 Node.js,在项目文件夹里运行 `npm install`
2. 在项目根目录新建 `.env.local`,写入你的 Supabase 设置(在 Supabase 网页的 Project Settings → API 里能找到):

   ```
   VITE_SUPABASE_URL=你的项目网址
   VITE_SUPABASE_ANON_KEY=你的 anon key
   ```

3. 运行 `npm run dev`,打开终端里显示的 `http://localhost:5173`
4. 想在 iPhone 上看:运行 `npm run dev -- --host`,手机和电脑连同一个 Wi-Fi,在 Safari 里打开 `Network:` 那个地址

其他命令:`npm run build`(打包)、`npm run lint`(代码检查)。

## 数据库(Supabase)

建表和权限规则都写在 [supabase/](supabase/) 文件夹的 SQL 文件里。新建一个 Supabase 项目后,到 SQL Editor 里,按功能把这些文件逐个运行一次:

- 账号和头像:`profiles.sql`、`profiles_realtime.sql`
- 购物清单:`shopping_items.sql`
- 纪念日:`anniversaries.sql`
- 小纸条和未读红点:`notes.sql`、`unread.sql`
- 意见单:`feedback.sql`
- 记账:`expenses.sql`,然后依次是 `expenses_private.sql`(私人账)、`settlements.sql`(还款)、`expenses_category.sql`(分类)、`expenses_update.sql`(改账)

每张表都开了 RLS(行级安全),数据库自己会检查"你是谁",所以别人拿到网址也看不到数据。注册已关闭,账号要在 Supabase 后台手动添加。

## 项目结构

```
src/
  pages/        每个页面一对 .jsx 和 .css(Home、Expenses、Notes……)
  components/   公用的小零件(底部 Tab 栏、顶部栏、头像)
  lib/          工具和设置(supabase 连接、日期、分类、资料)
supabase/       数据库的 SQL 文件
public/         图标和 PWA 设置(manifest)
```

## 设计规则

界面风格写在 [DESIGN.md](DESIGN.md),最后一节 "Mobile & Motion" 管手机体验和动效,冲突时以那一节为准。给 AI 助手看的项目说明在 [CLAUDE.md](CLAUDE.md),后续想做的功能在 [TODOLIST.md](TODOLIST.md)。

## 加到 iPhone 主屏幕

用 Safari 打开部署后的网址 → 点底部的分享按钮 → 添加到主屏幕。
