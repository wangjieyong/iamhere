import React from 'react'
import { act } from '@testing-library/react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CreatePage from '@/app/create/page'
import { useSession } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'
import { isMapboxConfigured, type Location } from '@/lib/mapbox'

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  signOut: jest.fn(),
}))

const mockPush = jest.fn()
const mockUseSearchParams = useSearchParams as unknown as jest.Mock

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({
    push: mockPush,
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
    isMapboxConfigured: jest.fn(() => true),
  }
})

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>
const mockIsMapboxConfigured = isMapboxConfigured as jest.MockedFunction<
  typeof isMapboxConfigured
>

const MANUAL_LOCATION: Location = {
  lat: 35.6586,
  lng: 139.7454,
  name: 'Tokyo Tower',
  address: 'Tokyo Tower, Tokyo, Japan',
}

// 轻量 MapSelector：展示当前地点，并提供手动选点入口
jest.mock('@/components/ui/map-selector', () => ({
  MapSelector: ({
    onLocationSelect,
    selectedLocation,
  }: {
    onLocationSelect: (location: Location | null) => void
    selectedLocation?: Location
  }) => (
    <div>
      <div data-testid="selected-location">
        {selectedLocation ? `${selectedLocation.name}|${selectedLocation.address}` : 'none'}
      </div>
      <button type="button" onClick={() => onLocationSelect(MANUAL_LOCATION)}>
        Pick Manually
      </button>
    </div>
  ),
}))

function mockAuthenticated() {
  mockUseSession.mockReturnValue({
    data: {
      user: { id: 'user-1', name: 'Test Creator', email: 'creator@example.com' },
      expires: '2099-01-01',
    },
    status: 'authenticated',
    update: jest.fn(),
  } as unknown as ReturnType<typeof useSession>)
}

describe('CreatePage destination deep link (/create?dest=<id>)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    mockIsMapboxConfigured.mockReturnValue(true)
    mockUseSearchParams.mockReturnValue(new URLSearchParams())
  })

  afterEach(() => {
    document.cookie = 'locale=en; path=/'
  })

  it('prefills the Location once for a signed-in user when Mapbox is configured', async () => {
    mockAuthenticated()
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=paris'))
    render(<CreatePage />)

    await waitFor(() => {
      expect(screen.getByTestId('selected-location')).toHaveTextContent(
        'Paris|Seine River Bank, Paris, France'
      )
    })
    expect(screen.getByRole('link', { name: 'SnapThere' })).toHaveAttribute('href', '/')
    // 预填后生成按钮只缺图片
    expect(screen.getByRole('button', { name: /start generation/i })).toBeDisabled()
  })

  it('prefills using the active locale', async () => {
    mockAuthenticated()
    document.cookie = 'locale=zh; path=/'
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=tokyo'))
    render(<CreatePage />)

    await waitFor(() => {
      expect(screen.getByTestId('selected-location')).toHaveTextContent('东京|涩谷十字路口, 东京, 日本')
    })
  })

  it('supports popular location ids and ignores unknown ids', async () => {
    mockAuthenticated()
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=eiffel-tower'))
    render(<CreatePage />)

    await waitFor(() => {
      expect(screen.getByTestId('selected-location')).toHaveTextContent('Eiffel Tower|Eiffel Tower, Paris, France')
    })
  })

  it('leaves the location empty for an unknown dest id', async () => {
    mockAuthenticated()
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=atlantis'))
    render(<CreatePage />)

    // 等待初始化 effect 完成
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /start generation/i })).toBeDisabled()
    })
    expect(screen.getByTestId('selected-location')).toHaveTextContent('none')
  })

  it('never prefills when the Mapbox token is missing', async () => {
    mockAuthenticated()
    mockIsMapboxConfigured.mockReturnValue(false)
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=paris'))
    render(<CreatePage />)

    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByTestId('selected-location')).toHaveTextContent('none')
    expect(screen.getByRole('button', { name: /start generation/i })).toBeDisabled()
  })

  it('does not overwrite a manual selection or a "create again" reset', async () => {
    mockAuthenticated()
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=paris'))
    render(<CreatePage />)

    await waitFor(() => {
      expect(screen.getByTestId('selected-location')).toHaveTextContent('Paris|Seine River Bank, Paris, France')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Pick Manually' }))
    expect(screen.getByTestId('selected-location')).toHaveTextContent(
      'Tokyo Tower|Tokyo Tower, Tokyo, Japan'
    )

    // 语言初始化等重渲染不应再次应用 URL 预填
    fireEvent.click(screen.getByRole('button', { name: 'Pick Manually' }))
    await waitFor(() => {
      expect(screen.getByTestId('selected-location')).toHaveTextContent(
        'Tokyo Tower|Tokyo Tower, Tokyo, Japan'
      )
    })
  })

  it('redirects unauthenticated users to sign-in while preserving the destination parameter', async () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    } as unknown as ReturnType<typeof useSession>)
    mockUseSearchParams.mockReturnValue(new URLSearchParams('dest=paris'))

    render(<CreatePage />)

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        '/auth/signin?callbackUrl=%2Fcreate%3Fdest%3Dparis'
      )
    })
  })

  it('redirects to sign-in with a plain /create callback when there is no query string', async () => {
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    } as unknown as ReturnType<typeof useSession>)

    render(<CreatePage />)

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fcreate')
    })
  })
})
