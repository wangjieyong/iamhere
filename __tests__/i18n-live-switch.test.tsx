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

jest.mock('@/lib/mapbox', () => {
  const actual = jest.requireActual('@/lib/mapbox')
  return {
    ...actual,
    suggestLocations: jest.fn(),
    retrieveLocation: jest.fn(),
    reverseGeocodeCandidates: jest.fn(),
    isMapboxConfigured: jest.fn(() => false),
  }
})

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
    // 无 Token：直接展示不可用态，不再出现旧的「搜索 / 地图 / 定位」三 Tab
    expect(screen.getByText('Location service is currently unavailable')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Map' })).not.toBeInTheDocument()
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
    expect(screen.getByText('地点服务暂不可用')).toBeInTheDocument()
    expect(screen.getByText('请配置 Mapbox 访问令牌后再选择地点')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '地图' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '定位' })).not.toBeInTheDocument()
    expect(screen.getByText('我的图库')).toBeInTheDocument()
    expect(screen.getByText('账户设置')).toBeInTheDocument()
    expect(screen.getByText('退出登录')).toBeInTheDocument()

    // Switch back to English without reload
    fireEvent.click(screen.getByRole('button', { name: 'Switch to EN' }))

    await waitFor(() => {
      expect(screen.getByText('Upload Image')).toBeInTheDocument()
    })
    expect(screen.getByText('Select Location')).toBeInTheDocument()
    expect(screen.getByText('Location service is currently unavailable')).toBeInTheDocument()
    expect(screen.getByText('My Gallery')).toBeInTheDocument()
    expect(screen.getByText('Logout')).toBeInTheDocument()
  })

  it('uses the landing-only sign-in copy for the dark homepage variant while light pages keep Login', async () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    } as unknown as ReturnType<typeof useSession>)

    render(
      <div>
        <LocaleControl />
        <UserAvatar theme="dark" />
        <UserAvatar />
      </div>
    )

    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Login' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign In' })).toHaveAttribute('href', '/auth/signin')
    const darkButton = screen.getByRole('button', { name: 'Sign In' })
    expect(darkButton.className).not.toContain('border')
    expect(screen.getByRole('button', { name: 'Login' }).className).toContain('border')

    fireEvent.click(screen.getByRole('button', { name: 'Switch to ZH' }))
    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: '登录' })).toHaveLength(2)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Switch to EN' }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Login' })).toBeInTheDocument()
    })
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
