import React, { useState } from 'react'
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react'
import { MapSelector } from '@/components/ui/map-selector'
import { useTranslation } from '@/hooks/use-translation'
import {
  suggestLocations,
  retrieveLocation,
  reverseGeocodeCandidates,
  isMapboxConfigured,
  MAPBOX_CONFIG,
  type Location,
  type LocationSuggestion,
} from '@/lib/mapbox'

// ---------- mapbox-gl mock ----------

const mockMapRemove = jest.fn()
const mockMapOn = jest.fn()
const mockMapFlyTo = jest.fn()
const mockMapResize = jest.fn()
const mockMapAddControl = jest.fn()
const mockMapConstructor = jest.fn(() => ({
  remove: mockMapRemove,
  on: mockMapOn,
  flyTo: mockMapFlyTo,
  resize: mockMapResize,
  addControl: mockMapAddControl,
}))

function createMarkerMock() {
  const marker: Record<string, jest.Mock> = {}
  marker.setLngLat = jest.fn(() => marker)
  marker.getLngLat = jest.fn(() => ({ lng: 139.7454, lat: 35.6586 }))
  marker.addTo = jest.fn(() => marker)
  marker.on = jest.fn(() => marker)
  marker.remove = jest.fn()
  return marker
}
const mockMarkerConstructor = jest.fn(() => createMarkerMock())
const mockNavigationControl = jest.fn()

interface MapboxMockPayload {
  default: {
    Map: typeof mockMapConstructor
    Marker: typeof mockMarkerConstructor
    NavigationControl: typeof mockNavigationControl
  }
  Map: typeof mockMapConstructor
  Marker: typeof mockMarkerConstructor
  NavigationControl: typeof mockNavigationControl
}

const defaultMapboxPayload: MapboxMockPayload = {
  default: {
    Map: mockMapConstructor,
    Marker: mockMarkerConstructor,
    NavigationControl: mockNavigationControl,
  },
  Map: mockMapConstructor,
  Marker: mockMarkerConstructor,
  NavigationControl: mockNavigationControl,
}

let loadMapboxImpl: () => Promise<MapboxMockPayload> = () =>
  Promise.resolve(defaultMapboxPayload)

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

jest.mock('mapbox-gl', () => ({
  __esModule: true,
  default: defaultMapboxPayload.default,
  Map: mockMapConstructor,
  Marker: mockMarkerConstructor,
  NavigationControl: mockNavigationControl,
  then: (
    onFulfilled?: (value: MapboxMockPayload) => unknown,
    onRejected?: (reason: unknown) => unknown
  ) => loadMapboxImpl().then(onFulfilled, onRejected),
}))

// ---------- @/lib/mapbox mock（保留真实工具函数，仅替换网络函数） ----------

let mockSessionTokenCounter = 0

jest.mock('@/lib/mapbox', () => {
  const actual = jest.requireActual('@/lib/mapbox')
  return {
    ...actual,
    suggestLocations: jest.fn(),
    retrieveLocation: jest.fn(),
    reverseGeocodeCandidates: jest.fn(),
    createSessionToken: jest.fn(() => `session-${++mockSessionTokenCounter}`),
    isMapboxConfigured: jest.fn(() => true),
  }
})

const mockSuggestLocations = suggestLocations as jest.MockedFunction<typeof suggestLocations>
const mockRetrieveLocation = retrieveLocation as jest.MockedFunction<typeof retrieveLocation>
const mockReverseGeocodeCandidates = reverseGeocodeCandidates as jest.MockedFunction<
  typeof reverseGeocodeCandidates
>
const mockIsMapboxConfigured = isMapboxConfigured as jest.MockedFunction<typeof isMapboxConfigured>

const RECENT_KEY = 'iamhere.recentLocations.v1'

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const EIFFEL: Location = {
  lat: 48.8584,
  lng: 2.2945,
  name: '埃菲尔铁塔',
  address: '埃菲尔铁塔, 巴黎, 法国',
}

const suggestion = (overrides: Partial<LocationSuggestion> = {}): LocationSuggestion => ({
  mapboxId: 'mapbox-id-1',
  name: 'Tiananmen Square',
  address: 'Tiananmen Square, Beijing, China',
  featureType: 'poi',
  ...overrides,
})

