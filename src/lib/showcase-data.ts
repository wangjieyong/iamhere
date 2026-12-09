/**
 * 官网首页展示目的地唯一数据源
 *
 * 约定：
 * - 纯数据 + 纯函数：不读取 Token、浏览器对象，也不发网络请求。
 * - 坐标、样片路径与分类均固定于此，首页与创作页共用同一解析结果。
 * - 返回的创作页地点直接复用 `src/lib/mapbox.ts` 的 `Location` 结构。
 * - 展示专用字段（heroName / lighting / mapPosition 等）只服务于首页视觉，
 *   不参与创作页预填；真实经纬度、name、address 仍是创作闭环的唯一来源。
 */
import type { Location, MapboxLanguage } from './mapbox'
import { POPULAR_LOCATIONS, popularLocationToLocation } from './popular-locations'

export type ShowcaseId =
  | 'paris'
  | 'tokyo'
  | 'santorini'
  | 'swiss'
  | 'venice'
  | 'kyoto'
  | 'iceland'

export type ShowcaseCategory = 'city' | 'night' | 'nature' | 'couple'

export type LocalizedText = Record<MapboxLanguage, string>

export interface ShowcaseAmbientLight {
  primary: string
  secondary: string
}

export interface ShowcaseSocial {
  username: string
  body: LocalizedText
  /** 评论下方的来源说明（旧字段保留） */
  context: LocalizedText
  /** 好友通知渠道（如「来自好友分享」） */
  channel: LocalizedText
  time: LocalizedText
  likes: number
  /** 完整静态 CSS 渐变，作为首字头像背景 */
  avatarGradient: string
}

/** 地图 Pin 的纯视觉百分比位置，不参与创作预填 */
export interface ShowcaseMapPosition {
  x: number
  y: number
}

export interface ShowcaseDestination {
  id: ShowcaseId
  name: LocalizedText
  subtitle: LocalizedText
  address: LocalizedText
  description: LocalizedText
  tag: LocalizedText
  /** 完整 EXIF（如 `35mm · f/1.8 · ISO 200 · 1/500s`） */
  exif: string
  /** HUD 与画廊卡片使用的相机短参数（如 `35mm f/1.8`） */
  camera: string
  lat: number
  lng: number
  ambientLight: ShowcaseAmbientLight
  image: `/images/showcase/${string}`
  /** 仅当确有同一人物的真实原图时才配置，用于原图/成片对比 */
  beforeImage?: `/images/showcase/${string}`
  categories: ShowcaseCategory[]
  social: ShowcaseSocial
  /** Hero 缩略卡与四城矩阵使用的短名（如 `巴黎·塞纳河`） */
  heroName: LocalizedText
  /** 光影副标（如 `日落金光`），同时用于画廊 EXIF 与矩阵药丸 */
  lighting: LocalizedText
  /** 画廊左上角场景标签 */
  sceneLabel: LocalizedText
  /** 画廊卡片地点展示名，独立于创作页预填使用的 address */
  galleryLocation: LocalizedText
  /** 地图右侧预览卡标题 */
  mapTitle: LocalizedText
  /** 地图内嵌搜索胶囊显示的当前地标检索词 */
  searchTerm: LocalizedText
  /** 地图 Pin 的视觉位置（百分比） */
  mapPosition: ShowcaseMapPosition
}

const FEMALE_BEFORE = '/images/showcase/before-female-bedroom.jpg' as const
const MALE_BEFORE = '/images/showcase/before-male-livingroom.jpg' as const

