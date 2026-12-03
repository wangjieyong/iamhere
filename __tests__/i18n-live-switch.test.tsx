import React, { useState } from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { ImageUpload } from '@/components/ui/image-upload'
import { MapSelector } from '@/components/ui/map-selector'
import { UserAvatar } from '@/components/ui/user-avatar'
import { useTranslation } from '@/hooks/use-translation'

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  signOut: jest.fn(),
}))

jest.mock('@/lib/mapbox', () => ({
  geocodeSearch: jest.fn(),
  reverseGeocode: jest.fn(),
  MAPBOX_CONFIG: {
    accessToken: '',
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
  isMapboxConfigured: jest.fn(() => false),
}))

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>

function LocaleControl() {
  const { locale, setLocale } = useTranslation()
  return (
    <div>
      <span data-testid="active-locale">{locale}</span>
      <button type="button" onClick={() => setLocale('zh')}>
        Switch to ZH
      </button>
      <button type="button" onClick={() => setLocale('en')}>
        Switch to EN
      </button>
    </div>
  )
}

describe('Live locale switching across UI components (AC-5)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
  })

  afterEach(() => {
    document.cookie = 'locale=en; path=/'
  })

  it('synchronously updates ImageUpload, MapSelector, and authenticated UserAvatar without page reload', async () => {
    mockUseSession.mockReturnValue({
      data: {
        user: { email: 'traveler@example.com' },
        expires: '2099-01-01',
      },
      status: 'authenticated',
      update: jest.fn(),
    } as unknown as ReturnType<typeof useSession>)

    render(
      <div>
        <LocaleControl />
        <ImageUpload onImageSelect={jest.fn()} />
        <MapSelector onLocationSelect={jest.fn()} />
        <UserAvatar />
      </div>
    )

    // Open UserAvatar dropdown menu
    fireEvent.click(screen.getByText('User'))

    expect(screen.getByText('Upload Image')).toBeInTheDocument()
    expect(screen.getByText('Click or drag image here')).toBeInTheDocument()
    expect(screen.getByText('Select Location')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Map' })).toBeInTheDocument()
    expect(screen.getByText('My Gallery')).toBeInTheDocument()
    expect(screen.getByText('Account Settings')).toBeInTheDocument()
    expect(screen.getByText('Logout')).toBeInTheDocument()

    // Switch to Chinese without reload
    fireEvent.click(screen.getByRole('button', { name: 'Switch to ZH' }))

    await waitFor(() => {
      expect(screen.getByText('上传图片')).toBeInTheDocument()
    })
    expect(screen.getByText('点击或拖拽图片到此处')).toBeInTheDocument()
    expect(screen.getByText('选择地点')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '地图' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '定位' })).toBeInTheDocument()
    expect(screen.getByText('我的图库')).toBeInTheDocument()
    expect(screen.getByText('账户设置')).toBeInTheDocument()
    expect(screen.getByText('退出登录')).toBeInTheDocument()

    // Switch back to English without reload
    fireEvent.click(screen.getByRole('button', { name: 'Switch to EN' }))

    await waitFor(() => {
      expect(screen.getByText('Upload Image')).toBeInTheDocument()
    })
    expect(screen.getByText('Select Location')).toBeInTheDocument()
    expect(screen.getByText('My Gallery')).toBeInTheDocument()
    expect(screen.getByText('Logout')).toBeInTheDocument()
  })

  it('updates unauthenticated UserAvatar and cleans up listeners safely when components unmount', async () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    } as unknown as ReturnType<typeof useSession>)

    function UnmountHarness() {
      const [showMap, setShowMap] = useState(true)
      return (
        <div>
          <LocaleControl />
          <button type="button" onClick={() => setShowMap(false)}>
            Unmount Map
          </button>
          <ImageUpload onImageSelect={jest.fn()} />
          {showMap && <MapSelector onLocationSelect={jest.fn()} />}
          <UserAvatar />
        </div>
      )
    }

    render(<UnmountHarness />)

    expect(screen.getByRole('button', { name: 'Login' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Switch to ZH' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '登录' })).toBeInTheDocument()
    })

    // Unmount MapSelector, then switch back to EN and ensure no errors and remaining components update
    fireEvent.click(screen.getByRole('button', { name: 'Unmount Map' }))
    fireEvent.click(screen.getByRole('button', { name: 'Switch to EN' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Login' })).toBeInTheDocument()
    })
    expect(screen.getByText('Upload Image')).toBeInTheDocument()
  })
})
