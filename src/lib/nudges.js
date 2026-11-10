// 我现在需要…:kind 要和 supabase/nudges.sql 的 check 一致;通知的文字在 supabase/functions/notify 里也有一份
export const NUDGES = [
  { kind: 'hug', label: '想抱抱' },
  { kind: 'call', label: '想打电话' },
  { kind: 'comfort', label: '需要安慰' },
  { kind: 'praise', label: '想被夸' },
  { kind: 'food', label: '想吃好吃的' },
  { kind: 'space', label: '想静一静' },
]

export const nudgeLabel = (kind) => NUDGES.find((n) => n.kind === kind)?.label ?? kind
