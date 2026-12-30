// "更多"里的全部功能(底部面板 components/MorePanel.jsx 用)
// FEATURED:最上面四张大卡片的默认值,每张写着"现在的状态"(lib/moreStatus.js 去拿);每个人可以自己换(lib/shortcuts.js)
// MORE_GROUPS:下面三组,每组一排可以左右滑的方卡片;tint = 那一组的颜色(MorePanel.css 的 is-rose / is-sage / is-sky)
//   每个页面都放在某一组里;被选成大卡片的,就不在下面的那一排重复出现
// icon:24×24 的线条图标路径
export const FEATURED = [
  { to: '/question', title: '每日一问', icon: 'M5 5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z' },
  { to: '/anniversary', title: '纪念日', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 6.5a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z' },
  { to: '/letters', title: '时光胶囊', icon: 'M4 6h16v12H4zM4 6l8 7 8-7' },
  { to: '/period', title: '经期', icon: 'M12 3.5c3 3.6 6 6.9 6 10.2a6 6 0 0 1-12 0c0-3.3 3-6.6 6-10.2z' },
]

export const MORE_GROUPS = [
  {
    title: '我们俩',
    tint: 'rose',
    items: [
      FEATURED[0],
      FEATURED[1],
      FEATURED[2],
      { to: '/quiz', title: '默契测验', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM9.5 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.3 2-2.3 3.5M12 17h.01' },
      { to: '/memories', title: '回忆', icon: 'M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM21 15l-5-5-11 10M9 8.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z' },
      { to: '/wishes', title: '小心愿', icon: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z' },
      { to: '/dates', title: '约会', icon: 'M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z' },
      { to: '/map', title: '恋爱地图', icon: 'M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' },
      { to: '/moon', title: '月亮', icon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z' },
    ],
  },
  {
    title: '生活',
    tint: 'sage',
    items: [
      FEATURED[3],
      { to: '/food', title: '饮食', icon: 'M4 11h16a8 8 0 0 1-16 0zM9 4.5c0 1-1 1.5-1 2.5M13 4.5c0 1-1 1.5-1 2.5M17 4.5c0 1-1 1.5-1 2.5' },
      { to: '/fitness', title: '健身', icon: 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12' },
      { to: '/savings', title: '一起存钱', icon: 'M5 9a7 6 0 0 1 13-1.5h1.5v4H18a7 6 0 0 1-3 3.5V18h-3v-2h-2v2H7v-3a6.5 6 0 0 1-2-6zM9 7.5h4M15.5 10h.01' },
      { to: '/wishlist', title: '一起吃一起看', icon: 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-1.7 1.4-2.5 3.7-2.5 6.5 0 1.6.8 2.5 2.5 2.5V21' },
      { to: '/shopping', title: '购物清单', icon: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2' },
    ],
  },
  {
    title: '看看',
    tint: 'sky',
    items: [
      { to: '/schedule', title: '行程', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7v5l3.5 2' },
      { to: '/calendar', title: '日历', icon: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01' },
      { to: '/moods', title: '状态日历', icon: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01' },
      { to: '/daily', title: '每天一张', icon: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z' },
      { to: '/recap', title: '年度回顾', icon: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
    ],
  },
]

export const FEEDBACK_LINK = { to: '/feedback', title: '意见单', icon: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4' }

// 所有可以放进"更多"大卡片、首页快捷入口的页面
export const ALL_PAGES = MORE_GROUPS.flatMap((g) => g.items)

// 这些页面都算"更多"底下的:在这些页面时,底部的"更多"亮着
export const MORE_ROUTES = ['/more', FEEDBACK_LINK.to, ...ALL_PAGES.map((i) => i.to)]
