import { Profiler } from 'react'
import { render, screen, waitFor, fireEvent, act, within } from '@testing-library/react'
import { getSession, useSession } from 'next-auth/react'
import { useRouter, redirect, notFound } from 'next/navigation'
import { useTranslation } from '@/hooks/use-translation'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { t as translate, type Locale } from '@/lib/i18n'
import { verifyAdminAccess } from '@/lib/admin-auth'
import AdminStatsPage, {
  dynamic as pageDynamic,
  runtime as pageRuntime,
  metadata as pageMetadata,
} from '@/app/settings/admin/page'
import { AdminStats } from '@/app/settings/admin/AdminStats'
import SettingsPage from '@/app/settings/page'
import { addGap, inconsistentTrendCases, sampleTrend } from '../fixtures/admin-stats-trend'

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  getSession: jest.fn(),
  signOut: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  redirect: jest.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  }),
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
}))

jest.mock('@/app/settings/admin/WebsiteVisits', () => ({ WebsiteVisits: () => null }))

jest.mock('@/hooks/use-translation', () => ({ useTranslation: jest.fn() }))
jest.mock('@/components/ui/confirm-dialog', () => ({ useConfirmDialog: jest.fn() }))
jest.mock('@/lib/admin-auth', () => ({
  verifyAdminAccess: jest.fn(),
}))

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>
const mockUseRouter = useRouter as jest.MockedFunction<typeof useRouter>
const mockRedirect = redirect as jest.MockedFunction<typeof redirect>
const mockNotFound = notFound as jest.MockedFunction<typeof notFound>
const mockUseTranslation = useTranslation as jest.MockedFunction<typeof useTranslation>
const mockUseConfirmDialog = useConfirmDialog as jest.MockedFunction<typeof useConfirmDialog>
const mockVerifyAdminAccess = verifyAdminAccess as jest.MockedFunction<typeof verifyAdminAccess>

function setupLocale(locale: Locale) {
  mockUseTranslation.mockReturnValue({
    locale,
    t: (key: string) => translate(key, locale),
    setLocale: jest.fn(),
    isHydrated: true,
    isInitialized: true,
  })
}

const SAMPLE_STATS = sampleTrend()

describe('AdminStatsPage server guard (/settings/admin)', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    setupLocale('zh')
    global.fetch = jest.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('exports force-dynamic, nodejs runtime, and noindex/nofollow metadata', () => {
    expect(pageDynamic).toBe('force-dynamic')
    expect(pageRuntime).toBe('nodejs')
    expect(pageMetadata.robots).toEqual({ index: false, follow: false })
  })

  it('redirects unauthenticated visitors to signin with callbackUrl', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'unauthenticated' })

    await expect(AdminStatsPage()).rejects.toThrow(
      'NEXT_REDIRECT:/auth/signin?callbackUrl=%2Fsettings%2Fadmin'
    )
    expect(mockRedirect).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
  })

  it('calls notFound() for forbidden users / missing config / deleted accounts', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'forbidden' })

    await expect(AdminStatsPage()).rejects.toThrow('NEXT_NOT_FOUND')
    expect(mockNotFound).toHaveBeenCalledTimes(1)
  })

  it('renders generic unavailable fallback without mounting stats fetcher on auth outage', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'unavailable' })

    const element = await AdminStatsPage()
    render(element)

    expect(screen.getByText('统计服务暂不可用')).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('mounts AdminStats only when server auth authorizes the admin', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    mockUseSession.mockReturnValue({
      data: { user: { id: 'admin-1', name: 'Admin' }, expires: '2099-01-01' },
      status: 'authenticated',
    } as never)
    mockUseRouter.mockReturnValue({ replace: jest.fn(), push: jest.fn() } as never)
    ;(global.fetch as jest.Mock).mockResolvedValue({
      status: 200,
      json: async () => SAMPLE_STATS,
    })

    const element = await AdminStatsPage()
    render(element)

    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')
    expect(screen.getByTestId('metric-today-successful-generations')).toHaveTextContent('5')
    expect(screen.getByTestId('metric-last7days-new-users')).toHaveTextContent('4')
    expect(screen.getByTestId('metric-last7days-successful-generations')).toHaveTextContent('12')
  })
})

