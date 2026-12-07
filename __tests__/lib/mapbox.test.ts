import type * as MapboxModule from '@/lib/mapbox'
import type { Location, MapboxServiceError } from '@/lib/mapbox'

// 模块在导入时读取 NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN，因此每个用例在设置环境变量后重新加载模块
let api: typeof MapboxModule

// Mock fetch
const mockFetch = jest.fn()
global.fetch = mockFetch as unknown as typeof fetch

const SESSION = '11111111-2222-4333-8444-555555555555'

async function loadFreshModule(): Promise<typeof MapboxModule> {
  jest.resetModules()
  return (await import('@/lib/mapbox')) as typeof MapboxModule
}

function mockJsonResponse(body: unknown, ok = true, status = 200) {
  mockFetch.mockResolvedValueOnce({ ok, status, json: async () => body })
}

function suggestion(overrides: Record<string, unknown> = {}) {
  return {
    mapbox_id: 'mapbox-id-1',
    name: 'Tiananmen Square',
    place_formatted: 'Beijing, China',
    full_address: 'Beijing, Xicheng District, Beijing, China',
    feature_type: 'poi',
    ...overrides,
  }
}

function feature(overrides: Record<string, unknown> = {}) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [116.4074, 39.9042] },
    properties: {
      mapbox_id: 'mapbox-id-1',
      name: 'Tiananmen Square',
      place_formatted: 'Beijing, China',
      full_address: 'Beijing, Xicheng District, Beijing, China',
      feature_type: 'poi',
      coordinates: { longitude: 116.4074, latitude: 39.9042 },
      ...overrides,
    },
  }
}

function calledUrl(call = 0): URL {
  return new URL((mockFetch.mock.calls[call] as unknown[])[0] as string)
}

describe('Mapbox configuration', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = 'test-token'
    api = await loadFreshModule()
  })

  afterEach(() => {
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = ''
  })

  it.each([
    ['undefined', undefined],
    ['empty string', ''],
    ['whitespace only', '   '],
    ['placeholder', 'your-mapbox-access-token'],
  ])('reports Mapbox as not configured when the token is %s', async (_label, token) => {
    if (token === undefined) {
      delete process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN
    } else {
      process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = token
    }
    const fresh = await loadFreshModule()
    expect(fresh.isMapboxConfigured()).toBe(false)
  })

  it('reports Mapbox as configured with a real token (trimmed)', async () => {
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = '  pk.real-token  '
    const fresh = await loadFreshModule()
    expect(fresh.isMapboxConfigured()).toBe(true)
  })

  it('exposes global-view defaults and Search Box settings', () => {
    expect(api.MAPBOX_CONFIG.defaultCenter).toEqual({ lng: 0, lat: 0 })
    expect(api.MAPBOX_CONFIG.defaultZoom).toBe(1.5)
    expect(api.MAPBOX_CONFIG.style).toBe('mapbox://styles/mapbox/streets-v12')
    expect(api.MAPBOX_CONFIG.searchBox.baseUrl).toBe('https://api.mapbox.com/search/searchbox/v1')
    expect(api.MAPBOX_CONFIG.searchBox.suggestLimit).toBe(8)
    expect(api.MAPBOX_CONFIG.searchBox.reverseLimit).toBe(5)
    expect(api.MAPBOX_CONFIG.searchBox.types).not.toContain('postcode')
    expect(api.MAPBOX_CONFIG.searchBox.types).not.toContain('address')
  })
})

