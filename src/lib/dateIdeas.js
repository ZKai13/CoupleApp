// 约会点子:没想法的时候抽一张。kind:home 在家 / out 出门 / cheap 省钱 / special 特别的日子
// plan 是建议的行程(选"就这个"时会填进约会邀请,可以再改)
export const IDEA_KINDS = [
  { value: 'all', label: '全部' },
  { value: 'home', label: '在家' },
  { value: 'out', label: '出门' },
  { value: 'cheap', label: '省钱' },
  { value: 'special', label: '特别' },
]

export const DATE_IDEAS = [
  { id: 1, kind: 'home', title: '一起煮一顿饭', note: '挑一道两个人都没煮过的菜,超市买材料,一个洗一个煮', plan: ['去超市买材料', '一起煮', '吃饭 + 拍照'] },
  { id: 2, kind: 'home', title: '电影马拉松', note: '各选一部对方没看过的电影,准备零食,手机放远一点', plan: ['买零食', '第一部(你选)', '第二部(ta 选)'] },
  { id: 3, kind: 'home', title: '一起拼图或乐高', note: '慢慢拼,边拼边聊天,拼好可以挂起来' },
  { id: 4, kind: 'home', title: '翻以前的照片', note: '从第一次见面开始翻,每张照片讲一个当时没说的小事' },
  { id: 5, kind: 'home', title: '在家开咖啡厅', note: '一个当店员一个当客人,手写菜单,轮流换角色' },
  { id: 6, kind: 'home', title: '一起做甜点', note: '布丁、松饼、饼干都可以,做坏了也很好笑' },
  { id: 7, kind: 'home', title: '玩桌游或卡牌', note: 'UNO、狼人杀两人版、或者网上找双人游戏', plan: ['选游戏', '输的人洗碗'] },
  { id: 8, kind: 'home', title: '互相画对方', note: '限时 10 分钟,画完不准笑(做不到)' },
  { id: 9, kind: 'home', title: '一起做每日一问的旧题', note: '翻回以前的每日一问,看看现在的答案有没有变' },
  { id: 10, kind: 'home', title: '整理我们的歌单', note: '各放 10 首对自己有意义的歌,讲为什么' },
  { id: 11, kind: 'out', title: '逛夜市', note: '每人 RM20,看谁买到的最好吃', plan: ['到夜市', '各自去买', '一起试吃评分'] },
  { id: 12, kind: 'out', title: '去海边看日落', note: 'Port Dickson、Morib 或附近的海边,查好日落时间', plan: ['出发', '找位置坐好', '看日落', '吃海鲜'] },
  { id: 13, kind: 'out', title: '去 Melaka 一日游', note: '鸡场街、娘惹菜、三轮车', plan: ['早上出发', '吃鸡饭粒', '逛鸡场街', '晚上回家'] },
  { id: 14, kind: 'out', title: '爬山看日出', note: 'Bukit Broga 或附近的小山,早上 5 点出发', plan: ['5:00 出发', '爬山', '看日出', '吃早餐'] },
  { id: 15, kind: 'out', title: '吃遍一条街', note: '选一条美食街,每家只点一样,一路吃过去' },
  { id: 16, kind: 'out', title: '去博物馆或展览', note: '看看最近有什么展,看完各说最喜欢的一件' },
  { id: 17, kind: 'out', title: '保龄球或打电动', note: '输的人请喝饮料' },
  { id: 18, kind: 'out', title: '去咖啡厅一起读书', note: '各带一本书,读完交换讲给对方听' },
  { id: 19, kind: 'out', title: '去没去过的商场探险', note: '只去以前没去过的店' },
  { id: 20, kind: 'out', title: 'KTV 唱歌', note: '一定要合唱一首' },
  { id: 21, kind: 'out', title: '去植物园或公园野餐', note: '带垫子、三明治和水果', plan: ['准备野餐', '找树荫', '吃 + 拍照 + 发呆'] },
  { id: 22, kind: 'out', title: '去 Genting 吹冷风', note: '坐缆车上去,吃热的东西' },
  { id: 23, kind: 'out', title: '一起去健身', note: '换对方平常练的项目试试' },
  { id: 24, kind: 'cheap', title: '散步聊天', note: '走一条没走过的路,手机不看' },
  { id: 25, kind: 'cheap', title: '去 Mamak 坐整晚', note: '一杯 teh tarik 坐到很晚,聊以后想做的事' },
  { id: 26, kind: 'cheap', title: '图书馆约会', note: '一起读书或各自做功课,中间休息一起吃东西' },
  { id: 27, kind: 'cheap', title: '拍照散步', note: '用手机互相拍,回家选最好的 3 张' },
  { id: 28, kind: 'cheap', title: '看星星', note: '找没有灯的地方,躺着看,下载认星星的 app' },
  { id: 29, kind: 'cheap', title: '逛二手店', note: '每人 RM10,买一样送给对方' },
  { id: 30, kind: 'cheap', title: '一起跑步', note: '跑完去喝冰的' },
  { id: 31, kind: 'cheap', title: '写信给对方', note: '在时光胶囊写一封,设一年后打开' },
  { id: 32, kind: 'cheap', title: '骑脚踏车', note: '租脚踏车绕公园或湖边' },
  { id: 33, kind: 'cheap', title: '去机场看飞机', note: '一边看一边计划以后要一起去哪' },
  { id: 34, kind: 'special', title: '重走第一次约会', note: '同一个地方、同样的东西,看看现在有什么不一样' },
  { id: 35, kind: 'special', title: '订一间好一点的餐厅', note: '穿好看一点,拍一张正式的合照' },
  { id: 36, kind: 'special', title: '两天一夜小旅行', note: '不用太远,换个地方睡一晚就有新鲜感', plan: ['出发', '入住', '晚餐', '第二天睡到自然醒'] },
  { id: 37, kind: 'special', title: '一起学一样新东西', note: '陶艺、调香、做蜡烛、烘焙课' },
  { id: 38, kind: 'special', title: '互相准备惊喜', note: '各准备一个 RM50 以内的惊喜,当天交换' },
  { id: 39, kind: 'special', title: '去拍大头贴或写真', note: '换几套衣服,留下今年的样子' },
  { id: 40, kind: 'special', title: '去看演唱会或舞台剧', note: '提前买票,当天早点到' },
  { id: 41, kind: 'special', title: '看日出 + 早餐约会', note: '起很早,看完日出去吃一顿慢慢的早餐' },
  { id: 42, kind: 'special', title: '做一本我们的相簿', note: '把每天一张和回忆里的照片印出来贴' },
]

// 抽一张:按种类挑,不抽到刚刚那张
export function drawIdea(kind = 'all', exceptId = null, random = Math.random) {
  const pool = DATE_IDEAS.filter((i) => (kind === 'all' || i.kind === kind) && i.id !== exceptId)
  const list = pool.length ? pool : DATE_IDEAS
  return list[Math.floor(random() * list.length)]
}
