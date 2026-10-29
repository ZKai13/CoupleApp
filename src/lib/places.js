import { hasGoogleMaps, searchGooglePlaces } from './googleMaps'

// 恋爱地图的攻略分类。value 对应数据库 places.tips 里的 kind
export const TIP_KINDS = [
  { value: 'sight', icon: '🏞️', label: '景点' },
  { value: 'food', icon: '🍜', label: '美食' },
  { value: 'stay', icon: '🏨', label: '住宿' },
  { value: 'transport', icon: '🚗', label: '交通' },
]

// 攻略的参考价格加起来(没写价格的不算)
export function tipsTotal(tips) {
  return tips.reduce((sum, tip) => sum + (Number(tip.price) || 0), 0)
}

// 12 -> "RM12",12.5 -> "RM12.50"
export function rm(amount) {
  return `RM${Number.isInteger(amount) ? amount : amount.toFixed(2)}`
}

// 在 Google 地图打开:有坐标就用坐标(最准),没有就用地址去搜
export function placeMapsUrl(place) {
  if (place.lat != null) return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lng}`
  if (/^https?:\/\//i.test(place.address ?? '')) return place.address
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.address || place.name)}`
}

// 搜地点:有 Google Maps key 就用 Google 搜(马来西亚的小店也找得到),没有就用 OpenStreetMap 免费的搜索(Nominatim)。
// 如果贴的是 "3.15, 101.71" 这样的坐标,或者网址里带着 @3.15,101.71,就直接用,不用搜
export async function searchPlaces(query) {
  const coords = query.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/)
  if (coords) return [{ name: query.trim(), address: '', lat: Number(coords[1]), lng: Number(coords[2]) }]
  if (hasGoogleMaps) return searchGooglePlaces(query)

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=zh-CN,en&q=${encodeURIComponent(query)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error('搜索失败,等一下再试')
  const data = await res.json()
  return data.map((r) => ({
    name: r.name || r.display_name.split(',')[0],
    address: r.display_name,
    lat: Number(r.lat),
    lng: Number(r.lon),
  }))
}
