import React from 'react'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { LandingPage } from '@/components/landing/landing-page'
import { LanguageSwitcher } from '@/components/ui/language-switcher'
import { useTranslation } from '@/hooks/use-translation'
import { projectGeoToPercent } from '@/lib/showcase-data'

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  signOut: jest.fn(),
}))

jest.mock('@/lib/i18n', () => ({
  ...jest.requireActual('@/lib/i18n'),
  // 避免服务端默认值影响客户端测试：getLocale 直接读取 cookie
  getLocale: jest.requireActual('@/lib/i18n').getLocale,
}))

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>

const CJK_PATTERN = /[\u3400-\u9fff]/

function imageSources(container: HTMLElement | Element): string[] {
  return Array.from(container.querySelectorAll('img')).map((img) =>
    decodeURIComponent(img.getAttribute('src') || '')
  )
}

function mockPointerEvent(): void {
  if (typeof window.PointerEvent === 'function') return
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number
    constructor(type: string, eventInit: PointerEventInit = {}) {
      super(type, eventInit)
      this.pointerId = eventInit.pointerId ?? 1
    }
  }
  Object.defineProperty(window, 'PointerEvent', {
    value: PointerEventPolyfill,
    configurable: true,
    writable: true,
  })
}

/** jsdom 对 location.reload 的「Not implemented: navigation」通过虚拟 console 上报 */
function trackNavigationErrors(): { count: () => number; stop: () => void } {
  const virtualConsole = (window as unknown as { _virtualConsole?: { on: (e: string, fn: (err: Error) => void) => void; removeListener: (e: string, fn: (err: Error) => void) => void } })._virtualConsole
  let count = 0
  const handler = (error: Error) => {
    if (error.message.includes('navigation')) count += 1
  }
  virtualConsole?.on('jsdomError', handler)
  return {
    count: () => count,
    stop: () => virtualConsole?.removeListener('jsdomError', handler),
  }
}

function Harness() {
  const { locale } = useTranslation()
  return (
    <>
      <span data-testid="active-locale">{locale}</span>
      <LandingPage />
    </>
  )
}

