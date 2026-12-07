/**
 * 内置全球热门目的地库
 *
 * 仅作为「快捷标签 + 本地即时匹配」使用，不是离线 Mock 回退：
 * 组件仅在 Mapbox 已配置可用时才会渲染和调用。
 */
import type { Location, MapboxLanguage } from './mapbox'

export type PopularRegion =
  | 'asia'
  | 'europe'
  | 'north-america'
  | 'south-america'
  | 'oceania'
  | 'africa'

export interface PopularLocation {
  id: string
  region: PopularRegion
  /** 是否在卡片首屏作为精选标签展示 */
  featured: boolean
  lat: number
  lng: number
  name: Record<MapboxLanguage, string>
  address: Record<MapboxLanguage, string>
}

export const POPULAR_LOCATIONS: PopularLocation[] = [
  // 亚洲
  {
    id: 'tiananmen-square',
    region: 'asia',
    featured: true,
    lat: 39.9054,
    lng: 116.3976,
    name: { zh: '天安门广场', en: 'Tiananmen Square' },
    address: { zh: '天安门广场, 北京市, 中国', en: 'Tiananmen Square, Beijing, China' },
  },
  {
    id: 'the-bund',
    region: 'asia',
    featured: false,
    lat: 31.24,
    lng: 121.49,
    name: { zh: '上海外滩', en: 'The Bund' },
    address: { zh: '上海外滩, 上海市, 中国', en: 'The Bund, Shanghai, China' },
  },
  {
    id: 'tokyo-tower',
    region: 'asia',
    featured: true,
    lat: 35.6586,
    lng: 139.7454,
    name: { zh: '东京塔', en: 'Tokyo Tower' },
    address: { zh: '东京塔, 东京, 日本', en: 'Tokyo Tower, Tokyo, Japan' },
  },
  {
    id: 'badaling-great-wall',
    region: 'asia',
    featured: false,
    lat: 40.3564,
    lng: 116.0075,
    name: { zh: '八达岭长城', en: 'Badaling Great Wall' },
    address: { zh: '八达岭长城, 北京市, 中国', en: 'Badaling Great Wall, Beijing, China' },
  },
  {
    id: 'taj-mahal',
    region: 'asia',
    featured: false,
    lat: 27.1751,
    lng: 78.0421,
    name: { zh: '泰姬陵', en: 'Taj Mahal' },
    address: { zh: '泰姬陵, 阿格拉, 印度', en: 'Taj Mahal, Agra, India' },
  },
  {
    id: 'burj-khalifa',
    region: 'asia',
    featured: false,
    lat: 25.1972,
    lng: 55.2744,
    name: { zh: '哈利法塔', en: 'Burj Khalifa' },
    address: { zh: '哈利法塔, 迪拜, 阿拉伯联合酋长国', en: 'Burj Khalifa, Dubai, United Arab Emirates' },
  },
  {
    id: 'marina-bay-sands',
    region: 'asia',
    featured: false,
    lat: 1.2834,
    lng: 103.8607,
    name: { zh: '滨海湾金沙', en: 'Marina Bay Sands' },
    address: { zh: '滨海湾金沙, 新加坡', en: 'Marina Bay Sands, Singapore' },
  },

  // 欧洲
  {
    id: 'eiffel-tower',
    region: 'europe',
    featured: true,
    lat: 48.8584,
    lng: 2.2945,
    name: { zh: '埃菲尔铁塔', en: 'Eiffel Tower' },
    address: { zh: '埃菲尔铁塔, 巴黎, 法国', en: 'Eiffel Tower, Paris, France' },
  },
  {
    id: 'big-ben',
    region: 'europe',
    featured: true,
    lat: 51.5007,
    lng: -0.1246,
    name: { zh: '大本钟', en: 'Big Ben' },
    address: { zh: '大本钟, 伦敦, 英国', en: 'Big Ben, London, United Kingdom' },
  },
  {
    id: 'colosseum',
    region: 'europe',
    featured: false,
    lat: 41.8902,
    lng: 12.4922,
    name: { zh: '罗马斗兽场', en: 'Colosseum' },
    address: { zh: '罗马斗兽场, 罗马, 意大利', en: 'Colosseum, Rome, Italy' },
  },
  {
    id: 'sagrada-familia',
    region: 'europe',
    featured: false,
    lat: 41.4036,
    lng: 2.1744,
    name: { zh: '圣家堂', en: 'Sagrada Família' },
    address: { zh: '圣家堂, 巴塞罗那, 西班牙', en: 'Sagrada Família, Barcelona, Spain' },
  },
  {
    id: 'neuschwanstein-castle',
    region: 'europe',
    featured: false,
    lat: 47.5576,
    lng: 10.7498,
    name: { zh: '新天鹅堡', en: 'Neuschwanstein Castle' },
    address: { zh: '新天鹅堡, 巴伐利亚, 德国', en: 'Neuschwanstein Castle, Bavaria, Germany' },
  },

  // 北美洲
  {
    id: 'statue-of-liberty',
    region: 'north-america',
    featured: true,
    lat: 40.6892,
    lng: -74.0445,
    name: { zh: '自由女神像', en: 'Statue of Liberty' },
    address: { zh: '自由女神像, 纽约, 美国', en: 'Statue of Liberty, New York, United States' },
  },
  {
    id: 'golden-gate-bridge',
    region: 'north-america',
    featured: false,
    lat: 37.8199,
    lng: -122.4783,
    name: { zh: '金门大桥', en: 'Golden Gate Bridge' },
    address: { zh: '金门大桥, 旧金山, 美国', en: 'Golden Gate Bridge, San Francisco, United States' },
  },
  {
    id: 'cn-tower',
    region: 'north-america',
    featured: false,
    lat: 43.6426,
    lng: -79.3871,
    name: { zh: '加拿大国家电视塔', en: 'CN Tower' },
    address: { zh: '加拿大国家电视塔, 多伦多, 加拿大', en: 'CN Tower, Toronto, Canada' },
  },
  {
    id: 'chichen-itza',
    region: 'north-america',
    featured: false,
    lat: 20.6843,
    lng: -88.5678,
    name: { zh: '奇琴伊察', en: 'Chichén Itzá' },
    address: { zh: '奇琴伊察, 尤卡坦州, 墨西哥', en: 'Chichén Itzá, Yucatán, Mexico' },
  },

  // 南美洲
  {
    id: 'christ-the-redeemer',
    region: 'south-america',
    featured: true,
    lat: -22.9519,
    lng: -43.2105,
    name: { zh: '里约基督像', en: 'Christ the Redeemer' },
    address: { zh: '里约基督像, 里约热内卢, 巴西', en: 'Christ the Redeemer, Rio de Janeiro, Brazil' },
  },
  {
    id: 'machu-picchu',
    region: 'south-america',
    featured: false,
    lat: -13.1631,
    lng: -72.545,
    name: { zh: '马丘比丘', en: 'Machu Picchu' },
    address: { zh: '马丘比丘, 库斯科大区, 秘鲁', en: 'Machu Picchu, Cusco Region, Peru' },
  },

  // 大洋洲
  {
    id: 'sydney-opera-house',
    region: 'oceania',
    featured: true,
    lat: -33.8568,
    lng: 151.2153,
    name: { zh: '悉尼歌剧院', en: 'Sydney Opera House' },
    address: { zh: '悉尼歌剧院, 悉尼, 澳大利亚', en: 'Sydney Opera House, Sydney, Australia' },
  },
  {
    id: 'sky-tower-auckland',
    region: 'oceania',
    featured: false,
    lat: -36.8485,
    lng: 174.7623,
    name: { zh: '奥克兰天空塔', en: 'Sky Tower' },
    address: { zh: '奥克兰天空塔, 奥克兰, 新西兰', en: 'Sky Tower, Auckland, New Zealand' },
  },
  {
    id: 'uluru',
    region: 'oceania',
    featured: false,
    lat: -25.3444,
    lng: 131.0369,
    name: { zh: '乌鲁鲁', en: 'Uluru' },
    address: { zh: '乌鲁鲁, 北领地, 澳大利亚', en: 'Uluru, Northern Territory, Australia' },
  },

  // 非洲
  {
    id: 'giza-pyramids',
    region: 'africa',
    featured: true,
    lat: 29.9792,
    lng: 31.1342,
    name: { zh: '吉萨金字塔', en: 'Great Pyramid of Giza' },
    address: { zh: '吉萨金字塔, 吉萨, 埃及', en: 'Great Pyramid of Giza, Giza, Egypt' },
  },
  {
    id: 'table-mountain',
    region: 'africa',
    featured: false,
    lat: -33.9628,
    lng: 18.4098,
    name: { zh: '桌山', en: 'Table Mountain' },
    address: { zh: '桌山, 开普敦, 南非', en: 'Table Mountain, Cape Town, South Africa' },
  },
  {
    id: 'victoria-falls',
    region: 'africa',
    featured: false,
    lat: -17.9243,
    lng: 25.8572,
    name: { zh: '维多利亚瀑布', en: 'Victoria Falls' },
    address: { zh: '维多利亚瀑布, 赞比亚 / 津巴布韦', en: 'Victoria Falls, Zambia / Zimbabwe' },
  },
]

