import { useEffect, useRef, useState } from 'react'
import { MAP_ID, loadGoogleMaps } from '../lib/googleMaps'
import './PlaceMaps.css'

// 还没有任何地方时,先看整个马来西亚半岛
const MALAYSIA = { lat: 4.2, lng: 102.0 }

// 两种地图共用的设置:不要 Google 自带的一堆按钮;一根手指就能拖(不然在会滚动的页面上要用两根手指);
// 跟着手机切换深色模式
const BASE_OPTIONS = {
  mapId: MAP_ID,
  disableDefaultUI: true,
  clickableIcons: false,
  gestureHandling: 'greedy',
  colorScheme: 'FOLLOW_SYSTEM',
}

// 地图上的小标记(和 LeafletMaps 一样的样子):想去 = 白底粉边的小圆点,去过 = 红底白色 ♥。
// Google 的标记默认"底部中间"对准位置,外面包一层往下挪一半,让圆点的中心对准
function pinElement(status, selected) {
  const anchor = document.createElement('span')
  anchor.className = 'place-pin-anchor'
  const pin = document.createElement('span')
  pin.className = `place-pin is-${status}${selected ? ' is-selected' : ''}`
  pin.textContent = status === 'been' ? '♥' : ''
  anchor.append(pin)
  return anchor
}

// 下载好 Google 地图,在 div 里建一张地图。下载失败就把错误放进 error
function useGoogleMap(elRef, options) {
  const [map, setMap] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true // 地图还没下载完,页面就被关掉了:那就不要再建
    loadGoogleMaps()
      .then(async (maps) => {
        const { Map } = await maps.importLibrary('maps')
        await maps.importLibrary('marker')
        if (alive) setMap(new Map(elRef.current, { ...BASE_OPTIONS, ...options }))
      })
      .catch((err) => alive && setError(err.message))
    return () => {
      alive = false
    }
    // 只在第一次建地图时用初始设置
  }, [])

  return { map, error }
}

// 恋爱地图主页上的大地图:每个有位置的地方一个标记,点标记 = onSelect(id)。
// focus 变了(点了下面列表的某一个)就移过去
export function PlacesMap({ places, selectedId, onSelect, focus }) {
  const elRef = useRef(null)
  const { map, error } = useGoogleMap(elRef, { center: MALAYSIA, zoom: 6 })
  const markersRef = useRef([])
  const fittedRef = useRef(false) // 只在第一次拿到地点时自动缩放到"全部看得到",之后不再乱跳
  const onSelectRef = useRef(onSelect)
  useEffect(() => {
    onSelectRef.current = onSelect
  })

  // 地点变了就把标记全部重画(两个人的地点不会多到需要更聪明的做法)
  useEffect(() => {
    if (!map) return
    const { AdvancedMarkerElement } = window.google.maps.marker
    markersRef.current.forEach((m) => (m.map = null))
    const located = places.filter((p) => p.lat != null)
    markersRef.current = located.map((p) => {
      const marker = new AdvancedMarkerElement({
        map,
        position: { lat: p.lat, lng: p.lng },
        content: pinElement(p.status, p.id === selectedId),
        title: p.name,
        zIndex: p.id === selectedId ? 1 : 0,
      })
      marker.addListener('click', () => onSelectRef.current(p.id))
      return marker
    })

    if (!fittedRef.current && located.length > 0) {
      fittedRef.current = true
      if (located.length === 1) {
        map.setCenter({ lat: located[0].lat, lng: located[0].lng })
        map.setZoom(12)
      } else {
        const bounds = new window.google.maps.LatLngBounds()
        located.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }))
        map.fitBounds(bounds, 32)
      }
    }
  }, [map, places, selectedId])

  useEffect(() => {
    if (!map || !focus) return
    map.panTo({ lat: focus.lat, lng: focus.lng })
    if (map.getZoom() < 12) map.setZoom(12)
  }, [map, focus])

  return (
    <div className="place-map-wrap">
      <div ref={elRef} className="place-map" />
      {error && <p className="place-map-error">{error}</p>}
    </div>
  )
}

// 编辑面板里的小地图:显示一个标记,点地图任何地方就把标记移过去 = onPick(lat, lng)
export function PickMap({ lat, lng, onPick }) {
  const elRef = useRef(null)
  const { map, error } = useGoogleMap(elRef, {
    center: lat != null ? { lat, lng } : MALAYSIA,
    zoom: lat != null ? 15 : 6,
  })
  const markerRef = useRef(null)
  const onPickRef = useRef(onPick)
  useEffect(() => {
    onPickRef.current = onPick
  })

  useEffect(() => {
    if (!map) return
    const listener = map.addListener('click', (e) => onPickRef.current(e.latLng.lat(), e.latLng.lng()))
    return () => listener.remove()
  }, [map])

  useEffect(() => {
    if (!map) return
    if (lat == null) {
      if (markerRef.current) markerRef.current.map = null
      markerRef.current = null
      return
    }
    const position = { lat, lng }
    if (markerRef.current) markerRef.current.position = position
    else {
      const { AdvancedMarkerElement } = window.google.maps.marker
      markerRef.current = new AdvancedMarkerElement({ map, position, content: pinElement('want', true) })
    }
    // 标记跑到看不到的地方(比如搜到别的城市)就把地图移过去
    if (!map.getBounds()?.contains(position)) {
      map.setCenter(position)
      if (map.getZoom() < 15) map.setZoom(15)
    }
  }, [map, lat, lng])

  return (
    <div className="place-map-wrap">
      <div ref={elRef} className="place-map is-pick" />
      {error && <p className="place-map-error">{error}</p>}
    </div>
  )
}
