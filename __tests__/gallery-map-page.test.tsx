import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { getSession, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import GalleryPage from '@/app/gallery/page'
import { getMapboxAccessToken, isMapboxConfigured } from '@/lib/mapbox'

jest.mock('@/lib/mapbox', () => ({
  ...jest.requireActual('@/lib/mapbox'),
  isMapboxConfigured: jest.fn(),
  getMapboxAccessToken: jest.fn(),
}))

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  getSession: jest.fn(),
  signOut: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
}))

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

interface FakeMapRecord {
  options: Record<string, unknown>
  handlers: Record<string, Set<(...args: unknown[]) => void>>
  zoom: number
  center: { lng: number; lat: number }
  removed: boolean
  resizeCount: number
  fitBoundsCalls: unknown[][]
  jumpToCalls: unknown[][]
  easeToCalls: unknown[][]
  zoomInCount: number
  zoomOutCount: number
  emit: (event: string, payload?: unknown) => void
}

const mapRecords: FakeMapRecord[] = []
let mapConstructorShouldThrow = false
let customProjector: ((lngLat: [number, number]) => { x: number; y: number }) | null = null
let onFitBounds: ((record: FakeMapRecord, args: unknown[]) => void) | null = null

function mercatorX(lng: number): number {
  return (lng + 180) / 360
}

function mercatorY(lat: number): number {
  const clamped = Math.max(-85.05112878, Math.min(85.05112878, lat))
  const sin = Math.sin((clamped * Math.PI) / 180)
  return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)
}

function applyMercatorFitBounds(
  record: FakeMapRecord,
  args: unknown[],
  viewport: { width: number; height: number }
) {
  const [[west, south], [east, north]] = args[0] as [[number, number], [number, number]]
  const opts = (args[1] ?? {}) as { padding?: number; maxZoom?: number }
  const padding = typeof opts.padding === 'number' ? opts.padding : 0
  const maxZoom = typeof opts.maxZoom === 'number' ? opts.maxZoom : 12

  const availW = Math.max(1, viewport.width - padding * 2)
  const availH = Math.max(1, viewport.height - padding * 2)

  const dx = Math.abs(mercatorX(east) - mercatorX(west))
  const dy = Math.abs(mercatorY(south) - mercatorY(north))

  const zoomX = dx > 0 ? Math.log2(availW / (512 * dx)) : maxZoom
  const zoomY = dy > 0 ? Math.log2(availH / (512 * dy)) : maxZoom
  const zoom = Math.min(maxZoom, zoomX, zoomY)

  record.center = { lng: (west + east) / 2, lat: (south + north) / 2 }
  record.zoom = zoom
}

function parseMarkerPosition(wrapper: HTMLElement): { x: number; y: number } {
  const match = wrapper.style.transform.match(
    /translate3d\(\s*([+-]?\d+(?:\.\d+)?)px,\s*([+-]?\d+(?:\.\d+)?)px/
  )
  if (!match) {
    throw new Error(`Unexpected marker transform: ${wrapper.style.transform}`)
  }
  return {
    x: Number.parseFloat(match[1]),
    y: Number.parseFloat(match[2]),
  }
}

function createWebMercatorProjector(
  getRecord: () => FakeMapRecord,
  viewport: { width: number; height: number },
  projectedCalls?: [number, number][]
) {
  return (lngLat: [number, number]) => {
    projectedCalls?.push(lngLat)
    const record = getRecord()
    const worldSize = 512 * Math.pow(2, record.zoom)
    const x =
      viewport.width / 2 + (mercatorX(lngLat[0]) - mercatorX(record.center.lng)) * worldSize
    const y =
      viewport.height / 2 + (mercatorY(lngLat[1]) - mercatorY(record.center.lat)) * worldSize
    return { x, y }
  }
}

jest.mock('mapbox-gl', () => {
  class MockMap {
    private record: FakeMapRecord

    constructor(options: Record<string, unknown>) {
      if (mapConstructorShouldThrow) {
        throw new Error('WebGL context unavailable')
      }
      const centerArr = (options.center as [number, number]) || [0, 0]
      const record: FakeMapRecord = {
        options,
        handlers: {},
        zoom: typeof options.zoom === 'number' ? options.zoom : 2,
        center: { lng: centerArr[0], lat: centerArr[1] },
        removed: false,
        resizeCount: 0,
        fitBoundsCalls: [],
        jumpToCalls: [],
        easeToCalls: [],
        zoomInCount: 0,
        zoomOutCount: 0,
        emit: (event: string, payload?: unknown) => {
          record.handlers[event]?.forEach((fn) => fn(payload))
        },
      }
      this.record = record
      mapRecords.push(record)
    }

    on(event: string, handler: (...args: unknown[]) => void) {
      if (!this.record.handlers[event]) {
        this.record.handlers[event] = new Set()
      }
      this.record.handlers[event].add(handler)
      if (event === 'load') {
        queueMicrotask(() => {
          if (!this.record.removed) {
            handler()
          }
        })
      }
      return this
    }

    off(event: string, handler: (...args: unknown[]) => void) {
      this.record.handlers[event]?.delete(handler)
      return this
    }

    project(lngLat: [number, number]) {
      if (customProjector) {
        return customProjector(lngLat)
      }
      // Deterministic linear projection into 800x600 viewport
      return {
        x: 400 + lngLat[0] * 2,
        y: 300 - lngLat[1] * 2,
      }
    }

    getCenter() {
      return this.record.center
    }

    getZoom() {
      return this.record.zoom
    }

    getMaxZoom() {
      return 22
    }

    fitBounds(...args: unknown[]) {
      this.record.fitBoundsCalls.push(args)
      onFitBounds?.(this.record, args)
    }

    jumpTo(opts: { center?: [number, number]; zoom?: number }) {
      this.record.jumpToCalls.push([opts])
      if (opts.center) {
        this.record.center = { lng: opts.center[0], lat: opts.center[1] }
      }
      if (typeof opts.zoom === 'number') {
        this.record.zoom = opts.zoom
      }
    }

    easeTo(opts: { center?: [number, number]; zoom?: number }) {
      this.record.easeToCalls.push([opts])
      if (opts.center) {
        this.record.center = { lng: opts.center[0], lat: opts.center[1] }
      }
      if (typeof opts.zoom === 'number') {
        this.record.zoom = opts.zoom
      }
    }

    zoomIn() {
      this.record.zoomInCount += 1
      this.record.zoom += 1
    }

    zoomOut() {
      this.record.zoomOutCount += 1
      this.record.zoom -= 1
    }

    resize() {
      this.record.resizeCount += 1
    }

    remove() {
      this.record.removed = true
    }
  }

  return {
    __esModule: true,
    default: { Map: MockMap },
    Map: MockMap,
  }
})

const mockUseSession = useSession as jest.Mock
const mockUseRouter = useRouter as jest.Mock

function createJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: () => 'application/json',
    },
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

function makeGridPhoto(id: string, location: string, lat: number | null, lng: number | null, createdAt: string) {
  return {
    id,
    imageUrl: `/api/gallery/${id}/image?v=2`,
    thumbnailUrl: `/api/gallery/${id}/image?v=2&w=480`,
    prompt: `Prompt for ${id}`,
    location,
    locationLat: lat,
    locationLng: lng,
    createdAt,
  }
}

function makeMapPhoto(id: string, location: string, lat: number, lng: number, createdAt: string) {
  return {
    id,
    location,
    locationLat: lat,
    locationLng: lng,
    thumbnailUrl: `/api/gallery/${id}/image?v=2&w=480`,
    createdAt,
  }
}

