import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CreatePage from '@/app/create/page'
import { reverseGeocode } from '@/lib/mapbox'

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

    mockReverseGeocode.mockResolvedValue({
      id: 'place-shibuya',
      place_name: 'Shibuya, Tokyo, Japan',
      center: [139.6503, 35.6762],
      place_type: ['place'],
      properties: {},
    })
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

    fireEvent.click(screen.getByRole('button', { name: 'Location' }))
    fireEvent.click(screen.getByRole('button', { name: /get current location/i }))

    await waitFor(() => {
      expect(startButton).toBeEnabled()
    })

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
})