describe('AdminStats client view (AC-1 & AC-2)', () => {
  const originalFetch = global.fetch
  let replaceMock: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    replaceMock = jest.fn()
    mockUseRouter.mockReturnValue({ replace: replaceMock, push: jest.fn() } as never)
    mockUseSession.mockReturnValue({
      data: { user: { id: 'admin-1', name: 'Admin' }, expires: '2099-01-01' },
      status: 'authenticated',
    } as never)
    global.fetch = jest.fn() as unknown as typeof fetch
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('shows loading without zeros, then renders exact metrics, timezone, date ranges, and methodology in zh and en', async () => {
    setupLocale('zh')
    let resolveFetch!: (value: unknown) => void
    ;(global.fetch as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        resolveFetch = resolve
      })
    )

    const { rerender } = render(<AdminStats />)

    // While loading: loading text shown, NO metric cells / zeros rendered
    expect(screen.getByText('正在读取统计数据...')).toBeInTheDocument()
    expect(screen.queryByTestId('metric-today-new-users')).not.toBeInTheDocument()

    await act(async () => {
      resolveFetch({ status: 200, json: async () => SAMPLE_STATS })
    })

    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')
    expect(screen.getByTestId('metric-today-successful-generations')).toHaveTextContent('5')
    expect(screen.getByTestId('metric-last7days-new-users')).toHaveTextContent('4')
    expect(screen.getByTestId('metric-last7days-successful-generations')).toHaveTextContent('12')
    expect(screen.getByTestId('admin-stats-timezone')).toHaveTextContent(
      'Asia/Shanghai (UTC+08:00)'
    )
    expect(screen.getByTestId('admin-stats-date-range')).toHaveTextContent(
      '2026-12-10 ~ 2026-12-16'
    )
    expect(screen.getByText(/删图|删除单张图片/)).toBeInTheDocument()
    expect(screen.getByText(/注销账号/)).toBeInTheDocument()

    // Switch to English
    setupLocale('en')
    rerender(<AdminStats />)
    expect(screen.getByText('Admin Basic Statistics')).toBeInTheDocument()
    expect(screen.getByText('New Registered Users (accounts)')).toBeInTheDocument()
    expect(screen.getByText('Successful Generations (count)')).toBeInTheDocument()
    expect(screen.getByText(/deleting an image does not reduce/i)).toBeInTheDocument()
  })

  it('switches complete windows using the original request, with dates and exact daily and window values', async () => {
    setupLocale('zh')
    ;(global.fetch as jest.Mock).mockResolvedValue({ status: 200, json: async () => SAMPLE_STATS })
    render(<AdminStats />)

    const table = await screen.findByRole('table', { name: '逐日趋势' })
    const dateRows = () => within(table).getAllByRole('rowheader')
    expect(dateRows()).toHaveLength(7)
    expect(dateRows()[0]).toHaveTextContent('2026-12-10')
    expect(dateRows()[6]).toHaveTextContent('2026-12-16今日未完')
    expect(screen.getByText('2026-12-16 12:00:00')).toBeInTheDocument()
    expect(screen.getByText(/历史覆盖未经核实/)).toBeInTheDocument()
    expect(screen.getByTestId('admin-stats-window-metrics')).toHaveTextContent('12 ÷ 4')
    expect(within(table).getByText('2.5')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith('/api/admin/stats?view=trend', {
      method: 'GET', cache: 'no-store', credentials: 'same-origin', signal: expect.any(AbortSignal),
    })

    const longWindow = screen.getByRole('button', { name: '最近 30 天' })
    fireEvent.click(longWindow)
    expect(longWindow).toHaveAttribute('aria-pressed', 'true')
    expect(dateRows()).toHaveLength(30)
    expect(dateRows()[0]).toHaveTextContent('2026-11-17')
    expect(screen.getByTestId('admin-stats-window-metrics')).toHaveTextContent('13 ÷ 5')
    expect(screen.getByTestId('metric-last7days-successful-generations')).toHaveTextContent('12')
    expect(screen.getByTestId('admin-stats-stock')).toHaveTextContent('6')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it.each(['2026-12-01', '2026-12-12', '2026-12-16'])('marks a gap on %s without zeroing unaffected periods', async date => {
    setupLocale('zh')
    const trend = addGap(SAMPLE_STATS, date)
    ;(global.fetch as jest.Mock).mockResolvedValue({ status: 200, json: async () => trend })
    render(<AdminStats />)
    const metric = await screen.findByTestId('metric-last7days-successful-generations')
    expect(metric).toHaveTextContent(date === '2026-12-01' ? '12' : '历史缺口')
    expect(screen.getByTestId('metric-today-successful-generations')).toHaveTextContent(date === '2026-12-16' ? '历史缺口' : '5')
    fireEvent.click(screen.getByRole('button', { name: '最近 30 天' }))
    expect(screen.getByText('区间含历史缺口，汇总不可用。')).toBeInTheDocument()
    expect(screen.queryByTestId('admin-stats-window-metrics')).not.toBeInTheDocument()
    const table = screen.getByRole('table', { name: '逐日趋势' })
    expect(within(table).getByRole('row', { name: new RegExp(`${date}.*历史缺口`) })).toBeInTheDocument()
    expect(screen.getByTestId('admin-stats-stock')).toHaveTextContent('6')
    expect(global.fetch).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['HTTP 503', { status: 503 }],
    ...inconsistentTrendCases.map(([description, patch]) => [description, {
      status: 200, json: async () => ({ ...SAMPLE_STATS, ...patch }),
    }] as const),
  ] as const)('clears the whole snapshot on %s and replaces it on retry', async (_, response) => {
    setupLocale('zh')
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({ status: 200, json: async () => SAMPLE_STATS })
      .mockResolvedValueOnce(response)
      .mockResolvedValueOnce({
        status: 200, json: async () => ({ ...sampleTrend(true), asOf: '2026-12-16T05:00:00.000Z' }),
      })
    render(<AdminStats />)
    await screen.findByTestId('admin-stats-stock')
    fireEvent.click(screen.getByRole('button', { name: '最近 30 天' }))
    fireEvent.click(screen.getByRole('button', { name: '刷新' }))
    expect(screen.queryByTestId('admin-stats-stock')).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '逐日趋势' })).not.toBeInTheDocument()
    await screen.findByRole('alert')
    expect(screen.queryAllByTestId(/^metric-(today|last7days)-/)).toHaveLength(0)
    expect(screen.queryByTestId('admin-stats-stock')).not.toBeInTheDocument()
    expect(screen.queryByTestId('admin-stats-window-metrics')).not.toBeInTheDocument()
    expect(screen.queryByTestId('admin-stats-timezone')).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '逐日趋势' })).not.toBeInTheDocument()
    expect(screen.queryByText('2026-12-16 12:00:00')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByTestId('admin-stats-stock')).toHaveTextContent('0')
    expect(within(screen.getByTestId('admin-stats-window-metrics')).getByText('无样本')).toBeInTheDocument()
    expect(screen.getByText('2026-12-16 13:00:00')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '最近 30 天' })).toHaveAttribute('aria-pressed', 'true')
    expect(global.fetch).toHaveBeenCalledTimes(3)
  })

  it('renders four explicit zeros with empty-period notice when database has no matching records', async () => {
    setupLocale('zh')
    ;(global.fetch as jest.Mock).mockResolvedValue({
      status: 200,
      json: async () => sampleTrend(true),
    })

    render(<AdminStats />)

    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('0')
    expect(screen.getByTestId('metric-today-successful-generations')).toHaveTextContent('0')
    expect(screen.getByTestId('metric-last7days-new-users')).toHaveTextContent('0')
    expect(screen.getByTestId('metric-last7days-successful-generations')).toHaveTextContent('0')
    expect(screen.getByText(/暂无新增记录/)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('never renders zero on 503, malformed payload, or network failure, and recovers on retry', async () => {
    setupLocale('zh')
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({ status: 503, json: async () => ({ error: 'UNAVAILABLE' }) })
      .mockResolvedValueOnce({ status: 200, json: async () => ({ today: { newUsers: 'bad' } }) })
      .mockRejectedValueOnce(new Error('network offline'))
      .mockResolvedValueOnce({ status: 200, json: async () => SAMPLE_STATS })

    render(<AdminStats />)

    // 1. 503 error state
    expect(await screen.findByRole('alert')).toHaveTextContent('读取失败，请重试')
    expect(screen.queryByTestId('metric-today-new-users')).not.toBeInTheDocument()

    // 2. Retry -> malformed payload -> still error, no zeros
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('读取失败，请重试')
    expect(screen.queryByTestId('metric-today-new-users')).not.toBeInTheDocument()

    // 3. Retry -> network failure -> still error, no zeros
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('读取失败，请重试')
    expect(screen.queryByTestId('metric-today-new-users')).not.toBeInTheDocument()

    // 4. Retry -> succeeds
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('clears metrics and leaves restricted view on 401/403 or session sign-out, and revalidates on bfcache pageshow', async () => {
    setupLocale('zh')
    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({ status: 200, json: async () => SAMPLE_STATS })
      .mockResolvedValueOnce({ status: 403, json: async () => ({ error: 'FORBIDDEN' }) })

    render(<AdminStats />)
    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')

    act(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
    expect(screen.queryByTestId('admin-stats-stock')).not.toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '逐日趋势' })).not.toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(1)

    jest.mocked(getSession).mockResolvedValueOnce(mockUseSession().data)
    // Simulate browser back/forward cache restoration -> re-fetches and handles 403
    const persistedEvent = new Event('pageshow') as PageTransitionEvent
    Object.defineProperty(persistedEvent, 'persisted', { value: true })
    await act(async () => {
      window.dispatchEvent(persistedEvent)
    })

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/settings')
    })
    expect(screen.queryByTestId('metric-today-new-users')).not.toBeInTheDocument()
  })

  it('clears metrics and ignores late in-flight responses when user signs out or switches account', async () => {
    setupLocale('zh')
    let resolveAdminFetch!: (value: unknown) => void
    ;(global.fetch as jest.Mock).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAdminFetch = resolve
      })
    )

    const { rerender } = render(<AdminStats />)
    expect(screen.getByText('正在读取统计数据...')).toBeInTheDocument()

    // User signs out while initial admin fetch is still in flight
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
    } as never)
    rerender(<AdminStats />)

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
    })

    // Late response resolves after sign-out -> must be ignored
    await act(async () => {
      resolveAdminFetch({ status: 200, json: async () => SAMPLE_STATS })
    })
    expect(screen.queryByTestId('metric-today-new-users')).not.toBeInTheDocument()
  })

  it('prevents stale metrics on the very first DOM commit when switching to a normal user, loading, unauthenticated, or empty-id session', async () => {
    setupLocale('zh')

    const metricTestIds = [
      'metric-today-new-users',
      'metric-today-successful-generations',
      'metric-last7days-new-users',
      'metric-last7days-successful-generations',
    ]
    const readMetricCells = (container: HTMLElement) =>
      metricTestIds
        .map((id) => container.querySelector(`[data-testid="${id}"]`)?.textContent ?? null)
        .filter((value): value is string => value !== null)

    let resolveNormalUserFetch!: (value: unknown) => void
    let resolveAdminReloadAfterLoading!: (value: unknown) => void

    ;(global.fetch as jest.Mock)
      .mockResolvedValueOnce({ status: 200, json: async () => SAMPLE_STATS })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveNormalUserFetch = resolve
        })
      )
      .mockResolvedValueOnce({ status: 200, json: async () => SAMPLE_STATS })
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveAdminReloadAfterLoading = resolve
        })
      )

    const commits: Array<{ metrics: string[]; hasRefresh: boolean }> = []
    const rootRef: { current: HTMLElement | null } = { current: null }
    const onRender = () => {
      if (!rootRef.current) return
      commits.push({
        metrics: readMetricCells(rootRef.current),
        hasRefresh: rootRef.current.textContent?.includes('刷新') ?? false,
      })
    }

    const { container, rerender } = render(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )
    rootRef.current = container

    // 1. Initial admin load succeeds -> four metrics visible
    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')
    expect(readMetricCells(container)).toEqual(['2', '5', '4', '12'])
    expect(global.fetch).toHaveBeenCalledTimes(1)

    // 2. Switch directly from admin to normal user -> first commit must have ZERO stale metrics/refresh button
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: { user: { id: 'user-2', name: 'Normal User' }, expires: '2099-01-01' },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )

    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toEqual({ metrics: [], hasRefresh: false })
    expect(readMetricCells(container)).toEqual([])
    expect(screen.queryByRole('button', { name: '刷新' })).not.toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(2)

    // After 403 resolves -> still no metrics and redirected to /settings
    await act(async () => {
      resolveNormalUserFetch({ status: 403, json: async () => ({ error: 'FORBIDDEN' }) })
    })
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/settings')
    })
    expect(readMetricCells(container)).toEqual([])
    expect(screen.queryByRole('button', { name: '刷新' })).not.toBeInTheDocument()

    // 3. Re-enter admin session -> loads fresh 200 metrics
    mockUseSession.mockReturnValue({
      data: { user: { id: 'admin-1', name: 'Admin' }, expires: '2099-01-01' },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )
    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')
    expect(global.fetch).toHaveBeenCalledTimes(3)

    // 4. Transition to status='loading' (even if stale session object remains) -> first commit AND settled DOM have no metrics
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: { user: { id: 'admin-1', name: 'Admin' }, expires: '2099-01-01' },
      status: 'loading',
    } as never)
    rerender(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toEqual({ metrics: [], hasRefresh: false })
    expect(readMetricCells(container)).toEqual([])
    expect(screen.queryByRole('button', { name: '刷新' })).not.toBeInTheDocument()
    expect(screen.getByText('正在读取统计数据...')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledTimes(3)

    // 5. Return from loading to admin-1 -> must NOT reuse pre-loading metrics before fresh fetch finishes
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: { user: { id: 'admin-1', name: 'Admin' }, expires: '2099-01-01' },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toEqual({ metrics: [], hasRefresh: false })
    expect(global.fetch).toHaveBeenCalledTimes(4)

    await act(async () => {
      resolveAdminReloadAfterLoading({ status: 200, json: async () => SAMPLE_STATS })
    })
    expect(await screen.findByTestId('metric-today-new-users')).toHaveTextContent('2')

    // 6. Switch directly from ready admin to unauthenticated -> first commit AND settled DOM have no metrics
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
    } as never)
    rerender(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toEqual({ metrics: [], hasRefresh: false })
    expect(readMetricCells(container)).toEqual([])
    expect(screen.queryByRole('button', { name: '刷新' })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
    })

    // 7. Authenticated session with blank user.id -> no metrics, no extra fetch, redirects to signin
    replaceMock.mockClear()
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: { user: { id: '   ', name: 'Broken Session' }, expires: '2099-01-01' },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="admin-stats-session-isolation" onRender={onRender}>
        <AdminStats />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toEqual({ metrics: [], hasRefresh: false })
    expect(global.fetch).toHaveBeenCalledTimes(4)
    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
    })
  })
})

