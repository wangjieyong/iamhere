/**
 * @jest-environment node
 */
import { verifyAdminAccess } from '@/lib/admin-auth'
import { getAdminStats } from '@/lib/admin-stats'
import { getRegistrationGenerationStats, type StatsResult } from '@/lib/registration-generation-stats'
import { inconsistentTrendCases, sampleTrend } from '../fixtures/admin-stats-trend'
import {
  GET as getAdminAccess,
  dynamic as accessDynamic,
  runtime as accessRuntime,
} from '@/app/api/admin/access/route'
import {
  GET as getAdminStatsRoute,
  dynamic as statsDynamic,
  runtime as statsRuntime,
} from '@/app/api/admin/stats/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))

jest.mock('@/lib/admin-auth', () => {
  const actual = jest.requireActual('@/lib/admin-auth')
  return {
    ...actual,
    verifyAdminAccess: jest.fn(),
  }
})

jest.mock('@/lib/admin-stats', () => ({
  getAdminStats: jest.fn(),
}))

jest.mock('@/lib/registration-generation-stats', () => ({
  getRegistrationGenerationStats: jest.fn(),
}))

const mockTrend = jest.mocked(getRegistrationGenerationStats)
const trendRequest = () => new Request('http://localhost/api/admin/stats?view=trend')

const mockVerifyAdminAccess = verifyAdminAccess as jest.MockedFunction<typeof verifyAdminAccess>
const mockGetAdminStats = getAdminStats as jest.MockedFunction<typeof getAdminStats>

function assertPrivateNoStoreHeaders(response: Response) {
  expect(response.headers.get('cache-control')).toBe(
    'private, no-store, no-cache, must-revalidate'
  )
  expect(response.headers.get('pragma')).toBe('no-cache')
  expect(response.headers.get('vary')).toBe('Cookie')
}

