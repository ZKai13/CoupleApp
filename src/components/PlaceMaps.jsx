// 恋爱地图用哪一种地图:设置好 Google Maps key 就用 Google,没有就用 OpenStreetMap(免费、不用设置)。
// 两边的组件用法一模一样:PlacesMap(大地图)和 PickMap(编辑面板里点一下放位置的小地图)
import { hasGoogleMaps } from '../lib/googleMaps'
import * as google from './GoogleMaps'
import * as leaflet from './LeafletMaps'

export const { PlacesMap, PickMap } = hasGoogleMaps ? google : leaflet
