// 去地图搜"位置"那一栏填的店名或地址。
// 如果填的是网址(比如 Google 地图分享出来的链接),就直接打开它
export function mapsUrl(location) {
  const loc = location.trim()
  if (/^https?:\/\//i.test(loc)) return loc
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc)}`
}
