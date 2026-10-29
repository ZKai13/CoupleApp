import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './PlaceMaps.css'

// 地图用 Leaflet(一个免费的地图套件),底图用 CARTO 的免费图块(资料来自 OpenStreetMap)。
// 深色模式换成暗色的底图
const dark = () => window.matchMedia('(prefers-color-scheme: dark)').matches
const tileUrl = () =>
  `https://{s}.basemaps.cartocdn.com/rastertiles/${dark() ? 'dark_all' : 'voyager'}/{z}/{x}/{y}{r}.png`
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'

// 还没有任何地方时,先看整个马来西亚半岛
const MALAYSIA = [4.2, 102.0]

// 地图上的小标记:想去 = 白底粉边的小圆点,去过 = 红底白色 ♥
function pinIcon(status, selected) {
  return L.divIcon({
    className: '',
    html: `<span class="place-pin is-${status}${selected ? ' is-selected' : ''}">${status === 'been' ? '♥' : ''}</span>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  })
}

// 建一张地图,放进 div 里(两种地图共用)
function createMap(el, options) {
  const map = L.map(el, { zoomControl: false, attributionControl: true, ...options })
  L.tileLayer(tileUrl(), { attribution: ATTRIBUTION, subdomains: 'abcd', maxZoom: 19 }).addTo(map)
  map.attributionControl.setPrefix(false) // 拿掉右下角的 "Leaflet" 字样,只留地图资料来源
  return map
}

// 恋爱地图主页上的大地图:每个有位置的地方一个标记,点标记 = onSelect(id)。
// focus 变了(点了下面列表的某一个)就飞过去
export function PlacesMap({ places, selectedId, onSelect, focus }) {
  const elRef = useRef(null)
  const mapRef = useRef(null)
  const layerRef = useRef(null)
  const fittedRef = useRef(false) // 只在第一次拿到地点时自动缩放到"全部看得到",之后不再乱跳
  // 标记的点击事件只绑一次,用 ref 拿到最新的 onSelect
  const onSelectRef = useRef(onSelect)
  useEffect(() => {
    onSelectRef.current = onSelect
  })

  useEffect(() => {
    const map = createMap(elRef.current, { center: MALAYSIA, zoom: 6 })
    mapRef.current = map
    layerRef.current = L.layerGroup().addTo(map)
    return () => map.remove()
  }, [])

  // 地点变了就把标记全部重画(两个人的地点不会多到需要更聪明的做法)
  useEffect(() => {
    const layer = layerRef.current
    layer.clearLayers()
    const located = places.filter((p) => p.lat != null)
    located.forEach((p) => {
      L.marker([p.lat, p.lng], { icon: pinIcon(p.status, p.id === selectedId), keyboard: false, title: p.name })
        .on('click', () => onSelectRef.current(p.id))
        .addTo(layer)
    })

    if (!fittedRef.current && located.length > 0) {
      fittedRef.current = true
      if (located.length === 1) mapRef.current.setView([located[0].lat, located[0].lng], 12)
      else mapRef.current.fitBounds(L.latLngBounds(located.map((p) => [p.lat, p.lng])), { padding: [32, 32], maxZoom: 13 })
    }
  }, [places, selectedId])

  useEffect(() => {
    if (focus) mapRef.current.flyTo([focus.lat, focus.lng], Math.max(mapRef.current.getZoom(), 12), { duration: 0.6 })
  }, [focus])

  return <div ref={elRef} className="place-map" />
}

// 编辑面板里的小地图:显示一个标记,点地图任何地方就把标记移过去 = onPick(lat, lng)
export function PickMap({ lat, lng, onPick }) {
  const elRef = useRef(null)
  const mapRef = useRef(null)
  const markerRef = useRef(null)
  const onPickRef = useRef(onPick)
  useEffect(() => {
    onPickRef.current = onPick
  })

  useEffect(() => {
    const map = createMap(elRef.current, {
      center: lat != null ? [lat, lng] : MALAYSIA,
      zoom: lat != null ? 14 : 6,
    })
    map.on('click', (e) => onPickRef.current(e.latlng.lat, e.latlng.lng))
    mapRef.current = map
    // 面板是从下面滑上来的,滑完以后地图要重新量一下自己的大小,不然会有一块灰的
    const timer = setTimeout(() => map.invalidateSize(), 350)
    return () => {
      clearTimeout(timer)
      map.remove()
    }
    // 只在第一次建地图时用初始位置,之后的移动交给下面的 effect
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (lat == null) {
      markerRef.current?.remove()
      markerRef.current = null
      return
    }
    if (markerRef.current) markerRef.current.setLatLng([lat, lng])
    else markerRef.current = L.marker([lat, lng], { icon: pinIcon('want', true), keyboard: false }).addTo(map)
    // 标记跑到看不到的地方(比如搜到别的城市)就把地图移过去
    if (!map.getBounds().pad(-0.1).contains([lat, lng])) map.setView([lat, lng], Math.max(map.getZoom(), 14))
  }, [lat, lng])

  return <div ref={elRef} className="place-map is-pick" />
}
