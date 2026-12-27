// 模拟手机测试(端对端测试,e2e)的设定。跑法:npm run e2e
// 会自己开一个本地网页(vite),用假的 Supabase(e2e/mock.js),在模拟的 iPhone 大小上点来点去
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  // 一个测试失败就重试一次(CI 上偶尔会慢一下);本机不重试,方便看清楚哪里错
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5199',
    viewport: { width: 390, height: 844 }, // iPhone 14 的大小
    hasTouch: true,
    // 测试时不装 Service Worker(它自己下载的照片,假的 Supabase 接不到);e2e/speed.spec.js 会单独打开来测
    serviceWorkers: 'block',
    trace: 'retain-on-failure', // 失败时留下录影般的记录,方便看哪一步出错
    // 这台电脑已经装好浏览器了,就用它(CI 上会自己装)
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199',
    reuseExistingServer: !process.env.CI,
    // 假的 Supabase 网址:所有资料请求都会被 e2e/mock.js 接住,不会碰到真的资料库
    env: { VITE_SUPABASE_URL: 'http://localhost:54321', VITE_SUPABASE_ANON_KEY: 'e2e-dummy' },
  },
})
