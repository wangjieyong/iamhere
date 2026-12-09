import React from 'react'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { LandingPage } from '@/components/landing/landing-page'
import { LanguageSwitcher } from '@/components/ui/language-switcher'
import { useTranslation } from '@/hooks/use-translation'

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

/** 7 城点赞数唯一来源：数据层 */
const EXPECTED_LIKES: Record<string, number> = {
  paris: 148,
  tokyo: 219,
  santorini: 186,
  swiss: 172,
  venice: 163,
  kyoto: 205,
  iceland: 191,
}

/** 地图 Pin 的无障碍名称 */
const PIN_LABEL: Record<string, string> = {
  paris: 'Paris',
  tokyo: 'Tokyo',
  santorini: 'Santorini',
  swiss: 'Switzerland',
  venice: 'Venice',
  kyoto: 'Kyoto',
  iceland: 'Iceland',
}

/** 地图 Pin 的固定视觉位置 */
const EXPECTED_MAP_POSITIONS: Record<string, [number, number]> = {
  iceland: [24, 25],
  paris: [34, 41],
  swiss: [49, 44],
  venice: [44, 60],
  santorini: [56, 75],
  kyoto: [73, 62],
  tokyo: [85, 44],
}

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

  it('switches the hero stage, ambient light, picker coordinates, HUD, CTA and social card when a destination is picked', () => {
    const { container } = render(<Harness />)
    const root = screen.getByTestId('landing-root')

    const stage = screen.getByTestId('hero-stage')
    expect(imageSources(stage)[0]).toContain('after-female-paris.jpg')
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=paris')
    expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('Create in Paris →')
    expect(root).toHaveStyle({ '--ambient-1': '#ff9a4d', '--ambient-2': '#7a3b1e' })
    expect(screen.getByTestId('hero-coordinates')).toHaveTextContent('48.8606° N, 2.3376° E')
    expect(within(stage).getByText('48.8606° N, 2.3376° E · 35mm f/1.8')).toBeInTheDocument()
    expect(within(stage).getByText('AFTER · Real Scene')).toBeInTheDocument()
    expect(screen.getByTestId('hero-social-card')).toHaveTextContent('@lina.travels')
    expect(screen.getByTestId('hero-social-likes')).toHaveTextContent('148')

    // D-1：选中项拼接 thumbActive，未选项不带
    const parisThumb = screen.getByRole('button', { name: /Paris, Seine/ })
    expect(parisThumb).toHaveAttribute('aria-pressed', 'true')
    expect(parisThumb.className).toContain('thumbActive')
    const tokyoThumb = screen.getByRole('button', { name: /Tokyo, Shibuya/ })
    expect(tokyoThumb).toHaveAttribute('aria-pressed', 'false')
    expect(tokyoThumb.className).not.toContain('thumbActive')
    expect(tokyoThumb).toHaveTextContent('Blue Hour')

    fireEvent.click(tokyoThumb)

    expect(imageSources(screen.getByTestId('hero-stage'))[0]).toContain('after-female-tokyo.jpg')
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=tokyo')
    expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('Create in Tokyo →')
    expect(root).toHaveStyle({ '--ambient-1': '#38bdf8' })
    expect(screen.getByTestId('hero-coordinates')).toHaveTextContent('35.6595° N, 139.7005° E')
    expect(within(screen.getByTestId('hero-stage')).getByText('35.6595° N, 139.7005° E · 50mm f/1.4')).toBeInTheDocument()
    expect(screen.getByTestId('hero-social-card')).toHaveTextContent('@mei.onfilm')
    expect(screen.getByRole('button', { name: /Tokyo, Shibuya/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /Tokyo, Shibuya/ }).className).toContain('thumbActive')
    expect(screen.getByRole('button', { name: /Paris, Seine/ })).toHaveAttribute('aria-pressed', 'false')
    expect(container.textContent).not.toContain('CONCEPT')
  })

  it('renders data-driven likes, channel and time for all seven destinations (no hard-coded 2418)', () => {
    render(<Harness />)

    Object.entries(EXPECTED_LIKES).forEach(([id, likes]) => {
      fireEvent.click(screen.getByRole('button', { name: `${PIN_LABEL[id]} coordinate` }))
      expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', `/create?dest=${id}`)
      expect(screen.getByTestId('hero-social-likes')).toHaveTextContent(String(likes))
      expect(screen.getByTestId('hero-social-likes')).not.toHaveTextContent('2418')
      expect(screen.getByTestId('hero-social-card')).toHaveTextContent('Shared by a friend')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Tokyo coordinate' }))
    expect(screen.getByTestId('hero-social-card')).toHaveTextContent('3 min ago')
    fireEvent.click(screen.getByRole('button', { name: 'Iceland coordinate' }))
    expect(screen.getByTestId('hero-social-card')).toHaveTextContent('Yesterday')
  })

  it('opens a Radix dialog comparing the original and the result from the BEFORE card', async () => {
    render(<Harness />)

    const beforeCard = screen.getByTestId('hero-before-card')
    expect(beforeCard).toHaveAccessibleName('Open the Paris original vs. result comparison')
    expect(beforeCard).toHaveTextContent('Everyday bedroom selfie')
    fireEvent.click(beforeCard)

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toBeInTheDocument()
    expect(dialog.className).toContain('max-w-[680px]')
    expect(dialog.className).toContain('max-h-[90dvh]')
    expect(dialog.className).toContain('overflow-hidden')
    const dialogBody = within(dialog).getByTestId('showcase-dialog-body')
    expect(dialogBody.className).toContain('overflow-y-auto')
    expect(within(dialog).getByText('Original vs. Result · Identity & Lighting Check')).toBeInTheDocument()
    expect(within(dialog).getByText('BEFORE · Everyday iPhone front-camera selfie')).toBeInTheDocument()
    expect(within(dialog).getByText('AFTER · Paris real-scene result')).toBeInTheDocument()
    expect(dialog.querySelectorAll('.aspect-\\[3\\/4\\]')).toHaveLength(2)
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
      expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('Create in Iceland →')
    })
    expect(screen.queryByTestId('hero-before-card')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Kyoto coordinate' }))
    expect(screen.queryByTestId('hero-before-card')).not.toBeInTheDocument()
  })

  it('starts the before/after slider at 50% within 4–96% with both badges visible, pointer clamping, keyboard stepping and synced presets', () => {
    render(<Harness />)
    const frame = screen.getByTestId('compare-frame')
    const slider = screen.getByTestId('compare-slider')

    expect(slider).toHaveAttribute('role', 'slider')
    expect(slider).toHaveAttribute('aria-valuemin', '4')
    expect(slider).toHaveAttribute('aria-valuemax', '96')
    expect(slider).toHaveAttribute('aria-valuenow', '50')
    expect(slider).toHaveAttribute('aria-valuetext', 'Original visible 50%')
    expect(slider.style.left).toBe('50%')

    // D-4：两个角标常驻可见，不随位置隐藏
    const beforeBadge = screen.getByTestId('compare-badge-before')
    const afterBadge = screen.getByTestId('compare-badge-after')
    expect(beforeBadge).toHaveTextContent('BEFORE · Living Room Selfie')
    expect(afterBadge).toHaveTextContent('AFTER · Venice Grand Canal Dusk')
    expect(beforeBadge.style.opacity).toBe('')
    expect(afterBadge.style.opacity).toBe('')
    expect(screen.getByText('← Drag to inspect skin & lighting →')).toBeInTheDocument()

    const seeOriginal = screen.getByRole('button', { name: 'Original' })
    const half = screen.getByRole('button', { name: '50/50 Split' })
    const seeResult = screen.getByRole('button', { name: 'Result' })
    expect(half).toHaveAttribute('aria-pressed', 'true')
    expect(seeOriginal).toHaveAttribute('aria-pressed', 'false')
    expect(seeResult).toHaveAttribute('aria-pressed', 'false')

    jest
      .spyOn(frame, 'getBoundingClientRect')
      .mockReturnValue({ left: 0, top: 0, width: 400, height: 500, right: 400, bottom: 500, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)

    // 拖到右边界外：钳制在 96%，不贴边裁切
    fireEvent.pointerDown(frame, { clientX: 200, button: 0, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '50')
    fireEvent.pointerMove(frame, { clientX: 600, button: 0, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '96')
    fireEvent.pointerUp(frame, { clientX: 600, button: 0, pointerId: 1 })
    expect(seeOriginal).toHaveAttribute('aria-pressed', 'false')
    expect(half).toHaveAttribute('aria-pressed', 'false')

    // 松开后再移动不生效
    fireEvent.pointerMove(frame, { clientX: 100, button: 0, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '96')

    // 键盘步进：右边界不再越界，向左逐步回退
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(slider).toHaveAttribute('aria-valuenow', '96')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(slider).toHaveAttribute('aria-valuenow', '94')

    // 拖到左边界外：钳制在 4%
    fireEvent.pointerDown(frame, { clientX: -50, button: 0, pointerId: 2 })
    expect(slider).toHaveAttribute('aria-valuenow', '4')
    fireEvent.pointerUp(frame, { clientX: -50, button: 0, pointerId: 2 })

    // 快捷档位与激活态联动
    fireEvent.click(seeOriginal)
    expect(slider).toHaveAttribute('aria-valuenow', '88')
    expect(seeOriginal).toHaveAttribute('aria-pressed', 'true')
    expect(half).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(half)
    expect(slider).toHaveAttribute('aria-valuenow', '50')
    expect(half).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(seeResult)
    expect(slider).toHaveAttribute('aria-valuenow', '12')
    expect(seeResult).toHaveAttribute('aria-pressed', 'true')
    expect(half).toHaveAttribute('aria-pressed', 'false')
  })

  it('renders the single heading + 2x2 contact sheet and opens the comparison dialog from a matrix card without scrolling', async () => {
    const scrollSpy = jest.fn()
    Element.prototype.scrollIntoView = scrollSpy as unknown as typeof Element.prototype.scrollIntoView
    const scrollToSpy = jest.spyOn(window, 'scrollTo').mockImplementation(() => {})

    render(<Harness />)

    // 整屏只有一组主标题，位于右侧主标题区
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(5)
    expect(screen.getByRole('heading', { level: 2, name: 'Your real face. Re-lit for any corner of the world.' })).toBeInTheDocument()
    expect(screen.getByText('1 Bedroom Selfie → 4 Real Climates & Lighting Moods')).toBeInTheDocument()
    expect(screen.getByText('Click any frame to compare original vs. result')).toBeInTheDocument()
    expect(imageSources(screen.getByTestId('compare-sheet'))[0]).toContain('before-female-bedroom.jpg')

    const matrix = screen.getByTestId('compare-matrix')
    const cards = within(matrix).getAllByRole('button')
    expect(cards).toHaveLength(4)
    expect(cards.map((card) => card.getAttribute('data-showcase-id'))).toEqual(['paris', 'tokyo', 'santorini', 'swiss'])
    expect(within(matrix).getByText('Santorini, Oia')).toBeInTheDocument()
    expect(within(matrix).getByText('Aegean Sun')).toBeInTheDocument()

    fireEvent.click(within(matrix).getByRole('button', { name: 'Compare the Santorini result' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('AFTER · Santorini real-scene result')).toBeInTheDocument()
    // 共享选中态同步到 Hero，但不改变滚动位置
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=santorini')
    // Radix 会把弹窗之外的页面标记为 aria-hidden，因此直接读取 Hero 缩略卡节点
    expect(document.querySelector('[data-testid="hero-destinations"] [data-showcase-id="santorini"]')).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(scrollSpy).not.toHaveBeenCalled()
    expect(scrollToSpy).not.toHaveBeenCalled()
    scrollToSpy.mockRestore()
  })

  it('renders the 4-column bento gallery in the explicit order with a wide Kyoto card, white active pills and a single arrow per card', () => {
    render(<Harness />)
    const grid = screen.getByTestId('gallery-grid')

    const order = () =>
      Array.from(grid.querySelectorAll('[data-showcase-id]')).map((node) => String(node.getAttribute('data-showcase-id')))
    const card = (id: string) => grid.querySelector(`[data-showcase-id="${id}"]`) as HTMLElement

    // 「全部场景」顺序固定：4 + 2(京都宽卡) + 1 + 1
    expect(order()).toEqual(['paris', 'tokyo', 'venice', 'santorini', 'kyoto', 'iceland', 'swiss'])
    expect(card('kyoto').className).toContain('galleryCardWide')
    expect(card('paris').className).not.toContain('galleryCardWide')

    // 精简 3 层信息
    expect(within(card('paris')).getByText('Solo Travel Portrait')).toBeInTheDocument()
    expect(within(card('paris')).getByText('France · Seine Riverside, Paris')).toBeInTheDocument()
    expect(within(card('paris')).getByText('48.8606° N · 35mm f/1.8 · Golden Hour')).toBeInTheDocument()

    // D-2：只有一个箭头，没有额外的 SVG 图标
    const cta = card('paris').querySelector('[class*="galleryCta"]') as HTMLElement
    expect(cta.textContent).toBe('Shoot this coordinate →')
    expect(cta.querySelectorAll('svg')).toHaveLength(0)
    order().forEach((id) => {
      const text = card(id).textContent ?? ''
      expect((text.match(/→/g) ?? []).length).toBe(1)
      expect(card(id).querySelector('a')).toHaveAttribute('href', `/create?dest=${id}`)
    })
    expect(card('kyoto').querySelector('a')).toHaveAccessibleName('Create with the Kyoto coordinate')

    // 人像对象定位
    expect(card('kyoto').querySelector('img')).toHaveStyle({ objectPosition: 'center 25%' })
    expect(card('paris').querySelector('img')).toHaveStyle({ objectPosition: 'center 20%' })

    // 筛选 Pills：首项 All Scenes，选中态白底黑字，无数量角标
    const filters = screen.getByTestId('gallery-filters')
    const allScenes = within(filters).getByRole('button', { name: 'All Scenes' })
    expect(allScenes).toHaveAttribute('aria-pressed', 'true')
    expect(allScenes.className).toContain('pillActive')
    expect(screen.queryByTestId('gallery-count')).not.toBeInTheDocument()

    const clickFilter = (name: string) => {
      fireEvent.click(within(filters).getByRole('button', { name }))
    }

    clickFilter('City Walk')
    expect(order()).toEqual(['paris', 'tokyo', 'venice', 'kyoto'])
    expect(card('kyoto').className).not.toContain('galleryCardWide')
    clickFilter('Blue Hour')
    expect(order()).toEqual(['tokyo', 'venice', 'kyoto', 'iceland'])
    clickFilter('Islands & Alps')
    expect(order()).toEqual(['santorini', 'iceland', 'swiss'])
    clickFilter('Couples & Aurora')
    expect(order()).toEqual(['paris', 'santorini', 'kyoto', 'iceland'])
    clickFilter('All Scenes')
    expect(order()).toEqual(['paris', 'tokyo', 'venice', 'santorini', 'kyoto', 'iceland', 'swiss'])
  })

  it('renders 7 named capsule pins at the fixed visual positions and syncs the preview card across all destinations', () => {
    render(<Harness />)

    const map = screen.getByTestId('world-map')
    const pins = screen.getAllByRole('button', { name: / coordinate$/ })
    expect(pins).toHaveLength(7)

    Object.entries(EXPECTED_MAP_POSITIONS).forEach(([id, [x, y]]) => {
      const btn = map.querySelector(`button[data-pin-id="${id}"]`) as HTMLButtonElement | null
      expect(btn).not.toBeNull()
      expect(btn!.style.left).toBe(`${x}%`)
      expect(btn!.style.top).toBe(`${y}%`)
      expect(btn!.getAttribute('data-map-x')).toBe(String(x))
      expect(btn!.getAttribute('data-map-y')).toBe(String(y))
      // 桌面端每个 Pin 都带城市名，不随选中态隐藏
      expect(btn!.textContent).not.toBe('')
    })
    expect(within(map).getByText('Paris')).toBeInTheDocument()
    expect(within(map).getByText('Venice')).toBeInTheDocument()
    expect(within(map).getByText('Santorini')).toBeInTheDocument()
    expect(within(map).getByText('Tokyo')).toBeInTheDocument()

    // 区域缩放与桌面重复选地条已移除；紧凑切换条仍由 CSS 控制仅在移动端显示
    expect(screen.queryByTestId('map-region-switcher')).not.toBeInTheDocument()
    const quickBar = screen.getByTestId('map-destination-list')
    const quickButtons = within(quickBar).getAllByRole('button')
    expect(quickButtons).toHaveLength(7)
    // 移动端快捷按钮不收缩，并由 44px 最小高度保证触控目标
    quickButtons.forEach((button) => {
      expect(button.className).toContain('mapQuickPill')
      expect(button.className).toContain('shrink-0')
    })

    const detail = screen.getByTestId('map-detail')
    ;[
      { id: 'iceland', name: 'Iceland', lat: '63.4186° N', lng: '19.0060° W', img: 'gallery-iceland-aurora.jpg', title: 'Iceland · Vík Aurora Coast' },
      { id: 'swiss', name: 'Switzerland', lat: '46.6243° N', lng: '8.0414° E', img: 'after-female-swiss.jpg', title: 'Swiss Alps · Grindelwald Slopes' },
      { id: 'venice', name: 'Venice', lat: '45.4408° N', lng: '12.3155° E', img: 'after-male-venice.jpg', title: 'Venice · Grand Canal at Dusk' },
      { id: 'santorini', name: 'Santorini', lat: '36.4618° N', lng: '25.3753° E', img: 'after-female-santorini.jpg', title: 'Santorini · Oia White-Wall Afternoon' },
      { id: 'kyoto', name: 'Kyoto', lat: '35.0037° N', lng: '135.7783° E', img: 'gallery-kyoto-couple.jpg', title: 'Kyoto · Gion Lantern Lane' },
      { id: 'tokyo', name: 'Tokyo', lat: '35.6595° N', lng: '139.7005° E', img: 'after-female-tokyo.jpg', title: 'Tokyo · Shibuya Neon in the Rain' },
      { id: 'paris', name: 'Paris', lat: '48.8606° N', lng: '2.3376° E', img: 'after-female-paris.jpg', title: 'Paris · Seine Riverside Café' },
    ].forEach((c) => {
      const btn = screen.getByRole('button', { name: `${c.name} coordinate` })
      fireEvent.click(btn)
      expect(btn).toHaveAttribute('aria-pressed', 'true')
      expect(btn.className).toContain('pinActive')
      expect(within(detail).getByText(c.title)).toBeInTheDocument()
      expect(imageSources(detail)[0]).toContain(c.img)
      expect(screen.getByTestId('map-coordinates')).toHaveTextContent(`${c.lat}, ${c.lng}`)
      expect(screen.getByTestId('map-cta')).toHaveAttribute('href', `/create?dest=${c.id}`)
      expect(screen.getByTestId('map-cta')).toHaveTextContent(`Lock the ${c.name} coordinate and create →`)
      // 选中态同步到 Hero
      expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', `/create?dest=${c.id}`)
    })
  })

  it('embeds a Mapbox Search capsule that filters the 7 coordinates in place and links to /create for anything else', async () => {
    render(<Harness />)

    const toggle = screen.getByTestId('map-search-toggle')
    expect(toggle).toHaveTextContent('Mapbox Search')
    expect(toggle).toHaveTextContent('Eiffel Tower, Paris, France')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()

    fireEvent.click(toggle)
    const search = screen.getByRole('searchbox')
    expect(search).toBeInTheDocument()

    fireEvent.change(search, { target: { value: 'kyoto' } })
    const option = await within(screen.getByTestId('map-search-results')).findByRole('button', { name: /Kyoto/ })
    // 搜索词同步过滤地图 Pin 与航线：仅保留京都 1 个 Pin，且不再从当前坐标引出航线
    const mapCanvas = screen.getByTestId('world-map')
    expect(
      Array.from(mapCanvas.querySelectorAll('button[data-pin-id]')).map((pin) => pin.getAttribute('data-pin-id'))
    ).toEqual(['kyoto'])
    expect(mapCanvas.querySelectorAll('path[data-route-to]')).toHaveLength(0)
    fireEvent.click(option)

    // 选中并收起搜索后恢复全部 7 个 Pin 与 6 条航线
    expect(screen.getByTestId('map-cta')).toHaveAttribute('href', '/create?dest=kyoto')
    expect(screen.getAllByRole('button', { name: / coordinate$/ })).toHaveLength(7)
    expect(mapCanvas.querySelectorAll('path[data-route-to]')).toHaveLength(6)
    // 选中后收起搜索并清空输入
    expect(screen.getByTestId('map-search-toggle')).toHaveTextContent('Gion Hanamikoji, Kyoto, Japan')

    fireEvent.click(screen.getByTestId('map-search-toggle'))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'atlantis' } })
    expect(await screen.findByText('No matching showcase coordinate')).toBeInTheDocument()
    // 无匹配：隐藏全部 Pin，但保留 /create 搜索更多入口
    expect(
      within(screen.getByTestId('map-search')).getByRole('link', {
        name: /Search more places in the workshop/,
      })
    ).toHaveAttribute('href', '/create')

    // Escape 关闭搜索
    fireEvent.keyDown(screen.getByTestId('map-search'), { key: 'Escape' })
    expect(screen.getByTestId('map-search-toggle')).toBeInTheDocument()
  })

  it('switches between zh and en instantly without reloading and keeps the selected destination', async () => {
    const navigation = trackNavigationErrors()
    const { container } = render(<Harness />)

    fireEvent.click(screen.getByRole('button', { name: /Tokyo, Shibuya/ }))
    expect(screen.getByRole('group', { name: 'Destinations' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Destination quick selector' })).toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /English/ }))
    })

    await waitFor(() => {
      expect(screen.getByTestId('active-locale')).toHaveTextContent('zh')
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('一张自拍，把你拍在世界任何角落。')
    expect(screen.getByRole('group', { name: '目的地选择' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '目的地快速切换' })).toBeInTheDocument()
    expect(screen.getByTestId('hero-primary-cta')).toHaveTextContent('带着「东京」去创作 →')
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=tokyo')
    expect(screen.getByTestId('hero-coordinates')).toHaveTextContent('35.6595° N, 139.7005° E')
    expect(screen.getByText('像 35mm 相机直出，告别 AI 塑料感')).toBeInTheDocument()
    expect(screen.getByText('不止固定模板，在地图上点选地球任意街角')).toBeInTheDocument()
    expect(screen.getByText('三步完成跨时空旅拍，全程不到 1 分钟')).toBeInTheDocument()
    expect(screen.getByText('下一张旅拍大片，不用等年假和机票')).toBeInTheDocument()
    expect(screen.getByTestId('map-cta')).toHaveTextContent('锁定「东京」坐标开始创作 →')
    // 导航 landmark 的无障碍名称必须随语言切换，而不是泄露 i18n key
    expect(screen.getByRole('navigation', { name: '主导航' })).toBeInTheDocument()
    expect(document.body.querySelector('nav[aria-label^="landing."]')).not.toBeInTheDocument()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /English/ }))
    })

    await waitFor(() => {
      expect(screen.getByTestId('active-locale')).toHaveTextContent('en')
    })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('One selfie. Photographed anywhere on Earth.')
    expect(screen.getByRole('group', { name: 'Destinations' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument()
    // 英文模式下除语言切换器目标标签外不得残留中文
    const text = container.textContent ?? ''
    expect(CJK_PATTERN.test(text.replace('中文', ''))).toBe(false)
    expect(screen.getByTestId('hero-primary-cta')).toHaveAttribute('href', '/create?dest=tokyo')

    // 无刷新切换：jsdom 未上报任何 navigation（reload）错误
    expect(navigation.count()).toBe(0)
    navigation.stop()
  })

  it('renders the dark language switcher and a borderless sign-in entry for guests with compact 320px guards', () => {
    render(<LandingPage />)

    const langButton = screen.getByRole('button', { name: /English/ })
    expect(langButton.className).toContain('whitespace-nowrap')
    expect(langButton.className).toContain('shrink-0')
    expect(langButton.querySelector('svg')).toHaveAttribute('stroke', 'currentColor')
    expect(langButton).toHaveTextContent('中文')

    const loginLink = screen.getByRole('link', { name: 'Sign In' })
    expect(loginLink).toHaveAttribute('href', '/auth/signin')
    const loginButton = loginLink.querySelector('button') as HTMLButtonElement
    expect(loginButton.className).toContain('whitespace-nowrap')
    expect(loginButton.className).toContain('shrink-0')
    expect(loginButton.className).toContain('hover:bg-white/5')
    expect(loginButton.className).not.toContain('border')
    expect(screen.queryByRole('link', { name: 'Login' })).not.toBeInTheDocument()

    // 未登录：桌面主导航只有 4 个锚点，不含 /gallery
    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' })
    expect(within(primaryNav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '#compare',
      '#gallery',
      '#map',
      '#steps',
    ])
    expect(screen.queryByRole('link', { name: /My Gallery/ })).not.toBeInTheDocument()

    const tryFree = screen.getByRole('link', { name: 'Try Free' })
    expect(tryFree).toHaveAttribute('href', '/create?dest=paris')
    expect(tryFree.className).toContain('md:inline-flex')

    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' })
    expect(menuButton.className).toContain('menuButton')
    fireEvent.click(menuButton)
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    expect(mobileNav).toBeInTheDocument()
    expect(within(mobileNav).getByRole('link', { name: 'My Gallery' })).toHaveAttribute('href', '/gallery')
    expect(within(mobileNav).getAllByRole('link', { name: /Before & After/ })[0]).toHaveAttribute('href', '#compare')
    expect(within(mobileNav).getByRole('link', { name: 'Try Free' })).toHaveAttribute('href', '/create?dest=paris')
  })

  it('renders the GPS coordinate picker UI for step 2 and compact trust cards without a section title', () => {
    render(<LandingPage />)

    expect(screen.getByTestId('step-gps-ui')).toHaveTextContent('35.6595° N, 139.7004° E')
    expect(screen.getByTestId('step-gps-ui')).toHaveTextContent('Shibuya · Eiffel Tower · Venice · Any search')
    // STEP 02 使用独立的 stepGpsDot，不再与 Hero HUD 的绿色 gpsDot 共用同名样式
    const stepDot = screen.getByTestId('step-gps-ui').querySelector('span[aria-hidden="true"]') as HTMLElement
    expect(stepDot.className).toContain('stepGpsDot')
    expect(stepDot.className).not.toContain('gpsDot')
    const heroDot = screen.getByTestId('hero-hud').querySelector('span[aria-hidden="true"]') as HTMLElement
    expect(heroDot.className).toContain('gpsDot')
    expect(heroDot.className).not.toContain('stepGpsDot')
    expect(screen.getByText('Pick anywhere on the map')).toBeInTheDocument()
    expect(screen.getByTestId('step-1').querySelector('img')).toBeInTheDocument()
    expect(screen.getByTestId('step-3').querySelector('img')).toBeInTheDocument()

    const trust = screen.getByTestId('trust-grid')
    expect(within(trust).getAllByRole('heading', { level: 3 })).toHaveLength(4)
    expect(within(trust).getByText('Private by Design')).toBeInTheDocument()
    expect(
      within(trust).getByText(
        'Uploaded portraits are used only for this generation; originals are not persisted, and gallery results can be cleared at any time.'
      )
    ).toBeInTheDocument()
    expect(within(trust).getByRole('link', { name: 'Read the Privacy Policy' })).toHaveAttribute('href', '/privacy')

    const testimonials = screen.getByTestId('testimonials')
    expect(within(testimonials).getAllByText('★★★★★')).toHaveLength(3)
    expect(within(testimonials).getByText('Chen Siyu')).toBeInTheDocument()
    expect(within(testimonials).getByText('Kevin Lin')).toBeInTheDocument()
    expect(within(testimonials).getByText('Zhou Jianing')).toBeInTheDocument()
    expect(within(testimonials).getByText(/As a photographer, I first check which side the light comes from/)).toBeInTheDocument()

    expect(screen.getByTestId('footer-cta')).toHaveAttribute('href', '/create?dest=paris')
    expect(screen.getByTestId('footer-cta')).toHaveTextContent('Generate my first travel shot →')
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
