// 每一页都打开看看:浅色、深色,小 iPhone(SE)的宽度,用很长的名字和很大的金额。
// 不能有错误、不能超出屏幕(左右可以滑就是排版坏了)
import { test, expect } from '@playwright/test'
import { HER, ME, dayStr, mockSupabase } from './mock.js'

const ROUTES = ['/period', '/map', '/', '/expenses', '/analysis', '/notes', '/shopping', '/anniversary', '/feedback', '/wishlist', '/wishes', '/memories', '/moods', '/question', '/dates', '/fitness', '/food', '/savings', '/daily', '/quiz', '/recap', '/letters', '/calendar', '/schedule', '/moon']

const LONG = '这是一个非常非常长的名字用来测试会不会把版面挤坏掉的标题啊啊啊'
const NOSPACE = 'SuperLongUnbreakableWordWithoutAnySpacesAtAll_1234567890'

// 最难的假资料:长名字、没有空格的长英文、上百万的金额
function worstCase() {
  const now = new Date().toISOString()
  return {
    profiles: [
      { id: ME, name: 'Muhammad Aiman Hakimi', avatar_url: null },
      { id: HER, name: '小美美美美美美美美美美', avatar_url: null },
    ],
    anniversaries: [{ id: 'a', title: '在一起', date: '2022-03-05', is_main: true }, { id: 'b', title: LONG, date: '2001-12-31', is_main: false }],
    daily_status: [{ user_id: ME, mood: '自己写了十二个字的状态啊', note: LONG, updated_at: now, day: dayStr() }, { user_id: HER, mood: 'study', note: NOSPACE, updated_at: now, day: dayStr() }],
    expenses: [...Array(10)].map((_, i) => ({ id: `e${i}`, paid_by: i % 2 ? ME : HER, title: i % 2 ? LONG : NOSPACE, amount_cents: i % 3 ? 123456789 : 1290, split: 'half', is_private: false, category: 'food', payment_method: 'maybank', spent_on: dayStr(), created_at: now, fronted_cents: i === 1 ? 99999 : 0 })),
    notes: [...Array(5)].map((_, i) => ({ id: `n${i}`, content: i % 2 ? LONG + LONG : NOSPACE + NOSPACE, added_by: i % 2 ? ME : HER, created_at: now })),
    shopping_items: [...Array(5)].map((_, i) => ({ id: `s${i}`, name: i % 2 ? LONG : NOSPACE, is_bought: i > 2, added_by: ME, created_at: now })),
    wishes: [{ id: 'w', title: LONG, note: NOSPACE, is_done: false, added_by: HER, created_at: now }],
    saving_goals: [{ id: 'g', title: '年底一起去日本北海道看雪泡温泉', target_cents: 1500000, created_by: ME, done_at: null, created_at: now }],
    saving_deposits: [{ id: 'd', goal_id: 'g', user_id: ME, amount_cents: 123456, created_at: now }],
    quiz_rounds: [{ id: 'q', questions: [1, 2, 3, 4, 5], created_by: HER, created_at: now }],
    quiz_answers: [{ round_id: 'q', user_id: HER, mine: [0, 1, 2, 3, 0], guess: [1, 1, 1, 1, 1] }, { round_id: 'q', user_id: ME, mine: [1, 1, 0, 0, 0], guess: [0, 1, 2, 0, 0] }],
    letters: [{ id: 'L', from_user: HER, to_user: ME, body: LONG, open_on: dayStr(), opened_at: null, created_at: now }],
    wishlist_items: [...Array(5)].map((_, i) => ({ id: `wi${i}`, name: i % 2 ? LONG : NOSPACE, category: 'food', price_range: '80+', area: NOSPACE, location: LONG, photo_url: i % 2 ? 'x?v=1' : null, is_done: i === 4, added_by: ME, created_at: now })),
    memories: [...Array(5)].map((_, i) => ({ id: `m${i}`, title: i % 2 ? LONG : NOSPACE, happened_on: dayStr(), photos: i % 2 ? ['a/1.jpg', 'a/2.jpg'] : [], tag: '旅行', description: LONG, created_at: now })),
    places: [{ id: 'p', name: LONG, lat: 3.1, lng: 101.6, status: 'been', tips: [], created_at: now }],
    meals: [{ id: 'm', user_id: ME, eaten_at: now, name: LONG, grams: 300, kcal: 2640, protein: 30, carbs: 80, fat: 20 }],
    workouts: [{ id: 'w', user_id: ME, day: dayStr(), parts: ['chest', 'back', 'legs', 'arms', 'shoulders'], note: LONG, photos: [], workout_cheers: [], created_at: now }],
    periods: [{ id: 'pp1', user_id: ME, start_on: dayStr(new Date(Date.now() - 40 * 864e5)), end_on: dayStr(new Date(Date.now() - 35 * 864e5)) }, { id: 'pp2', user_id: ME, start_on: dayStr(new Date(Date.now() - 2 * 864e5)), end_on: null }],
    period_logs: [{ user_id: ME, day: dayStr(), flow: 'heavy', symptoms: ['肚子痛', '腰酸', '头痛', '想吃甜的', '没力气', '情绪低落', '长痘', '胸胀'], share: true }],
    schedule_events: [0, 1, 2].map((i) => ({ id: `sc${i}`, user_id: i === 1 ? HER : ME, title: i === 2 ? NOSPACE : LONG, day: dayStr(), start_time: `1${i}:00:00`, end_time: '13:30:00', weekly: false, until: null, skip_days: [] })),
    calendar_events: [{ id: 'c', title: '期末考试周超级长的名字测试测试', kind: 'exam', start_day: dayStr(), end_day: dayStr(), created_by: ME }],
  }
}

for (const scheme of ['light', 'dark']) {
  test.describe(`每一页(${scheme === 'light' ? '浅色' : '深色'},小 iPhone)`, () => {
    test.use({ colorScheme: scheme, viewport: { width: 375, height: 667 } })
    for (const route of ROUTES) {
      test(route, async ({ page }) => {
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        await mockSupabase(page, worstCase(), {
          rpc: { quiz_status: () => [{ round_id: 'q', user_id: HER }, { round_id: 'q', user_id: ME }], sealed_letters: () => [] },
        })
        await page.goto(route)
        await expect(page.locator('.tab-bar')).toBeVisible()
        // 换成比较宽的字体再看一次排版(不同电脑、不同手机的字宽不一样;这样最严格)
        await page.addStyleTag({ content: '* { font-family: "DejaVu Sans", "Noto Sans CJK SC", sans-serif !important; }' })
        await page.waitForTimeout(800) // 等资料拿回来、排好
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
        expect(overflow, '页面不能左右滑(有东西超出屏幕)').toBeLessThanOrEqual(1)
        await expect(page.getByText('出了点问题')).toHaveCount(0) // 没有跑到"出错了"的画面
        expect(errors).toEqual([])
      })
    }
  })
}
