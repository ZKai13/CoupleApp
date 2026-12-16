// 账单的分类。value 对应数据库 category 字段(要和 supabase/expenses_dessert.sql 里的一致)
// slot:分析页环形图用第几号颜色(来自 dataviz skill 的调色板,最多 8 种)。
// 没有 slot 的在环形图里合成一块灰色的"其他",颜色太多就分不清了
// d:线条图标的形状(24×24 的 SVG 路径),由 components/CategoryIcon.jsx 画出来
export const CATEGORIES = [
  { value: 'food', d: 'M4 11h16a8 8 0 0 1-16 0zM9 4.5c0 1-1 1.5-1 2.5M13 4.5c0 1-1 1.5-1 2.5M17 4.5c0 1-1 1.5-1 2.5', label: '吃饭', slot: 1 },
  // 甜品:蛋糕、雪糕、糖水这些(拍一餐顺便记账时常用)
  { value: 'dessert', d: 'M7 11a5 5 0 0 1 10 0zM6 11h12l-6 9.5zM12 6V4.5', label: '甜品' },
  { value: 'drink', d: 'M7 8h10l-1.2 12H8.2zM6 8h12M12 8l2-5h3', label: '饮料零食', slot: 6 },
  { value: 'transport', d: 'M5 11l2-5h10l2 5M4 11h16v6H4zM7 17v2M17 17v2M7.5 14h1M15.5 14h1', label: '交通', slot: 2 },
  { value: 'shopping', d: 'M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8', label: '买东西', slot: 3 },
  { value: 'clothes', d: 'M8.5 4 4 6.5l1.8 3.8L8 9.5V20h8V9.5l2.2.8L20 6.5 15.5 4a3.5 3.5 0 0 1-7 0z', label: '衣服鞋子' },
  { value: 'beauty', d: 'M9 21h6v-9H9zM10 12V7l4-2.5V12M8 21h8', label: '美妆护肤' },
  { value: 'fun', d: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v10', label: '娱乐', slot: 4 },
  { value: 'date', d: 'M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z', label: '约会' },
  { value: 'home', d: 'M4 10.5 12 4l8 6.5V20H4zM10 20v-5h4v5', label: '日用', slot: 5 },
  // 住房通常是每个月最大的一笔:环形图给它自己的颜色(以前是旅行的,旅行很少有)
  { value: 'housing', d: 'M5 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M15 10h3a1 1 0 0 1 1 1v10M3 21h18M8.5 8h3M8.5 12h3M8.5 16h3', label: '住房', slot: 8 },
  { value: 'bills', d: 'M13 3 5 14h6l-1 7 8-11h-6z', label: '水电网费' },
  { value: 'subscription', d: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM10 9.5v5l4.5-2.5z', label: '会员订阅' },
  { value: 'gift', d: 'M4 9h16v4H4zM5 13h14v7H5zM12 9v11M12 9C10.5 5 6 5 7 7.5S12 9 12 9zM12 9c1.5-4 6-4 5-1.5S12 9 12 9z', label: '礼物', slot: 7 },
  { value: 'travel', d: 'M21 3 3 10.5l7 2.5 2.5 7zM10 13l5-5', label: '旅行' },
  { value: 'study', d: 'M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z', label: '学习' },
  { value: 'health', d: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z', label: '医疗' },
  { value: 'sport', d: 'M6 8v8M3 10v4M18 8v8M21 10v4M6 12h12', label: '运动健身' },
  { value: 'haircut', d: 'M6 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6 15.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM8.2 7.3 20 17M8.2 16.7 20 7', label: '理发美容' },
  { value: 'electronics', d: 'M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z', label: '电子产品' },
  { value: 'other', d: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9', label: '其他' },
]

export function getCategory(value) {
  return CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1]
}

// 记一笔的面板里只摆最常用的几个,其余的点"更多"才出来。
// 用了几次存在这台手机上(和"上次用的付款方式"一样),不用每次去数据库数
const USAGE_KEY = 'categoryUsage'

function loadUsage() {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY)) ?? {}
  } catch {
    return {}
  }
}

export function countCategoryUse(value) {
  try {
    const usage = loadUsage()
    usage[value] = (usage[value] ?? 0) + 1
    localStorage.setItem(USAGE_KEY, JSON.stringify(usage))
  } catch {
    // 存不了也不影响记账
  }
}

// 最常用的 count 个分类(一样多就按上面的顺序)。现在选中的那个一定在里面,不然会看不到选了什么
export function topCategories(count, selected) {
  const usage = loadUsage()
  const top = [...CATEGORIES]
    .sort((a, b) => (usage[b.value] ?? 0) - (usage[a.value] ?? 0))
    .slice(0, count)
  if (selected && !top.some((c) => c.value === selected)) top[count - 1] = getCategory(selected)
  return top
}