describe('Mapbox helpers', () => {
  beforeEach(async () => {
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = 'test-token'
    api = await loadFreshModule()
  })
  it('generates UUID v4 session tokens', () => {
    const first = api.createSessionToken()
    const second = api.createSessionToken()
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(second).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(first).not.toBe(second)
  })

  it('validates the Location contract, treating 0 as a legal coordinate', () => {
    expect(api.isValidLocation({ lat: 0, lng: 0, address: 'Gulf of Guinea' })).toBe(true)
    expect(api.isValidLocation({ lat: 39.9, lng: 116.4, address: 'Beijing', name: 'Tiananmen' })).toBe(true)
    expect(api.isValidLocation(null)).toBe(false)
    expect(api.isValidLocation([])).toBe(false)
    expect(api.isValidLocation({ lat: 91, lng: 0, address: 'x' })).toBe(false)
    expect(api.isValidLocation({ lat: 0, lng: 181, address: 'x' })).toBe(false)
    expect(api.isValidLocation({ lat: Number.NaN, lng: 0, address: 'x' })).toBe(false)
    expect(api.isValidLocation({ lat: 1, lng: 1, address: '   ' })).toBe(false)
    expect(api.isValidLocation({ lat: 1, lng: 1, address: 'x', name: 42 })).toBe(false)
    expect(api.isValidLocation({ lat: 1, lng: 1, address: 'x', name: '' })).toBe(false)
  })

  it('formats coordinates with six decimals in (lat, lng) order', () => {
    expect(api.formatCoordinates(39.9042111, 116.4074001)).toBe('39.904211, 116.407400')
    expect(api.formatCoordinates(0, -74.006)).toBe('0.000000, -74.006000')
  })

  it('detects pure postcode noise', () => {
    expect(api.isPostcodeText('100031')).toBe(true)
    expect(api.isPostcodeText('100031, Xicheng District, Beijing')).toBe(true)
    expect(api.isPostcodeText('SW1A 1AA, London')).toBe(false)
    expect(api.isPostcodeText('Tiananmen Square, Beijing')).toBe(false)
    expect(api.isPostcodeText('')).toBe(false)
  })

  it('recognizes AbortError instances', () => {
    const abortError = new Error('aborted')
    abortError.name = 'AbortError'
    expect(api.isAbortError(abortError)).toBe(true)
    expect(api.isAbortError(new Error('boom'))).toBe(false)
  })

  it('combines name and formatted address for AI prompts', () => {
    expect(api.formatLocationAddress('Eiffel Tower', 'Paris, France', '')).toBe('Eiffel Tower, Paris, France')
    expect(api.formatLocationAddress('Eiffel Tower', 'Eiffel Tower, Paris, France', '')).toBe(
      'Eiffel Tower, Paris, France'
    )
    expect(api.formatLocationAddress('Eiffel Tower', '', 'Paris 75007, France')).toBe(
      'Eiffel Tower, Paris 75007, France'
    )
    expect(api.formatLocationAddress('Eiffel Tower', '', '')).toBe('Eiffel Tower')
    expect(api.formatLocationAddress('', '', '')).toBe('')
  })
})

describe('suggestLocations (Search Box suggest)', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = 'test-token'
    api = await loadFreshModule()
  })

  it('calls the suggest endpoint with q, session_token, language, limit and types', async () => {
    mockJsonResponse({ suggestions: [suggestion()] })

    const result = await api.suggestLocations('北京', {
      language: 'zh',
      sessionToken: SESSION,
    })

    const url = calledUrl()
    expect(url.origin + url.pathname).toBe('https://api.mapbox.com/search/searchbox/v1/suggest')
    expect(url.searchParams.get('q')).toBe('北京')
    expect(url.searchParams.get('access_token')).toBe('test-token')
    expect(url.searchParams.get('session_token')).toBe(SESSION)
    expect(url.searchParams.get('language')).toBe('zh')
    expect(url.searchParams.get('limit')).toBe('8')
    expect(url.searchParams.get('types')).toBe('poi,place,locality,neighborhood,district,region,country')

    expect(result).toEqual([
      {
        mapboxId: 'mapbox-id-1',
        name: 'Tiananmen Square',
        address: 'Tiananmen Square, Beijing, China',
        featureType: 'poi',
      },
    ])
  })

  it('keeps Mapbox ordering, drops postcodes and unreadable items, and does not rename included names', async () => {
    mockJsonResponse({
      suggestions: [
        suggestion({ mapbox_id: 'a', name: 'Tiananmen Square', place_formatted: 'Tiananmen Square, Beijing, China' }),
        suggestion({ mapbox_id: 'b', name: '100031', feature_type: 'postcode' }),
        suggestion({ mapbox_id: 'c', name: '100031', place_formatted: 'Xicheng District, Beijing' }),
        { name: 'No id' },
        suggestion({ mapbox_id: 'd', name: 'Beijing', place_formatted: '', full_address: 'Beijing, China', feature_type: 'place' }),
      ],
    })

    const result = await api.suggestLocations('beijing', { language: 'en', sessionToken: SESSION })

    expect(result.map((item) => item.mapboxId)).toEqual(['a', 'd'])
    expect(result[0].address).toBe('Tiananmen Square, Beijing, China')
    expect(result[1].address).toBe('Beijing, China')
  })

  it('returns an empty list for a valid empty suggestions list', async () => {
    mockJsonResponse({ suggestions: [] })
    const result = await api.suggestLocations('Atlantis', { language: 'en', sessionToken: SESSION })
    expect(result).toEqual([])
  })

  it.each([
    ['an empty object', {}],
    ['a null suggestions list', { suggestions: null }],
    ['a non-array suggestions list', { suggestions: 'nope' }],
    ['a JSON array at the top level', []],
    ['null', null],
  ])('throws a parse error for a malformed 200 response (%s) instead of an empty list', async (_label, body) => {
    mockJsonResponse(body)
    await expect(
      api.suggestLocations('北京', { language: 'zh', sessionToken: SESSION })
    ).rejects.toMatchObject({ name: 'MapboxServiceError', code: 'parse' })
  })

  it('returns an empty list without a request for blank queries', async () => {
    const result = await api.suggestLocations('   ', { language: 'en', sessionToken: SESSION })
    expect(result).toEqual([])
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('fails with a configuration error (no network, no mock fallback) when the token is missing', async () => {
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = ''
    const fresh = await loadFreshModule()

    await expect(
      fresh.suggestLocations('北京', { language: 'zh', sessionToken: SESSION })
    ).rejects.toMatchObject({ name: 'MapboxServiceError', code: 'not_configured' })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('rejects with an invalid_input error when the session token is missing', async () => {
    await expect(
      api.suggestLocations('北京', { language: 'zh', sessionToken: '' })
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('surfaces HTTP errors instead of mock data and never leaks the token in the message', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 403 })

    let caught: unknown
    try {
      await api.suggestLocations('北京', { language: 'zh', sessionToken: SESSION })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(api.MapboxServiceError)
    expect((caught as MapboxServiceError).code).toBe('http')
    expect((caught as MapboxServiceError).status).toBe(403)
    expect((caught as MapboxServiceError).message).not.toContain('test-token')
    expect((caught as MapboxServiceError).message).not.toContain('access_token')
  })

  it('surfaces network errors instead of mock data', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(
      api.suggestLocations('北京', { language: 'zh', sessionToken: SESSION })
    ).rejects.toMatchObject({ code: 'network' })
  })

  it('forwards the AbortSignal to fetch and rethrows AbortError untouched', async () => {
    const controller = new AbortController()
    const abortError = new Error('aborted')
    abortError.name = 'AbortError'
    mockFetch.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw abortError } })

    await expect(
      api.suggestLocations('北京', { language: 'zh', sessionToken: SESSION, signal: controller.signal })
    ).rejects.toBe(abortError)

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/search/searchbox/v1/suggest'),
      expect.objectContaining({ signal: controller.signal })
    )
  })
})

