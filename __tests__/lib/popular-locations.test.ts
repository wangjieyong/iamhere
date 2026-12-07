import {
  POPULAR_LOCATIONS,
  POPULAR_REGIONS,
  FEATURED_POPULAR_LOCATIONS,
  searchPopularLocations,
  popularLocationToLocation,
  popularLocationIdentity,
} from '@/lib/popular-locations'
import { isValidLocation } from '@/lib/mapbox'
import { validators } from '@/lib/error-handler'

describe('popular locations library', () => {
  it('contains 20–30 unique entries with bilingual names, addresses and valid coordinates', () => {
    expect(POPULAR_LOCATIONS.length).toBeGreaterThanOrEqual(20)
    expect(POPULAR_LOCATIONS.length).toBeLessThanOrEqual(30)

    const ids = new Set<string>()
    for (const item of POPULAR_LOCATIONS) {
      expect(ids.has(item.id)).toBe(false)
      ids.add(item.id)
      expect(item.name.zh.trim().length).toBeGreaterThan(0)
      expect(item.name.en.trim().length).toBeGreaterThan(0)
      expect(item.address.zh.trim().length).toBeGreaterThan(0)
      expect(item.address.en.trim().length).toBeGreaterThan(0)
      // 地址需包含地标名 + 城市与国家上下文
      expect(item.address.zh).toContain(item.name.zh)
      expect(item.address.en).toContain(item.name.en)
      expect(Math.abs(item.lat)).toBeLessThanOrEqual(90)
      expect(Math.abs(item.lng)).toBeLessThanOrEqual(180)
    }
  })

  it('uses verified landmark coordinates (not city centres) for the featured quick-pick tags', () => {
    // 经核对的地标精确坐标（lat, lng），防止热门库退化为城市中心近似值
    const expected: Record<string, [number, number]> = {
      'tiananmen-square': [39.9054, 116.3976],
      'tokyo-tower': [35.6586, 139.7454],
      'eiffel-tower': [48.8584, 2.2945],
      'big-ben': [51.5007, -0.1246],
      'statue-of-liberty': [40.6892, -74.0445],
      'christ-the-redeemer': [-22.9519, -43.2105],
      'sydney-opera-house': [-33.8568, 151.2153],
      'giza-pyramids': [29.9792, 31.1342],
    }
    expect(FEATURED_POPULAR_LOCATIONS.map((item) => item.id).sort()).toEqual(Object.keys(expected).sort())
    for (const item of FEATURED_POPULAR_LOCATIONS) {
      expect([item.lat, item.lng]).toEqual(expected[item.id])
    }
    // 天安门广场：距北京市中心 (39.9042, 116.4074) 约 1km，必须使用地标自身坐标
    const tiananmen = POPULAR_LOCATIONS.find((item) => item.id === 'tiananmen-square')!
    expect(tiananmen.lng).not.toBe(116.4074)
  })

  it('covers all six regions and exposes featured tags', () => {
    for (const region of POPULAR_REGIONS) {
      expect(POPULAR_LOCATIONS.some((item) => item.region === region)).toBe(true)
    }
    expect(FEATURED_POPULAR_LOCATIONS.length).toBeGreaterThan(0)
    expect(FEATURED_POPULAR_LOCATIONS.length).toBeLessThanOrEqual(10)
    for (const item of FEATURED_POPULAR_LOCATIONS) {
      expect(item.featured).toBe(true)
    }
  })

  it('matches Chinese and English keywords instantly (name or address), case/whitespace insensitive', () => {
    expect(searchPopularLocations('天安门').map((item) => item.id)).toEqual(['tiananmen-square'])
    expect(searchPopularLocations('  EIFFEL   tower ').map((item) => item.id)).toEqual(['eiffel-tower'])
    expect(searchPopularLocations('东京').map((item) => item.id)).toEqual(['tokyo-tower'])
    expect(searchPopularLocations('Sydney').map((item) => item.id)).toEqual(['sydney-opera-house'])
    expect(searchPopularLocations('东京塔, 东京')).toHaveLength(1)
    expect(searchPopularLocations('北京')).toHaveLength(2)
    expect(searchPopularLocations('')).toEqual([])
    expect(searchPopularLocations('   ')).toEqual([])
    expect(searchPopularLocations('Atlantis')).toEqual([])
  })

  it('converts to the Location contract for the current locale and passes validateLocation', () => {
    const item = POPULAR_LOCATIONS.find((entry) => entry.id === 'eiffel-tower')!
    const zh = popularLocationToLocation(item, 'zh')
    const en = popularLocationToLocation(item, 'en')
    expect(zh).toEqual({
      lat: 48.8584,
      lng: 2.2945,
      name: '埃菲尔铁塔',
      address: '埃菲尔铁塔, 巴黎, 法国',
    })
    expect(en.name).toBe('Eiffel Tower')
    for (const location of [zh, en]) {
      expect(isValidLocation(location)).toBe(true)
      expect(() => validators.validateLocation(location)).not.toThrow()
    }
  })

  it('derives a normalized identity for cross-source de-duplication', () => {
    const item = POPULAR_LOCATIONS.find((entry) => entry.id === 'big-ben')!
    expect(popularLocationIdentity(item, 'en')).toBe('big ben|big ben, london, united kingdom')
    expect(popularLocationIdentity(item, 'zh')).toBe('大本钟|大本钟, 伦敦, 英国')
  })
})