describe('SettingsPage admin entry and fault isolation (AC-2 & AC-3)', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    setupLocale('zh')
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'user@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)
    mockUseRouter.mockReturnValue({ push: jest.fn(), back: jest.fn() } as never)
    mockUseConfirmDialog.mockReturnValue({
      showConfirm: jest.fn(),
      ConfirmDialog: () => null,
    } as never)
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('shows the /settings/admin link in Quick Actions only when /api/admin/access returns 204', async () => {
    global.fetch = jest.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input)
      if (url === '/api/user/stats') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ totalImages: 9, dailyUsage: 3, dailyLimit: 100 }),
        })
      }
      if (url === '/api/user/provider') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ provider: 'google' }),
        })
      }
      if (url === '/api/admin/access') {
        return Promise.resolve({ ok: true, status: 204 })
      }
      return Promise.resolve({ ok: false, status: 404 })
    }) as unknown as typeof fetch

    render(<SettingsPage />)

    const adminLink = await screen.findByRole('link', { name: '管理员统计' })
    expect(adminLink).toHaveAttribute('href', '/settings/admin')
    expect(screen.getByText('9')).toBeInTheDocument()
    expect(screen.getByText('3/100')).toBeInTheDocument()
  })

  it('silently hides the admin entry on 403 without breaking personal stats', async () => {
    global.fetch = jest.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input)
      if (url === '/api/user/stats') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ totalImages: 11, dailyUsage: 4, dailyLimit: 100 }),
        })
      }
      if (url === '/api/user/provider') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ provider: 'google' }),
        })
      }
      if (url === '/api/admin/access') {
        return Promise.resolve({
          ok: false,
          status: 403,
          json: async () => ({ error: 'FORBIDDEN' }),
        })
      }
      return Promise.resolve({ ok: false, status: 404 })
    }) as unknown as typeof fetch

    render(<SettingsPage />)

    expect(await screen.findByText('11')).toBeInTheDocument()
    expect(screen.getByText('4/100')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()
  })

  it('silently hides the admin entry on network error without breaking personal stats', async () => {
    global.fetch = jest.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input)
      if (url === '/api/user/stats') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ totalImages: 14, dailyUsage: 6, dailyLimit: 100 }),
        })
      }
      if (url === '/api/user/provider') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ provider: 'email' }),
        })
      }
      if (url === '/api/admin/access') {
        return Promise.reject(new Error('admin access outage'))
      }
      return Promise.resolve({ ok: false, status: 404 })
    }) as unknown as typeof fetch

    render(<SettingsPage />)

    expect(await screen.findByText('邮箱账户')).toBeInTheDocument()
    expect(screen.getByText('14')).toBeInTheDocument()
    expect(screen.getByText('6/100')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()
  })

  it('hides the admin entry on the very first DOM commit when switching from admin to normal user, loading, or unauthenticated', async () => {
    let adminAccessCallCount = 0
    let resolveUser2Access!: (value: unknown) => void
    let resolveAdminReloadAccess!: (value: unknown) => void

    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin User',
          email: 'admin@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)

    global.fetch = jest.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input)
      if (url === '/api/user/stats') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ totalImages: 9, dailyUsage: 3, dailyLimit: 100 }),
        })
      }
      if (url === '/api/user/provider') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ provider: 'google' }),
        })
      }
      if (url === '/api/admin/access') {
        adminAccessCallCount += 1
        if (adminAccessCallCount === 1) {
          return Promise.resolve({ ok: true, status: 204 })
        }
        if (adminAccessCallCount === 2) {
          return new Promise((resolve) => {
            resolveUser2Access = resolve
          })
        }
        if (adminAccessCallCount === 3) {
          return Promise.resolve({ ok: true, status: 204 })
        }
        return new Promise((resolve) => {
          resolveAdminReloadAccess = resolve
        })
      }
      return Promise.resolve({ ok: false, status: 404 })
    }) as unknown as typeof fetch

    const commits: boolean[] = []
    const rootRef: { current: HTMLElement | null } = { current: null }
    const hasAdminLink = (container: HTMLElement) =>
      Boolean(container.querySelector('a[href="/settings/admin"]'))

    const onRender = () => {
      if (!rootRef.current) return
      commits.push(hasAdminLink(rootRef.current))
    }

    const { container, rerender } = render(
      <Profiler id="settings-admin-entry-isolation" onRender={onRender}>
        <SettingsPage />
      </Profiler>
    )
    rootRef.current = container

    // 1. Admin sees the /settings/admin link and personal stats
    expect(await screen.findByRole('link', { name: '管理员统计' })).toHaveAttribute(
      'href',
      '/settings/admin'
    )
    expect(screen.getByText('3/100')).toBeInTheDocument()

    // 2. Switch directly to normal user -> first DOM commit MUST already hide /settings/admin
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-2',
          name: 'Normal User',
          email: 'user@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="settings-admin-entry-isolation" onRender={onRender}>
        <SettingsPage />
      </Profiler>
    )

    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toBe(false)
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()

    // After 403 returns -> link remains absent and personal stats remain intact
    await act(async () => {
      resolveUser2Access({ ok: false, status: 403, json: async () => ({ error: 'FORBIDDEN' }) })
    })
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()
    expect(screen.getByText('3/100')).toBeInTheDocument()

    // 3. Re-enter admin -> link reappears after 204
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin User',
          email: 'admin@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="settings-admin-entry-isolation" onRender={onRender}>
        <SettingsPage />
      </Profiler>
    )
    expect(await screen.findByRole('link', { name: '管理员统计' })).toBeInTheDocument()

    // 4. Switch to loading -> first commit hides link and revokes cached authorization
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin User',
          email: 'admin@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'loading',
    } as never)
    rerender(
      <Profiler id="settings-admin-entry-isolation" onRender={onRender}>
        <SettingsPage />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toBe(false)
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()

    // 5. Return to admin-1 with pending /api/admin/access -> link must stay hidden until fresh 204
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin User',
          email: 'admin@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)
    rerender(
      <Profiler id="settings-admin-entry-isolation" onRender={onRender}>
        <SettingsPage />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toBe(false)
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()

    await act(async () => {
      resolveAdminReloadAccess({ ok: true, status: 204 })
    })
    expect(await screen.findByRole('link', { name: '管理员统计' })).toBeInTheDocument()

    // 6. Switch to unauthenticated -> first commit hides link immediately
    commits.length = 0
    mockUseSession.mockReturnValue({
      data: null,
      status: 'unauthenticated',
    } as never)
    rerender(
      <Profiler id="settings-admin-entry-isolation" onRender={onRender}>
        <SettingsPage />
      </Profiler>
    )
    expect(commits.length).toBeGreaterThanOrEqual(1)
    expect(commits[0]).toBe(false)
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()
  })

  it('ignores late 204 /api/admin/access responses from a previous admin session after switching to a normal user', async () => {
    let resolveAdminAccess!: (value: unknown) => void
    let adminAccessCalls = 0

    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'admin-1',
          name: 'Admin User',
          email: 'admin@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)

    global.fetch = jest.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input)
      if (url === '/api/user/stats') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ totalImages: 7, dailyUsage: 2, dailyLimit: 100 }),
        })
      }
      if (url === '/api/user/provider') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ provider: 'google' }),
        })
      }
      if (url === '/api/admin/access') {
        adminAccessCalls += 1
        if (adminAccessCalls === 1) {
          return new Promise((resolve) => {
            resolveAdminAccess = resolve
          })
        }
        return Promise.resolve({ ok: false, status: 403, json: async () => ({ error: 'FORBIDDEN' }) })
      }
      return Promise.resolve({ ok: false, status: 404 })
    }) as unknown as typeof fetch

    const { rerender } = render(<SettingsPage />)
    expect(await screen.findByText('2/100')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()

    // Switch to normal user before admin-1's /api/admin/access resolves
    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-2',
          name: 'Normal User',
          email: 'user@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)
    rerender(<SettingsPage />)

    // Late 204 from admin-1 resolves -> must be ignored
    await act(async () => {
      resolveAdminAccess({ ok: true, status: 204 })
    })
    expect(screen.queryByRole('link', { name: '管理员统计' })).not.toBeInTheDocument()
    expect(screen.getByText('2/100')).toBeInTheDocument()
  })
})