describe('GalleryPage My Travel Map (AC-01 ~ AC-07)', () => {
  let mockFetch: jest.Mock
  let alertSpy: jest.SpyInstance
  let scrollToSpy: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    mapRecords.length = 0
    mapConstructorShouldThrow = false
    customProjector = null
    onFitBounds = null
    document.cookie = 'locale=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'

    ;(isMapboxConfigured as jest.Mock).mockReturnValue(true)
    ;(getMapboxAccessToken as jest.Mock).mockReturnValue('pk.test-token')

    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      value: 800,
    })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      value: 600,
    })

    mockUseRouter.mockReturnValue({
      push: jest.fn(),
      replace: jest.fn(),
      back: jest.fn(),
      prefetch: jest.fn(),
    })

    mockUseSession.mockReturnValue({
      data: { user: { id: 'user-1', name: 'Traveler', email: 'traveler@example.com' } },
      status: 'authenticated',
    })
    ;(getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })

    mockFetch = jest.fn().mockResolvedValue(createJsonResponse({}))
    global.fetch = mockFetch as unknown as typeof fetch

    alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {})
    scrollToSpy = jest.spyOn(window, 'scrollTo').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('AC-01 & AC-07: lazily loads map only on switch, preserves grid data/scroll and single map instance across >5 toggles', async () => {
    const page1 = Array.from({ length: 12 }, (_, i) =>
      makeGridPhoto(`img-${i + 1}`, `City ${i + 1}`, 10 + i, 20 + i, `2026-02-${String(28 - i).padStart(2, '0')}T10:00:00.000Z`)
    )
    const page2 = Array.from({ length: 12 }, (_, i) =>
      makeGridPhoto(`img-${i + 13}`, `City ${i + 13}`, 25 + i, 35 + i, `2026-01-${String(28 - i).padStart(2, '0')}T10:00:00.000Z`)
    )
    const all30MapItems = Array.from({ length: 30 }, (_, i) =>
      makeMapPhoto(`img-${i + 1}`, `City ${i + 1}`, -30 + i * 2, -100 + i * 6, `2026-02-01T00:${String(30 - i).padStart(2, '0')}:00.000Z`)
    )

    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({ images: page1, total: 32, page: 1, limit: 12, totalPages: 3, hasMore: true })
      }
      if (url === '/api/gallery?page=2&limit=12') {
        return createJsonResponse({ images: page2, total: 32, page: 2, limit: 12, totalPages: 3, hasMore: true })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({ images: all30MapItems, total: 32, mappedCount: 30, unmappedCount: 2 })
      }
      return createJsonResponse({})
    })

    render(<GalleryPage />)

    // Default view is Grid with original title, NO map fetch and NO Mapbox instantiation
    expect(await screen.findByText('City 1')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My AI Travel Works')
    expect(mockFetch.mock.calls.some(([url]) => url === '/api/gallery/map')).toBe(false)
    expect(mapRecords).toHaveLength(0)

    // Load page 2 -> 24 cards loaded
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    expect(await screen.findByText('City 24')).toBeInTheDocument()

    // Simulate scroll down in Grid
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 420 })

    // Switch to Map -> title changes, fetches /api/gallery/map once, initializes 1 light-v11 Map
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My Travel Map')
    expect(await screen.findByTestId('gallery-map-container')).toBeInTheDocument()
    expect(screen.getByTestId('gallery-map-stats')).toHaveTextContent('30 photos pinned on the map')
    expect(screen.getByTestId('gallery-map-stats')).toHaveTextContent('2 more records not shown on the map')

    await waitFor(() => expect(mapRecords).toHaveLength(1))
    expect(mapRecords[0].options.style).toBe('mapbox://styles/mapbox/light-v11')
    expect(mapRecords[0].options.projection).toBe('mercator')
    expect(mapRecords[0].options.renderWorldCopies).toBe(true)
    expect(mapRecords[0].fitBoundsCalls.length).toBeGreaterThanOrEqual(1)
    const initialFitCount = mapRecords[0].fitBoundsCalls.length

    // Toggle Grid <-> Map 6 times -> single instance preserved, no extra fitBounds, scroll restored, resize called
    for (let i = 0; i < 6; i += 1) {
      fireEvent.click(screen.getByTestId('gallery-view-grid'))
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My AI Travel Works')
      expect(screen.getByText('City 24')).toBeInTheDocument()
      expect(scrollToSpy).toHaveBeenCalledWith(0, 420)

      fireEvent.click(screen.getByTestId('gallery-view-map'))
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My Travel Map')
    }

    expect(mapRecords).toHaveLength(1)
    expect(mapRecords[0].removed).toBe(false)
    expect(mapRecords[0].resizeCount).toBeGreaterThanOrEqual(6)
    expect(mapRecords[0].fitBoundsCalls.length).toBe(initialFitCount)
    expect(mockFetch.mock.calls.filter(([url]) => url === '/api/gallery/map')).toHaveLength(1)
  })

  it('AC-03 & AC-04: handles same-location 3 photos, cluster zoom/list at max zoom, Fit All, and on-demand detail for photo not loaded in grid', async () => {
    const gridPage1 = [
      makeGridPhoto('paris-3', 'Paris · Eiffel Tower', 48.8584, 2.2945, '2026-02-03T10:00:00.000Z'),
    ]
    const mapItems = [
      makeMapPhoto('paris-3', 'Paris · Eiffel Tower', 48.8584, 2.2945, '2026-02-03T10:00:00.000Z'),
      makeMapPhoto('paris-2', 'Paris · Eiffel Tower', 48.8584, 2.2945, '2026-02-02T10:00:00.000Z'),
      makeMapPhoto('paris-1', 'Paris · Eiffel Tower', 48.8584, 2.2945, '2026-02-01T10:00:00.000Z'),
      makeMapPhoto('tokyo-25', 'Tokyo Tower', 35.6586, 139.7454, '2026-01-15T10:00:00.000Z'),
    ]

    // Project Paris to (200, 200) and Tokyo to (600, 200) so they do not cluster together
    customProjector = ([lng]) => (lng < 50 ? { x: 200, y: 200 } : { x: 600, y: 200 })

    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({ images: gridPage1, total: 4, page: 1, limit: 12, totalPages: 1, hasMore: false })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({ images: mapItems, total: 4, mappedCount: 4, unmappedCount: 0 })
      }
      if (url === '/api/gallery/tokyo-25') {
        return createJsonResponse({
          id: 'tokyo-25',
          location: 'Tokyo Tower',
          prompt: 'Neon night at Tokyo Tower',
          createdAt: '2026-01-15T10:00:00.000Z',
          imageUrl: '/api/gallery/tokyo-25/image?v=2',
        })
      }
      if (url === '/api/gallery/paris-2') {
        return createJsonResponse({
          id: 'paris-2',
          location: 'Paris · Eiffel Tower',
          prompt: 'Morning coffee near Eiffel Tower',
          createdAt: '2026-02-02T10:00:00.000Z',
          imageUrl: '/api/gallery/paris-2/image?v=2',
        })
      }
      return createJsonResponse({})
    })

    render(<GalleryPage />)
    expect(await screen.findByText('Paris · Eiffel Tower')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    await screen.findByTestId('gallery-map-container')

    // Same-location 3 photos -> badge shows 3, cover is newest (paris-3)
    const parisMarker = await screen.findByTestId('map-marker-loc:48.8584,2.2945')
    expect(screen.getByTestId('map-marker-badge-loc:48.8584,2.2945')).toHaveTextContent('3')
    expect(within(parisMarker).getByRole('img')).toHaveAttribute('src', '/api/gallery/paris-3/image?v=2&w=480')

    // Click multi-photo marker -> opens popover with 3 thumbnails in newest-first order
    fireEvent.click(parisMarker)
    const popover = await screen.findByTestId('gallery-map-popover')
    const thumbButtons = within(popover).getAllByTestId(/^map-popover-item-/)
    expect(thumbButtons.map((el) => el.getAttribute('data-testid'))).toEqual([
      'map-popover-item-paris-3',
      'map-popover-item-paris-2',
      'map-popover-item-paris-1',
    ])

    // Click paris-2 (not loaded in grid) -> fetches detail on demand and shows prompt
    fireEvent.click(screen.getByTestId('map-popover-item-paris-2'))
    const modal = await screen.findByTestId('gallery-detail-modal')
    expect(await within(modal).findByText('Morning coffee near Eiffel Tower')).toBeInTheDocument()
    expect(within(modal).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()

    // Close detail -> popover remains open!
    fireEvent.click(within(modal).getByRole('button', { name: 'Close' }))
    expect(screen.queryByTestId('gallery-detail-modal')).not.toBeInTheDocument()
    expect(screen.getByTestId('gallery-map-popover')).toBeInTheDocument()

    // Click single-photo Tokyo marker (not in grid) -> opens detail directly via /api/gallery/tokyo-25
    const tokyoMarker = screen.getByTestId('map-marker-loc:35.6586,139.7454')
    expect(screen.queryByTestId('map-marker-badge-loc:35.6586,139.7454')).not.toBeInTheDocument()
    fireEvent.click(tokyoMarker)
    const tokyoModal = await screen.findByTestId('gallery-detail-modal')
    expect(await within(tokyoModal).findByText('Neon night at Tokyo Tower')).toBeInTheDocument()
    fireEvent.click(within(tokyoModal).getByRole('button', { name: 'Close' }))

    // Fit All button triggers fitBounds
    const fitCountBefore = mapRecords[0].fitBoundsCalls.length
    fireEvent.click(screen.getByTestId('gallery-map-fit-all'))
    expect(mapRecords[0].fitBoundsCalls.length).toBe(fitCountBefore + 1)

    // Multi-location cluster: project both locations within 20px of each other
    customProjector = ([lng]) => (lng < 50 ? { x: 300, y: 300 } : { x: 315, y: 300 })
    mapRecords[0].zoom = 5
    await act(async () => {
      mapRecords[0].emit('move')
      await new Promise((r) => setTimeout(r, 20))
    })

    const clusterMarker = await screen.findByTestId('map-marker-cluster:48.8584,2.2945')
    expect(screen.getByTestId('map-marker-badge-cluster:48.8584,2.2945')).toHaveTextContent('4')

    // At zoom 5 -> clicking cluster eases to zoom > 5
    fireEvent.click(clusterMarker)
    expect(mapRecords[0].easeToCalls.length).toBeGreaterThanOrEqual(1)
    expect(mapRecords[0].zoom).toBeGreaterThan(5)

    // At max zoom 16 -> clicking still-overlapping cluster opens full list of all 4 photos
    mapRecords[0].zoom = 16
    fireEvent.click(clusterMarker)
    const clusterPopover = await screen.findByTestId('gallery-map-popover')
    expect(within(clusterPopover).getAllByTestId(/^map-popover-item-/)).toHaveLength(4)
  })

  it('AC-05: syncs map on grid deletion (3->2->1->0, cover swap, badge hide, pin remove) and avoids pagination offset skip', async () => {
    // 24 loaded across 2 pages + 1 more on server (total 25), first 3 share Paris coords
    const page1 = [
      makeGridPhoto('paris-3', 'Paris', 48.8584, 2.2945, '2026-02-25T10:00:00.000Z'),
      makeGridPhoto('paris-2', 'Paris', 48.8584, 2.2945, '2026-02-24T10:00:00.000Z'),
      makeGridPhoto('paris-1', 'Paris', 48.8584, 2.2945, '2026-02-23T10:00:00.000Z'),
      ...Array.from({ length: 9 }, (_, i) =>
        makeGridPhoto(`g-${i + 4}`, `Place ${i + 4}`, null, null, `2026-02-${String(22 - i).padStart(2, '0')}T10:00:00.000Z`)
      ),
    ]
    const page2 = Array.from({ length: 12 }, (_, i) =>
      makeGridPhoto(`g-${i + 13}`, `Place ${i + 13}`, null, null, `2026-02-${String(12 - i).padStart(2, '0')}T10:00:00.000Z`)
    )
    const item25 = makeGridPhoto('g-25', 'Former Twenty-Fifth', null, null, '2026-01-01T10:00:00.000Z')

    const mapItems = [
      makeMapPhoto('paris-3', 'Paris', 48.8584, 2.2945, '2026-02-25T10:00:00.000Z'),
      makeMapPhoto('paris-2', 'Paris', 48.8584, 2.2945, '2026-02-24T10:00:00.000Z'),
      makeMapPhoto('paris-1', 'Paris', 48.8584, 2.2945, '2026-02-23T10:00:00.000Z'),
    ]

    let deletedCount = 0
    mockFetch.mockImplementation(async (url: string, options?: RequestInit) => {
      if (options?.method === 'DELETE') {
        deletedCount += 1
        return createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200)
      }
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({ images: page1, total: 25, page: 1, limit: 12, totalPages: 3, hasMore: true })
      }
      if (url === '/api/gallery?page=2&limit=12') {
        // After deleting 1 item from page 1, server's page 2 shifts so item25 is now at slot 24!
        const shiftedPage2 = deletedCount > 0 ? [...page2.slice(1), item25] : page2
        return createJsonResponse({
          images: shiftedPage2,
          total: 25 - deletedCount,
          page: 2,
          limit: 12,
          totalPages: 2,
          hasMore: deletedCount === 0,
        })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({ images: mapItems, total: 25, mappedCount: 3, unmappedCount: 22 })
      }
      return createJsonResponse({})
    })

    const setItemSpy = jest.spyOn(Storage.prototype, 'setItem')

    render(<GalleryPage />)
    expect(await screen.findAllByText('Paris')).toHaveLength(3)

    // Load page 2 (24 items loaded, total 25)
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    expect(await screen.findByText('Place 24')).toBeInTheDocument()

    // Open Map so map snapshot is cached (3 mapped, 22 unmapped)
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    await screen.findByTestId('map-marker-loc:48.8584,2.2945')
    expect(screen.getByTestId('map-marker-badge-loc:48.8584,2.2945')).toHaveTextContent('3')

    // Return to Grid and delete paris-3 (cover)
    fireEvent.click(screen.getByTestId('gallery-view-grid'))
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )
    await waitFor(() => expect(screen.getAllByText('Paris')).toHaveLength(2))

    // Cross-tab storage broadcast occurred, without remounting or refetching /api/gallery/map
    expect(setItemSpy).toHaveBeenCalledWith(
      'private-image-session-changed',
      expect.stringMatching(/^refresh:/)
    )
    expect(mockFetch.mock.calls.filter(([url]) => url === '/api/gallery/map')).toHaveLength(1)

    // Load More now fetches page=2 (gap fill, NOT page=3!) and loads Former Twenty-Fifth
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    expect(await screen.findByText('Former Twenty-Fifth')).toBeInTheDocument()
    expect(mockFetch.mock.calls.some(([url]) => url === '/api/gallery?page=3&limit=12')).toBe(false)

    // Check Map: cover switched to paris-2, badge is 2
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    const marker2 = screen.getByTestId('map-marker-loc:48.8584,2.2945')
    expect(within(marker2).getByRole('img')).toHaveAttribute('src', '/api/gallery/paris-2/image?v=2&w=480')
    expect(screen.getByTestId('map-marker-badge-loc:48.8584,2.2945')).toHaveTextContent('2')

    // Delete paris-2 -> only paris-1 remains, badge hidden
    fireEvent.click(screen.getByTestId('gallery-view-grid'))
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )
    await waitFor(() => expect(screen.getAllByText('Paris')).toHaveLength(1))

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    const marker1 = screen.getByTestId('map-marker-loc:48.8584,2.2945')
    expect(within(marker1).getByRole('img')).toHaveAttribute('src', '/api/gallery/paris-1/image?v=2&w=480')
    expect(screen.queryByTestId('map-marker-badge-loc:48.8584,2.2945')).not.toBeInTheDocument()

    // Delete paris-1 -> 0 mapped items, shows no-location state
    fireEvent.click(screen.getByTestId('gallery-view-grid'))
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )
    await waitFor(() => expect(screen.queryByText('Paris')).not.toBeInTheDocument())

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(screen.getByTestId('gallery-map-no-location')).toBeInTheDocument()
  })

  it('AC-06 & AC-07: handles all-unmapped empty state, map API failure + retry, thumbnail fallback, detail 404, and account-switch abort', async () => {
    // 1. All unmapped -> shows empty-no-location prompt without instantiating Mapbox
    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({
          images: [makeGridPhoto('u1', 'Unknown', null, null, '2026-02-01T10:00:00.000Z')],
          total: 1,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasMore: false,
        })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({ images: [], total: 1, mappedCount: 0, unmappedCount: 1 })
      }
      return createJsonResponse({})
    })

    const { unmount } = render(<GalleryPage />)
    expect(await screen.findByText('Unknown')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-no-location')).toHaveTextContent(
      'No photos available to display on the map'
    )
    expect(mapRecords).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: 'Back to Grid' }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My AI Travel Works')
    unmount()

    // 2. Map fetch error -> retry -> thumbnail error placeholder -> detail 404 alert & refresh
    let mapCalls = 0
    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({
          images: [makeGridPhoto('grid-only', 'Rome', 41.9, 12.5, '2026-02-01T10:00:00.000Z')],
          total: 2,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasMore: false,
        })
      }
      if (url === '/api/gallery/map') {
        mapCalls += 1
        if (mapCalls === 1) {
          return createJsonResponse({ success: false, error: { code: 'GALLERY_UNAVAILABLE' } }, 503)
        }
        return createJsonResponse({
          images: [makeMapPhoto('gone-photo', 'Lisbon', 38.7223, -9.1393, '2026-02-01T10:00:00.000Z')],
          total: 1,
          mappedCount: 1,
          unmappedCount: 0,
        })
      }
      if (url === '/api/gallery/gone-photo') {
        return createJsonResponse({ success: false, error: { code: 'NOT_FOUND' } }, 404)
      }
      return createJsonResponse({})
    })

    const view2 = render(<GalleryPage />)
    expect(await screen.findByText('Rome')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('gallery-view-map'))

    const errBox = await screen.findByTestId('gallery-map-fetch-error')
    fireEvent.click(within(errBox).getByRole('button', { name: 'Retry' }))

    const marker = await screen.findByTestId('map-marker-loc:38.7223,-9.1393')
    // Simulate thumbnail failure -> renders clickable placeholder icon
    fireEvent.error(within(marker).getByRole('img'))
    expect(screen.getByTestId('map-marker-placeholder-gone-photo')).toBeInTheDocument()

    // Clicking placeholder still opens detail -> 404 triggers alert & refresh
    fireEvent.click(marker)
    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith('Image not found or has been deleted')
    })
    view2.unmount()

    // 3. Account switch aborts in-flight /api/gallery/map request and never renders Account A's data
    let resolveAccountAMap!: (value: unknown) => void
    let mapSignalA: AbortSignal | undefined
    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return Promise.resolve(
          createJsonResponse({
            images: [makeGridPhoto('item-1', 'Account View', 10, 10, '2026-02-01T10:00:00.000Z')],
            total: 1,
            page: 1,
            limit: 12,
            totalPages: 1,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/map') {
        mapSignalA = options?.signal ?? undefined
        return new Promise((resolve) => {
          resolveAccountAMap = resolve
        })
      }
      return Promise.resolve(createJsonResponse({}))
    })

    const { rerender } = render(<GalleryPage />)
    expect(await screen.findByText('Account View')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(screen.getByTestId('gallery-map-skeleton')).toBeInTheDocument()

    // Switch to user-2 while Account A's map request is pending
    mockUseSession.mockReturnValue({
      data: { user: { id: 'user-2', name: 'Other', email: 'other@example.com' } },
      status: 'authenticated',
    })
    ;(getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-2' } })
    rerender(<GalleryPage />)

    expect(mapSignalA?.aborted).toBe(true)

    await act(async () => {
      resolveAccountAMap(
        createJsonResponse({
          images: [makeMapPhoto('secret-a', 'Secret A Place', 40, 40, '2026-02-01T10:00:00.000Z')],
          total: 1,
          mappedCount: 1,
          unmappedCount: 0,
        })
      )
    })

    expect(screen.queryByTestId('map-marker-loc:40,40')).not.toBeInTheDocument()
  })

  it('AC-06: shows retry and Back to Grid when Mapbox token is missing or Map constructor throws, and recovers on retry', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({
          images: [makeGridPhoto('p1', 'Kyoto', 35.0116, 135.7681, '2026-02-01T10:00:00.000Z')],
          total: 1,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasMore: false,
        })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({
          images: [makeMapPhoto('p1', 'Kyoto', 35.0116, 135.7681, '2026-02-01T10:00:00.000Z')],
          total: 1,
          mappedCount: 1,
          unmappedCount: 0,
        })
      }
      return createJsonResponse({})
    })

    // 1. Missing token
    ;(isMapboxConfigured as jest.Mock).mockReturnValue(false)
    const { unmount } = render(<GalleryPage />)
    expect(await screen.findByText('Kyoto')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-error')).toBeInTheDocument()
    expect(mapRecords).toHaveLength(0)

    // Fix token and click Retry -> map initializes successfully
    ;(isMapboxConfigured as jest.Mock).mockReturnValue(true)
    fireEvent.click(within(screen.getByTestId('gallery-map-error')).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByTestId('gallery-map-container')).toBeInTheDocument()
    expect(mapRecords).toHaveLength(1)
    unmount()

    // 2. Mapbox constructor throws -> shows error with Retry and Back to Grid
    mapRecords.length = 0
    mapConstructorShouldThrow = true
    render(<GalleryPage />)
    expect(await screen.findByText('Kyoto')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-error')).toBeInTheDocument()

    mapConstructorShouldThrow = false
    fireEvent.click(within(screen.getByTestId('gallery-map-error')).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByTestId('gallery-map-container')).toBeInTheDocument()
    expect(mapRecords).toHaveLength(1)
  })

  it('FR-06 & AC-07 regression: 404 refresh taking over an in-flight Load More restores pagination, blocks stale resurrection, and provides retry on refresh failure', async () => {
    const all30 = Array.from({ length: 30 }, (_, i) =>
      makeGridPhoto(
        `img-${i + 1}`,
        `City ${i + 1}`,
        10 + i,
        20 + i,
        `2026-02-${String(30 - i).padStart(2, '0')}T10:00:00.000Z`
      )
    )
    const remaining29 = all30.slice(1) // img-1 deleted elsewhere

    // Part A: refresh succeeds before stale page-2 response resolves
    let page1Calls = 0
    let page2Calls = 0
    let resolveStalePage2!: (value: unknown) => void

    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        page1Calls += 1
        if (page1Calls === 1) {
          return Promise.resolve(
            createJsonResponse({
              images: all30.slice(0, 12),
              total: 30,
              page: 1,
              limit: 12,
              totalPages: 3,
              hasMore: true,
            })
          )
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining29.slice(0, 12),
            total: 29,
            page: 1,
            limit: 12,
            totalPages: 3,
            hasMore: true,
          })
        )
      }
      if (url === '/api/gallery?page=2&limit=12') {
        page2Calls += 1
        if (page2Calls === 1) {
          return new Promise((resolve) => {
            resolveStalePage2 = resolve
          })
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining29.slice(12, 24),
            total: 29,
            page: 2,
            limit: 12,
            totalPages: 3,
            hasMore: true,
          })
        )
      }
      if (url === '/api/gallery/img-1/image?v=2&download=1') {
        return Promise.resolve(
          createJsonResponse({ success: false, error: { code: 'NOT_FOUND' } }, 404)
        )
      }
      return Promise.resolve(createJsonResponse({}))
    })

    const viewA = render(<GalleryPage />)
    expect(await screen.findByText('City 1')).toBeInTheDocument()

    // Start page-2 Load More and hold its response
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    expect(screen.getByRole('button', { name: 'Loading more...' })).toBeDisabled()

    // Trigger download 404 on img-1 while page 2 is pending -> refresh takes over & finishes first
    fireEvent.click(screen.getAllByTitle('Download')[0])

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith('Image not found or has been deleted')
      expect(screen.getByText(/Total\s+29\s+records/i)).toBeInTheDocument()
    })

    // Release the stale page-2 response (containing deleted img-1) after refresh finished
    await act(async () => {
      resolveStalePage2(
        createJsonResponse({
          images: [all30[0], ...all30.slice(12, 24)],
          total: 30,
          page: 2,
          limit: 12,
          totalPages: 3,
          hasMore: true,
        })
      )
    })

    // Deleted img-1 must not resurrect, total stays 29, and Load More is re-enabled and functional
    expect(screen.queryByText('City 1')).not.toBeInTheDocument()
    expect(screen.getByText(/Total\s+29\s+records/i)).toBeInTheDocument()
    const restoredLoadMore = screen.getByRole('button', { name: 'Load More' })
    expect(restoredLoadMore).not.toBeDisabled()

    fireEvent.click(restoredLoadMore)
    expect(await screen.findByText('City 25')).toBeInTheDocument()
    expect(screen.queryByText('City 1')).not.toBeInTheDocument()
    viewA.unmount()

    // Part B: refresh fails -> exposes retry path and recovers without stale resurrection
    let page1CallsB = 0
    let page2CallsB = 0
    let resolveStalePage2B!: (value: unknown) => void

    mockFetch.mockImplementation((url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        page1CallsB += 1
        if (page1CallsB === 1) {
          return Promise.resolve(
            createJsonResponse({
              images: all30.slice(0, 12),
              total: 30,
              page: 1,
              limit: 12,
              totalPages: 3,
              hasMore: true,
            })
          )
        }
        if (page1CallsB === 2) {
          return Promise.resolve(createJsonResponse({ error: 'Temporary failure' }, 503))
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining29.slice(0, 12),
            total: 29,
            page: 1,
            limit: 12,
            totalPages: 3,
            hasMore: true,
          })
        )
      }
      if (url === '/api/gallery?page=2&limit=12') {
        page2CallsB += 1
        if (page2CallsB === 1) {
          return new Promise((resolve) => {
            resolveStalePage2B = resolve
          })
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining29.slice(12, 24),
            total: 29,
            page: 2,
            limit: 12,
            totalPages: 3,
            hasMore: true,
          })
        )
      }
      if (url === '/api/gallery/img-1/image?v=2&download=1') {
        return Promise.resolve(
          createJsonResponse({ success: false, error: { code: 'NOT_FOUND' } }, 404)
        )
      }
      return Promise.resolve(createJsonResponse({}))
    })

    render(<GalleryPage />)
    expect(await screen.findByText('City 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    fireEvent.click(screen.getAllByTitle('Download')[0])

    const retryBox = await screen.findByTestId('gallery-load-more-error')
    const retryBtn = within(retryBox).getByRole('button', { name: 'Retry' })
    expect(retryBtn).not.toBeDisabled()

    await act(async () => {
      resolveStalePage2B(
        createJsonResponse({
          images: [all30[0], ...all30.slice(12, 24)],
          total: 30,
          page: 2,
          limit: 12,
          totalPages: 3,
          hasMore: true,
        })
      )
    })

    expect(screen.queryByText('City 1')).not.toBeInTheDocument()

    // Click Retry -> refresh succeeds, Load More returns and loads page 2
    fireEvent.click(retryBtn)
    await waitFor(() => {
      expect(screen.queryByTestId('gallery-load-more-error')).not.toBeInTheDocument()
      expect(screen.getByText(/Total\s+29\s+records/i)).toBeInTheDocument()
    })
    const loadMoreAfterRetry = screen.getByRole('button', { name: 'Load More' })
    expect(loadMoreAfterRetry).not.toBeDisabled()
    fireEvent.click(loadMoreAfterRetry)
    expect(await screen.findByText('City 25')).toBeInTheDocument()
  })

  it('FR-05 & AC-05 regression: does not double-decrement map totals when map GET finishes ahead of DELETE, while preserving normal unmapped delete decrement', async () => {
    const mappedA = makeGridPhoto('photo-a', 'Paris', 48.8584, 2.2945, '2026-02-02T10:00:00.000Z')
    const unmappedB = makeGridPhoto('photo-b', 'Unmapped Memo', null, null, '2026-02-01T10:00:00.000Z')

    // Part A: DELETE A starts -> first switch to Map completes with 1/0/1 -> DELETE A resolves afterwards
    let resolveDeleteA!: (value: unknown) => void
    let mapGetCount = 0

    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return Promise.resolve(
          createJsonResponse({
            images: [mappedA, unmappedB],
            total: 2,
            page: 1,
            limit: 12,
            totalPages: 1,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/photo-a' && options?.method === 'DELETE') {
        return new Promise((resolve) => {
          resolveDeleteA = resolve
        })
      }
      if (url === '/api/gallery/map') {
        mapGetCount += 1
        // Server has already deleted photo-a: only unmapped photo-b remains (1/0/1)
        return Promise.resolve(
          createJsonResponse({
            images: [],
            total: 1,
            mappedCount: 0,
            unmappedCount: 1,
          })
        )
      }
      return Promise.resolve(createJsonResponse({}))
    })

    const viewA = render(<GalleryPage />)
    expect(await screen.findByText('Paris')).toBeInTheDocument()
    expect(screen.getByText('Unmapped Memo')).toBeInTheDocument()

    // Confirm deletion of photo-a and keep DELETE pending
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )

    // Switch to Map before DELETE responds -> GET /api/gallery/map finishes first with 1/0/1
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-no-location')).toBeInTheDocument()
    expect(mapGetCount).toBe(1)

    // Now DELETE resolves -> must refresh authoritative server counts instead of decrementing 1/0/1 to 0/0/0
    await act(async () => {
      resolveDeleteA(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })

    await waitFor(() => {
      expect(mapGetCount).toBe(2)
    })
    expect(screen.getByTestId('gallery-map-no-location')).toBeInTheDocument()
    expect(screen.queryByText('No creations yet')).not.toBeInTheDocument()

    // Switch back to Grid and back to Map -> counts stay consistent (1 unmapped record, no false empty gallery)
    fireEvent.click(screen.getByTestId('gallery-view-grid'))
    expect(screen.getByText('Unmapped Memo')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+1\s+records/i)).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(screen.getByTestId('gallery-map-no-location')).toBeInTheDocument()
    expect(screen.queryByText('No creations yet')).not.toBeInTheDocument()
    viewA.unmount()

    // Part B: Normal deletion of unmapped photo B when map snapshot strictly predates delete still decrements unmappedCount
    let mapGetCountB = 0
    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return Promise.resolve(
          createJsonResponse({
            images: [mappedA, unmappedB],
            total: 2,
            page: 1,
            limit: 12,
            totalPages: 1,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/map') {
        mapGetCountB += 1
        return Promise.resolve(
          createJsonResponse({
            images: [makeMapPhoto('photo-a', 'Paris', 48.8584, 2.2945, '2026-02-02T10:00:00.000Z')],
            total: 2,
            mappedCount: 1,
            unmappedCount: 1,
          })
        )
      }
      if (url === '/api/gallery/photo-b' && options?.method === 'DELETE') {
        return Promise.resolve(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
      }
      return Promise.resolve(createJsonResponse({}))
    })

    render(<GalleryPage />)
    expect(await screen.findByText('Unmapped Memo')).toBeInTheDocument()

    // Load map snapshot cleanly before deleting unmapped B
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-stats')).toHaveTextContent(
      '1 photo pinned on the map'
    )
    expect(screen.getByTestId('gallery-map-stats')).toHaveTextContent(
      '1 more record not shown on the map'
    )

    // Return to Grid and delete unmapped B
    fireEvent.click(screen.getByTestId('gallery-view-grid'))
    fireEvent.click(screen.getAllByTitle('Delete')[1])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )
    await waitFor(() => expect(screen.queryByText('Unmapped Memo')).not.toBeInTheDocument())
    expect(screen.getByText(/Total\s+1\s+records/i)).toBeInTheDocument()

    // Map snapshot decremented unmappedCount locally without redundant GET
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(mapGetCountB).toBe(1)
    expect(screen.getByTestId('gallery-map-stats')).toHaveTextContent('1 photo pinned on the map')
    expect(screen.getByTestId('gallery-map-stats')).not.toHaveTextContent('not shown on the map')
  })

  it('AC-05 regression: concurrent deletions keep grid and map totals consistent and enter empty state cleanly', async () => {
    const p1 = makeGridPhoto('p1', 'Paris', 48.8584, 2.2945, '2026-02-03T10:00:00.000Z')
    const p2 = makeGridPhoto('p2', 'Tokyo', 35.6586, 139.7454, '2026-02-02T10:00:00.000Z')
    const p3 = makeGridPhoto('p3', 'Rome', 41.9028, 12.4964, '2026-02-01T10:00:00.000Z')

    // Part A: 2 items total -> confirm both before either responds -> reaches 0 and empty gallery
    let resolveDel1!: (value: unknown) => void
    let resolveDel2!: (value: unknown) => void

    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return Promise.resolve(
          createJsonResponse({
            images: [p1, p2],
            total: 2,
            page: 1,
            limit: 12,
            totalPages: 1,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/map') {
        return Promise.resolve(
          createJsonResponse({
            images: [
              makeMapPhoto('p1', 'Paris', 48.8584, 2.2945, '2026-02-03T10:00:00.000Z'),
              makeMapPhoto('p2', 'Tokyo', 35.6586, 139.7454, '2026-02-02T10:00:00.000Z'),
            ],
            total: 2,
            mappedCount: 2,
            unmappedCount: 0,
          })
        )
      }
      if (url === '/api/gallery/p1' && options?.method === 'DELETE') {
        return new Promise((resolve) => {
          resolveDel1 = resolve
        })
      }
      if (url === '/api/gallery/p2' && options?.method === 'DELETE') {
        return new Promise((resolve) => {
          resolveDel2 = resolve
        })
      }
      return Promise.resolve(createJsonResponse({}))
    })

    const viewA = render(<GalleryPage />)
    expect(await screen.findByText('Paris')).toBeInTheDocument()

    // Visit map first so snapshot is cached (2/2/0), then return to grid
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-stats')).toHaveTextContent('2 photos pinned on the map')
    fireEvent.click(screen.getByTestId('gallery-view-grid'))

    // Confirm delete p1, then immediately confirm delete p2 while p1 is still pending
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )
    fireEvent.click(screen.getAllByTitle('Delete')[1])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )

    // Both DELETE requests are in flight simultaneously and both buttons are disabled
    expect(screen.getAllByTitle('Delete')[0]).toBeDisabled()
    expect(screen.getAllByTitle('Delete')[1]).toBeDisabled()

    // Resolve out-of-order: p2 first, then p1
    await act(async () => {
      resolveDel2(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })
    expect(screen.queryByText('Tokyo')).not.toBeInTheDocument()
    expect(screen.getByText('Paris')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+1\s+records/i)).toBeInTheDocument()

    await act(async () => {
      resolveDel1(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })

    expect(await screen.findByText('No creations yet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument()
    viewA.unmount()

    // Part B: 3 items total -> concurrently delete 2 -> grid total and map stats both stay aligned at 1
    let resolveDelB1!: (value: unknown) => void
    let resolveDelB2!: (value: unknown) => void

    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return Promise.resolve(
          createJsonResponse({
            images: [p1, p2, p3],
            total: 3,
            page: 1,
            limit: 12,
            totalPages: 1,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/map') {
        return Promise.resolve(
          createJsonResponse({
            images: [
              makeMapPhoto('p1', 'Paris', 48.8584, 2.2945, '2026-02-03T10:00:00.000Z'),
              makeMapPhoto('p2', 'Tokyo', 35.6586, 139.7454, '2026-02-02T10:00:00.000Z'),
              makeMapPhoto('p3', 'Rome', 41.9028, 12.4964, '2026-02-01T10:00:00.000Z'),
            ],
            total: 3,
            mappedCount: 3,
            unmappedCount: 0,
          })
        )
      }
      if (url === '/api/gallery/p1' && options?.method === 'DELETE') {
        return new Promise((resolve) => {
          resolveDelB1 = resolve
        })
      }
      if (url === '/api/gallery/p2' && options?.method === 'DELETE') {
        return new Promise((resolve) => {
          resolveDelB2 = resolve
        })
      }
      return Promise.resolve(createJsonResponse({}))
    })

    render(<GalleryPage />)
    expect(await screen.findByText('Rome')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-stats')).toHaveTextContent('3 photos pinned on the map')
    fireEvent.click(screen.getByTestId('gallery-view-grid'))

    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )
    fireEvent.click(screen.getAllByTitle('Delete')[1])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )

    await act(async () => {
      resolveDelB1(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
      resolveDelB2(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })

    await waitFor(() => {
      expect(screen.getByText(/Total\s+1\s+records/i)).toBeInTheDocument()
    })
    expect(screen.getByText('Rome')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(screen.getByTestId('gallery-map-stats')).toHaveTextContent('1 photo pinned on the map')
    expect(screen.getByTestId('map-marker-loc:41.9028,12.4964')).toBeInTheDocument()
    expect(screen.queryByTestId('map-marker-loc:48.8584,2.2945')).not.toBeInTheDocument()
    expect(screen.queryByTestId('map-marker-loc:35.6586,139.7454')).not.toBeInTheDocument()
  })

  it('FR-05 & AC-05/AC-07 regression: overlapping grid pagination GET resolving ahead of DELETE refreshes from page 1 without double-decrement or losing shifted item 13', async () => {
    const all25 = Array.from({ length: 25 }, (_, i) => {
      const idx = i + 1
      const coords =
        idx === 1
          ? { lat: 40, lng: -140 }
          : idx === 13
            ? { lat: -40, lng: 140 }
            : { lat: 0, lng: -60 + idx * 4 }
      return makeGridPhoto(
        `photo-${idx}`,
        `City ${idx}`,
        coords.lat,
        coords.lng,
        `2026-03-${String(26 - idx).padStart(2, '0')}T10:00:00.000Z`
      )
    })
    const all25Map = all25.map((p) =>
      makeMapPhoto(p.id, p.location, p.locationLat!, p.locationLng!, p.createdAt)
    )
    const remaining24 = all25.slice(1) // photo-2 .. photo-25
    const remaining24Map = all25Map.slice(1)

    const assertExact24InGrid = () => {
      const gridPanel = screen.getByTestId('gallery-grid-panel')
      expect(screen.getByText(/Total\s+24\s+records/i)).toBeInTheDocument()
      expect(within(gridPanel).queryByText('City 1')).not.toBeInTheDocument()
      for (let idx = 2; idx <= 25; idx += 1) {
        expect(within(gridPanel).getAllByText(`City ${idx}`)).toHaveLength(1)
      }
      expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument()
    }

    // Part A: DELETE starts first -> Load More page 2 returns post-delete shifted data (14..25, total=24, hasMore=false) first -> DELETE resolves
    let deletedOnServerA = false
    let resolveDeleteA!: (value: unknown) => void
    let resolvePage2A!: (value: unknown) => void
    let page2CallA = 0

    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        const list = deletedOnServerA ? remaining24 : all25
        return Promise.resolve(
          createJsonResponse({
            images: list.slice(0, 12),
            total: list.length,
            page: 1,
            limit: 12,
            totalPages: Math.ceil(list.length / 12),
            hasMore: list.length > 12,
          })
        )
      }
      if (url === '/api/gallery?page=2&limit=12') {
        page2CallA += 1
        if (page2CallA === 1) {
          return new Promise((resolve) => {
            resolvePage2A = resolve
          })
        }
        const list = deletedOnServerA ? remaining24 : all25
        return Promise.resolve(
          createJsonResponse({
            images: list.slice(12, 24),
            total: list.length,
            page: 2,
            limit: 12,
            totalPages: Math.ceil(list.length / 12),
            hasMore: list.length > 24,
          })
        )
      }
      if (url === '/api/gallery/photo-1' && options?.method === 'DELETE') {
        deletedOnServerA = true
        return new Promise((resolve) => {
          resolveDeleteA = resolve
        })
      }
      if (url === '/api/gallery/map') {
        const mapList = deletedOnServerA ? remaining24Map : all25Map
        return Promise.resolve(
          createJsonResponse({
            images: mapList,
            total: mapList.length,
            mappedCount: mapList.length,
            unmappedCount: 0,
          })
        )
      }
      return Promise.resolve(createJsonResponse({}))
    })

    const viewA = render(<GalleryPage />)
    expect(await screen.findByText('City 1')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+25\s+records/i)).toBeInTheDocument()

    // Visit Map first so Map holds cached 25-item snapshot, then return to Grid
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-stats')).toHaveTextContent(
      '25 photos pinned on the map'
    )
    fireEvent.click(screen.getByTestId('gallery-view-grid'))

    // 1. Confirm delete photo-1 (server deletes immediately, response held pending)
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )

    // 2. Click Load More while DELETE is in flight -> page 2 returns post-delete shifted items 14..25, total=24, hasMore=false
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    await act(async () => {
      resolvePage2A(
        createJsonResponse({
          images: remaining24.slice(12, 24), // photo-14 .. photo-25 (photo-13 shifted to page 1!)
          total: 24,
          page: 2,
          limit: 12,
          totalPages: 2,
          hasMore: false,
        })
      )
    })
    expect(await screen.findByText('City 14')).toBeInTheDocument()
    expect(screen.queryByText('City 13')).not.toBeInTheDocument()

    // 3. DELETE response arrives -> must refresh from page 1 across pages 1..2 instead of decrementing 24 to 23
    await act(async () => {
      resolveDeleteA(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })

    await waitFor(() => {
      expect(screen.getByText('City 13')).toBeInTheDocument()
    })
    assertExact24InGrid()

    // Map also stays consistent at 24 with photo-13 present and photo-1 removed
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(screen.getByTestId('gallery-map-stats')).toHaveTextContent('24 photos pinned on the map')
    expect(screen.queryByTestId('map-marker-loc:40,-140')).not.toBeInTheDocument()
    expect(screen.getByTestId('map-marker-loc:-40,140')).toBeInTheDocument()
    viewA.unmount()

    // Part B: Load More starts FIRST -> DELETE confirmed while page 2 is pending -> page 2 resolves first with post-delete data ->
    // DELETE triggers refresh which fails once (503) -> Retry button recovers all 24 items including photo-13
    let deletedOnServerB = false
    let resolveDeleteB!: (value: unknown) => void
    let resolvePage2B!: (value: unknown) => void
    let page1CallB = 0
    let page2CallB = 0

    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        page1CallB += 1
        if (page1CallB === 1) {
          return Promise.resolve(
            createJsonResponse({
              images: all25.slice(0, 12),
              total: 25,
              page: 1,
              limit: 12,
              totalPages: 3,
              hasMore: true,
            })
          )
        }
        if (page1CallB === 2) {
          return Promise.resolve(createJsonResponse({ error: 'Temporary failure' }, 503))
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining24.slice(0, 12),
            total: 24,
            page: 1,
            limit: 12,
            totalPages: 2,
            hasMore: true,
          })
        )
      }
      if (url === '/api/gallery?page=2&limit=12') {
        page2CallB += 1
        if (page2CallB === 1) {
          return new Promise((resolve) => {
            resolvePage2B = resolve
          })
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining24.slice(12, 24),
            total: 24,
            page: 2,
            limit: 12,
            totalPages: 2,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/photo-1' && options?.method === 'DELETE') {
        deletedOnServerB = true
        return new Promise((resolve) => {
          resolveDeleteB = resolve
        })
      }
      if (url === '/api/gallery/map') {
        const mapList = deletedOnServerB ? remaining24Map : all25Map
        return Promise.resolve(
          createJsonResponse({
            images: mapList,
            total: mapList.length,
            mappedCount: mapList.length,
            unmappedCount: 0,
          })
        )
      }
      return Promise.resolve(createJsonResponse({}))
    })

    render(<GalleryPage />)
    expect(await screen.findByText('City 1')).toBeInTheDocument()

    // 1. Start Load More first (page 2 held pending)
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))

    // 2. Confirm delete photo-1 while page 2 is still in flight
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )

    // 3. Page 2 GET resolves first with post-delete shifted data (14..25, total=24, hasMore=false)
    await act(async () => {
      resolvePage2B(
        createJsonResponse({
          images: remaining24.slice(12, 24),
          total: 24,
          page: 2,
          limit: 12,
          totalPages: 2,
          hasMore: false,
        })
      )
    })
    expect(await screen.findByText('City 14')).toBeInTheDocument()

    // 4. DELETE resolves -> refresh hits 503 -> photo-1 is removed, total does NOT drop to 23, and Retry is exposed
    await act(async () => {
      resolveDeleteB(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })

    const retryBox = await screen.findByTestId('gallery-load-more-error')
    expect(screen.queryByText('City 1')).not.toBeInTheDocument()
    expect(screen.getByText(/Total\s+24\s+records/i)).toBeInTheDocument()
    const retryBtn = within(retryBox).getByRole('button', { name: 'Retry' })
    expect(retryBtn).not.toBeDisabled()

    // 5. Click Retry -> recovers full 24 items including photo-13
    fireEvent.click(retryBtn)
    await waitFor(() => {
      expect(screen.queryByTestId('gallery-load-more-error')).not.toBeInTheDocument()
      expect(screen.getByText('City 13')).toBeInTheDocument()
    })
    assertExact24InGrid()

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-stats')).toHaveTextContent(
      '24 photos pinned on the map'
    )
    expect(await screen.findByTestId('map-marker-loc:-40,140')).toBeInTheDocument()
    expect(screen.queryByTestId('map-marker-loc:40,-140')).not.toBeInTheDocument()
  })

  it('FR-05 & AC-05/AC-07 regression: DELETE resolving before in-flight page 2 GET decrements grid total immediately even when page-1 refresh hits 503 and stale page 2 arrives late', async () => {
    const all25 = Array.from({ length: 25 }, (_, i) => {
      const idx = i + 1
      const coords =
        idx === 1
          ? { lat: 40, lng: -140 }
          : idx === 13
            ? { lat: -40, lng: 140 }
            : { lat: 0, lng: -60 + idx * 4 }
      return makeGridPhoto(
        `photo-${idx}`,
        `City ${idx}`,
        coords.lat,
        coords.lng,
        `2026-03-${String(26 - idx).padStart(2, '0')}T10:00:00.000Z`
      )
    })
    const all25Map = all25.map((p) =>
      makeMapPhoto(p.id, p.location, p.locationLat!, p.locationLng!, p.createdAt)
    )
    const remaining24 = all25.slice(1)
    const remaining24Map = all25Map.slice(1)

    let deletedOnServer = false
    let resolveDelete!: (value: unknown) => void
    let resolveStalePage2!: (value: unknown) => void
    let page1Calls = 0
    let page2Calls = 0

    mockFetch.mockImplementation((url: string, options?: RequestInit) => {
      if (url === '/api/gallery?page=1&limit=12') {
        page1Calls += 1
        if (page1Calls === 1) {
          return Promise.resolve(
            createJsonResponse({
              images: all25.slice(0, 12),
              total: 25,
              page: 1,
              limit: 12,
              totalPages: 3,
              hasMore: true,
            })
          )
        }
        if (page1Calls === 2) {
          return Promise.resolve(createJsonResponse({ error: 'Temporary failure' }, 503))
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining24.slice(0, 12),
            total: 24,
            page: 1,
            limit: 12,
            totalPages: 2,
            hasMore: true,
          })
        )
      }
      if (url === '/api/gallery?page=2&limit=12') {
        page2Calls += 1
        if (page2Calls === 1) {
          return new Promise((resolve) => {
            resolveStalePage2 = resolve
          })
        }
        return Promise.resolve(
          createJsonResponse({
            images: remaining24.slice(12, 24),
            total: 24,
            page: 2,
            limit: 12,
            totalPages: 2,
            hasMore: false,
          })
        )
      }
      if (url === '/api/gallery/photo-1' && options?.method === 'DELETE') {
        deletedOnServer = true
        return new Promise((resolve) => {
          resolveDelete = resolve
        })
      }
      if (url === '/api/gallery/map') {
        const mapList = deletedOnServer ? remaining24Map : all25Map
        return Promise.resolve(
          createJsonResponse({
            images: mapList,
            total: mapList.length,
            mappedCount: mapList.length,
            unmappedCount: 0,
          })
        )
      }
      return Promise.resolve(createJsonResponse({}))
    })

    render(<GalleryPage />)
    expect(await screen.findByText('City 1')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+25\s+records/i)).toBeInTheDocument()

    // 1. Start Load More (page 2 GET held pending), then confirm delete photo-1
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    fireEvent.click(screen.getAllByTitle('Delete')[0])
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete' }).find((btn) => btn.textContent?.trim() === 'Delete')!
    )

    // 2. DELETE returns 200 first, triggering page-1 refresh which fails with 503
    await act(async () => {
      resolveDelete(createJsonResponse({ success: true, cleanupStatus: 'complete' }, 200))
    })

    const retryBox = await screen.findByTestId('gallery-load-more-error')
    expect(screen.queryByText('City 1')).not.toBeInTheDocument()
    // Assert point 1 (immediately after 503): grid total already decremented to 24
    expect(screen.getByText(/Total\s+24\s+records/i)).toBeInTheDocument()

    // 3. Release stale page-2 GET with pre-delete 13..24 and total=25
    await act(async () => {
      resolveStalePage2(
        createJsonResponse({
          images: all25.slice(12, 24),
          total: 25,
          page: 2,
          limit: 12,
          totalPages: 3,
          hasMore: true,
        })
      )
    })

    // Assert point 2 (after late stale page-2 response): stale items not appended, total stays 24
    expect(screen.queryByText('City 1')).not.toBeInTheDocument()
    expect(screen.queryByText('City 13')).not.toBeInTheDocument()
    expect(screen.queryByText('City 14')).not.toBeInTheDocument()
    expect(screen.getByText(/Total\s+24\s+records/i)).toBeInTheDocument()

    // Switch to Map -> 24 photos pinned on the map, then return to Grid
    fireEvent.click(screen.getByTestId('gallery-view-map'))
    expect(await screen.findByTestId('gallery-map-stats')).toHaveTextContent(
      '24 photos pinned on the map'
    )
    fireEvent.click(screen.getByTestId('gallery-view-grid'))

    // 4. Click Retry -> page 1 refresh recovers City 13, total stays 24, and pagination continues to page 2
    const retryBtn = within(retryBox).getByRole('button', { name: 'Retry' })
    expect(retryBtn).not.toBeDisabled()
    fireEvent.click(retryBtn)

    await waitFor(() => {
      expect(screen.queryByTestId('gallery-load-more-error')).not.toBeInTheDocument()
      expect(screen.getByText('City 13')).toBeInTheDocument()
    })
    // Assert point 3 (after Retry succeeds): total is 24, Load More fetches remaining page 2 (14..25)
    expect(screen.getByText(/Total\s+24\s+records/i)).toBeInTheDocument()

    const loadMoreBtn = screen.getByRole('button', { name: 'Load More' })
    fireEvent.click(loadMoreBtn)
    expect(await screen.findByText('City 25')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+24\s+records/i)).toBeInTheDocument()
    const gridPanel = screen.getByTestId('gallery-grid-panel')
    expect(within(gridPanel).queryByText('City 1')).not.toBeInTheDocument()
    for (let idx = 2; idx <= 25; idx += 1) {
      expect(within(gridPanel).getAllByText(`City ${idx}`)).toHaveLength(1)
    }
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument()
  })

  it('2D Mercator regression: locks mercator projection and prevents antipodal cross-continent bleed-through and false clustering', async () => {
    const viewport = { width: 800, height: 600 }
    const globalItems = [
      makeMapPhoto('paris', 'Paris', 48.8584, 2.2945, '2026-03-05T10:00:00.000Z'),
      makeMapPhoto('nyc', 'New York', 40.7128, -74.006, '2026-03-04T10:00:00.000Z'),
      makeMapPhoto('tokyo', 'Tokyo', 35.6762, 139.6503, '2026-03-03T10:00:00.000Z'),
      makeMapPhoto('sydney', 'Sydney', -33.8688, 151.2093, '2026-03-02T10:00:00.000Z'),
      makeMapPhoto('honolulu', 'Honolulu', 21.3069, -157.8583, '2026-03-01T10:00:00.000Z'),
    ]

    onFitBounds = (record, args) => applyMercatorFitBounds(record, args, viewport)
    customProjector = createWebMercatorProjector(() => mapRecords[0], viewport)

    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({
          images: [makeGridPhoto('paris', 'Paris', 48.8584, 2.2945, '2026-03-05T10:00:00.000Z')],
          total: 5,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasMore: false,
        })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({
          images: globalItems,
          total: 5,
          mappedCount: 5,
          unmappedCount: 0,
        })
      }
      return createJsonResponse({})
    })

    render(<GalleryPage />)
    expect(await screen.findByText('Paris')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    await screen.findByTestId('gallery-map-container')
    await waitFor(() => expect(mapRecords).toHaveLength(1))

    expect(mapRecords[0].options.style).toBe('mapbox://styles/mapbox/light-v11')
    expect(mapRecords[0].options.projection).toBe('mercator')
    expect(mapRecords[0].options.renderWorldCopies).toBe(true)

    const markersContainer = screen.getByTestId('gallery-map-markers')
    const locationMarkers = await within(markersContainer).findAllByTestId(/^map-marker-loc:/)
    expect(locationMarkers).toHaveLength(5)
    expect(within(markersContainer).queryAllByTestId(/^map-marker-cluster:/)).toHaveLength(0)

    // Every global marker wrapper projects inside the 800x600 2D Mercator viewport
    const locationWrappers = within(markersContainer).getAllByTestId(/^map-marker-wrapper-loc:/)
    expect(locationWrappers).toHaveLength(5)
    for (const wrapper of locationWrappers) {
      const { x, y } = parseMarkerPosition(wrapper)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(viewport.width)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(viewport.height)
    }

    // Fit All triggers animated fitBounds (duration: 350)
    const fitCountBefore = mapRecords[0].fitBoundsCalls.length
    fireEvent.click(screen.getByTestId('gallery-map-fit-all'))
    expect(mapRecords[0].fitBoundsCalls).toHaveLength(fitCountBefore + 1)
    expect(mapRecords[0].fitBoundsCalls[fitCountBefore][1]).toEqual(
      expect.objectContaining({ duration: 350, maxZoom: 12, padding: 64 })
    )
  })

  it('2D Mercator regression: fits cross-dateline bounds (east > 180) and aligns world-copy longitudes cleanly', async () => {
    const viewport = { width: 800, height: 600 }
    const pacificItems = [
      makeMapPhoto('tokyo', 'Tokyo', 35.6762, 139.6503, '2026-03-03T10:00:00.000Z'),
      makeMapPhoto('fiji', 'Fiji', -18.1416, 178.4419, '2026-03-02T10:00:00.000Z'),
      makeMapPhoto('honolulu', 'Honolulu', 21.3069, -157.8583, '2026-03-01T10:00:00.000Z'),
    ]

    const projectedCalls: [number, number][] = []
    onFitBounds = (record, args) => applyMercatorFitBounds(record, args, viewport)
    customProjector = createWebMercatorProjector(() => mapRecords[0], viewport, projectedCalls)

    mockFetch.mockImplementation(async (url: string) => {
      if (url === '/api/gallery?page=1&limit=12') {
        return createJsonResponse({
          images: [makeGridPhoto('tokyo', 'Tokyo', 35.6762, 139.6503, '2026-03-03T10:00:00.000Z')],
          total: 3,
          page: 1,
          limit: 12,
          totalPages: 1,
          hasMore: false,
        })
      }
      if (url === '/api/gallery/map') {
        return createJsonResponse({
          images: pacificItems,
          total: 3,
          mappedCount: 3,
          unmappedCount: 0,
        })
      }
      return createJsonResponse({})
    })

    render(<GalleryPage />)
    expect(await screen.findByText('Tokyo')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('gallery-view-map'))
    await screen.findByTestId('gallery-map-container')
    await waitFor(() => expect(mapRecords).toHaveLength(1))

    expect(mapRecords[0].options.projection).toBe('mercator')
    expect(mapRecords[0].options.renderWorldCopies).toBe(true)
    expect(mapRecords[0].fitBoundsCalls).toHaveLength(1)

    const [initialBounds, initialOpts] = mapRecords[0].fitBoundsCalls[0] as [
      [[number, number], [number, number]],
      { padding: number; maxZoom: number; duration: number },
    ]
    expect(initialBounds[0][0]).toBeCloseTo(139.6503, 4)
    expect(initialBounds[0][1]).toBeCloseTo(-18.1416, 4)
    expect(initialBounds[1][0]).toBeCloseTo(202.1417, 4)
    expect(initialBounds[1][0]).toBeGreaterThan(180)
    expect(initialBounds[1][1]).toBeCloseTo(35.6762, 4)
    expect(initialOpts).toEqual({ padding: 64, maxZoom: 12, duration: 0 })

    // Honolulu (-157.8583) aligns to the Pacific world copy (~202.1417) relative to center ~170.9
    const tokyoWrapper = await screen.findByTestId('map-marker-wrapper-loc:35.6762,139.6503')
    const fijiWrapper = screen.getByTestId('map-marker-wrapper-loc:-18.1416,178.4419')
    const honoluluWrapper = screen.getByTestId('map-marker-wrapper-loc:21.3069,-157.8583')

    expect(projectedCalls.some(([lng, lat]) => Math.abs(lat - 21.3069) < 1e-4 && Math.abs(lng - 202.1417) < 1e-4)).toBe(true)

    const { x: tokyoX } = parseMarkerPosition(tokyoWrapper)
    const { x: fijiX } = parseMarkerPosition(fijiWrapper)
    const { x: honoluluX } = parseMarkerPosition(honoluluWrapper)
    expect(tokyoX).toBeLessThan(fijiX)
    expect(fijiX).toBeLessThan(honoluluX)

    // Clicking Fit All re-applies the same cross-dateline bounds with animation
    fireEvent.click(screen.getByTestId('gallery-map-fit-all'))
    expect(mapRecords[0].fitBoundsCalls).toHaveLength(2)
    const [fitAllBounds, fitAllOpts] = mapRecords[0].fitBoundsCalls[1] as [
      [[number, number], [number, number]],
      { padding: number; maxZoom: number; duration: number },
    ]
    expect(fitAllBounds[0][0]).toBeCloseTo(139.6503, 4)
    expect(fitAllBounds[1][0]).toBeCloseTo(202.1417, 4)
    expect(fitAllOpts).toEqual({ padding: 64, maxZoom: 12, duration: 350 })
  })

  it('2D Mercator regression: defers initial fit until container has non-zero dimensions, preserves viewport on toggle, and clamps narrow viewport padding', async () => {
    const originalResizeObserver = global.ResizeObserver
    const resizeCallbacks: ResizeObserverCallback[] = []
    let currentWidth = 0
    let currentHeight = 0

    Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
      configurable: true,
      get: () => currentWidth,
    })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => currentHeight,
    })
    jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          width: currentWidth,
          height: currentHeight,
          top: 0,
          left: 0,
          right: currentWidth,
          bottom: currentHeight,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }) as DOMRect
    )

    global.ResizeObserver = class MockResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver

    try {
      mockFetch.mockImplementation(async (url: string) => {
        if (url === '/api/gallery?page=1&limit=12') {
          return createJsonResponse({
            images: [makeGridPhoto('paris', 'Paris', 48.8584, 2.2945, '2026-03-02T10:00:00.000Z')],
            total: 2,
            page: 1,
            limit: 12,
            totalPages: 1,
            hasMore: false,
          })
        }
        if (url === '/api/gallery/map') {
          return createJsonResponse({
            images: [
              makeMapPhoto('paris', 'Paris', 48.8584, 2.2945, '2026-03-02T10:00:00.000Z'),
              makeMapPhoto('tokyo', 'Tokyo', 35.6762, 139.6503, '2026-03-01T10:00:00.000Z'),
            ],
            total: 2,
            mappedCount: 2,
            unmappedCount: 0,
          })
        }
        return createJsonResponse({})
      })

      render(<GalleryPage />)
      expect(await screen.findByText('Paris')).toBeInTheDocument()

      // Switch to Map while container is 0x0 -> map initializes, load completes, initial fit is deferred
      fireEvent.click(screen.getByTestId('gallery-view-map'))
      await screen.findByTestId('gallery-map-container')
      await waitFor(() => expect(mapRecords).toHaveLength(1))
      await waitFor(() =>
        expect(screen.queryByTestId('gallery-map-canvas-skeleton')).not.toBeInTheDocument()
      )

      expect(mapRecords[0].fitBoundsCalls).toHaveLength(0)
      expect(resizeCallbacks.length).toBeGreaterThanOrEqual(1)

      // Container receives valid 800x600 size -> ResizeObserver resizes, fits once, and renders markers
      currentWidth = 800
      currentHeight = 600
      await act(async () => {
        resizeCallbacks.forEach((cb) => cb([], {} as ResizeObserver))
      })

      expect(mapRecords[0].resizeCount).toBeGreaterThanOrEqual(1)
      expect(mapRecords[0].fitBoundsCalls).toHaveLength(1)
      expect(await screen.findByTestId('map-marker-loc:48.8584,2.2945')).toBeInTheDocument()
      expect(screen.getByTestId('map-marker-loc:35.6762,139.6503')).toBeInTheDocument()

      // Subsequent resize and Grid <-> Map toggles must NOT re-trigger fitBounds
      await act(async () => {
        resizeCallbacks.forEach((cb) => cb([], {} as ResizeObserver))
      })
      fireEvent.click(screen.getByTestId('gallery-view-grid'))
      fireEvent.click(screen.getByTestId('gallery-view-map'))
      fireEvent.click(screen.getByTestId('gallery-view-grid'))
      fireEvent.click(screen.getByTestId('gallery-view-map'))
      expect(mapRecords[0].fitBoundsCalls).toHaveLength(1)

      // Narrow 120x100 viewport -> Fit All clamps padding safely (<= 25, so padding * 2 < min(width, height))
      currentWidth = 120
      currentHeight = 100
      fireEvent.click(screen.getByTestId('gallery-map-fit-all'))
      expect(mapRecords[0].fitBoundsCalls).toHaveLength(2)
      const [, narrowOpts] = mapRecords[0].fitBoundsCalls[1] as [
        unknown,
        { padding: number; maxZoom: number; duration: number },
      ]
      expect(narrowOpts.padding).toBe(25)
      expect(narrowOpts.padding * 2).toBeLessThan(Math.min(currentWidth, currentHeight))
      expect(narrowOpts.duration).toBe(350)
    } finally {
      global.ResizeObserver = originalResizeObserver
    }
  })
})