describe('Admin API routes (/api/admin/access and /api/admin/stats)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('exports force-dynamic and nodejs runtime for both routes', () => {
    expect(accessDynamic).toBe('force-dynamic')
    expect(accessRuntime).toBe('nodejs')
    expect(statsDynamic).toBe('force-dynamic')
    expect(statsRuntime).toBe('nodejs')
  })

  it('returns 401 UNAUTHENTICATED with private headers and skips stats aggregation when unauthenticated', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'unauthenticated' })

    const accessRes = await getAdminAccess()
    expect(accessRes.status).toBe(401)
    assertPrivateNoStoreHeaders(accessRes)
    expect(await accessRes.json()).toEqual({ error: 'UNAUTHENTICATED' })

    const statsRes = await getAdminStatsRoute()
    expect(statsRes.status).toBe(401)
    assertPrivateNoStoreHeaders(statsRes)
    expect(await statsRes.json()).toEqual({ error: 'UNAUTHENTICATED' })
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it('returns 403 FORBIDDEN with private headers and skips stats aggregation when forbidden', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'forbidden' })

    const accessRes = await getAdminAccess()
    expect(accessRes.status).toBe(403)
    assertPrivateNoStoreHeaders(accessRes)
    expect(await accessRes.json()).toEqual({ error: 'FORBIDDEN' })

    const statsRes = await getAdminStatsRoute()
    expect(statsRes.status).toBe(403)
    assertPrivateNoStoreHeaders(statsRes)
    expect(await statsRes.json()).toEqual({ error: 'FORBIDDEN' })
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it('returns 503 UNAVAILABLE with private headers when auth verification fails', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'unavailable' })

    const accessRes = await getAdminAccess()
    expect(accessRes.status).toBe(503)
    assertPrivateNoStoreHeaders(accessRes)
    expect(await accessRes.json()).toEqual({ error: 'UNAVAILABLE' })

    const statsRes = await getAdminStatsRoute()
    expect(statsRes.status).toBe(503)
    assertPrivateNoStoreHeaders(statsRes)
    expect(await statsRes.json()).toEqual({ error: 'UNAVAILABLE' })
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it('returns 204 (empty body) for /api/admin/access without aggregating, and 200 contract for /api/admin/stats', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    const summary = {
      today: { newUsers: 2, successfulGenerations: 5 },
      last7Days: { newUsers: 4, successfulGenerations: 12 },
      timeZone: 'Asia/Shanghai',
      utcOffset: 'UTC+08:00',
      todayDate: '2026-12-16',
      last7DaysStartDate: '2026-12-10',
      last7DaysEndDate: '2026-12-16',
      generatedAt: '2026-12-16T04:00:00.000Z',
    }
    mockGetAdminStats.mockResolvedValue(summary)

    const accessRes = await getAdminAccess()
    expect(accessRes.status).toBe(204)
    assertPrivateNoStoreHeaders(accessRes)
    expect(await accessRes.text()).toBe('')
    expect(mockGetAdminStats).not.toHaveBeenCalled()

    const statsRes = await getAdminStatsRoute()
    expect(statsRes.status).toBe(200)
    assertPrivateNoStoreHeaders(statsRes)
    const body = await statsRes.json()
    expect(body).toEqual(summary)
    expect(Object.keys(body).sort()).toEqual([
      'generatedAt',
      'last7Days',
      'last7DaysEndDate',
      'last7DaysStartDate',
      'timeZone',
      'today',
      'todayDate',
      'utcOffset',
    ])
  })

  it.each([
    ['unauthenticated', 401, 'UNAUTHENTICATED'],
    ['forbidden', 403, 'FORBIDDEN'],
    ['unavailable', 503, 'UNAVAILABLE'],
  ] as const)('does not query either aggregate on a trend request when %s', async (status, code, error) => {
    mockVerifyAdminAccess.mockResolvedValue({ status })
    const response = await getAdminStatsRoute(trendRequest())
    expect(response.status).toBe(code)
    assertPrivateNoStoreHeaders(response)
    expect(await response.json()).toEqual({ error })
    expect(mockTrend).not.toHaveBeenCalled()
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it('uses one authorized trend read and projects only necessary aggregate fields', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    const { days, last7Days, last30Days, ...metadata } = sampleTrend()
    const privateMarker = 'SYNTHETIC_PRIVATE_MARKER'
    const bounds = { startAt: 'unused test boundary', endAtExclusive: 'unused test boundary' }
    const sourceDays = days.map(day => ({ ...day, ...bounds }))
    const source = {
      ...metadata,
      session: privateMarker,
      last7Days: { ...last7Days, ...bounds, days: sourceDays.slice(-7) },
      last30Days: {
        ...last30Days, ...bounds,
        days: sourceDays.map(day => day.status === 'observed'
          ? { ...day, userId: privateMarker, metrics: { ...day.metrics, email: privateMarker } }
          : day),
      },
    } satisfies StatsResult & { session: string }
    mockTrend.mockImplementationOnce(async () => {
      expect(mockVerifyAdminAccess).toHaveBeenCalledTimes(1)
      return source
    })
    const response = await getAdminStatsRoute(trendRequest())
    expect(response.status).toBe(200)
    assertPrivateNoStoreHeaders(response)
    expect(await response.json()).toEqual(sampleTrend())
    expect(mockTrend).toHaveBeenCalledTimes(1)
    expect(mockTrend).toHaveBeenCalledWith()
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it.each(['', '?view=Trend', '?view=trend&view=trend'])('keeps the default route contract for query %s', async query => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    await getAdminStatsRoute(new Request(`http://localhost/api/admin/stats${query}`))
    expect(mockGetAdminStats).toHaveBeenCalledTimes(1)
    expect(mockTrend).not.toHaveBeenCalled()
  })

  it('returns a private generic 503 for invalid, failed, and thrown trend results', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    mockTrend.mockResolvedValueOnce({ status: 'query_failed' })
      .mockResolvedValueOnce({ status: 'invalid_input' })
      .mockRejectedValueOnce(new Error('SYNTHETIC_PRIVATE_MARKER'))
    for (let attempt = 0; attempt < 3; attempt++) {
      const response = await getAdminStatsRoute(trendRequest())
      expect(response.status).toBe(503)
      expect(await response.json()).toEqual({ error: 'UNAVAILABLE' })
      assertPrivateNoStoreHeaders(response)
    }
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it.each(inconsistentTrendCases)('rejects a trend with %s using a private generic 503', async (_, patch) => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    const { days, last7Days, last30Days, ...metadata } = { ...sampleTrend(), ...patch }
    const bounds = { startAt: 'unused test boundary', endAtExclusive: 'unused test boundary' }
    const sourceDays = days.map(day => ({ ...day, ...bounds }))
    mockTrend.mockResolvedValueOnce({
      ...metadata,
      last7Days: { ...last7Days, ...bounds, days: sourceDays.slice(-7) },
      last30Days: { ...last30Days, ...bounds, days: sourceDays },
    })

    const response = await getAdminStatsRoute(trendRequest())
    expect(response.status).toBe(503)
    assertPrivateNoStoreHeaders(response)
    expect(await response.json()).toEqual({ error: 'UNAVAILABLE' })
    expect(mockTrend).toHaveBeenCalledTimes(1)
    expect(mockGetAdminStats).not.toHaveBeenCalled()
  })

  it('returns 503 UNAVAILABLE without partial metrics or sensitive error leaks when aggregation throws', async () => {
    mockVerifyAdminAccess.mockResolvedValue({ status: 'authorized' })
    mockGetAdminStats.mockRejectedValue(
      new Error(
        'CANARY_ADMIN_EMAIL=secret@snapthere.app DATABASE_URL=postgres://user:pass@db/prod SELECT * FROM User'
      )
    )

    const statsRes = await getAdminStatsRoute()
    expect(statsRes.status).toBe(503)
    assertPrivateNoStoreHeaders(statsRes)

    const rawText = await statsRes.text()
    expect(JSON.parse(rawText)).toEqual({ error: 'UNAVAILABLE' })
    expect(rawText).not.toContain('CANARY_ADMIN_EMAIL')
    expect(rawText).not.toContain('secret@snapthere.app')
    expect(rawText).not.toContain('DATABASE_URL')
    expect(rawText).not.toContain('SELECT')
    expect(rawText).not.toContain('newUsers')
    expect(rawText).not.toContain('successfulGenerations')
  })
})
