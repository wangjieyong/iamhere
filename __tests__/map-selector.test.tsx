import React, { useState } from 'react'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import { MapSelector } from '@/components/ui/map-selector'
import { reverseGeocode, isMapboxConfigured } from '@/lib/mapbox'

const mockMapRemove = jest.fn()
const mockMapOn = jest.fn()
const mockMapConstructor = jest.fn(() => ({
  remove: mockMapRemove,
  on: mockMapOn,
}))

interface MapboxMockPayload {
  default: { Map: typeof mockMapConstructor }
  Map: typeof mockMapConstructor
}

const defaultMapboxPayload: MapboxMockPayload = {
  default: { Map: mockMapConstructor },
  Map: mockMapConstructor,
}

let loadMapboxImpl: () => Promise<MapboxMockPayload> = () =>
  Promise.resolve(defaultMapboxPayload)

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

jest.mock('mapbox-gl', () => ({
  __esModule: true,
  default: { Map: mockMapConstructor },
  Map: mockMapConstructor,
  then: (
    onFulfilled?: (value: MapboxMockPayload) => unknown,
    onRejected?: (reason: unknown) => unknown
  ) => loadMapboxImpl().then(onFulfilled, onRejected),
}))

jest.mock('@/lib/mapbox', () => ({
  geocodeSearch: jest.fn(),
  reverseGeocode: jest.fn(),
  MAPBOX_CONFIG: {
    accessToken: 'pk.test-mapbox-token',
    style: 'mapbox://styles/mapbox/streets-v12',
    defaultCenter: { lng: 0, lat: 0 },
    defaultZoom: 10,
    geocoding: {
      baseUrl: 'https://api.mapbox.com/geocoding/v5/mapbox.places',
      limit: 10,
      types: [],
      language: 'en',
    },
  },
  isMapboxConfigured: jest.fn(() => true),
}))