export const SHOWCASE_DESTINATIONS: ShowcaseDestination[] = [
  {
    id: 'paris',
    name: { zh: '巴黎', en: 'Paris' },
    subtitle: { zh: '塞纳河畔的日落', en: 'Sunset on the Seine' },
    address: { zh: '塞纳河畔, 巴黎, 法国', en: 'Seine River Bank, Paris, France' },
    description: {
      zh: '傍晚的塞纳河把天空染成琥珀色，你只需要站在桥边，剩下的交给光线。',
      en: 'Dusk on the Seine turns the sky amber. Just stand by the bridge and let the light do the rest.',
    },
    tag: { zh: '城市漫步 · 日落', en: 'City Walk · Sunset' },
    exif: '35mm · f/1.8 · ISO 200 · 1/500s',
    camera: '35mm f/1.8',
    lat: 48.8606,
    lng: 2.3376,
    ambientLight: { primary: '#ff9a4d', secondary: '#7a3b1e' },
    image: '/images/showcase/after-female-paris.jpg',
    beforeImage: FEMALE_BEFORE,
    categories: ['city', 'couple'],
    social: {
      username: '@lina.travels',
      body: {
        zh: '这不是我？这就是我。塞纳河的日落比我本人上镜多了。',
        en: 'Wait, that is me? The Seine sunset is doing a lot of heavy lifting here.',
      },
      context: { zh: '来自卧室自拍 · 巴黎', en: 'From a bedroom selfie · Paris' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '刚刚', en: 'Just now' },
      likes: 148,
      avatarGradient: 'linear-gradient(135deg, #f5a524 0%, #ff7e47 100%)',
    },
    heroName: { zh: '巴黎·塞纳河', en: 'Paris, Seine' },
    lighting: { zh: '日落金光', en: 'Golden Hour' },
    sceneLabel: { zh: '独行旅拍', en: 'Solo Travel Portrait' },
    galleryLocation: { zh: '法国 · 巴黎塞纳河畔', en: 'France · Seine Riverside, Paris' },
    mapTitle: { zh: '巴黎 · 塞纳河畔咖啡馆', en: 'Paris · Seine Riverside Café' },
    searchTerm: { zh: 'Eiffel Tower, Paris, France', en: 'Eiffel Tower, Paris, France' },
    mapPosition: { x: 34, y: 41 },
  },
  {
    id: 'tokyo',
    name: { zh: '东京', en: 'Tokyo' },
    subtitle: { zh: '涩谷雨夜蓝调', en: 'Shibuya Rain, Blue Hour' },
    address: { zh: '涩谷十字路口, 东京, 日本', en: 'Shibuya Crossing, Tokyo, Japan' },
    description: {
      zh: '雨后的涩谷，霓虹在湿漉漉的路面上铺开，冷蓝色调里只剩你一个人。',
      en: 'Neon spills across wet asphalt after the rain in Shibuya. Cool blue tones, and you are the only one in frame.',
    },
    tag: { zh: '夜色蓝调 · 雨夜', en: 'Blue Hour · Rainy Night' },
    exif: '50mm · f/1.4 · ISO 1600 · 1/60s',
    camera: '50mm f/1.4',
    lat: 35.6595,
    lng: 139.7005,
    ambientLight: { primary: '#38bdf8', secondary: '#1d3a8a' },
    image: '/images/showcase/after-female-tokyo.jpg',
    beforeImage: FEMALE_BEFORE,
    categories: ['city', 'night'],
    social: {
      username: '@mei.onfilm',
      body: {
        zh: '原图是我在家随手拍的，成片像电影截图。雨夜氛围太绝了。',
        en: 'The original was a random shot at home. This looks like a film still. The rainy night mood is unreal.',
      },
      context: { zh: '来自卧室自拍 · 东京', en: 'From a bedroom selfie · Tokyo' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '3 分钟前', en: '3 min ago' },
      likes: 219,
      avatarGradient: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)',
    },
    heroName: { zh: '东京·涩谷', en: 'Tokyo, Shibuya' },
    lighting: { zh: '雨后蓝调', en: 'Blue Hour' },
    sceneLabel: { zh: '雨夜街拍', en: 'Rainy Night Street Shot' },
    galleryLocation: { zh: '日本 · 东京涩谷十字路口', en: 'Japan · Shibuya Crossing, Tokyo' },
    mapTitle: { zh: '东京 · 涩谷雨夜霓虹', en: 'Tokyo · Shibuya Neon in the Rain' },
    searchTerm: { zh: 'Shibuya Crossing, Tokyo, Japan', en: 'Shibuya Crossing, Tokyo, Japan' },
    mapPosition: { x: 85, y: 44 },
  },
  {
    id: 'santorini',
    name: { zh: '圣托里尼', en: 'Santorini' },
    subtitle: { zh: '爱琴海午后', en: 'Aegean Afternoon' },
    address: { zh: '伊亚小镇, 圣托里尼, 希腊', en: 'Oia, Santorini, Greece' },
    description: {
      zh: '午后一点，白墙把阳光反弹到脸上，海风把头发吹乱得恰到好处。',
      en: 'One in the afternoon. White walls bounce sunlight onto your face and the sea breeze messes up your hair just right.',
    },
    tag: { zh: '海岛与雪山 · 午后', en: 'Island · Afternoon' },
    exif: '85mm · f/2.0 · ISO 100 · 1/1000s',
    camera: '85mm f/2.0',
    lat: 36.4618,
    lng: 25.3753,
    ambientLight: { primary: '#f5d9a8', secondary: '#2f6f9f' },
    image: '/images/showcase/after-female-santorini.jpg',
    beforeImage: FEMALE_BEFORE,
    categories: ['nature', 'couple'],
    social: {
      username: '@sunny.in.transit',
      body: {
        zh: '皮肤质感保留得很自然，没有那种 AI 塑料脸。光是真的落在脸上的。',
        en: 'Skin texture stays natural, none of that plastic AI face. The light actually lands on the face.',
      },
      context: { zh: '来自卧室自拍 · 圣托里尼', en: 'From a bedroom selfie · Santorini' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '12 分钟前', en: '12 min ago' },
      likes: 186,
      avatarGradient: 'linear-gradient(135deg, #f472b6 0%, #fb923c 100%)',
    },
    heroName: { zh: '圣托里尼', en: 'Santorini, Oia' },
    lighting: { zh: '爱琴海午后', en: 'Aegean Sun' },
    sceneLabel: { zh: '海岛度假', en: 'Island Getaway' },
    galleryLocation: { zh: '希腊 · 圣托里尼伊亚小镇', en: 'Greece · Oia, Santorini' },
    mapTitle: { zh: '圣托里尼 · 伊亚白墙午后', en: 'Santorini · Oia White-Wall Afternoon' },
    searchTerm: { zh: 'Oia, Santorini, Greece', en: 'Oia, Santorini, Greece' },
    mapPosition: { x: 56, y: 75 },
  },
  {
    id: 'swiss',
    name: { zh: '瑞士', en: 'Switzerland' },
    subtitle: { zh: '格林德瓦雪山', en: 'Grindelwald Alps' },
    address: { zh: '格林德瓦, 伯尔尼州, 瑞士', en: 'Grindelwald, Bern, Switzerland' },
    description: {
      zh: '雪线以下的草坡、雪线以上的艾格峰，清冷的日光让轮廓更干净。',
      en: 'Green slopes below the snow line, the Eiger above it. Crisp daylight keeps every edge clean.',
    },
    tag: { zh: '海岛与雪山 · 晴日', en: 'Alps · Clear Day' },
    exif: '70mm · f/2.8 · ISO 125 · 1/800s',
    camera: '70mm f/2.8',
    lat: 46.6243,
    lng: 8.0414,
    ambientLight: { primary: '#dbeafe', secondary: '#3b5f8a' },
    image: '/images/showcase/after-female-swiss.jpg',
    beforeImage: FEMALE_BEFORE,
    categories: ['nature'],
    social: {
      username: '@nomad.kai',
      body: {
        zh: '同一张自拍，四个地方，四种光线。最难的是雪山这种硬光，也撑住了。',
        en: 'One selfie, four places, four kinds of light. Hard alpine sunlight was the toughest test and it held up.',
      },
      context: { zh: '来自卧室自拍 · 瑞士', en: 'From a bedroom selfie · Switzerland' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '26 分钟前', en: '26 min ago' },
      likes: 172,
      avatarGradient: 'linear-gradient(135deg, #4ade80 0%, #38bdf8 100%)',
    },
    heroName: { zh: '瑞士·雪山', en: 'Swiss Alps' },
    lighting: { zh: '冬日初雪', en: 'Alpenglow' },
    sceneLabel: { zh: '雪山木屋', en: 'Alpine Cabin' },
    galleryLocation: { zh: '瑞士 · 格林德瓦艾格峰', en: 'Switzerland · Grindelwald, Eiger' },
    mapTitle: { zh: '瑞士 · 格林德瓦雪山草坡', en: 'Swiss Alps · Grindelwald Slopes' },
    searchTerm: { zh: 'Grindelwald, Switzerland', en: 'Grindelwald, Switzerland' },
    mapPosition: { x: 49, y: 44 },
  },
  {
    id: 'venice',
    name: { zh: '威尼斯', en: 'Venice' },
    subtitle: { zh: '大运河日落', en: 'Grand Canal at Dusk' },
    address: { zh: '里亚托桥, 威尼斯, 意大利', en: 'Rialto Bridge, Venice, Italy' },
    description: {
      zh: '贡多拉驶过大运河，落日把水面和墙面一起镀成金色。',
      en: 'A gondola glides down the Grand Canal while the setting sun gilds the water and the facades together.',
    },
    tag: { zh: '城市漫步 · 日落', en: 'City Walk · Sunset' },
    exif: '40mm · f/2.0 · ISO 320 · 1/320s',
    camera: '40mm f/2.0',
    lat: 45.4408,
    lng: 12.3155,
    ambientLight: { primary: '#ffb26b', secondary: '#6b2d4f' },
    image: '/images/showcase/after-male-venice.jpg',
    beforeImage: MALE_BEFORE,
    categories: ['city', 'night'],
    social: {
      username: '@daniel.shoots',
      body: {
        zh: '客厅沙发上的随手一拍，变成大运河的日落。放大看衣服褶皱都对得上。',
        en: 'A quick shot on my living room sofa turned into a Grand Canal sunset. Zoom in and the fabric folds still match.',
      },
      context: { zh: '来自客厅自拍 · 威尼斯', en: 'From a living room selfie · Venice' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '1 小时前', en: '1h ago' },
      likes: 163,
      avatarGradient: 'linear-gradient(135deg, #a78bfa 0%, #f472b6 100%)',
    },
    heroName: { zh: '威尼斯·大运河', en: 'Venice, Grand Canal' },
    lighting: { zh: '运河日落', en: 'Canal Dusk' },
    sceneLabel: { zh: '男士旅拍', en: "Men's Travel Portrait" },
    galleryLocation: { zh: '意大利 · 威尼斯大运河', en: 'Italy · Grand Canal, Venice' },
    mapTitle: { zh: '威尼斯 · 大运河黄昏', en: 'Venice · Grand Canal at Dusk' },
    searchTerm: { zh: 'Rialto Bridge, Venice, Italy', en: 'Rialto Bridge, Venice, Italy' },
    mapPosition: { x: 44, y: 60 },
  },
  {
    id: 'kyoto',
    name: { zh: '京都', en: 'Kyoto' },
    subtitle: { zh: '祇园花见小路', en: 'Gion Hanamikoji' },
    address: { zh: '花见小路, 祇园, 京都, 日本', en: 'Hanamikoji Street, Gion, Kyoto, Japan' },
    description: {
      zh: '傍晚的花见小路，木格窗、石板路和一盏盏亮起的灯笼，两个人刚好走成一帧。',
      en: 'Evening on Hanamikoji: wooden lattice windows, stone paving and lanterns lighting up one by one. Two people, one frame.',
    },
    tag: { zh: '情侣与极光 · 黄昏', en: 'Couple · Dusk' },
    exif: '85mm · f/1.8 · ISO 400 · 1/160s',
    camera: '85mm f/1.8',
    lat: 35.0037,
    lng: 135.7783,
    ambientLight: { primary: '#f7c59f', secondary: '#5a2a3a' },
    image: '/images/showcase/gallery-kyoto-couple.jpg',
    categories: ['city', 'night', 'couple'],
    social: {
      username: '@two.tickets',
      body: {
        zh: '把合照放进去，灯笼亮起来那一刻，像提前预演了一次蜜月。',
        en: 'We dropped in a couple photo. The moment the lanterns come on feels like a honeymoon rehearsal.',
      },
      context: { zh: '情侣合影 · 京都', en: 'Couple photo · Kyoto' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '2 小时前', en: '2h ago' },
      likes: 205,
      avatarGradient: 'linear-gradient(135deg, #fb7185 0%, #f5a524 100%)',
    },
    heroName: { zh: '京都·祇园', en: 'Kyoto, Gion' },
    lighting: { zh: '灯笼暮色', en: 'Lantern Dusk' },
    sceneLabel: { zh: '情侣合照', en: 'Couple Photo' },
    galleryLocation: { zh: '日本 · 京都祇园花见小路', en: 'Japan · Gion Hanamikoji, Kyoto' },
    mapTitle: { zh: '京都 · 祇园灯笼石板巷', en: 'Kyoto · Gion Lantern Lane' },
    searchTerm: { zh: 'Gion Hanamikoji, Kyoto, Japan', en: 'Gion Hanamikoji, Kyoto, Japan' },
    mapPosition: { x: 73, y: 62 },
  },
  {
    id: 'iceland',
    name: { zh: '冰岛', en: 'Iceland' },
    subtitle: { zh: '维克极光海岸', en: 'Aurora over Vík' },
    address: { zh: '维克镇, 冰岛', en: 'Vík, Iceland' },
    description: {
      zh: '黑沙滩、海浪和绿色极光同时出现在头顶，这是在客厅里想象不出来的画面。',
      en: 'Black sand, surf and green aurora overhead at the same time. Not something you can picture from a living room.',
    },
    tag: { zh: '情侣与极光 · 夜色', en: 'Aurora · Night' },
    exif: '20mm · f/2.2 · ISO 3200 · 8s',
    camera: '20mm f/2.2',
    lat: 63.4186,
    lng: -19.006,
    ambientLight: { primary: '#5eead4', secondary: '#14324a' },
    image: '/images/showcase/gallery-iceland-aurora.jpg',
    categories: ['nature', 'night', 'couple'],
    social: {
      username: '@northbound',
      body: {
        zh: '极光不是贴图，它照亮了肩膀和发梢。夜空的光是会往下落的。',
        en: 'The aurora is not a sticker. It lights up shoulders and hair tips. Night-sky light actually falls downward.',
      },
      context: { zh: '实景样片 · 冰岛', en: 'Showcase photo · Iceland' },
      channel: { zh: '来自好友分享', en: 'Shared by a friend' },
      time: { zh: '昨天', en: 'Yesterday' },
      likes: 191,
      avatarGradient: 'linear-gradient(135deg, #2dd4bf 0%, #84cc16 100%)',
    },
    heroName: { zh: '冰岛·维克', en: 'Iceland, Vík' },
    lighting: { zh: '极光夜景', en: 'Aurora Night' },
    sceneLabel: { zh: '极光实景', en: 'Aurora Scene' },
    galleryLocation: { zh: '冰岛 · 维克黑沙滩', en: 'Iceland · Vík Black Sand Beach' },
    mapTitle: { zh: '冰岛 · 维克极光海岸', en: 'Iceland · Vík Aurora Coast' },
    searchTerm: { zh: 'Vík, Iceland', en: 'Vík, Iceland' },
    mapPosition: { x: 24, y: 25 },
  },
]