// ---- 分类自动猜:打名字时帮忙选好分类 ----
// 先看以前记过的账(一样或差不多的名字,当时选了什么);没有的话再看常见的关键字。
// 规则有先后:grabfood 要先算"吃饭",才轮到 grab 算"交通"
const KEYWORDS = [
  ['food', /grab ?food|food ?panda|shopee ?food|外卖/],
  ['dessert', /蛋糕|甜品|甜点|雪糕|冰淇淋|糖水|布丁|蛋挞|ice ?cream|dessert|cake|gelato|llaollao|baskin|dq\b|dairy queen|waffle|bingsu|tiramisu/],
  ['drink', /coffee|kopi|\bteh\b|boba|bubble ?tea|奶茶|咖啡|饮料|零食|zus|tealive|chagee|starbucks|星巴克|mixue|蜜雪|luckin|瑞幸|chatime|gong ?cha|贡茶|snack/],
  ['housing', /房租|房贷|租金|管理费|\brent\b|rental|mortgage|maintenance fee/],
  ['subscription', /netflix|spotify|youtube|icloud|disney|apple music|apple one|chatgpt|订阅|会员费|membership|subscription|prime video/],
  ['bills', /电话费|话费|电费|水费|网费|wifi|unifi|maxis|digi|celcom|hotlink|umobile|u mobile|yes ?5g|\btnb\b|air selangor|indah water|syabas|astro|账单|bill/],
  ['transport', /grab|taxi|petrol|petronas|\bshell\b|caltex|\bbhp\b|parking|\btoll\b|\blrt\b|\bmrt\b|\bktm\b|\bbus\b|打油|油钱|加油|停车|过路费|车费|打车|地铁|巴士|火车|德士/],
  ['travel', /hotel|酒店|airasia|机票|flight|agoda|booking\.com|airbnb|旅行|旅游|民宿/],
  ['sport', /gym|健身|anytime fitness|瑜伽|yoga|pilates|羽毛球|badminton|futsal|篮球|足球|游泳|球场|运动/],
  ['haircut', /理发|剪头发|剪发|染发|烫发|发廊|salon|barber|美甲|做指甲|指甲|\bnail|按摩|massage|spa\b/],
  ['beauty', /sephora|护肤|保养品|化妆|面膜|口红|香水|防晒|洗面奶|innisfree|laneige|skincare|makeup|cosmetic|perfume/],
  ['health', /药|pharmacy|guardian|watsons|clinic|klinik|诊所|医院|hospital|看医生|牙医|dental/],
  ['electronics', /手机|耳机|电脑|笔电|平板|充电|iphone|ipad|airpods|macbook|laptop|samsung|charger|switch|手表/],
  ['clothes', /uniqlo|h&m|zara|cotton on|padini|nike|adidas|衣服|裙子|裤|鞋|外套|袜子|包包|帽子/],
  ['study', /书|\bbooks?\b|popular|mph|文具|stationery|print|打印|学费|tuition|课本|课程|course/],
  ['date', /约会|\bdate\b|纪念日|周年/],
  ['gift', /礼物|gift|花束|flower|生日礼/],
  ['fun', /电影|movie|cinema|\bgsc\b|\btgv\b|\bmbo\b|ktv|karaoke|卡拉ok|game|steam|游戏|演唱会|concert|门票|ticket|bowling|保龄球/],
  ['home', /99 ?speedmart|mydin|lotus|aeon|giant|tesco|jaya ?grocer|village ?grocer|econsave|日用品|纸巾|洗衣|洗发|沐浴|超市|grocer|mr ?diy|ikea|daiso|家用/],
  ['shopping', /shopee|lazada|taobao|淘宝|电子|手机壳/],
  ['food', /mamak|nasi|roti|\bmee\b|kuey ?teow|laksa|饭|面|粉|火锅|早餐|午餐|晚餐|宵夜|烧烤|kfc|mcd|mcdonald|麦当劳|肯德基|pizza|sushi|寿司|restaurant|餐|吃|bak ?kut ?teh|肉骨茶|chicken rice|鸡饭|dim ?sum|点心|kopitiam|haidilao|海底捞|subway|texas|burger|汉堡/],
]

const norm = (s) => String(s ?? '').trim().toLowerCase()

// history:以前的账 [{ title, category }]。猜不到就回 null(不要乱改用户选的)
export function guessCategory(title, history = []) {
  const t = norm(title)
  if (!t) return null

  // 1. 以前记过一模一样的名字:用最常选的那个
  // 2. 没有的话,名字互相包含(例如"海底捞 Pavilion"和"海底捞")也算
  for (const match of [(h) => h === t, (h) => h.length >= 2 && t.length >= 2 && (h.includes(t) || t.includes(h))]) {
    const count = {}
    for (const item of history) {
      if (item?.category && match(norm(item.title))) count[item.category] = (count[item.category] ?? 0) + 1
    }
    const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0]
    if (best) return best[0]
  }

  // 3. 常见的关键字
  for (const [value, re] of KEYWORDS) if (re.test(t)) return value
  return null
}
