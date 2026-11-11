// 默契小测验:每一轮 5 题,每题先选"我自己",再猜"ta 会选哪个"。两个人都答完才揭晓,看猜中几题。
// id 不能改、不能重复用(数据库记的是 id);要加题就往后加新的 id

export const QUIZ = [
  { id: 1, q: '放假一整天,我最想', options: ['在家睡到自然醒', '出门逛街吃东西', '去海边或爬山', '打游戏追剧'] },
  { id: 2, q: '我最想一起去的国家', options: ['日本', '韩国', '泰国', '欧洲随便哪里'] },
  { id: 3, q: '宵夜我最想吃', options: ['Mamak 的 roti canai', '炒粿条', '麦当劳', '泡面就好'] },
  { id: 4, q: '我生气的时候最需要', options: ['先让我静一静', '马上抱抱', '给我买好吃的', '好好跟我讲道理'] },
  { id: 5, q: '我最怕的东西', options: ['蟑螂', '鬼', '打针', '一个人'] },
  { id: 6, q: '我最常喝的饮料', options: ['奶茶', '咖啡', '水', '汽水'] },
  { id: 7, q: '我最喜欢的季节感觉', options: ['下雨天', '大太阳', '凉凉的晚上', '新年那几天'] },
  { id: 8, q: '我收到最开心的礼物会是', options: ['手写的信', '实用的东西', '一起出去玩', '惊喜的小东西'] },
  { id: 9, q: '我早上起床的样子', options: ['闹钟一响就起来', '赖床十分钟', '要叫好几次', '起床气很重'] },
  { id: 10, q: '我最喜欢的约会', options: ['看电影', '吃好吃的', '散步聊天', '在家一起煮饭'] },
  { id: 11, q: '吵架以后我通常', options: ['先道歉的人', '等对方先开口', '假装没事', '一定要讲清楚'] },
  { id: 12, q: '我觉得自己最大的优点', options: ['体贴', '幽默', '认真', '很能吃'] },
  { id: 13, q: '我最想养的宠物', options: ['猫', '狗', '仓鼠兔子这类', '不想养'] },
  { id: 14, q: '我最不能接受的事', options: ['迟到', '说谎', '不回讯息', '乱花钱'] },
  { id: 15, q: '手机里我最常打开的', options: ['Instagram', 'TikTok', 'YouTube', '小红书'] },
  { id: 16, q: '如果中了一百万,我第一件事', options: ['先存起来', '去旅行', '买房子', '请大家吃饭'] },
  { id: 17, q: '我最喜欢的吃饭方式', options: ['火锅', '烧烤', '日本料理', '妈妈煮的'] },
  { id: 18, q: '我心情不好时会', options: ['睡觉', '吃东西', '找人聊天', '听歌发呆'] },
  { id: 19, q: '我最想学会的东西', options: ['一种乐器', '一门外语', '游泳或运动', '煮饭'] },
  { id: 20, q: '我觉得最浪漫的事', options: ['一起看日出', '收到花', '一起慢慢变老', '在雨里散步'] },
  { id: 21, q: '我的理想周末晚上', options: ['出去喝东西', '在家看电影', '跟朋友聚会', '早早睡觉'] },
  { id: 22, q: '我最喜欢的颜色系', options: ['黑白灰', '粉色红色', '蓝色绿色', '大地色'] },
  { id: 23, q: '我小时候最想当', options: ['老师', '医生', '明星', '老板'] },
  { id: 24, q: '我最受不了的天气', options: ['超级热', '一直下雨', '很冷', '雾霾'] },
  { id: 25, q: '旅行时我是', options: ['行程排满的人', '随便走走的人', '只想吃的人', '只想拍照的人'] },
  { id: 26, q: '我吃东西最讨厌', options: ['香菜', '苦瓜', '榴莲', '内脏'] },
  { id: 27, q: '我觉得我们第一次见面时我', options: ['很紧张', '很冷静', '装酷', '已经喜欢上了'] },
  { id: 28, q: '我最常说的口头禅类型', options: ['"真的假的"', '"随便"', '"好累"', '"好饿"'] },
  { id: 29, q: '我最想一起完成的事', options: ['一起出国', '一起养宠物', '一起存到一笔钱', '一起学新东西'] },
  { id: 30, q: '我花钱最大方在', options: ['吃', '衣服鞋子', '电子产品', '送你的礼物'] },
  { id: 31, q: '我最喜欢的电影类型', options: ['爱情', '恐怖', '动作科幻', '喜剧'] },
  { id: 32, q: '我觉得自己是', options: ['早鸟', '夜猫子', '两个都不是', '看心情'] },
  { id: 33, q: '如果可以有一个超能力', options: ['瞬间移动', '读心术', '隐身', '时间暂停'] },
  { id: 34, q: '我最喜欢你做的事', options: ['摸我的头', '煮东西给我吃', '陪我说话', '逗我笑'] },
  { id: 35, q: '考试前一晚我', options: ['早就读完了', '通宵', '临时抱佛脚', '放弃了直接睡'] },
  { id: 36, q: '我最喜欢的马来西亚美食', options: ['Nasi lemak', '肉骨茶', '叻沙', '海南鸡饭'] },
  { id: 37, q: '我最想住的地方', options: ['大城市', '海边', '安静的小镇', '国外'] },
  { id: 38, q: '照片里我通常', options: ['比耶', '不笑', '做鬼脸', '只想拍别人'] },
  { id: 39, q: '我最在意的纪念日', options: ['在一起那天', '生日', '情人节', '都不太在意'] },
  { id: 40, q: '我觉得最舒服的相处', options: ['一直黏在一起', '各做各的但在旁边', '每天聊很多', '偶尔见面很珍惜'] },
  { id: 41, q: '我最怕你', options: ['生气', '不理我', '哭', '饿'] },
  { id: 42, q: '我买东西会', options: ['比价很久', '看到喜欢就买', '加购物车不买', '问你意见'] },
  { id: 43, q: '我最想重温的回忆', options: ['第一次约会', '第一次旅行', '在一起那天', '某个普通的晚上'] },
  { id: 44, q: '运动我比较喜欢', options: ['健身房', '跑步', '打球', '能不动就不动'] },
  { id: 45, q: '我的房间通常', options: ['很整齐', '乱中有序', '很乱', '看心情'] },
  { id: 46, q: '如果可以穿越,我想去', options: ['小时候', '我们刚认识的时候', '十年后', '古代'] },
  { id: 47, q: '下雨天我最想', options: ['睡觉', '喝热的东西', '看电影', '出去淋雨'] },
  { id: 48, q: '我最喜欢的称呼', options: ['宝贝', '叫我名字', '可爱的外号', '老公 / 老婆'] },
  { id: 49, q: '我最想要的生日', options: ['很多人一起热闹', '只有我们两个', '去旅行', '收到很多礼物'] },
  { id: 50, q: '十年后的我们最可能在', options: ['自己的家里', '在国外生活', '到处旅行', '还在吵吃什么'] },
]