/** Hero 第 1 屏可点选的四张目的地缩略卡 */
export const HERO_SHOWCASE_IDS: ShowcaseId[] = ['paris', 'tokyo', 'santorini', 'swiss']

/** 第 2 屏「同一张卧室自拍 → 四城」矩阵 */
export const COMPARE_MATRIX_IDS: ShowcaseId[] = ['paris', 'tokyo', 'santorini', 'swiss']

/** 第 2 屏拖拽滑杆默认展示的成片 */
export const COMPARE_DEFAULT_ID: ShowcaseId = 'venice'

/** 第 3 屏画廊的显式排列顺序（4 列 Bento：4 + 2 + 1 + 1） */
export const GALLERY_SHOWCASE_IDS: ShowcaseId[] = [
  'paris',
  'tokyo',
  'venice',
  'santorini',
  'kyoto',
  'iceland',
  'swiss',
]

export type ShowcaseGalleryFilter = 'all' | ShowcaseCategory

export const SHOWCASE_GALLERY_FILTERS: ShowcaseGalleryFilter[] = [
  'all',
  'city',
  'night',
  'nature',
  'couple',
]

export function getShowcaseDestination(
  id: string | null | undefined
): ShowcaseDestination | null {
  if (!id) return null
  const normalized = id.trim()
  const found = SHOWCASE_DESTINATIONS.find((item) => item.id === normalized)
  return found ?? null
}

