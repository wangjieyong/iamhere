import React from 'react'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import CreatePage from '@/app/create/page'
import { isMapboxConfigured, type Location } from '@/lib/mapbox'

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
    isMapboxConfigured: jest.fn(() => false),
  }
})

const mockIsMapboxConfigured = isMapboxConfigured as jest.MockedFunction<typeof isMapboxConfigured>

// 外部已存在的 selectedLocation：绕过地点卡片的不可用态，直接向创作页注入地点，
// 用于验证「即使外部已有地点，无 Token 时仍阻止提交」。
const mockExternalLocation: Location = {
  lat: 48.8584,
  lng: 2.2945,
  name: 'Eiffel Tower',
  address: 'Eiffel Tower, Paris, France',
}

jest.mock('@/components/ui/map-selector', () => ({
  MapSelector: ({ onLocationSelect }: { onLocationSelect: (location: Location | null) => void }) => (
    <button type="button" onClick={() => onLocationSelect(mockExternalLocation)}>
      Inject External Location
    </button>
  ),
}))

// 浏览器不派发 disabled 按钮的点击，React 也会按 props.disabled 抑制鼠标事件，
// 仅移除 DOM 属性无法触发 handleGenerate。这里让 Button 忽略 disabled，
// 才能真正执行提交函数内部的 Mapbox 守卫（按钮禁用状态由其他用例断言）。
jest.mock('@/components/ui/button', () => ({
  Button: (props: Record<string, unknown>) => {
    const { variant, size, asChild, disabled, ...rest } = props
    void variant
    void size
    void asChild
    void disabled
    return React.createElement('button', rest)
  },
}))

describe('CreatePage Mapbox submit guard inside handleGenerate (AC-1)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    mockIsMapboxConfigured.mockReturnValue(false)
  })

  it('blocks /api/generate even when both an image and an external selectedLocation exist', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch')
    const { container } = render(<CreatePage />)

    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'selfie.jpg', {
      type: 'image/jpeg',
    })
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => {
      expect(screen.getByAltText('Preview Image')).toBeInTheDocument()
    })
    fireEvent.click(screen.getByRole('button', { name: 'Inject External Location' }))

    // 图片 + 地点齐全、按钮不再 disabled：提交只能被 handleGenerate 内部守卫拦截
    const startButton = screen.getByRole('button', { name: /start generation/i })
    expect(startButton).toBeEnabled()
    fireEvent.click(startButton)

    expect(fetchSpy).not.toHaveBeenCalled()
    // 命中的是 Mapbox 守卫，而非「请上传图片并选择地点」
    expect(screen.getByText('Location service is currently unavailable')).toBeInTheDocument()
    expect(screen.queryByText('Please upload an image and select a location')).not.toBeInTheDocument()
    fetchSpy.mockRestore()
  })

  it('runs the Mapbox guard first when neither an image nor a location is selected', () => {
    const fetchSpy = jest.spyOn(global, 'fetch')
    render(<CreatePage />)

    fireEvent.click(screen.getByRole('button', { name: /start generation/i }))

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(screen.getByText('Location service is currently unavailable')).toBeInTheDocument()
    expect(screen.queryByText('Please upload an image and select a location')).not.toBeInTheDocument()
    fetchSpy.mockRestore()
  })
})