describe('retrieveLocation (Search Box retrieve)', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = 'test-token'
    api = await loadFreshModule()
  })

  it('reuses the suggest session token and language and maps [lng, lat] to { lat, lng }', async () => {
    mockJsonResponse({ type: 'FeatureCollection', features: [feature()] })

    const location = await api.retrieveLocation('mapbox-id-1', { language: 'zh', sessionToken: SESSION })

    const url = calledUrl()
    expect(url.pathname).toBe('/search/searchbox/v1/retrieve/mapbox-id-1')
    expect(url.searchParams.get('session_token')).toBe(SESSION)
    expect(url.searchParams.get('language')).toBe('zh')
    expect(url.searchParams.get('access_token')).toBe('test-token')

    expect(location).toEqual({
      lat: 39.9042,
      lng: 116.4074,
      name: 'Tiananmen Square',
      address: 'Tiananmen Square, Beijing, China',
    })
  })

  it('encodes the mapbox_id and falls back to geometry coordinates when needed', async () => {
    mockJsonResponse({
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [2.2945, 48.8584] },
          properties: {
            mapbox_id: 'id/with specials',
            name: 'Eiffel Tower',
            place_formatted: 'Paris, France',
            feature_type: 'poi',
          },
        },
      ],
    })

    const location = await api.retrieveLocation('id/with specials', { language: 'en', sessionToken: SESSION })

    expect(calledUrl().pathname).toBe('/search/searchbox/v1/retrieve/id%2Fwith%20specials')
    expect(location).toEqual({
      lat: 48.8584,
      lng: 2.2945,
      name: 'Eiffel Tower',
      address: 'Eiffel Tower, Paris, France',
    })
  })

  it('omits name when the feature has no readable name', async () => {
    mockJsonResponse({
      features: [
        feature({ name: '', place_formatted: 'Beijing, China', feature_type: 'place', coordinates: { longitude: 116.4, latitude: 39.9 } }),
      ],
    })

    const location = await api.retrieveLocation('mapbox-id-1', { language: 'en', sessionToken: SESSION })
    expect(location).toEqual({ lat: 39.9, lng: 116.4, address: 'Beijing, China' })
    expect('name' in location).toBe(false)
  })

  it('throws a parse error for empty or incomplete responses instead of inventing a place', async () => {
    mockJsonResponse({ features: [] })
    await expect(
      api.retrieveLocation('mapbox-id-1', { language: 'en', sessionToken: SESSION })
    ).rejects.toMatchObject({ code: 'parse' })

    mockJsonResponse({
      features: [
        { type: 'Feature', geometry: { coordinates: [] }, properties: { name: 'Nowhere', place_formatted: 'x' } },
      ],
    })
    await expect(
      api.retrieveLocation('mapbox-id-1', { language: 'en', sessionToken: SESSION })
    ).rejects.toMatchObject({ code: 'parse' })
  })

  it.each([
    ['an empty object', {}],
    ['a null features list', { features: null }],
    ['null', null],
  ])('throws a parse error for a malformed retrieve response (%s)', async (_label, body) => {
    mockJsonResponse(body)
    await expect(
      api.retrieveLocation('mapbox-id-1', { language: 'en', sessionToken: SESSION })
    ).rejects.toMatchObject({ code: 'parse' })
  })

  it('surfaces HTTP errors without mock fallback', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500 })
    await expect(
      api.retrieveLocation('mapbox-id-1', { language: 'en', sessionToken: SESSION })
    ).rejects.toMatchObject({ code: 'http', status: 500 })
  })

  it('fails with a configuration error when the token is missing', async () => {
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = 'your-mapbox-access-token'
    const fresh = await loadFreshModule()
    await expect(
      fresh.retrieveLocation('mapbox-id-1', { language: 'en', sessionToken: SESSION })
    ).rejects.toMatchObject({ code: 'not_configured' })
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe('reverseGeocodeCandidates (Search Box reverse)', () => {
  beforeEach(async () => {
    jest.clearAllMocks()
    process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN = 'test-token'
    api = await loadFreshModule()
  })

  it('calls reverse strictly with (longitude, latitude) and the current language', async () => {
    mockJsonResponse({ features: [feature()] })

    const candidates = await api.reverseGeocodeCandidates(116.4074, 39.9042, { language: 'zh' })

    const url = calledUrl()
    expect(url.pathname).toBe('/search/searchbox/v1/reverse')
    expect(url.searchParams.get('longitude')).toBe('116.4074')
    expect(url.searchParams.get('latitude')).toBe('39.9042')
    expect(url.searchParams.get('language')).toBe('zh')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('types')).toBe('poi,place,locality,region,country')

    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({ lat: 39.9042, lng: 116.4074 })
  })

  it('supports negative and zero coordinates without truthiness bugs', async () => {
    mockJsonResponse({ features: [feature({ coordinates: { longitude: -74.006, latitude: 40.7128 } })] })
    await api.reverseGeocodeCandidates(-74.006, 40.7128, { language: 'en' })
    expect(calledUrl().searchParams.get('longitude')).toBe('-74.006')

    mockJsonResponse({ features: [] })
    const zero = await api.reverseGeocodeCandidates(0, 0, { language: 'en' })
    expect(zero).toEqual([{ lat: 0, lng: 0, address: '0.000000, 0.000000' }])
  })

  it('filters postcodes, prefers POIs, de-duplicates by mapbox_id and returns at most 3 candidates', async () => {
    mockJsonResponse({
      features: [
        feature({ mapbox_id: 'postcode', name: '100031', feature_type: 'postcode' }),
        feature({
          mapbox_id: 'city',
          name: 'Beijing',
          place_formatted: 'Beijing, China',
          feature_type: 'place',
          coordinates: { longitude: 116.4, latitude: 39.9 },
        }),
        feature({
          mapbox_id: 'poi',
          name: 'Tiananmen Square',
          place_formatted: 'Beijing, China',
          feature_type: 'poi',
          coordinates: { longitude: 116.3975, latitude: 39.9087 },
        }),
        feature({ mapbox_id: 'district', name: 'Xicheng District', place_formatted: 'Beijing, China', feature_type: 'district' }),
        feature({ mapbox_id: 'poi', name: 'Duplicate', place_formatted: 'Beijing, China', feature_type: 'poi' }),
        feature({ mapbox_id: 'country', name: 'China', place_formatted: 'China', feature_type: 'country' }),
      ],
    })

    const candidates: Location[] = await api.reverseGeocodeCandidates(116.3912, 39.9075, { language: 'en' })

    expect(candidates).toHaveLength(3)
    // 主地点保留用户点击的原始坐标，避免 Marker 跳动
    expect(candidates[0]).toEqual({
      lat: 39.9075,
      lng: 116.3912,
      name: 'Tiananmen Square',
      address: 'Tiananmen Square, Beijing, China',
    })
    // 排序：poi → place/locality → region → country → 其他可读类型（district）
    expect(candidates.map((item) => item.name)).toEqual(['Tiananmen Square', 'Beijing', 'China'])
    // 附近候选保留各自 feature 坐标
    expect(candidates[1]).toMatchObject({ lat: 39.9, lng: 116.4 })
  })

  it('falls back to a coordinate location only when the response has no readable names', async () => {
    mockJsonResponse({
      features: [
        feature({ mapbox_id: 'postcode', name: '100031', feature_type: 'postcode' }),
        { type: 'Feature', geometry: { coordinates: [1, 1] }, properties: { mapbox_id: 'x', place_formatted: '   ' } },
      ],
    })
    const candidates = await api.reverseGeocodeCandidates(1.2345678, -2.3456789, { language: 'en' })
    expect(candidates).toEqual([{ lat: -2.3456789, lng: 1.2345678, address: '-2.345679, 1.234568' }])
    expect('name' in candidates[0]).toBe(false)
  })

  it('throws HTTP / network errors instead of degrading to coordinates', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 502 })
    await expect(
      api.reverseGeocodeCandidates(116.4, 39.9, { language: 'en' })
    ).rejects.toMatchObject({ code: 'http', status: 502 })

    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(
      api.reverseGeocodeCandidates(116.4, 39.9, { language: 'en' })
    ).rejects.toMatchObject({ code: 'network' })
  })

  it.each([
    ['an empty object', {}],
    ['a null features list', { features: null }],
    ['a non-array features list', { features: 'nope' }],
    ['null', null],
  ])('throws a parse error for a malformed reverse response (%s) instead of coordinate fallback', async (_label, body) => {
    mockJsonResponse(body)
    await expect(
      api.reverseGeocodeCandidates(116.4, 39.9, { language: 'en' })
    ).rejects.toMatchObject({ name: 'MapboxServiceError', code: 'parse' })
  })

  it.each([
    [
      'a non-object feature',
      ['not-a-feature', feature()],
    ],
    [
      'a feature without properties',
      [{ type: 'Feature', geometry: { type: 'Point', coordinates: [116.4, 39.9] } }, feature()],
    ],
    [
      'a named feature with invalid coordinates',
      [
        feature({ mapbox_id: 'bad', name: 'Broken POI', place_formatted: 'Beijing, China', coordinates: { longitude: 999, latitude: 39.9 } }),
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: ['x', 39.9] },
          properties: { mapbox_id: 'bad-geo', name: 'Broken Geometry', place_formatted: 'Beijing, China', feature_type: 'poi' },
        },
        {
          type: 'Feature',
          geometry: null,
          properties: { mapbox_id: 'no-coords', name: 'No Coords', place_formatted: 'Beijing, China', feature_type: 'poi' },
        },
      ],
    ],
  ])('throws a parse error for %s in a 200 reverse response', async (_label, features) => {
    mockJsonResponse({ features })
    await expect(
      api.reverseGeocodeCandidates(116.4, 39.9, { language: 'en' })
    ).rejects.toMatchObject({ name: 'MapboxServiceError', code: 'parse' })
  })

  it('still degrades to coordinates when every readable feature is legitimately filtered', async () => {
    mockJsonResponse({
      features: [
        feature({ mapbox_id: 'postcode', name: '100031', feature_type: 'postcode' }),
        feature({ mapbox_id: 'blank', name: '', place_formatted: '   ', full_address: '' }),
      ],
    })
    const candidates = await api.reverseGeocodeCandidates(1.5, -1.5, { language: 'en' })
    expect(candidates).toEqual([{ lat: -1.5, lng: 1.5, address: '-1.500000, 1.500000' }])
  })

  it('rejects invalid coordinates without a request and forwards the AbortSignal', async () => {
    await expect(
      api.reverseGeocodeCandidates(999, 39.9, { language: 'en' })
    ).rejects.toMatchObject({ code: 'invalid_input' })
    expect(mockFetch).not.toHaveBeenCalled()

    const controller = new AbortController()
    mockJsonResponse({ features: [] })
    await api.reverseGeocodeCandidates(0, 0, { language: 'en', signal: controller.signal })
    expect(mockFetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/search/searchbox/v1/reverse'),
      expect.objectContaining({ signal: controller.signal })
    )
  })

  it('api.reverseGeocode returns the primary candidate', async () => {
    mockJsonResponse({ features: [feature()] })
    const location = await api.reverseGeocode(116.4074, 39.9042, { language: 'en' })
    expect(location).toEqual({
      lat: 39.9042,
      lng: 116.4074,
      name: 'Tiananmen Square',
      address: 'Tiananmen Square, Beijing, China',
    })
  })
})
