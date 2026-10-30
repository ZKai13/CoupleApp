这是情侣共用的 app(只给我和女朋友用),要做成 PWA,加到 iPhone 主屏幕。
技术栈:React + Vite,后端用 Supabase(登录和实时同步),部署到 Vercel。
如果你觉得是时候要commit和push了，你可以通知我或者自己push。

界面风格:
- 写任何界面之前,先读项目根目录的 DESIGN.md,颜色、字体、组件样式都要照它来做。
- 手机屏幕优先(主要在 iPhone 上用),先做手机版,再考虑大屏幕。
- 颜色、圆角、字号等用 src/index.css 里的 CSS 变量,不要在组件里写死。
- 支持深色模式(跟随手机设置),所以颜色一定要用变量。
- 动效和手机体验的规则:DESIGN.md 最后的 "Mobile & Motion" 一节。如果它和 DESIGN.md 前面的内容冲突,以那一节(来自 skills)为准。
- 写手机界面时可以用 mobile-native、emil-design-eng、apple-design 这几个 skills;做动画前用 animate。
- 图形元素(红线、小结、印章、信封、涂鸦…)和小线条图标都在 src/components/Graphics.jsx,用现成的;装饰不要用 emoji。
- 列表里删除东西,用 src/lib/vanish.js(慢慢模糊消失,下面的滑上来补位),不要直接不见。
- Avoid unnecessary secondary labels and descriptions. Let the layout do the explaining.
  避免不必要的次要标签和描述。让布局自己说话。
- 记账的钱用马来西亚令吉,符号写 RM(不是 ¥)。
- 新的 SQL 文件要能重复跑(create table if not exists、drop policy if exists 再 create),写清楚要我去 Supabase 的 SQL Editor 运行。
- 电脑上 npm 在 ~/.local/node/bin,跑命令前要先 export PATH="$HOME/.local/node/bin:$PATH"。

关于我:
- 我是大学生、初学者,请用简单的话解释,并告诉我需要自己去哪里设置什么。
- 我想通过这个项目学东西:写代码时请简单说明"这段在做什么、为什么这样写",
  遇到新概念(比如 state、useEffect、RLS)第一次出现时,用生活化的例子讲一下。
- 不用一次讲太多,每次挑最重要的 1~2 个点讲就好。