export const POPULAR_REGIONS: PopularRegion[] = [
  'asia',
  'europe',
  'north-america',
  'south-america',
  'oceania',
  'africa',
]

/** 本地匹配最多展示的条数 */
export const POPULAR_SEARCH_LIMIT = 5

/** 卡片首屏展示的精选标签 */
export const FEATURED_POPULAR_LOCATIONS: PopularLocation[] = POPULAR_LOCATIONS.filter(
  (item) => item.featured
)

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * 按中英文关键字即时本地匹配（同时检索 name 与 address）
 */
export function searchPopularLocations(query: string): PopularLocation[] {
  const normalizedQuery = normalizeText(query || '')
  if (!normalizedQuery) {
    return []
  }
  return POPULAR_LOCATIONS.filter((item) =>
    [item.name.zh, item.name.en, item.address.zh, item.address.en].some((text) =>
      normalizeText(text).includes(normalizedQuery)
    )
  ).slice(0, POPULAR_SEARCH_LIMIT)
}

/**
 * 转换为创作页通用的 Location 结构
 */
export function popularLocationToLocation(
  item: PopularLocation,
  locale: MapboxLanguage
): Location {
  return {
    lat: item.lat,
    lng: item.lng,
    name: item.name[locale],
    address: item.address[locale],
  }
}

/**
 * 规范化主名称 + 规范化地址，用于与在线搜索结果跨来源去重
 */
export function popularLocationIdentity(item: PopularLocation, locale: MapboxLanguage): string {
  return `${normalizeText(item.name[locale])}|${normalizeText(item.address[locale])}`
}