describe('Landing page interactions', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    mockPointerEvent()
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
      update: jest.fn(),
    } as unknown as ReturnType<typeof useSession>)
  })

  afterEach(() => {
    document.cookie = 'locale=en; path=/'
  })

  it('switches the hero stage, ambient light, GPS HUD, CTA and social card when a destination is picked', () => {
    const { container } = render(<Harness />)
    const root = screen.getByTestId('landing-root')

    const stage = screen.getByTestId('hero-stage')
    expect(imageSources(stage)[0]).toContain('after-female-paris.jpg')
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=paris')
    expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('Create with Paris →')
    expect(root).toHaveStyle({ '--ambient-primary': '#ff9a4d' })
    expect(within(stage).getByText(/GPS 48\.8566, 2\.3522/)).toBeInTheDocument()
    expect(screen.getByTestId('hero-social-card')).toHaveTextContent('@lina.travels')

    const tokyoThumb = screen.getByRole('button', { name: 'Tokyo' })
    expect(tokyoThumb).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(tokyoThumb)

    expect(imageSources(screen.getByTestId('hero-stage'))[0]).toContain('after-female-tokyo.jpg')
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=tokyo')
    expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('Create with Tokyo →')
    expect(root).toHaveStyle({ '--ambient-primary': '#38bdf8' })
    expect(within(screen.getByTestId('hero-stage')).getByText(/GPS 35\.6595, 139\.7005/)).toBeInTheDocument()
    expect(screen.getByTestId('hero-social-card')).toHaveTextContent('@mei.onfilm')
    expect(screen.getByRole('button', { name: 'Tokyo' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Paris' })).toHaveAttribute('aria-pressed', 'false')
    expect(container.textContent).not.toContain('CONCEPT')
  })

  it('opens a Radix dialog comparing the original and the result from the BEFORE card', async () => {
    render(<Harness />)

    fireEvent.click(screen.getByTestId('hero-before-card'))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeInTheDocument()
    expect(within(dialog).getByText('Paris · Original vs. Result')).toBeInTheDocument()
    const sources = imageSources(dialog)
    expect(sources.some((src) => src.includes('before-female-bedroom.jpg'))).toBe(true)
    expect(sources.some((src) => src.includes('after-female-paris.jpg'))).toBe(true)

    fireEvent.click(within(dialog).getByRole('button', { name: 'Close comparison' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
  })

  it('hides the BEFORE card for destinations without a real original photo', async () => {
    render(<Harness />)

    fireEvent.click(screen.getByRole('button', { name: 'Iceland coordinate' }))

    await waitFor(() => {
      expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('Create with Iceland →')
    })
    expect(screen.queryByTestId('hero-before-card')).not.toBeInTheDocument()
  })

  it('supports pointer dragging, keyboard stepping and synced presets on the before/after slider', () => {
    render(<Harness />)
    const frame = screen.getByTestId('compare-frame')
    const slider = screen.getByTestId('compare-slider')

    expect(slider).toHaveAttribute('role', 'slider')
    expect(slider).toHaveAttribute('aria-valuemin', '0')
    expect(slider).toHaveAttribute('aria-valuemax', '100')
    expect(slider).toHaveAttribute('aria-valuenow', '88')
    expect(slider).toHaveAttribute('aria-valuetext', 'Original visible 88%')

    const seeOriginal = screen.getByRole('button', { name: 'See original 88%' })
    const half = screen.getByRole('button', { name: '50/50 split 50%' })
    const seeResult = screen.getByRole('button', { name: 'See result 12%' })
    expect(seeOriginal).toHaveAttribute('aria-pressed', 'true')
    expect(half).toHaveAttribute('aria-pressed', 'false')

    jest
      .spyOn(frame, 'getBoundingClientRect')
      .mockReturnValue({ left: 0, top: 0, width: 400, height: 500, right: 400, bottom: 500, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)

    // 拖拽：pointerdown 位于 50% 处
    fireEvent.pointerDown(frame, { clientX: 200, button: 0, pointerId: 1 })
    fireEvent.pointerMove(frame, { clientX: 210, button: 0, pointerId: 1 })
    fireEvent.pointerUp(frame, { clientX: 210, button: 0, pointerId: 1 })

    expect(slider).toHaveAttribute('aria-valuenow', '53')
    expect(seeOriginal).toHaveAttribute('aria-pressed', 'false')

    // 松开后再移动不生效
    fireEvent.pointerMove(frame, { clientX: 300, button: 0, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '53')

    // 键盘步进
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider).toHaveAttribute('aria-valuenow', '54')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(slider).toHaveAttribute('aria-valuenow', '52')

    // 快捷档位与激活态联动
    fireEvent.click(half)
    expect(slider).toHaveAttribute('aria-valuenow', '50')
    expect(half).toHaveAttribute('aria-pressed', 'true')
    expect(seeOriginal).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(seeResult)
    expect(slider).toHaveAttribute('aria-valuenow', '12')
    expect(seeResult).toHaveAttribute('aria-pressed', 'true')
    expect(half).toHaveAttribute('aria-pressed', 'false')
  })

  it('opens the comparison dialog from a matrix card without scrolling to the top', async () => {
    const scrollSpy = jest.fn()
    Element.prototype.scrollIntoView = scrollSpy as unknown as typeof Element.prototype.scrollIntoView
    const scrollToSpy = jest.spyOn(window, 'scrollTo').mockImplementation(() => {})

    render(<Harness />)

    const matrix = screen.getByTestId('compare-matrix')
    fireEvent.click(within(matrix).getByRole('button', { name: 'Compare the Santorini result' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Santorini · Original vs. Result')).toBeInTheDocument()
    // 共享选中态同步到 Hero，但不改变滚动位置
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=santorini')
    expect(scrollSpy).not.toHaveBeenCalled()
    expect(scrollToSpy).not.toHaveBeenCalled()
    scrollToSpy.mockRestore()
  })

  it('filters the gallery by scene with at least two photos per category', () => {
    render(<Harness />)
    const grid = screen.getByTestId('gallery-grid')

    const expectCards = (ids: string[]) => {
      const rendered = Array.from(grid.querySelectorAll('[data-showcase-id]')).map((node) =>
        node.getAttribute('data-showcase-id')
      )
      expect(rendered.sort()).toEqual(ids.sort())
    }

    const clickFilter = (name: string) => {
      fireEvent.click(within(screen.getByTestId('gallery-filters')).getByRole('button', { name }))
    }

    expectCards(['paris', 'tokyo', 'santorini', 'swiss', 'venice', 'kyoto', 'iceland'])
    clickFilter('City Walk')
    expectCards(['paris', 'tokyo', 'venice', 'kyoto'])
    expect(screen.getByTestId('gallery-count')).toHaveTextContent('4 photos')
    clickFilter('Blue Hour')
    expectCards(['paris', 'tokyo', 'venice', 'iceland'])
    clickFilter('Islands & Alps')
    expectCards(['santorini', 'swiss', 'iceland'])
    clickFilter('Couples & Aurora')
    expectCards(['paris', 'santorini', 'venice', 'kyoto'])
    clickFilter('All')
    expectCards(['paris', 'tokyo', 'santorini', 'swiss', 'venice', 'kyoto', 'iceland'])

    const kyotoCard = grid.querySelector('[data-showcase-id="kyoto"]') as HTMLElement
    expect(kyotoCard.querySelector('a')).toHaveAttribute('href', '/create?dest=kyoto')
    expect(kyotoCard.querySelector('a')).toHaveAccessibleName('Create with the Kyoto coordinate')
    expect(kyotoCard.querySelector('img')).toHaveStyle({ objectPosition: 'center 30%' })
  })

  it('places 7 map pins by true coordinates and syncs the detail panel and CTA', () => {
    render(<Harness />)

    const pins = screen.getAllByRole('button', { name: /coordinate$/ })
    expect(pins).toHaveLength(7)

    const expected = { paris: [48.8566, 2.3522], tokyo: [35.6595, 139.7005], iceland: [63.4194, -19.006] }
    Object.entries(expected).forEach(([id, [lat, lng]]) => {
      const pin = pins.find((node) => node.getAttribute('aria-label') === `${id[0].toUpperCase()}${id.slice(1)} coordinate`)
      expect(pin).toBeDefined()
      const point = projectGeoToPercent(lat, lng)
      expect(parseFloat(pin!.style.left)).toBeCloseTo(point.x, 4)
      expect(parseFloat(pin!.style.top)).toBeCloseTo(point.y, 4)
    })

    // 欧洲密集区仅当前项显示文字标签
    const map = screen.getByTestId('world-map')
    expect(within(map).getByText('Paris')).toBeInTheDocument()
    expect(within(map).queryByText('Venice')).not.toBeInTheDocument()
    expect(within(map).queryByText('Santorini')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Iceland coordinate' }))

    expect(screen.getByRole('button', { name: 'Iceland coordinate' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(map).getByText('Iceland')).toBeInTheDocument()
    expect(within(map).queryByText('Paris')).not.toBeInTheDocument()
    const detail = screen.getByTestId('map-detail')
    expect(imageSources(detail)[0]).toContain('gallery-iceland-aurora.jpg')
    expect(within(detail).getByText('63.4194')).toBeInTheDocument()
    expect(within(detail).getByText('-19.0060')).toBeInTheDocument()
    expect(screen.getByTestId('map-cta')).toHaveAttribute('href', '/create?dest=iceland')
    expect(screen.getByTestId('map-cta')).toHaveTextContent('Lock the Iceland coordinate and create →')
  })

  it('previews matching coordinates in the simulated search box', async () => {
    render(<Harness />)
    const search = screen.getByLabelText('Search showcase coordinates')

    fireEvent.change(search, { target: { value: 'kyoto' } })
    const option = await within(screen.getByTestId('map-search-results')).findByRole('button', {
      name: /Kyoto/,
    })
    fireEvent.click(option)

    expect(screen.getByTestId('map-cta')).toHaveAttribute('href', '/create?dest=kyoto')

    fireEvent.change(search, { target: { value: 'atlantis' } })
    expect(await screen.findByText('No matching showcase coordinate')).toBeInTheDocument()
    expect(
      within(screen.getByTestId('map-search-results')).getByRole('link', {
        name: /Search more places in the workshop/,
      })
    ).toHaveAttribute('href', '/create')
  })

  it('switches between zh and en instantly without reloading and keeps the selected destination', async () => {
    const navigation = trackNavigationErrors()
    const { container } = render(<Harness />)

    fireEvent.click(screen.getByRole('button', { name: 'Tokyo' }))

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /English/ }))
    })

    await waitFor(() => {
      expect(screen.getByTestId('active-locale')).toHaveTextContent('zh')
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('一张自拍，把你拍在世界任何角落。')
    expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('带着「东京」去创作 →')
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=tokyo')
    expect(screen.getByText('告别 AI 塑料感。')).toBeInTheDocument()
    expect(screen.getByText('在地图上，挑一个你想站的位置。')).toBeInTheDocument()
    expect(screen.getByText('三步，把自拍变成实拍。')).toBeInTheDocument()
    expect(screen.getByText('像真的，因为细节经得起看。')).toBeInTheDocument()
    expect(screen.getByText('用户反馈')).toBeInTheDocument()
    expect(document.body.querySelector('nav[aria-label="主要"]')).not.toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /English/ }))
    })

    await waitFor(() => {
      expect(screen.getByTestId('active-locale')).toHaveTextContent('en')
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('One selfie. Photographed anywhere on Earth.')
    // 英文模式下除语言切换器目标标签外不得残留中文
    const text = container.textContent ?? ''
    expect(CJK_PATTERN.test(text.replace('中文', ''))).toBe(false)
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=tokyo')

    // 无刷新切换：jsdom 未上报任何 navigation（reload）错误
    expect(navigation.count()).toBe(0)
    navigation.stop()
  })

  it('renders the dark language switcher and sign-in entry for guests', () => {
    render(<LandingPage />)

    expect(screen.getByRole('link', { name: 'Login' })).toHaveAttribute('href', '/auth/signin')
    expect(screen.getAllByRole('link', { name: /My Gallery/ })[0]).toHaveAttribute('href', '/gallery')
    expect(screen.getAllByRole('link', { name: 'Try Free' })[0]).toHaveAttribute('href', '/create?dest=paris')
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /Compare/ })[0]).toHaveAttribute('href', '#compare')
  })
})

describe('LanguageSwitcher reloadOnSwitch', () => {
  it('does not reload when reloadOnSwitch is false (dark homepage variant)', () => {
    const navigation = trackNavigationErrors()
    document.cookie = 'locale=en; path=/'
    render(<LanguageSwitcher theme="dark" reloadOnSwitch={false} />)

    fireEvent.click(screen.getByRole('button', { name: /English/ }))

    expect(document.cookie).toContain('locale=zh')
    expect(navigation.count()).toBe(0)
    navigation.stop()
  })

  it('keeps the default reload behaviour for existing pages', () => {
    const navigation = trackNavigationErrors()
    document.cookie = 'locale=en; path=/'
    render(<LanguageSwitcher />)

    fireEvent.click(screen.getByRole('button', { name: /English/ }))

    expect(document.cookie).toContain('locale=zh')
    expect(navigation.count()).toBeGreaterThan(0)
    navigation.stop()
    document.cookie = 'locale=en; path=/'
  })
})
