// 首页"今天的状态"卡片里,谁永远排在左边。
// 填这个人的账号 UID(在 Supabase → Authentication → Users 里复制)。
// UID 只是一个编号,不是密码,放在代码里没关系。
// 留空 = 每个人看到的都是"自己在左边"。
export const LEFT_USER_ID = '6a33711c-e9cc-498f-b3cb-d7b0bdff195a'

// 通知的公钥(VAPID)。公钥是公开的,放在代码里没关系;
// 配对的私钥只放在 Supabase 的 Edge Function Secrets 里(见 push-secrets.local)
export const VAPID_PUBLIC_KEY = 'BNfjJAEhsIHmRN4vRPHkqr4GYz1sdWvXj8hoqV3Vilv3pUGl2dtsL4NrkSQFf8qgsddp-BGsD7irOSiZAXIk370'