const mockReverseGeocode = reverseGeocode as jest.MockedFunction<typeof reverseGeocode>
const mockIsMapboxConfigured = isMapboxConfigured as jest.MockedFunction<typeof isMapboxConfigured>

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('MapSelector', () => {
  const originalGeolocation = window.navigator.geolocation

  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    loadMapboxImpl = () => Promise.resolve(defaultMapboxPayload)
    mockIsMapboxConfigured.mockReturnValue(true)
    jest.spyOn(console, 'error').mockImplementation(() => {})
    jest.spyOn(window, 'alert').mockImplementation(() => {})
  })

  afterEach(() => {
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      writable: true,
      value: originalGeolocation,
    })
    jest.restoreAllMocks()
  })

  describe('GPS current location reverse geocoding (AC-1)', () => {
    it('calls reverseGeocode strictly with (longitude, latitude) for East Asia coordinates', async () => {
      const mockGetCurrentPosition = jest.fn((success: PositionCallback) => {
        success({
          coords: {
            latitude: 39.9042,
            longitude: 116.4074,
            accuracy: 10,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        } as GeolocationPosition)
      })

      Object.defineProperty(window.navigator, 'geolocation', {
        configurable: true,
        writable: true,
        value: { getCurrentPosition: mockGetCurrentPosition },
      })

      mockReverseGeocode.mockResolvedValue({
        id: 'place-beijing',
        place_name: 'Tiananmen Square, Beijing, China',
        center: [116.4074, 39.9042],
        place_type: ['poi'],
        properties: {},
      })

      const onLocationSelect = jest.fn()
      render(<MapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(screen.getByRole('button', { name: 'Location' }))
      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))

      await waitFor(() => {
        expect(mockReverseGeocode).toHaveBeenCalledTimes(1)
      })

      expect(mockReverseGeocode).toHaveBeenCalledWith(116.4074, 39.9042)
      expect(onLocationSelect).toHaveBeenCalledWith({
        lat: 39.9042,
        lng: 116.4074,
        address: 'Tiananmen Square, Beijing, China',
        name: 'Current Location',
      })
    })

    it('handles negative coordinates in (longitude, latitude) order and formats coordinate fallback cleanly', async () => {
      const mockGetCurrentPosition = jest.fn((success: PositionCallback) => {
        success({
          coords: {
            latitude: 40.7128,
            longitude: -74.006,
            accuracy: 10,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        } as GeolocationPosition)
      })

      Object.defineProperty(window.navigator, 'geolocation', {
        configurable: true,
        writable: true,
        value: { getCurrentPosition: mockGetCurrentPosition },
      })

      mockReverseGeocode.mockResolvedValue(null)

      const onLocationSelect = jest.fn()
      const { rerender } = render(<MapSelector onLocationSelect={onLocationSelect} />)

      fireEvent.click(screen.getByRole('button', { name: 'Location' }))
      fireEvent.click(screen.getByRole('button', { name: /get current location/i }))

      await waitFor(() => {
        expect(mockReverseGeocode).toHaveBeenCalledWith(-74.006, 40.7128)
      })

      expect(onLocationSelect).toHaveBeenCalledWith({
        lat: 40.7128,
        lng: -74.006,
        address: '40.712800, -74.006000',
        name: 'Current Location',
      })

      rerender(
        <MapSelector
          onLocationSelect={onLocationSelect}
          selectedLocation={{
            lat: -33.8688,
            lng: 151.2093,
            address: '-33.868800, 151.209300',
            name: 'Map Selection',
          }}
        />
      )

      expect(screen.getByText('Location Selected')).toBeInTheDocument()
      expect(screen.getByText('Map Selection Location')).toBeInTheDocument()
    })
  })

  describe('Mapbox dynamic import and lifecycle safety (AC-2)', () => {
    it('initializes Mapbox map once deferred dynamic import resolves on first Map tab switch', async () => {
      const deferred = createDeferred<MapboxMockPayload>()
      loadMapboxImpl = () => deferred.promise

      render(<MapSelector onLocationSelect={jest.fn()} />)

      fireEvent.click(screen.getByRole('button', { name: 'Map' }))
      expect(mockMapConstructor).not.toHaveBeenCalled()

      await act(async () => {
        deferred.resolve(defaultMapboxPayload)
        await deferred.promise
      })

      await waitFor(() => {
        expect(mockMapConstructor).toHaveBeenCalledTimes(1)
      })
      expect(mockMapConstructor).toHaveBeenCalledWith(
        expect.objectContaining({
          style: 'mapbox://styles/mapbox/streets-v12',
          center: [116.4074, 39.9042],
          zoom: 10,
          accessToken: 'pk.test-mapbox-token',
        })
      )
    })

    it('cancels map creation if user switches away or unmounts before mapbox-gl resolves', async () => {
      const tabSwitchDeferred = createDeferred<MapboxMockPayload>()
      loadMapboxImpl = () => tabSwitchDeferred.promise

      const { unmount } = render(<MapSelector onLocationSelect={jest.fn()} />)

      fireEvent.click(screen.getByRole('button', { name: 'Map' }))
      fireEvent.click(screen.getByRole('button', { name: 'Search' }))

      await act(async () => {
        tabSwitchDeferred.resolve(defaultMapboxPayload)
        await tabSwitchDeferred.promise
      })

      expect(mockMapConstructor).not.toHaveBeenCalled()
      unmount()

      const unmountDeferred = createDeferred<MapboxMockPayload>()
      loadMapboxImpl = () => unmountDeferred.promise

      const secondRender = render(<MapSelector onLocationSelect={jest.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Map' }))
      secondRender.unmount()

      await act(async () => {
        unmountDeferred.resolve(defaultMapboxPayload)
        await unmountDeferred.promise
      })

      expect(mockMapConstructor).not.toHaveBeenCalled()
    })

    it('removes map instance on cleanup and re-initializes cleanly when reselecting location', async () => {
      mockReverseGeocode.mockResolvedValue({
        id: 'place-tokyo',
        place_name: 'Tokyo Tower, Tokyo, Japan',
        center: [139.7454, 35.6586],
        place_type: ['poi'],
        properties: {},
      })

      function StatefulMapHarness() {
        const [loc, setLoc] = useState<{
          lat: number
          lng: number
          address: string
          name?: string
        } | null>(null)
        return <MapSelector onLocationSelect={setLoc} selectedLocation={loc || undefined} />
      }

      const { unmount } = render(<StatefulMapHarness />)

      fireEvent.click(screen.getByRole('button', { name: 'Map' }))

      await waitFor(() => {
        expect(mockMapConstructor).toHaveBeenCalledTimes(1)
      })

      const clickRegistration = mockMapOn.mock.calls.find(([event]) => event === 'click')
      expect(clickRegistration).toBeDefined()
      const clickHandler = clickRegistration![1] as (e: {
        lngLat: { lng: number; lat: number }
      }) => Promise<void>

      await act(async () => {
        await clickHandler({ lngLat: { lng: 139.7454, lat: 35.6586 } })
      })

      expect(mockReverseGeocode).toHaveBeenCalledWith(139.7454, 35.6586)
      expect(mockMapRemove).toHaveBeenCalledTimes(1)
      expect(screen.getByText('Tokyo Tower, Tokyo, Japan')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: /reselect location/i }))

      await waitFor(() => {
        expect(mockMapConstructor).toHaveBeenCalledTimes(2)
      })

      unmount()
      expect(mockMapRemove).toHaveBeenCalledTimes(2)
    })

    it('renders fallback notice and does not initialize Mapbox when token is not configured', async () => {
      mockIsMapboxConfigured.mockReturnValue(false)

      render(<MapSelector onLocationSelect={jest.fn()} />)
      fireEvent.click(screen.getByRole('button', { name: 'Map' }))

      expect(
        screen.getByText('Map functionality requires Mapbox configuration')
      ).toBeInTheDocument()
      expect(mockMapConstructor).not.toHaveBeenCalled()
    })
  })
})
