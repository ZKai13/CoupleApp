// Google Maps:地图和搜地点。key 和 Map ID 放在 .env.local(电脑上)和 Vercel 的环境变量里,设置方法见 docs/GOOGLE_MAPS_SETUP.md
const KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY
// Map ID:新版的地图标记、跟着手机切换深色模式都要用到。没设的话先用 Google 给测试用的
export const MAP_ID = import.meta.env.VITE_GOOGLE_MAP_ID || 'DEMO_MAP_ID'

// 设置好 key 才用 Google;没设置就继续用 OpenStreetMap 的地图(components/LeafletMaps.jsx)
export const hasGoogleMaps = Boolean(KEY)

// Google 的地图程序很大,用到地图时才下载,而且整个 app 只下载一次
let loading = null
export function loadGoogleMaps() {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      window.__googleMapsReady = () => resolve(window.google.maps)
      const script = document.createElement('script')
      script.src =
        `https://maps.googleapis.com/maps/api/js?key=${KEY}&v=weekly&loading=async` +
        '&language=zh-CN&region=MY&callback=__googleMapsReady'
      script.async = true
      script.onerror = () => {
        loading = null // 下次再试
        reject(new Error('地图载入失败,检查一下网络'))
      }
      document.head.append(script)
    })
  }
  return loading
}

// 用 Google 搜地点(Places API):返回最多 6 个 { name, address, lat, lng }
export async function searchGooglePlaces(query) {
  const maps = await loadGoogleMaps()
  const { Place } = await maps.importLibrary('places')
  const { places } = await Place.searchByText({
    textQuery: query,
    fields: ['displayName', 'formattedAddress', 'location'],
    maxResultCount: 6,
    language: 'zh-CN',
    region: 'my',
  })
  return places.map((p) => ({
    name: p.displayName,
    address: p.formattedAddress ?? '',
    lat: p.location.lat(),
    lng: p.location.lng(),
  }))
}
