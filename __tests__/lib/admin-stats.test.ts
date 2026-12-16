/**
 * @jest-environment node
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { buildAdminStatsWindow, getAdminStats } from '@/lib/admin-stats'

jest.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: jest.fn(),
  },
}))

interface SyntheticUser {
  id: string
  email: string | null
  createdAt: Date
}

interface SyntheticDailyUsage {
  userId: string
  date: Date
  count: number
}

interface SyntheticImage {
  id: string
  userId: string
  createdAt: Date
}

interface DateRangeWhere {
  gte: Date
  lt: Date
}

function inRange(value: Date, range: DateRangeWhere): boolean {
  const ts = value.getTime()
  return ts >= range.gte.getTime() && ts < range.lt.getTime()
}

function createSyntheticTx(state: {
  users: SyntheticUser[]
  dailyUsage: SyntheticDailyUsage[]
}) {
  const userCount = jest.fn(async ({ where }: { where: { createdAt: DateRangeWhere } }) => {
    return state.users.filter((u) => inRange(u.createdAt, where.createdAt)).length
  })

  const dailyUsageAggregate = jest.fn(
    async ({ where }: { where: { date: DateRangeWhere }; _sum: { count: true } }) => {
      const matched = state.dailyUsage.filter((d) => inRange(d.date, where.date))
      if (matched.length === 0) {
        return { _sum: { count: null } }
      }
      return {
        _sum: {
          count: matched.reduce((acc, row) => acc + row.count, 0),
        },
      }
    }
  )

  return {
    user: { count: userCount },
    dailyUsage: { aggregate: dailyUsageAggregate },
  }
}

const mockTransaction = prisma.$transaction as jest.Mock

describe('admin-stats natural-day boundaries, synthetic data, and retention semantics (AC-1)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('builds server-local left-closed right-open natural-day windows accurately for current TZ', () => {
    // 2026-12-16 12:00:00.000 in current process local timezone
    const fixedNow = new Date(2026, 11, 16, 12, 0, 0, 0)
    const window = buildAdminStatsWindow(fixedNow)

    expect(window.todayDate).toBe('2026-12-16')
    expect(window.last7DaysStartDate).toBe('2026-12-10')
    expect(window.last7DaysEndDate).toBe('2026-12-16')
    expect(window.todayStart.getFullYear()).toBe(2026)
    expect(window.todayStart.getMonth()).toBe(11)
    expect(window.todayStart.getDate()).toBe(16)
    expect(window.todayStart.getHours()).toBe(0)
    expect(window.todayStart.getMinutes()).toBe(0)
    expect(window.todayStart.getSeconds()).toBe(0)
    expect(window.todayStart.getMilliseconds()).toBe(0)

    expect(window.last7DaysStart.getFullYear()).toBe(2026)
    expect(window.last7DaysStart.getMonth()).toBe(11)
    expect(window.last7DaysStart.getDate()).toBe(10)
    expect(window.last7DaysStart.getHours()).toBe(0)

    expect(window.tomorrowStart.getFullYear()).toBe(2026)
    expect(window.tomorrowStart.getMonth()).toBe(11)
    expect(window.tomorrowStart.getDate()).toBe(17)
    expect(window.tomorrowStart.getHours()).toBe(0)

    expect(window.generatedAt).toBe(fixedNow.toISOString())

    if (process.env.TZ === 'Asia/Shanghai') {
      expect(window.timeZone).toBe('Asia/Shanghai')
      expect(window.utcOffset).toBe('UTC+08:00')
      expect(window.todayStart.toISOString()).toBe('2026-12-15T16:00:00.000Z')
      expect(window.last7DaysStart.toISOString()).toBe('2026-12-09T16:00:00.000Z')
      expect(window.tomorrowStart.toISOString()).toBe('2026-12-16T16:00:00.000Z')
      expect(window.generatedAt).toBe('2026-12-16T04:00:00.000Z')
    }

    if (process.env.TZ === 'UTC') {
      expect(window.timeZone).toBe('UTC')
      expect(window.utcOffset).toBe('UTC+00:00')
      expect(window.todayStart.toISOString()).toBe('2026-12-16T00:00:00.000Z')
      expect(window.last7DaysStart.toISOString()).toBe('2026-12-10T00:00:00.000Z')
      expect(window.tomorrowStart.toISOString()).toBe('2026-12-17T00:00:00.000Z')
      expect(window.generatedAt).toBe('2026-12-16T12:00:00.000Z')
    }
  })

  it('computes exact 2x2 metrics (2/5 today, 4/12 last7Days) and verifies image deletion & account deletion retention semantics', async () => {
    const fixedNow = new Date(2026, 11, 16, 12, 0, 0, 0)
    const S = new Date(2026, 11, 10, 0, 0, 0, 0)
    const D = new Date(2026, 11, 16, 0, 0, 0, 0)
    const E = new Date(2026, 11, 17, 0, 0, 0, 0)

    const state = {
      users: [
        { id: 'admin-early', email: 'admin@snapthere.app', createdAt: new Date(2026, 10, 1, 9, 0, 0, 0) },
        { id: 'u-before-s', email: 'before-s@example.com', createdAt: new Date(S.getTime() - 1) },
        { id: 'u-at-s', email: 'at-s@example.com', createdAt: new Date(S.getTime()) },
        { id: 'u-before-d', email: 'before-d@example.com', createdAt: new Date(D.getTime() - 1) },
        { id: 'u-at-d', email: 'at-d@example.com', createdAt: new Date(D.getTime()) },
        { id: 'u-morning-d', email: 'morning-d@example.com', createdAt: new Date(2026, 11, 16, 9, 30, 0, 0) },
        { id: 'u-at-e', email: 'at-e@example.com', createdAt: new Date(E.getTime()) },
      ] as SyntheticUser[],
      dailyUsage: [
        // D-7 local midnight bucket -> excluded
        { userId: 'admin-early', date: new Date(2026, 11, 9, 0, 0, 0, 0), count: 11 },
        // S (D-6) local midnight bucket -> last 7 days only
        { userId: 'admin-early', date: new Date(S.getTime()), count: 4 },
        // D-1 local midnight bucket -> last 7 days only
        { userId: 'admin-early', date: new Date(2026, 11, 15, 0, 0, 0, 0), count: 3 },
        // D (today) local midnight buckets across two accounts (2 + 3 = 5)
        { userId: 'u-at-d', date: new Date(D.getTime()), count: 2 },
        { userId: 'u-morning-d', date: new Date(D.getTime()), count: 3 },
        // E (tomorrow) local midnight bucket -> excluded
        { userId: 'admin-early', date: new Date(E.getTime()), count: 13 },
      ] as SyntheticDailyUsage[],
      images: [
        { id: 'img-1', userId: 'u-at-d', createdAt: new Date(2026, 11, 16, 8, 0, 0, 0) },
        { id: 'img-2', userId: 'u-at-d', createdAt: new Date(2026, 11, 16, 8, 5, 0, 0) },
      ] as SyntheticImage[],
    }

    const tx = createSyntheticTx(state)
    mockTransaction.mockImplementation(async (callback: (t: typeof tx) => unknown) => callback(tx))

    const result = await getAdminStats(fixedNow)

    expect(result).toEqual({
      today: { newUsers: 2, successfulGenerations: 5 },
      last7Days: { newUsers: 4, successfulGenerations: 12 },
      timeZone: expect.any(String),
      utcOffset: expect.stringMatching(/^UTC[+-]\d{2}:\d{2}$/),
      todayDate: '2026-12-16',
      last7DaysStartDate: '2026-12-10',
      last7DaysEndDate: '2026-12-16',
      generatedAt: fixedNow.toISOString(),
    })

    // Uses RepeatableRead transaction snapshot
    expect(mockTransaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    })

    // Both columns share exact same Date boundaries
    expect(tx.user.count).toHaveBeenNthCalledWith(1, { where: { createdAt: { gte: D, lt: E } } })
    expect(tx.user.count).toHaveBeenNthCalledWith(2, { where: { createdAt: { gte: S, lt: E } } })
    expect(tx.dailyUsage.aggregate).toHaveBeenNthCalledWith(1, {
      where: { date: { gte: D, lt: E } },
      _sum: { count: true },
    })
    expect(tx.dailyUsage.aggregate).toHaveBeenNthCalledWith(2, {
      where: { date: { gte: S, lt: E } },
      _sum: { count: true },
    })

    // Deleting a gallery image does NOT reduce DailyUsage.count
    state.images = state.images.filter((img) => img.id !== 'img-1')
    const afterImageDelete = await getAdminStats(fixedNow)
    expect(afterImageDelete.today).toEqual({ newUsers: 2, successfulGenerations: 5 })
    expect(afterImageDelete.last7Days).toEqual({ newUsers: 4, successfulGenerations: 12 })

    // Deleting user u-at-d (which had 2 generations today) removes both user and its dailyUsage
    state.users = state.users.filter((u) => u.id !== 'u-at-d')
    state.dailyUsage = state.dailyUsage.filter((d) => d.userId !== 'u-at-d')
    const afterAccountDelete = await getAdminStats(fixedNow)
    expect(afterAccountDelete.today).toEqual({ newUsers: 1, successfulGenerations: 3 })
    expect(afterAccountDelete.last7Days).toEqual({ newUsers: 3, successfulGenerations: 10 })
  })

  it('reflects generate write semantics (first=1, increment, cross-midnight bucket, failed/rolled-back write=0)', async () => {
    const fixedNow = new Date(2026, 11, 16, 12, 0, 0, 0)
    const state = {
      users: [{ id: 'u1', email: 'u1@example.com', createdAt: new Date(2026, 10, 1, 0, 0, 0, 0) }],
      dailyUsage: [] as SyntheticDailyUsage[],
    }

    const simulateGenerateWrite = (requestStartTime: Date, modelSucceeded: boolean, txCommitted: boolean) => {
      const bucket = new Date(requestStartTime.getTime())
      bucket.setHours(0, 0, 0, 0)
      if (!modelSucceeded || !txCommitted) return
      const existing = state.dailyUsage.find(
        (row) => row.userId === 'u1' && row.date.getTime() === bucket.getTime()
      )
      if (existing) {
        existing.count += 1
      } else {
        state.dailyUsage.push({ userId: 'u1', date: bucket, count: 1 })
      }
    }

    // 1. First success today -> 1
    simulateGenerateWrite(new Date(2026, 11, 16, 9, 0, 0, 0), true, true)
    // 2. Second success today -> increment to 2
    simulateGenerateWrite(new Date(2026, 11, 16, 10, 0, 0, 0), true, true)
    // 3. Cross-midnight request started at 2026-12-15 23:59:59 -> lands in 12-15 bucket
    simulateGenerateWrite(new Date(2026, 11, 15, 23, 59, 59, 900), true, true)
    // 4. Model failure -> no write
    simulateGenerateWrite(new Date(2026, 11, 16, 11, 0, 0, 0), false, true)
    // 5. Transaction rollback -> no write
    simulateGenerateWrite(new Date(2026, 11, 16, 11, 5, 0, 0), true, false)

    const tx = createSyntheticTx(state)
    mockTransaction.mockImplementation(async (callback: (t: typeof tx) => unknown) => callback(tx))

    const stats = await getAdminStats(fixedNow)
    expect(stats.today).toEqual({ newUsers: 0, successfulGenerations: 2 })
    expect(stats.last7Days).toEqual({ newUsers: 0, successfulGenerations: 3 })
  })

  it('strictly enforces half-open boundary predicates for S-1ms, E-1ms, E, and E+1ms', async () => {
    const fixedNow = new Date(2026, 11, 16, 12, 0, 0, 0)
    const S = new Date(2026, 11, 10, 0, 0, 0, 0)
    const E = new Date(2026, 11, 17, 0, 0, 0, 0)

    const state = {
      users: [
        { id: 'before-s', email: null, createdAt: new Date(S.getTime() - 1) },
        { id: 'before-e', email: null, createdAt: new Date(E.getTime() - 1) },
        { id: 'at-e', email: null, createdAt: new Date(E.getTime()) },
        { id: 'after-e', email: null, createdAt: new Date(E.getTime() + 1) },
      ],
      dailyUsage: [],
    }
    const tx = createSyntheticTx(state)
    mockTransaction.mockImplementation(async (callback: (t: typeof tx) => unknown) => callback(tx))

    const stats = await getAdminStats(fixedNow)
    expect(stats.today.newUsers).toBe(1) // only before-e
    expect(stats.last7Days.newUsers).toBe(1) // only before-e
  })

  it('normalizes empty database / empty window (_sum.count === null) to four zeros', async () => {
    const fixedNow = new Date(2026, 11, 16, 12, 0, 0, 0)
    const tx = createSyntheticTx({ users: [], dailyUsage: [] })
    mockTransaction.mockImplementation(async (callback: (t: typeof tx) => unknown) => callback(tx))

    const stats = await getAdminStats(fixedNow)
    expect(stats.today).toEqual({ newUsers: 0, successfulGenerations: 0 })
    expect(stats.last7Days).toEqual({ newUsers: 0, successfulGenerations: 0 })
  })

  it('fails atomically when any of the 4 queries throws or returns malformed data', async () => {
    const fixedNow = new Date(2026, 11, 16, 12, 0, 0, 0)

    // Fail each of the 4 queries in turn
    for (let failIndex = 0; failIndex < 4; failIndex += 1) {
      let userCall = 0
      let usageCall = 0
      const tx = {
        user: {
          count: jest.fn(async () => {
            const idx = userCall++
            if (idx === failIndex) throw new Error('query failure')
            return 1
          }),
        },
        dailyUsage: {
          aggregate: jest.fn(async () => {
            const idx = 2 + usageCall++
            if (idx === failIndex) throw new Error('query failure')
            return { _sum: { count: 2 } }
          }),
        },
      }
      mockTransaction.mockImplementationOnce(async (cb: (t: typeof tx) => unknown) => cb(tx))
      await expect(getAdminStats(fixedNow)).rejects.toThrow('query failure')
    }

    // Malformed aggregate result (_sum.count undefined) must fail rather than fall back to 0
    const badTx = {
      user: { count: jest.fn(async () => 0) },
      dailyUsage: { aggregate: jest.fn(async () => ({ _sum: { count: undefined } })) },
    }
    mockTransaction.mockImplementationOnce(async (cb: (t: typeof badTx) => unknown) => cb(badTx))
    await expect(getAdminStats(fixedNow)).rejects.toThrow(/Invalid metric result/)
  })
})
