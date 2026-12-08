import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CreatePage from '@/app/create/page'
import { isMapboxConfigured, reverseGeocodeCandidates } from '@/lib/mapbox'

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(() => ({
    data: {
      user: { id: 'user-1', name: 'Test Creator', email: 'creator@example.com' },
      expires: '2099-01-01',
    },
    status: 'authenticated',
  })),
  signOut: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    forward: jest.fn(),
    refresh: jest.fn(),
    prefetch: jest.fn(),
  })),
  useSearchParams: jest.fn(() => new URLSearchParams()),
}))

jest.mock('@/lib/mapbox', () => {
  const actual = jest.requireActual('@/lib/mapbox')
  return {
    ...actual,
    suggestLocations: jest.fn(),
    retrieveLocation: jest.fn(),
    reverseGeocodeCandidates: jest.fn(),
    isMapboxConfigured: jest.fn(() => true),
  }
})

const mockReverseGeocodeCandidates = reverseGeocodeCandidates as jest.MockedFunction<
  typeof reverseGeocodeCandidates
>
const mockIsMapboxConfigured = isMapboxConfigured as jest.MockedFunction<typeof isMapboxConfigured>

describe('CreatePage image removal and re-selection (AC-4)', () => {
  const originalGeolocation = window.navigator.geolocation

  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'

    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      writable: true,
      value: {
        getCurrentPosition: jest.fn((success: PositionCallback) => {
          success({
            coords: {
              latitude: 35.6762,
              longitude: 139.6503,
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
        }),
      },
    })

    mockReverseGeocodeCandidates.mockResolvedValue([
      { lat: 35.6762, lng: 139.6503, name: 'Shibuya', address: 'Shibuya, Tokyo, Japan' },
    ])
  })

  afterEach(() => {
    Object.defineProperty(window.navigator, 'geolocation', {
      configurable: true,
      writable: true,
      value: originalGeolocation,
    })
    jest.restoreAllMocks()
  })

  it('disables Start Generation and restores upload zone when removing selected image, and allows re-selecting the same file', async () => {
    const { container } = render(<CreatePage />)

    const startButton = screen.getByRole('button', { name: /start generation/i })
    expect(startButton).toBeDisabled()

    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'selfie.jpg', {
      type: 'image/jpeg',
    })

    const initialInput = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(initialInput).not.toBeNull()
    fireEvent.change(initialInput, { target: { files: [file] } })

    await waitFor(() => {
      expect(screen.getByAltText('Preview Image')).toBeInTheDocument()
    })
    expect(startButton).toBeDisabled()

    // 轻量卡片：一步选中热门地标即可启用生成，无需经过旧的「定位」Tab
    fireEvent.click(screen.getByRole('button', { name: 'Tokyo Tower' }))

    await waitFor(() => {
      expect(startButton).toBeEnabled()
    })
    expect(screen.getByText('Tokyo Tower, Tokyo, Japan')).toBeInTheDocument()
    expect(mockReverseGeocodeCandidates).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Location' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Map' })).not.toBeInTheDocument()

    const removeButton = screen.getByRole('button', { name: 'Remove image' })
    fireEvent.click(removeButton)

    expect(screen.getByText('Click or drag image here')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove image' })).not.toBeInTheDocument()
    expect(startButton).toBeDisabled()

    const restoredInput = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(restoredInput).not.toBeNull()
    fireEvent.change(restoredInput, { target: { files: [file] } })

    await waitFor(() => {
      expect(screen.getByAltText('Preview Image')).toBeInTheDocument()
    })
    expect(startButton).toBeEnabled()
  })

  it('keeps Start Generation disabled and blocks submission when the Mapbox token is missing (AC-1)', async () => {
    mockIsMapboxConfigured.mockReturnValue(false)
    const fetchSpy = jest.spyOn(global, 'fetch')
    const { container } = render(<CreatePage />)

    expect(screen.getByText('Location service is currently unavailable')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /pick on map/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tokyo Tower' })).not.toBeInTheDocument()
    expect(screen.queryByText('天安门广场, 北京市, 中国')).not.toBeInTheDocument()

    const startButton = screen.getByRole('button', { name: /start generation/i })
    expect(startButton).toBeDisabled()

    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'selfie.jpg', {
      type: 'image/jpeg',
    })
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [file] } })

    await waitFor(() => {
      expect(screen.getByAltText('Preview Image')).toBeInTheDocument()
    })
    expect(startButton).toBeDisabled()

    // 浏览器不派发 disabled 按钮的点击，React 也会按 props.disabled 抑制鼠标事件，
    // 因此这里仅断言按钮禁用；handleGenerate 内部守卫的独立验证见
    // __tests__/create-page-mapbox-guard.test.tsx（移除 disabled 后真正触发提交）
    expect(startButton).toBeDisabled()
    expect(fetchSpy).not.toHaveBeenCalledWith('/api/generate', expect.anything())
    fetchSpy.mockRestore()
  })
})