function createPosition(latitude: number, longitude: number): GeolocationPosition {
  return {
    coords: {
      latitude,
      longitude,
      accuracy: 10,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  } as GeolocationPosition
}

function geolocationSuccess(latitude: number, longitude: number) {
  return jest.fn((success: PositionCallback) => {
    success(createPosition(latitude, longitude))
  })
}

// 浏览器定位挂起：由测试显式决定成功回调何时触发，用于模拟「定位未决期间用户另有操作」
function geolocationDeferred() {
  let successCallback: PositionCallback | null = null
  const getCurrentPosition = jest.fn((success: PositionCallback) => {
    successCallback = success
  })
  mockGeolocation(getCurrentPosition)
  return {
    fireSuccess(latitude: number, longitude: number) {
      successCallback?.(createPosition(latitude, longitude))
    },
  }
}

function mockGeolocation(getCurrentPosition: unknown) {
  Object.defineProperty(window.navigator, 'geolocation', {
    configurable: true,
    writable: true,
    value: { getCurrentPosition },
  })
}

// ---------- mapbox-gl 交互句柄 ----------

function getClickHandler() {
  const registration = mockMapOn.mock.calls.find(([event]) => event === 'click')
  expect(registration).toBeDefined()
  return registration![1] as (event: { lngLat: { lng: number; lat: number } }) => void
}

function getLatestMarker() {
  const result = mockMarkerConstructor.mock.results[mockMarkerConstructor.mock.results.length - 1]
  return result!.value as ReturnType<typeof createMarkerMock>
}

async function openDialog(ui: React.ReactElement) {
  const view = render(ui)
  fireEvent.click(screen.getByRole('button', { name: /pick on map/i }))
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Choose a Location on the Map')).toBeInTheDocument()
  await waitFor(() => expect(mockMapConstructor).toHaveBeenCalledTimes(1))
  return { ...view, dialog }
}

function LocaleControl() {
  const { setLocale } = useTranslation()
  return (
    <>
      <button type="button" onClick={() => setLocale('zh')}>
        Switch to ZH
      </button>
      <button type="button" onClick={() => setLocale('en')}>
        Switch to EN
      </button>
    </>
  )
}

function StatefulMapSelector({
  initial,
  onLocationSelect,
}: {
  initial?: Location
  onLocationSelect?: jest.Mock
}) {
  const [location, setLocation] = useState<Location | null>(initial ?? null)
  return (
    <MapSelector
      onLocationSelect={(next) => {
        setLocation(next)
        onLocationSelect?.(next)
      }}
      selectedLocation={location ?? undefined}
    />
  )
}

describe('MapSelector', () => {
  const originalGeolocation = window.navigator.geolocation

  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    window.localStorage.clear()
    mockSessionTokenCounter = 0
    loadMapboxImpl = () => Promise.resolve(defaultMapboxPayload)
    mockIsMapboxConfigured.mockReturnValue(true)
    mockSuggestLocations.mockResolvedValue([])
    mockRetrieveLocation.mockResolvedValue(EIFFEL)
    mockReverseGeocodeCandidates.mockResolvedValue([EIFFEL])
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      writable: true,
      value: originalGeolocation,
    })
    jest.restoreAllMocks()
  })

  describe('AC-1: unavailable state without a Mapbox token', () => {
    it('renders the bilingual unavailable notice and no interactive controls or mock data', () => {
      mockIsMapboxConfigured.mockReturnValue(false)

      const onLocationSelect = jest.fn()
      render(<MapSelector onLocationSelect={onLocationSelect} />)

      expect(screen.getByText('Select Location')).toBeInTheDocument()
      expect(screen.getByText('Location service is currently unavailable')).toBeInTheDocument()
      expect(screen.getByText('Please configure a Mapbox access token to select a location')).toBeInTheDocument()

      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /pick on map/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /get current location/i })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Eiffel Tower' })).not.toBeInTheDocument()
      expect(screen.queryByText('天安门广场, 北京市, 中国')).not.toBeInTheDocument()

      expect(mockSuggestLocations).not.toHaveBeenCalled()
      expect(mockReverseGeocodeCandidates).not.toHaveBeenCalled()
      expect(mockMapConstructor).not.toHaveBeenCalled()
      expect(onLocationSelect).not.toHaveBeenCalled()
    })

    it('renders the unavailable notice in Chinese', async () => {
      mockIsMapboxConfigured.mockReturnValue(false)
      document.cookie = 'locale=zh; path=/'

      render(<MapSelector onLocationSelect={jest.fn()} />)

      expect(await screen.findByText('地点服务暂不可用')).toBeInTheDocument()
      expect(screen.getByText('请配置 Mapbox 访问令牌后再选择地点')).toBeInTheDocument()
      expect(screen.getByText('选择地点')).toBeInTheDocument()
    })
  })

  describe('AC-2: lightweight card with popular and recent locations', () => {
    it('renders search, popular tags and quick actions instead of the old three tabs', () => {
      render(<MapSelector onLocationSelect={jest.fn()} />)

      expect(screen.getByRole('combobox', { name: 'Search' })).toBeInTheDocument()
      expect(screen.getByText('Popular Landmarks')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Tiananmen Square' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Eiffel Tower' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /pick on map/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /get current location/i })).toBeInTheDocument()

      expect(screen.queryByRole('button', { name: 'Map' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Location' })).not.toBeInTheDocument()
      expect(mockMapConstructor).not.toHaveBeenCalled()
      expect(screen.queryByText('Recently Used')).not.toBeInTheDocument()
    })

    it('selects a popular landmark in one step without retrieve and shows the preview card', async () => {
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(screen.getByRole('button', { name: 'Eiffel Tower' }))

      await waitFor(() => {
        expect(onLocationSelect).toHaveBeenCalledTimes(1)
      })
      expect(onLocationSelect).toHaveBeenCalledWith({
        lat: 48.8584,
        lng: 2.2945,
        name: 'Eiffel Tower',
        address: 'Eiffel Tower, Paris, France',
      })
      expect(mockRetrieveLocation).not.toHaveBeenCalled()

      expect(screen.getByText('Eiffel Tower')).toBeInTheDocument()
      expect(screen.getByText('Eiffel Tower, Paris, France')).toBeInTheDocument()
      expect(screen.getByText('Coordinates: 48.858400, 2.294500')).toBeInTheDocument()
      expect(screen.getByText('Location Selected')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /adjust on map/i })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /change location/i })).toBeInTheDocument()
      expect(screen.queryByText('Map Selection')).not.toBeInTheDocument()
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    })

    it('persists recent locations in localStorage (deduped, newest first, max 5) and restores them after remount', async () => {
      const onLocationSelect = jest.fn()
      const { unmount } = render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      for (const name of ['Eiffel Tower', 'Tiananmen Square', 'Tokyo Tower', 'Statue of Liberty', 'Big Ben', 'Christ the Redeemer']) {
        fireEvent.click(screen.getByRole('button', { name }))
        await waitFor(() => expect(screen.getByRole('button', { name: /change location/i })).toBeInTheDocument())
        fireEvent.click(screen.getByRole('button', { name: /change location/i }))
      }

      const stored = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]') as Location[]
      expect(stored).toHaveLength(5)
      expect(stored[0].name).toBe('Christ the Redeemer')
      expect(stored.map((item) => item.name)).not.toContain('Eiffel Tower')

      // 再次选择已存在的记录：置前且不重复
      fireEvent.click(screen.getByRole('button', { name: 'Tiananmen Square' }))
      await waitFor(() => expect(screen.getByRole('button', { name: /change location/i })).toBeInTheDocument())
      const reordered = JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]') as Location[]
      expect(reordered).toHaveLength(5)
      expect(reordered[0].name).toBe('Tiananmen Square')

      // 刷新（卸载后重新挂载）仍可从 localStorage 恢复最近使用
      unmount()
      render(<StatefulMapSelector />)

      const recent = screen.getByRole('region', { name: 'Recently Used' })
      expect(within(recent).getByText('Tiananmen Square')).toBeInTheDocument()
      expect(within(recent).getByText('Tiananmen Square, Beijing, China')).toBeInTheDocument()
      expect(within(recent).queryByText('Eiffel Tower')).not.toBeInTheDocument()

      fireEvent.click(within(recent).getByText('Tokyo Tower'))
      expect(screen.getByText('Tokyo Tower, Tokyo, Japan')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /adjust on map/i })).toBeInTheDocument()
    })

    it('degrades safely when recent records are corrupted, invalid or localStorage throws', () => {
      window.localStorage.setItem(RECENT_KEY, '{not json')
      const first = render(<MapSelector onLocationSelect={jest.fn()} />)
      expect(screen.queryByText('Recently Used')).not.toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: 'Search' })).toBeInTheDocument()
      first.unmount()

      window.localStorage.setItem(
        RECENT_KEY,
        JSON.stringify([
          { lat: 95, lng: 1, address: 'bad coordinate' },
          { lat: 1, lng: 1, address: '   ' },
          { lat: 1, lng: 1, address: 'ok', name: 7 },
          { lat: 0, lng: 0, address: 'Gulf of Guinea' },
          'string entry',
        ])
      )
      const second = render(<MapSelector onLocationSelect={jest.fn()} />)
      const recent = screen.getByRole('region', { name: 'Recently Used' })
      expect(within(recent).getAllByRole('button')).toHaveLength(1)
      expect(within(recent).getByText('Gulf of Guinea')).toBeInTheDocument()
      second.unmount()

      window.localStorage.setItem(RECENT_KEY, JSON.stringify({ not: 'an array' }))
      const third = render(<MapSelector onLocationSelect={jest.fn()} />)
      expect(screen.queryByText('Recently Used')).not.toBeInTheDocument()
      third.unmount()

      const getItemSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      const setItemSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      fireEvent.click(screen.getByRole('button', { name: 'Eiffel Tower' }))
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Location Selected')).toBeInTheDocument()
      getItemSpy.mockRestore()
      setItemSpy.mockRestore()
    })

    it('shows popular tags and actions in Chinese when the locale is zh', async () => {
      document.cookie = 'locale=zh; path=/'
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      expect(await screen.findByText('热门地标')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: '埃菲尔铁塔' }))

      expect(onLocationSelect).toHaveBeenCalledWith(EIFFEL)
      expect(screen.getByText('已选择位置')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /在地图上微调/ })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /更换地点/ })).toBeInTheDocument()
      expect(screen.getByText('坐标: 48.858400, 2.294500')).toBeInTheDocument()
    })
  })

  describe('AC-3: Search Box suggest/retrieve with debounce, keyboard and race protection', () => {
    it('debounces suggestions by 300ms and passes query, language and session_token', async () => {
      jest.useFakeTimers()
      try {
        mockSuggestLocations.mockResolvedValue([
          suggestion(),
          suggestion({ mapboxId: 'mapbox-id-2', name: 'Beijing', address: 'Beijing, China', featureType: 'place' }),
        ])
        render(<MapSelector onLocationSelect={jest.fn()} />)
        const input = screen.getByRole('combobox', { name: 'Search' })

        fireEvent.change(input, { target: { value: 'Shib' } })
        fireEvent.change(input, { target: { value: 'Shibuya' } })
        expect(mockSuggestLocations).not.toHaveBeenCalled()
        expect(screen.getByText('Searching…')).toBeInTheDocument()

        await act(async () => {
          jest.advanceTimersByTime(299)
        })
        expect(mockSuggestLocations).not.toHaveBeenCalled()

        await act(async () => {
          jest.advanceTimersByTime(1)
        })
        await act(async () => {})

        expect(mockSuggestLocations).toHaveBeenCalledTimes(1)
        expect(mockSuggestLocations).toHaveBeenCalledWith(
          'Shibuya',
          expect.objectContaining({ language: 'en', sessionToken: 'session-1', signal: expect.any(AbortSignal) })
        )
        expect(screen.getByRole('option', { name: /Tiananmen Square/ })).toBeInTheDocument()
        expect(screen.getByRole('option', { name: /^Beijing/ })).toBeInTheDocument()
      } finally {
        jest.useRealTimers()
      }
    })

    it('shows local popular matches immediately and de-duplicates them against online suggestions', async () => {
      jest.useFakeTimers()
      try {
        mockSuggestLocations.mockResolvedValue([
          suggestion({ mapboxId: 'dup', name: 'Eiffel Tower', address: 'Eiffel Tower, Paris, France' }),
          suggestion({ mapboxId: 'london', name: 'London', address: 'London, United Kingdom', featureType: 'place' }),
        ])
        render(<MapSelector onLocationSelect={jest.fn()} />)
        const input = screen.getByRole('combobox', { name: 'Search' })

        fireEvent.change(input, { target: { value: 'eiffel' } })
        // 本地匹配不等待网络
        expect(screen.getByRole('option', { name: /Eiffel Tower/ })).toBeInTheDocument()
        expect(mockSuggestLocations).not.toHaveBeenCalled()

        await act(async () => {
          jest.advanceTimersByTime(300)
        })
        await act(async () => {})

        const options = screen.getAllByRole('option')
        // 在线项保持原生顺序：去重后的 Eiffel Tower + London
        expect(options).toHaveLength(2)
        expect(options[0]).toHaveTextContent('Eiffel Tower')
        expect(options[1]).toHaveTextContent('London')
      } finally {
        jest.useRealTimers()
      }
    })

    it('retrieves the selected suggestion with the same session token and rotates the token afterwards', async () => {
      mockSuggestLocations.mockResolvedValue([suggestion()])
      mockRetrieveLocation.mockResolvedValue({
        lat: 39.9087,
        lng: 116.3975,
        name: 'Tiananmen Square',
        address: 'Tiananmen Square, Xicheng District, Beijing, China',
      })
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const input = screen.getByRole('combobox', { name: 'Search' })

      fireEvent.change(input, { target: { value: 'Shib' } })
      await waitFor(() => expect(screen.getByRole('option', { name: /Tiananmen Square/ })).toBeInTheDocument())
      expect(mockSuggestLocations).toHaveBeenLastCalledWith(
        'Shib',
        expect.objectContaining({ sessionToken: 'session-1' })
      )

      fireEvent.click(screen.getByRole('option', { name: /Tiananmen Square/ }))
      await waitFor(() => expect(onLocationSelect).toHaveBeenCalledTimes(1))

      expect(mockRetrieveLocation).toHaveBeenCalledWith(
        'mapbox-id-1',
        expect.objectContaining({ language: 'en', sessionToken: 'session-1', signal: expect.any(AbortSignal) })
      )
      expect(onLocationSelect).toHaveBeenCalledWith({
        lat: 39.9087,
        lng: 116.3975,
        name: 'Tiananmen Square',
        address: 'Tiananmen Square, Xicheng District, Beijing, China',
      })
      expect(mockRetrieveLocation).toHaveBeenCalledTimes(1)

      // retrieve 完成后轮换 token：下一次 suggest 使用新的 session_token
      fireEvent.click(screen.getByRole('button', { name: /change location/i }))
      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shibuya' } })
      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(2), { timeout: 3000 })
      expect(mockSuggestLocations).toHaveBeenLastCalledWith('Shibuya', expect.anything())
      // 新搜索会话绝不复用已完成 retrieve 的 session_token
      expect(mockSuggestLocations.mock.calls[1][1].sessionToken).not.toBe('session-1')
    })

    it('supports ArrowDown / ArrowUp / Enter / Escape and the clear button', async () => {
      mockSuggestLocations.mockResolvedValue([
        suggestion(),
        suggestion({ mapboxId: 'mapbox-id-2', name: 'Shibuya', address: 'Shibuya, Tokyo, Japan', featureType: 'place' }),
      ])
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const input = screen.getByRole('combobox', { name: 'Search' }) as HTMLInputElement

      // Enter without a highlighted item must not select anything
      fireEvent.change(input, { target: { value: 'Shib' } })
      await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
      fireEvent.keyDown(input, { key: 'Enter' })
      expect(onLocationSelect).not.toHaveBeenCalled()

      const first = screen.getByRole('option', { name: /Tiananmen Square/ })
      const second = screen.getByRole('option', { name: /^Shibuya/ })
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      expect(input.getAttribute('aria-activedescendant')).toBe(first.id)
      expect(first).toHaveAttribute('aria-selected', 'true')

      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      expect(input.getAttribute('aria-activedescendant')).toBe(second.id)

      fireEvent.keyDown(input, { key: 'ArrowUp' })
      expect(input.getAttribute('aria-activedescendant')).toBe(first.id)

      fireEvent.keyDown(input, { key: 'Escape' })
      expect(input.getAttribute('aria-expanded')).toBe('false')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(input).toHaveValue('Shib')

      fireEvent.focus(input)
      expect(screen.getByRole('listbox')).toBeInTheDocument()
      fireEvent.keyDown(input, { key: 'ArrowDown' })
      fireEvent.keyDown(input, { key: 'Enter' })
      await waitFor(() => expect(onLocationSelect).toHaveBeenCalledTimes(1))
      expect(mockRetrieveLocation).toHaveBeenCalledWith(
        'mapbox-id-1',
        expect.objectContaining({ sessionToken: 'session-1' })
      )

      // 清空按钮：取消请求、清空结果并关闭下拉
      fireEvent.click(screen.getByRole('button', { name: /change location/i }))
      const freshInput = screen.getByRole('combobox', { name: 'Search' })
      fireEvent.change(freshInput, { target: { value: 'Shib' } })
      await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
      fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
      expect(freshInput).toHaveValue('')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()
    })

    it('shows a visible search error with retry instead of mock data', async () => {
      mockSuggestLocations.mockRejectedValueOnce(new Error('http 500'))
      render(<MapSelector onLocationSelect={jest.fn()} />)

      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: '北京' } })

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Failed to search places, please retry')
      expect(screen.queryByRole('option')).not.toBeInTheDocument()
      expect(screen.queryByText('天安门广场, 北京市, 中国')).not.toBeInTheDocument()

      mockSuggestLocations.mockResolvedValueOnce([suggestion()])
      fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))

      await waitFor(() => expect(screen.getByRole('option', { name: /Tiananmen Square/ })).toBeInTheDocument())
      expect(mockSuggestLocations).toHaveBeenCalledTimes(2)
      expect(mockSuggestLocations).toHaveBeenLastCalledWith('北京', expect.anything())
    })

    it('retries a failed retrieve with the original session token and rotates only after success', async () => {
      mockSuggestLocations.mockResolvedValue([suggestion()])
      mockRetrieveLocation.mockRejectedValueOnce(new Error('http 500'))
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shib' } })
      fireEvent.click(await screen.findByRole('option', { name: /Tiananmen Square/ }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Failed to load place details, please retry')
      expect(onLocationSelect).not.toHaveBeenCalled()

      // 重试必须匹配原 suggest 会话：session_token 不因失败而轮换
      // （Mapbox /retrieve 的 session_token 必须与前置 /suggest 一致）
      fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
      await waitFor(() => expect(onLocationSelect).toHaveBeenCalledTimes(1))
      expect(mockRetrieveLocation).toHaveBeenCalledTimes(2)
      expect(mockRetrieveLocation).toHaveBeenLastCalledWith(
        'mapbox-id-1',
        expect.objectContaining({ sessionToken: 'session-1' })
      )

      // 成功后才轮换：下一次 suggest 使用新的 session_token
      fireEvent.click(screen.getByRole('button', { name: /change location/i }))
      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shibuya' } })
      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(2), { timeout: 3000 })
      expect(mockSuggestLocations.mock.calls[1][1].sessionToken).not.toBe('session-1')
    })

    it('ignores stale responses and aborts the previous request when the query changes', async () => {
      const first = createDeferred<LocationSuggestion[]>()
      const second = createDeferred<LocationSuggestion[]>()
      mockSuggestLocations.mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise)
      render(<MapSelector onLocationSelect={jest.fn()} />)
      const input = screen.getByRole('combobox', { name: 'Search' })

      fireEvent.change(input, { target: { value: 'Tian' } })
      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(1))
      const firstSignal = mockSuggestLocations.mock.calls[0][1].signal as AbortSignal

      fireEvent.change(input, { target: { value: 'Eiffel' } })
      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(2))
      expect(firstSignal.aborted).toBe(true)

      await act(async () => {
        second.resolve([suggestion({ mapboxId: 'eiffel', name: 'Eiffel Tower', address: 'Eiffel Tower, Paris, France' })])
      })
      await act(async () => {
        first.resolve([suggestion({ mapboxId: 'stale', name: 'Stale Result', address: 'Nowhere' })])
      })

      expect(screen.getByRole('option', { name: /Eiffel Tower/ })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: /Stale Result/ })).not.toBeInTheDocument()
    })

    it('re-searches with the new language and a fresh session token after a live locale switch', async () => {
      mockSuggestLocations.mockResolvedValue([suggestion()])
      render(
        <>
          <LocaleControl />
          <MapSelector onLocationSelect={jest.fn()} />
        </>
      )

      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shib' } })
      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(1))
      expect(mockSuggestLocations.mock.calls[0][1].language).toBe('en')

      // 语言切换通过 useTranslation().setLocale 实时广播
      fireEvent.click(screen.getByRole('button', { name: 'Switch to ZH' }))

      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(2))
      expect(mockSuggestLocations.mock.calls[1][0]).toBe('Shib')
      expect(mockSuggestLocations.mock.calls[1][1].language).toBe('zh')
      expect(screen.getByText('热门地标')).toBeInTheDocument()
      expect(screen.getByRole('combobox', { name: '搜索' })).toBeInTheDocument()
    })
  })

  describe('AC-2: card geolocation with unmount guard', () => {
    it('reverse geocodes the browser position in (lng, lat) order and commits the primary place', async () => {
      mockGeolocation(geolocationSuccess(48.8566, 2.3522))
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))
      expect(screen.getByRole('button', { name: /locating/i })).toBeInTheDocument()

      await waitFor(() => expect(onLocationSelect).toHaveBeenCalledTimes(1))
      expect(mockReverseGeocodeCandidates).toHaveBeenCalledWith(
        2.3522,
        48.8566,
        expect.objectContaining({ language: 'en', signal: expect.any(AbortSignal) })
      )
      expect(onLocationSelect).toHaveBeenCalledWith(EIFFEL)
      expect(screen.getByText('Location Selected')).toBeInTheDocument()
    })

    it('shows a visible error when geolocation is denied or reverse geocoding fails', async () => {
      mockGeolocation(
        jest.fn((_success: PositionCallback, error: (e: unknown) => void) => {
          error({ code: 1, message: 'denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as unknown)
        })
      )
      const onLocationSelect = jest.fn()
      render(<MapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Location permission denied, please allow location access in browser settings'
      )
      expect(onLocationSelect).not.toHaveBeenCalled()

      mockGeolocation(geolocationSuccess(35.6762, 139.6503))
      mockReverseGeocodeCandidates.mockRejectedValueOnce(new Error('http 500'))
      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Unable to get your current location, please try again later'
      )
      expect(onLocationSelect).not.toHaveBeenCalled()
    })

    it('does not call onLocationSelect when unmounted while reverse geocoding is in flight', async () => {
      mockGeolocation(geolocationSuccess(35.6762, 139.6503))
      const deferred = createDeferred<Location[]>()
      mockReverseGeocodeCandidates.mockImplementationOnce(() => deferred.promise)
      const onLocationSelect = jest.fn()
      const { unmount } = render(<MapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))
      await waitFor(() => expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1))
      const signal = mockReverseGeocodeCandidates.mock.calls[0][2].signal as AbortSignal

      unmount()
      expect(signal.aborted).toBe(true)

      await act(async () => {
        deferred.resolve([EIFFEL])
      })
      expect(onLocationSelect).not.toHaveBeenCalled()
    })
  })

  describe('AC-2: a pending card locate must never override a later explicit selection or clear', () => {
    const EIFFEL_EN: Location = {
      lat: 48.8584,
      lng: 2.2945,
      name: 'Eiffel Tower',
      address: 'Eiffel Tower, Paris, France',
    }
    const CURRENT: Location = {
      lat: 48.8566,
      lng: 2.3522,
      name: 'My Current Position',
      address: 'My Current Position, Paris, France',
    }

    async function startPendingLocate() {
      mockGeolocation(geolocationSuccess(48.8566, 2.3522))
      const deferred = createDeferred<Location[]>()
      mockReverseGeocodeCandidates.mockImplementationOnce(() => deferred.promise)
      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))
      await waitFor(() => expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1))
      const signal = mockReverseGeocodeCandidates.mock.calls[0][2].signal as AbortSignal
      return { deferred, signal }
    }

    it('aborts the locate reverse when a popular landmark is picked and commits only the landmark', async () => {
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const { deferred, signal } = await startPendingLocate()

      fireEvent.click(screen.getByRole('button', { name: 'Eiffel Tower' }))
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenLastCalledWith(EIFFEL_EN)
      expect(signal.aborted).toBe(true)
      // 定位按钮不再停留在「定位中」
      expect(screen.queryByRole('button', { name: /locating/i })).not.toBeInTheDocument()

      await act(async () => {
        deferred.resolve([CURRENT])
      })
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Eiffel Tower, Paris, France')).toBeInTheDocument()
      expect(screen.queryByText(CURRENT.address)).not.toBeInTheDocument()
      expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([EIFFEL_EN])
    })

    it('aborts the locate reverse when a recent location is reused', async () => {
      window.localStorage.setItem(RECENT_KEY, JSON.stringify([EIFFEL_EN]))
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const recent = screen.getByRole('region', { name: 'Recently Used' })
      const { deferred, signal } = await startPendingLocate()

      fireEvent.click(within(recent).getByText('Eiffel Tower'))
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenLastCalledWith(EIFFEL_EN)
      expect(signal.aborted).toBe(true)

      await act(async () => {
        deferred.resolve([CURRENT])
      })
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
    })

    it('aborts the locate reverse when an online search suggestion is retrieved', async () => {
      // 在线建议不与内置热门库重名，确保走 retrieve 而非本地匹配
      const ONLINE: Location = { lat: 35.6595, lng: 139.7005, name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }
      mockSuggestLocations.mockResolvedValue([
        suggestion({ name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }),
      ])
      mockRetrieveLocation.mockResolvedValue(ONLINE)
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const { deferred, signal } = await startPendingLocate()

      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shibuya' } })
      fireEvent.click(await screen.findByRole('option', { name: /^Shibuya Crossing/ }))
      await waitFor(() => expect(onLocationSelect).toHaveBeenCalledTimes(1))
      expect(mockRetrieveLocation).toHaveBeenCalledTimes(1)
      expect(signal.aborted).toBe(true)

      await act(async () => {
        deferred.resolve([CURRENT])
      })
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenLastCalledWith(ONLINE)
    })

    it('a stale locate reverse resolving while the retrieve is pending must not win (locate first, search later)', async () => {
      const ONLINE: Location = { lat: 35.6595, lng: 139.7005, name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }
      mockSuggestLocations.mockResolvedValue([
        suggestion({ name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }),
      ])
      const retrieveDeferred = createDeferred<Location>()
      mockRetrieveLocation.mockImplementationOnce(() => retrieveDeferred.promise)
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      // 1. 定位反解析保持未决
      const { deferred: locateDeferred, signal: locateSignal } = await startPendingLocate()

      // 2. 选中在线建议，retrieve 保持未决：点选必须立即取消旧定位
      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shibuya' } })
      fireEvent.click(await screen.findByRole('option', { name: /^Shibuya Crossing/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      const retrieveSignal = mockRetrieveLocation.mock.calls[0][1].signal as AbortSignal
      expect(locateSignal.aborted).toBe(true)
      expect(retrieveSignal.aborted).toBe(false)

      // 3. 较早的定位反解析先返回：不得提交
      await act(async () => {
        locateDeferred.resolve([CURRENT])
      })
      expect(onLocationSelect).not.toHaveBeenCalled()
      expect(screen.getByRole('combobox', { name: 'Search' })).toBeInTheDocument()

      // 4. 较新的 retrieve 后返回：提交搜索地点
      await act(async () => {
        retrieveDeferred.resolve(ONLINE)
      })
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenLastCalledWith(ONLINE)
      expect(JSON.parse(window.localStorage.getItem(RECENT_KEY) ?? '[]')).toEqual([ONLINE])
    })

    it('a stale retrieve resolving after a later locate must not override the locate (search first, locate later)', async () => {
      const ONLINE: Location = { lat: 35.6595, lng: 139.7005, name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }
      mockSuggestLocations.mockResolvedValue([
        suggestion({ name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }),
      ])
      const retrieveDeferred = createDeferred<Location>()
      mockRetrieveLocation.mockImplementationOnce(() => retrieveDeferred.promise)
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      // 1. 选中在线建议，retrieve 保持未决
      fireEvent.change(screen.getByRole('combobox', { name: 'Search' }), { target: { value: 'Shibuya' } })
      fireEvent.click(await screen.findByRole('option', { name: /^Shibuya Crossing/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      const retrieveSignal = mockRetrieveLocation.mock.calls[0][1].signal as AbortSignal

      // 2. 点击「获取当前位置」：必须立即取消旧 retrieve，定位反解析保持未决
      const { deferred: locateDeferred, signal: locateSignal } = await startPendingLocate()
      expect(retrieveSignal.aborted).toBe(true)
      expect(onLocationSelect).not.toHaveBeenCalled()

      // 3. 较早的 retrieve 后返回：不得提交，也不得取消较新的定位
      await act(async () => {
        retrieveDeferred.resolve(ONLINE)
      })
      expect(onLocationSelect).not.toHaveBeenCalled()
      expect(locateSignal.aborted).toBe(false)

      // 4. 定位反解析返回：提交当前位置
      await act(async () => {
        locateDeferred.resolve([CURRENT])
      })
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenLastCalledWith(CURRENT)
    })

    it('does not re-fill a cleared location when the stale locate reverse resolves after "Change Location"', async () => {
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const { deferred } = await startPendingLocate()

      // 较早发起的定位尚未返回时：先选热门，再更换地点（清空）
      fireEvent.click(screen.getByRole('button', { name: 'Eiffel Tower' }))
      await waitFor(() => expect(screen.getByRole('button', { name: /change location/i })).toBeInTheDocument())
      fireEvent.click(screen.getByRole('button', { name: /change location/i }))
      expect(onLocationSelect.mock.calls).toEqual([[EIFFEL_EN], [null]])

      await act(async () => {
        deferred.resolve([CURRENT])
      })
      expect(onLocationSelect.mock.calls).toEqual([[EIFFEL_EN], [null]])
      expect(screen.getByRole('combobox', { name: 'Search' })).toBeInTheDocument()
      expect(screen.queryByText(CURRENT.address)).not.toBeInTheDocument()
    })

    it('aborts the locate reverse when a location is confirmed from the map dialog', async () => {
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      const { deferred, signal } = await startPendingLocate()
      // 地图点选的反解析在定位反解析之后入队
      mockReverseGeocodeCandidates.mockResolvedValueOnce([
        { lat: 35.6762, lng: 139.6503, name: 'Map Pick', address: 'Map Pick, Tokyo, Japan' },
      ])

      fireEvent.click(screen.getByRole('button', { name: /pick on map/i }))
      const dialog = await screen.findByRole('dialog')
      await waitFor(() => expect(mockMapConstructor).toHaveBeenCalledTimes(1))
      await act(async () => {
        getClickHandler()({ lngLat: { lng: 139.6503, lat: 35.6762 } })
      })
      // 弹窗内微调期间定位仍可能未决；只有「确认选择」提交时才使旧定位失效
      await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled())
      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(signal.aborted).toBe(true)

      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenLastCalledWith({
        lat: 35.6762,
        lng: 139.6503,
        name: 'Map Pick',
        address: 'Map Pick, Tokyo, Japan',
      })

      await act(async () => {
        deferred.resolve([CURRENT])
      })
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Map Pick, Tokyo, Japan')).toBeInTheDocument()
      expect(screen.queryByText(CURRENT.address)).not.toBeInTheDocument()
    })
  })

  describe('AC-4: large map picker dialog', () => {
    it('passes the trimmed access token to the map instance', async () => {
      const originalToken = MAPBOX_CONFIG.accessToken
      ;(MAPBOX_CONFIG as { accessToken: string }).accessToken = '  pk.trimmed-token  '
      try {
        await openDialog(<MapSelector onLocationSelect={jest.fn()} />)
        // 搜索请求与地图实例使用同一个 trim 后的 Token，避免「搜索可用而地图认证失败」
        expect(mockMapConstructor).toHaveBeenCalledWith(
          expect.objectContaining({ accessToken: 'pk.trimmed-token' })
        )
      } finally {
        ;(MAPBOX_CONFIG as { accessToken: string }).accessToken = originalToken
      }
    })

    it('opens with a global view, NavigationControl and a draggable marker after search-driven flyTo; confirm commits once', async () => {
      mockSuggestLocations.mockResolvedValue([suggestion()])
      mockRetrieveLocation.mockResolvedValue({
        lat: 35.6586,
        lng: 139.7454,
        name: 'Tokyo Tower',
        address: 'Tokyo Tower, Tokyo, Japan',
      })
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      expect(mockMapConstructor).toHaveBeenCalledWith(
        expect.objectContaining({ center: [0, 0], zoom: 1.5, style: 'mapbox://styles/mapbox/streets-v12' })
      )
      expect(mockMapAddControl).toHaveBeenCalledTimes(1)
      expect(mockNavigationControl).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: /go to my location/i })).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeDisabled()
      expect(mockMarkerConstructor).not.toHaveBeenCalled()

      // 弹窗内搜索：选中后 flyTo 并落 Marker，不回填父级
      const search = within(dialog).getByRole('combobox', { name: 'Search' })
      fireEvent.change(search, { target: { value: 'Tokyo' } })
      await waitFor(() => {
        expect(mockSuggestLocations.mock.calls.some(([value]) => value === 'Tokyo')).toBe(true)
      })
      const dialogSearchCall = mockSuggestLocations.mock.calls.find(([value]) => value === 'Tokyo')!
      fireEvent.click(await within(dialog).findByRole('option', { name: /Tiananmen Square/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      expect(mockRetrieveLocation).toHaveBeenCalledWith(
        'mapbox-id-1',
        expect.objectContaining({ sessionToken: dialogSearchCall![1].sessionToken, language: 'en' })
      )

      await waitFor(() => expect(within(dialog).getByText('Tokyo Tower, Tokyo, Japan')).toBeInTheDocument())
      expect(mockMapFlyTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [139.7454, 35.6586], zoom: 15 })
      )
      expect(mockMarkerConstructor).toHaveBeenCalledTimes(1)
      expect(getLatestMarker().addTo).toHaveBeenCalledTimes(1)
      expect(getLatestMarker().setLngLat).toHaveBeenCalledWith([139.7454, 35.6586])
      expect(onLocationSelect).not.toHaveBeenCalled()
      expect(mockMapRemove).not.toHaveBeenCalled()

      const confirm = within(dialog).getByRole('button', { name: 'Confirm Selection' })
      expect(confirm).toBeEnabled()
      fireEvent.click(confirm)

      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenCalledWith({
        lat: 35.6586,
        lng: 139.7454,
        name: 'Tokyo Tower',
        address: 'Tokyo Tower, Tokyo, Japan',
      })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(mockMapRemove).toHaveBeenCalledTimes(1)
      expect(getLatestMarker().remove).toHaveBeenCalledTimes(1)
    })

    it('non-destructive map click: resolves in (lng, lat) order, keeps the dialog open and offers nearby candidates', async () => {
      const deferred = createDeferred<Location[]>()
      mockReverseGeocodeCandidates.mockImplementationOnce(() => deferred.promise)
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      await act(async () => {
        getClickHandler()({ lngLat: { lng: 116.3912, lat: 39.9075 } })
      })

      expect(mockReverseGeocodeCandidates).toHaveBeenCalledWith(
        116.3912,
        39.9075,
        expect.objectContaining({ language: 'en', signal: expect.any(AbortSignal) })
      )
      expect(within(dialog).getByRole('status')).toHaveTextContent('Resolving location…')
      expect(within(dialog).getByText('(39.907500, 116.391200)')).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeDisabled()
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([116.3912, 39.9075])

      await act(async () => {
        deferred.resolve([
          { lat: 39.9075, lng: 116.3912, name: 'Tiananmen Square', address: 'Tiananmen Square, Beijing, China' },
          { lat: 39.9042, lng: 116.4074, name: 'Beijing', address: 'Beijing, China' },
          { lat: 39.9, lng: 116.38, name: 'Zhongnanhai', address: 'Zhongnanhai, Beijing, China' },
          { lat: 39.95, lng: 116.4, name: 'Extra', address: 'Extra, Beijing, China' },
        ])
      })

      // 弹窗仍打开、地图未销毁、父级未回填
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(mockMapRemove).not.toHaveBeenCalled()
      expect(onLocationSelect).not.toHaveBeenCalled()
      expect(within(dialog).queryByRole('status')).not.toBeInTheDocument()
      expect(within(dialog).getByText('Tiananmen Square, Beijing, China')).toBeInTheDocument()
      expect(within(dialog).getByText('Nearby')).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Beijing' })).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Zhongnanhai' })).toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: 'Extra' })).not.toBeInTheDocument()

      // 一键切换附近候选：Marker/视野移动到候选坐标，无需再次反解析
      fireEvent.click(within(dialog).getByRole('button', { name: 'Beijing' }))
      expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1)
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([116.4074, 39.9042])
      expect(mockMapFlyTo).toHaveBeenLastCalledWith(expect.objectContaining({ center: [116.4074, 39.9042] }))

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenCalledWith({
        lat: 39.9042,
        lng: 116.4074,
        name: 'Beijing',
        address: 'Beijing, China',
      })
    })

    it('dragging the marker reverse geocodes the marker coordinates', async () => {
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)
      getClickHandler()({ lngLat: { lng: 139.65, lat: 35.6762 } })
      await waitFor(() => expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1))

      const dragRegistration = getLatestMarker().on.mock.calls.find(([event]) => event === 'dragend')
      expect(dragRegistration).toBeDefined()
      await act(async () => {
        dragRegistration![1]()
      })

      expect(mockReverseGeocodeCandidates).toHaveBeenLastCalledWith(
        139.7454,
        35.6586,
        expect.anything()
      )
      expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled()
    })

    it('cancels stale reverse requests when the map is clicked again and surfaces reverse errors with retry', async () => {
      const first = createDeferred<Location[]>()
      mockReverseGeocodeCandidates.mockImplementationOnce(() => first.promise)
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      await act(async () => {
        getClickHandler()({ lngLat: { lng: 1, lat: 1 } })
      })
      const firstSignal = mockReverseGeocodeCandidates.mock.calls[0][2].signal as AbortSignal

      mockReverseGeocodeCandidates.mockRejectedValueOnce(new Error('http 500'))
      await act(async () => {
        getClickHandler()({ lngLat: { lng: 2, lat: 2 } })
      })
      expect(firstSignal.aborted).toBe(true)

      const alert = await within(dialog).findByRole('alert')
      expect(alert).toHaveTextContent('Failed to resolve location, please retry')
      expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeDisabled()

      await act(async () => {
        first.resolve([EIFFEL])
      })
      expect(within(dialog).queryByText(EIFFEL.address)).not.toBeInTheDocument()

      mockReverseGeocodeCandidates.mockResolvedValueOnce([
        { lat: 2, lng: 2, name: 'Resolved', address: 'Resolved, Somewhere' },
      ])
      fireEvent.click(within(alert).getByRole('button', { name: 'Retry' }))
      await waitFor(() =>
        expect(within(dialog).getByText('Resolved, Somewhere')).toBeInTheDocument()
      )
      expect(mockReverseGeocodeCandidates).toHaveBeenLastCalledWith(2, 2, expect.anything())
      expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled()
    })

    it('allows confirming a coordinate-only location when the reverse response has no names', async () => {
      mockReverseGeocodeCandidates.mockResolvedValueOnce([
        { lat: 0, lng: 0, address: '0.000000, 0.000000' },
      ])
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      await act(async () => {
        getClickHandler()({ lngLat: { lng: 0, lat: 0 } })
      })
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled()
      )
      expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: 'Nearby' })).not.toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledWith({ lat: 0, lng: 0, address: '0.000000, 0.000000' })
    })

    it('re-opens on the currently selected coordinates when adjusting', async () => {
      const EIFFEL_EN: Location = { lat: 48.8584, lng: 2.2945, name: 'Eiffel Tower', address: 'Eiffel Tower, Paris, France' }
      const onLocationSelect = jest.fn()
      render(<StatefulMapSelector initial={EIFFEL_EN} onLocationSelect={onLocationSelect} />)

      expect(screen.getByText('Eiffel Tower, Paris, France')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /adjust on map/i }))
      const dialog = await screen.findByRole('dialog')
      await waitFor(() => expect(mockMapConstructor).toHaveBeenCalledTimes(1))

      expect(mockMapConstructor).toHaveBeenCalledWith(
        expect.objectContaining({ center: [2.2945, 48.8584], zoom: 12 })
      )
      expect(getLatestMarker().setLngLat).toHaveBeenCalledWith([2.2945, 48.8584])
      expect(within(dialog).getByText('Eiffel Tower, Paris, France')).toBeInTheDocument()

      // 取消：不回填父级，并销毁地图
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(onLocationSelect).not.toHaveBeenCalled()
      expect(mockMapRemove).toHaveBeenCalledTimes(1)
    })

    it('closes the suggestion dropdown with Escape first, then the dialog; and skips map creation when import resolves after close', async () => {
      mockSuggestLocations.mockResolvedValue([suggestion()])
      const { dialog } = await openDialog(<MapSelector onLocationSelect={jest.fn()} />)
      const search = within(dialog).getByRole('combobox', { name: 'Search' })

      fireEvent.change(search, { target: { value: 'Shib' } })
      await within(dialog).findByRole('option', { name: /Tiananmen Square/ })
      expect(screen.getByRole('listbox')).toBeInTheDocument()

      fireEvent.keyDown(search, { key: 'Escape' })
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      expect(search).toHaveValue('Shib')

      fireEvent.keyDown(search, { key: 'Escape' })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(mockMapRemove).toHaveBeenCalledTimes(1)

      // 关闭后才完成的动态导入不得再创建地图
      const deferred = createDeferred<MapboxMockPayload>()
      loadMapboxImpl = () => deferred.promise
      fireEvent.click(screen.getByRole('button', { name: /pick on map/i }))
      const reopened = await screen.findByRole('dialog')
      fireEvent.click(within(reopened).getByRole('button', { name: 'Close' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      await act(async () => {
        deferred.resolve(defaultMapboxPayload)
      })
      expect(mockMapConstructor).toHaveBeenCalledTimes(1)
    })

    it('shows a load failure instead of a broken canvas when mapbox-gl cannot load', async () => {
      loadMapboxImpl = () => Promise.reject(new Error('chunk load failed'))
      render(<MapSelector onLocationSelect={jest.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: /pick on map/i }))
      const dialog = await screen.findByRole('dialog')
      expect(await within(dialog).findByText('Failed to load the map, please try again later')).toBeInTheDocument()
      expect(mockMapConstructor).not.toHaveBeenCalled()
      expect(within(dialog).getByRole('button', { name: /go to my location/i })).toBeDisabled()
    })

    it('geolocates inside the dialog and only updates the draft', async () => {
      mockGeolocation(geolocationSuccess(35.6762, 139.6503))
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(within(dialog).getByRole('button', { name: /go to my location/i }))
      await waitFor(() => expect(onLocationSelect).not.toHaveBeenCalled())
      await waitFor(() =>
        expect(mockReverseGeocodeCandidates).toHaveBeenCalledWith(
          139.6503,
          35.6762,
          expect.objectContaining({ language: 'en' })
        )
      )
      expect(mockMapFlyTo).toHaveBeenCalledWith(
        expect.objectContaining({ center: [139.6503, 35.6762] })
      )
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled()
      )
      expect(onLocationSelect).not.toHaveBeenCalled()
    })
  })

  describe('AC-4: dialog cross-channel race protection (unified pick intent)', () => {
    const MAP_CLICK: Location = { lat: 2, lng: 1, name: 'Map Click', address: 'Map Click, Somewhere' }
    // 在线建议不与内置热门库重名，确保走 retrieve 而非本地匹配
    const SEARCH_PICK: Location = {
      lat: 35.6595,
      lng: 139.7005,
      name: 'Shibuya Crossing',
      address: 'Shibuya Crossing, Tokyo, Japan',
    }

    beforeEach(() => {
      mockSuggestLocations.mockResolvedValue([
        suggestion({ name: 'Shibuya Crossing', address: 'Shibuya Crossing, Tokyo, Japan' }),
      ])
      mockReverseGeocodeCandidates.mockResolvedValue([MAP_CLICK])
      mockRetrieveLocation.mockResolvedValue(SEARCH_PICK)
    })

    it('a stale retrieve resolving after a map click must not steal the draft back', async () => {
      const deferred = createDeferred<Location>()
      mockRetrieveLocation.mockImplementationOnce(() => deferred.promise)
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      const search = within(dialog).getByRole('combobox', { name: 'Search' })
      fireEvent.change(search, { target: { value: 'Shibuya' } })
      fireEvent.click(await within(dialog).findByRole('option', { name: /Shibuya Crossing/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      const retrieveSignal = mockRetrieveLocation.mock.calls[0][1].signal as AbortSignal

      // retrieve 未决时点击地图：开启新的意图
      await act(async () => {
        getClickHandler()({ lngLat: { lng: 1, lat: 2 } })
      })
      expect(retrieveSignal.aborted).toBe(true)
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled()
      )

      // 旧的 retrieve 后返回
      await act(async () => {
        deferred.resolve(SEARCH_PICK)
      })

      expect(within(dialog).getByText('Map Click, Somewhere')).toBeInTheDocument()
      expect(within(dialog).queryByText('Shibuya Crossing, Tokyo, Japan')).not.toBeInTheDocument()
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([1, 2])
      expect(mockMapFlyTo).not.toHaveBeenCalledWith(expect.objectContaining({ center: [139.7005, 35.6595] }))
      expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1)

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenCalledWith(MAP_CLICK)
    })

    it('a stale geolocation callback firing after a map click must not move the marker or the draft', async () => {
      const geolocation = geolocationDeferred()
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(within(dialog).getByRole('button', { name: /go to my location/i }))
      expect(within(dialog).getByRole('button', { name: /locating/i })).toBeDisabled()

      // 定位未决时点击地图
      await act(async () => {
        getClickHandler()({ lngLat: { lng: 1, lat: 2 } })
      })
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeEnabled()
      )
      expect(within(dialog).queryByRole('button', { name: /locating/i })).not.toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: /go to my location/i })).toBeEnabled()

      // 旧的浏览器定位回调后返回
      await act(async () => {
        geolocation.fireSuccess(35.6762, 139.6503)
      })

      expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1)
      expect(mockMapFlyTo).not.toHaveBeenCalled()
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([1, 2])
      expect(within(dialog).getByText('Map Click, Somewhere')).toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledWith(MAP_CLICK)
    })

    it('a stale geolocation callback firing after a nearby candidate switch must not override the candidate', async () => {
      const CANDIDATE: Location = { lat: 3, lng: 2, name: 'Nearby City', address: 'Nearby City, Somewhere' }
      const OTHER: Location = { lat: 4, lng: 3, name: 'Other Spot', address: 'Other Spot, Somewhere' }
      mockReverseGeocodeCandidates.mockResolvedValue([MAP_CLICK, CANDIDATE, OTHER])
      const geolocation = geolocationDeferred()
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      await act(async () => {
        getClickHandler()({ lngLat: { lng: 1, lat: 2 } })
      })
      fireEvent.click(await within(dialog).findByRole('button', { name: 'Nearby City' }))
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([2, 3])

      // 定位未决 → 再次切换候选
      fireEvent.click(within(dialog).getByRole('button', { name: /go to my location/i }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Other Spot' }))
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([3, 4])

      await act(async () => {
        geolocation.fireSuccess(35.6762, 139.6503)
      })

      expect(mockReverseGeocodeCandidates).toHaveBeenCalledTimes(1)
      expect(mockMapFlyTo).toHaveBeenCalledTimes(2)
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([3, 4])

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledWith(OTHER)
    })

    it('a stale geolocation callback firing after a search pick must not override the search result', async () => {
      const geolocation = geolocationDeferred()
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(within(dialog).getByRole('button', { name: /go to my location/i }))
      const search = within(dialog).getByRole('combobox', { name: 'Search' })
      fireEvent.change(search, { target: { value: 'Shibuya' } })
      fireEvent.click(await within(dialog).findByRole('option', { name: /Shibuya Crossing/ }))
      await waitFor(() => expect(within(dialog).getByText('Shibuya Crossing, Tokyo, Japan')).toBeInTheDocument())
      expect(within(dialog).queryByRole('button', { name: /locating/i })).not.toBeInTheDocument()

      await act(async () => {
        geolocation.fireSuccess(35.6762, 139.6503)
      })

      expect(mockReverseGeocodeCandidates).not.toHaveBeenCalled()
      expect(mockMapFlyTo).toHaveBeenCalledTimes(1)
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([139.7005, 35.6595])
      expect(within(dialog).queryByText('Map Click, Somewhere')).not.toBeInTheDocument()

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledWith(SEARCH_PICK)
    })

    it('a stale geolocation callback firing while a search retrieve is pending must not cancel or override the retrieve', async () => {
      const geolocation = geolocationDeferred()
      const retrieveDeferred = createDeferred<Location>()
      mockRetrieveLocation.mockImplementationOnce(() => retrieveDeferred.promise)
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      // 1. 浏览器定位保持未决
      fireEvent.click(within(dialog).getByRole('button', { name: /go to my location/i }))

      // 2. 选中在线建议：retrieve 启动前弹窗即登记新意图（定位回调失效），retrieve 保持未决
      const search = within(dialog).getByRole('combobox', { name: 'Search' })
      fireEvent.change(search, { target: { value: 'Shibuya' } })
      fireEvent.click(await within(dialog).findByRole('option', { name: /Shibuya Crossing/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      const retrieveSignal = mockRetrieveLocation.mock.calls[0][1].signal as AbortSignal
      expect(retrieveSignal.aborted).toBe(false)

      // 3. 较早的定位 success 回调此时才触发：必须被忽略，且不得取消较新的 retrieve
      await act(async () => {
        geolocation.fireSuccess(35.6762, 139.6503)
      })
      expect(retrieveSignal.aborted).toBe(false)
      expect(mockReverseGeocodeCandidates).not.toHaveBeenCalled()
      expect(mockMapFlyTo).not.toHaveBeenCalled()
      expect(within(dialog).queryByRole('button', { name: /locating/i })).not.toBeInTheDocument()

      // 4. retrieve 返回：草稿为搜索地点，「确认选择」才回填
      await act(async () => {
        retrieveDeferred.resolve(SEARCH_PICK)
      })
      expect(within(dialog).getByText('Shibuya Crossing, Tokyo, Japan')).toBeInTheDocument()
      expect(mockMapFlyTo).toHaveBeenCalledTimes(1)
      expect(getLatestMarker().setLngLat).toHaveBeenLastCalledWith([139.7005, 35.6595])

      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm Selection' }))
      expect(onLocationSelect).toHaveBeenCalledTimes(1)
      expect(onLocationSelect).toHaveBeenCalledWith(SEARCH_PICK)
    })

    it('aborts the pending reverse and retrieve when the dialog closes', async () => {
      const deferredReverse = createDeferred<Location[]>()
      mockReverseGeocodeCandidates.mockImplementationOnce(() => deferredReverse.promise)
      const deferredRetrieve = createDeferred<Location>()
      mockRetrieveLocation.mockImplementationOnce(() => deferredRetrieve.promise)
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      const search = within(dialog).getByRole('combobox', { name: 'Search' })
      fireEvent.change(search, { target: { value: 'Shibuya' } })
      fireEvent.click(await within(dialog).findByRole('option', { name: /Shibuya Crossing/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      const retrieveSignal = mockRetrieveLocation.mock.calls[0][1].signal as AbortSignal

      // retrieve 未决时点地图，再关闭弹窗
      await act(async () => {
        getClickHandler()({ lngLat: { lng: 1, lat: 2 } })
      })
      const reverseSignal = mockReverseGeocodeCandidates.mock.calls[0][2].signal as AbortSignal
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(retrieveSignal.aborted).toBe(true)
      expect(reverseSignal.aborted).toBe(true)

      await act(async () => {
        deferredReverse.resolve([MAP_CLICK])
        deferredRetrieve.resolve(SEARCH_PICK)
      })
      expect(onLocationSelect).not.toHaveBeenCalled()
    })

    it('clears the retrieve loading state when the query changes and ignores the stale retrieve', async () => {
      const deferred = createDeferred<Location>()
      mockRetrieveLocation.mockImplementationOnce(() => deferred.promise)
      const onLocationSelect = jest.fn()
      const { dialog } = await openDialog(<StatefulMapSelector onLocationSelect={onLocationSelect} />)

      const search = within(dialog).getByRole('combobox', { name: 'Search' }) as HTMLInputElement
      fireEvent.change(search, { target: { value: 'Shibuya' } })
      fireEvent.click(await within(dialog).findByRole('option', { name: /Shibuya Crossing/ }))
      await waitFor(() => expect(mockRetrieveLocation).toHaveBeenCalledTimes(1))
      // retrieve 进行中：显示加载图标，隐藏清空按钮
      expect(within(dialog).queryByRole('button', { name: 'Clear search' })).not.toBeInTheDocument()

      // 详情返回前继续输入
      fireEvent.change(search, { target: { value: 'Shibuya Crossing' } })
      await waitFor(() => expect(mockSuggestLocations).toHaveBeenCalledTimes(2))
      await waitFor(() =>
        expect(within(dialog).getByRole('option', { name: /Shibuya Crossing/ })).toBeInTheDocument()
      )
      // 加载态已清理：清空按钮重新可用，不会永久停留在加载图标
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: 'Clear search' })).toBeInTheDocument()
      )

      await act(async () => {
        deferred.resolve(SEARCH_PICK)
      })
      expect(onLocationSelect).not.toHaveBeenCalled()
      expect(search).toHaveValue('Shibuya Crossing')
      expect(mockReverseGeocodeCandidates).not.toHaveBeenCalled()
    })
  })

  describe('AC-5: live language switching', () => {
    it('updates card and dialog texts without changing the selected place name', async () => {
      document.cookie = 'locale=zh; path=/'
      const onLocationSelect = jest.fn()
      render(
        <>
          <LocaleControl />
          <StatefulMapSelector initial={EIFFEL} onLocationSelect={onLocationSelect} />
        </>
      )

      expect(await screen.findByText('埃菲尔铁塔')).toBeInTheDocument()
      expect(screen.getByText('已选择位置')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /在地图上微调/ }))
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText('在地图上选择地点')).toBeInTheDocument()

      // Dialog 打开时外部节点被 aria-hidden，这里按文本查找切换按钮
      fireEvent.click(screen.getByText('Switch to EN'))

      expect(screen.getByText('Select Location')).toBeInTheDocument()
      expect(screen.getByText('Adjust on Map')).toBeInTheDocument()
      expect(screen.getByText('Change Location')).toBeInTheDocument()
      expect(within(dialog).getByText('Choose a Location on the Map')).toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: 'Confirm Selection' })).toBeInTheDocument()
      // 卡片预览与弹窗预览各显示一次，专名保持不变
      expect(screen.getAllByText('埃菲尔铁塔')).toHaveLength(2)
      expect(screen.getAllByText('埃菲尔铁塔, 巴黎, 法国')).toHaveLength(2)
      expect(screen.queryByText('选择地点')).not.toBeInTheDocument()
      expect(screen.queryByText('地图选点')).not.toBeInTheDocument()
      expect(onLocationSelect).not.toHaveBeenCalled()
    })
  })
})