export const ROUND_SIZE = 5

// 这一轮的题:尽量挑还没出过的;都出过了就从全部里挑
export function pickQuestions(usedIds = [], random = Math.random) {
  const used = new Set(usedIds)
  let pool = QUIZ.filter((q) => !used.has(q.id))
  if (pool.length < ROUND_SIZE) pool = [...QUIZ]
  // 洗牌(Fisher–Yates)后拿前 5 个
  const shuffled = [...pool]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled.slice(0, ROUND_SIZE).map((q) => q.id)
}

export const getQuestion = (id) => QUIZ.find((q) => q.id === id)

// 一轮的分数:我猜中 ta 几题、ta 猜中我几题
// 每个人的答案是 { mine: [5 个选项], guess: [5 个选项] }
export function scoreRound(me, them) {
  const count = (guess, truth) => guess.reduce((n, g, i) => n + (g === truth[i] ? 1 : 0), 0)
  return { meCorrect: count(me.guess, them.mine), themCorrect: count(them.guess, me.mine), total: me.guess.length }
}

// 默契度:所有揭晓了的轮,两个人一共猜中几成
export function matchPercent(scores) {
  const total = scores.reduce((n, s) => n + s.total * 2, 0)
  if (!total) return null
  const right = scores.reduce((n, s) => n + s.meCorrect + s.themCorrect, 0)
  return Math.round((right / total) * 100)
}