/** 按画廊 Bento 顺序返回筛选结果；筛选集合语义与之前完全一致 */
export function filterShowcaseDestinations(
  filter: ShowcaseGalleryFilter
): ShowcaseDestination[] {
  const ordered = GALLERY_SHOWCASE_IDS.map((id) => getShowcaseDestination(id)).filter(
    (item): item is ShowcaseDestination => item !== null
  )
  if (filter === 'all') return ordered
  return ordered.filter((item) => item.categories.includes(filter))
}

/**
 * 将首页目的地 ID 转换为创作页通用的 Location。
 * 优先匹配 showcase ID，其次兼容热门地点库中的 id；空值或未知 ID 返回 null。
 */
export function resolveShowcaseDestination(
  destId: string | null | undefined,
  locale: MapboxLanguage
): Location | null {
  const showcase = getShowcaseDestination(destId)
  if (showcase) {
    return {
      lat: showcase.lat,
      lng: showcase.lng,
      name: showcase.name[locale],
      address: showcase.address[locale],
    }
  }

  if (!destId || !destId.trim()) return null
  const popular = POPULAR_LOCATIONS.find((item) => item.id === destId.trim())
  if (popular) {
    return popularLocationToLocation(popular, locale)
  }
  return null
}

/** 生成带目的地参数的创作页链接 */
export function buildCreateHref(destId: ShowcaseId | string): string {
  return `/create?dest=${encodeURIComponent(destId)}`
}

function assertValidCoordinate(lat: number, lng: number): void {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new RangeError('Invalid coordinates for equirectangular projection')
  }
}

/**
 * 等距圆柱投影：把经纬度换算为 0–100 的百分比位置。
 * x 按经度、y 按纬度（北为 0），与 `viewBox="0 0 360 180"` 的 2:1 地图一致。
 * 首页地图的视觉位置已改由 `mapPosition` 固定，本函数保留为公共数据工具。
 */
export function projectGeoToPercent(lat: number, lng: number): { x: number; y: number } {
  assertValidCoordinate(lat, lng)
  return {
    x: ((lng + 180) / 360) * 100,
    y: ((90 - lat) / 180) * 100,
  }
}
