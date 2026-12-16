/** @jest-environment node */
import { resolve } from 'node:path'
import { Prisma, PrismaClient } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getRegistrationGenerationStats, type StatsOptions } from '@/lib/registration-generation-stats'

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: jest.fn() } }))

const query = prisma.$queryRaw as unknown as jest.Mock<Promise<unknown>, [Prisma.Sql]>
const asOf = new Date(2026, 11, 16, 12)
const zone = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone
const privateMarker = 'SYNTHETIC_PRIVATE_MARKER'
const day = (month: number, date: number, hour = 0) => new Date(2026, month - 1, date, hour)
const user = (id: string, createdAt: Date) => ({ id, createdAt, email: `${privateMarker}@example.invalid` })
const usage = (userId: string, requestAt: Date, count: number) => {
  const date = new Date(requestAt)
  date.setHours(0, 0, 0, 0) // Same bucket recorded by the generation writer, even if saved later.
  return { userId, date, count }
}

type Fixture = { users: ReturnType<typeof user>[]; usage: ReturnType<typeof usage>[] }

function example(): Fixture {
  return {
    users: [user(privateMarker, day(12, 10)), user('b', day(11, 17)), user('c', day(12, 16, 9)), user('d', day(11, 16))],
    usage: [
      usage(privateMarker, day(12, 10), 2), usage(privateMarker, day(12, 16), 1),
      usage('b', day(12, 16), 1), usage('c', day(12, 16), 0), usage('d', day(11, 16), 20),
    ],
  }
}

function aggregateFixture(fixture: Fixture, statement: Prisma.Sql) {
  const { values, text } = statement
  expect(values).toHaveLength(32 * 4 + 4)
  expect(text).toMatch(/^\s*WITH ranges\b/)
  expect(text).toContain('GROUP BY r.slot, d."userId"')
  expect(text).toContain('WHERE total > 0')
  expect(text).toContain("AT TIME ZONE 'UTC'")
  expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|CREATE)\b/i)
  const projection = text.slice(text.lastIndexOf('SELECT'))
  expect(projection).not.toMatch(/userId|email|image|createdAt|SELECT\s+\*/i)

  return Array.from({ length: 32 }, (_, index) => {
    const [slot, start, end, regEnd] = values.slice(index * 4, index * 4 + 4) as [number, string, string, string]
    expect(slot).toBe(index)
    const inRange = (time: Date, endAt: string) => new Date(start) <= time && time < new Date(endAt)
    const currentUsage = fixture.usage.filter(item => inRange(item.date, end))
    const byUser = new Map<string, number>()
    for (const { userId, count } of currentUsage) {
      byUser.set(userId, (byUser.get(userId) ?? 0) + count)
    }
    return {
      slot,
      currentRegisteredUsers: BigInt(fixture.users.length),
      newUsers: BigInt(fixture.users.filter(item => inRange(item.createdAt, regEnd)).length),
      successfulGenerations: BigInt(currentUsage.reduce((sum, item) => sum + item.count, 0)),
      generatingUsers: BigInt([...byUser.values()].filter(count => count > 0).length),
      hasNegativeCount: currentUsage.some(item => item.count < 0),
      unexpected: { id: privateMarker, email: privateMarker, imageUrl: privateMarker },
    }
  })
}

function useFixture(fixture: Fixture) {
  query.mockImplementation(async statement => aggregateFixture(fixture, statement))
}

const observed = (newUsers: number, successfulGenerations: number, generatingUsers: number, mean: number | null) => ({
  status: 'observed', metrics: { newUsers, successfulGenerations, generatingUsers, generationsPerGeneratingUser: mean },
})
const zero = observed(0, 0, 0, null)
const gap = { status: 'historical_gap', metrics: null }

async function read(options: StatsOptions = { asOf }) {
  const result = await getRegistrationGenerationStats(options)
  if (result.status !== 'ok') throw new Error(`Expected aggregates, got ${result.status}`)
  return result
}

beforeEach(() => { query.mockReset() })

it('counts surviving registrations and successful accounts once per range, with an aggregate-only response', async () => {
  useFixture(example())
  const result = await read()
  expect(result).toStrictEqual({
    status: 'ok', asOf: asOf.toISOString(), timeZone: expect.any(String), utcOffset: expect.any(String),
    coverage: 'unverified', currentRegisteredUsers: 4,
    last7Days: { startAt: day(12, 10).toISOString(), endAtExclusive: day(12, 17).toISOString(), days: expect.any(Array), summary: observed(2, 4, 2, 2) },
    last30Days: { startAt: day(11, 17).toISOString(), endAtExclusive: day(12, 17).toISOString(), days: expect.any(Array), summary: observed(3, 4, 2, 2) },
  })
  expect(result.last7Days.days[0]).toStrictEqual({
    date: '2026-12-10', startAt: day(12, 10).toISOString(), endAtExclusive: day(12, 11).toISOString(),
    isPartial: false, ...observed(1, 2, 1, 2),
  })
  expect(result.last7Days.days[1]).toMatchObject(zero)
  expect(result.last7Days.days[6]).toStrictEqual({
    date: '2026-12-16', startAt: day(12, 16).toISOString(), endAtExclusive: day(12, 17).toISOString(),
    isPartial: true, ...observed(1, 2, 2, 1),
  })
  expect(result.last7Days.days).toHaveLength(7)
  expect(result.last30Days.days).toHaveLength(30)
  expect(result.last7Days.days).toStrictEqual(result.last30Days.days.slice(-7))
  const dates = [...Array.from({ length: 14 }, (_, i) => `2026-11-${i + 17}`),
    ...Array.from({ length: 16 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)]
  expect(result.last30Days.days.map(point => point.date)).toEqual(dates)
  result.last30Days.days.forEach((point, index, points) => {
    expect(Object.keys(point).sort()).toEqual(['date', 'endAtExclusive', 'isPartial', 'metrics', 'startAt', 'status'])
    expect(Object.keys(point.metrics ?? {}).sort()).toEqual(['generatingUsers', 'generationsPerGeneratingUser', 'newUsers', 'successfulGenerations'])
    expect(point.isPartial).toBe(index === 29)
    if (index > 0) expect(point.startAt).toBe(points[index - 1].endAtExclusive)
  })
  expect(JSON.stringify(result)).not.toContain(privateMarker)
  expect(query).toHaveBeenCalledTimes(1)
})

it('retains fractional means and uses a separate 30-day denominator', async () => {
  const fixture = example()
  fixture.usage[0].count = 3
  useFixture(fixture)
  const result = await read()
  expect(result.last7Days.summary).toEqual(observed(2, 5, 2, 2.5))
  expect(result.last30Days.summary).toEqual(observed(3, 5, 2, 2.5))
  fixture.usage.push(usage('d', day(11, 17), 2))
  const expanded = await read()
  expect(expanded.last7Days.summary).toEqual(observed(2, 5, 2, 2.5))
  expect(expanded.last30Days.summary).toEqual(observed(3, 7, 3, 7 / 3))
})

it('reads the retained ledger after image deletion and reflects account and usage removal', async () => {
  const fixture = { ...example(), images: [{ userId: privateMarker, imageUrl: privateMarker }] }
  useFixture(fixture)
  const before = await read()
  fixture.images.pop()
  expect(await read()).toStrictEqual(before)
  fixture.users = fixture.users.filter(account => account.id !== privateMarker)
  fixture.usage = fixture.usage.filter(item => item.userId !== privateMarker)
  const after = await read()
  expect(after.currentRegisteredUsers).toBe(3)
  expect(after.last7Days.summary).toEqual(observed(1, 1, 1, 1))
  expect(after.last30Days.summary).toEqual(observed(2, 1, 1, 1))
})

it('assigns milliseconds on both sides of local day, window and registration cutoffs', async () => {
  const cutoffs = [day(11, 17), day(12, 10), day(12, 16), asOf, day(12, 17)]
  const fixture = { users: [], usage: [] } as Fixture
  cutoffs.forEach((boundary, index) => {
    for (const delta of [-1, 0, 1]) {
      const id = `${index}/${delta}`
      const time = new Date(boundary.getTime() + delta)
      fixture.users.push(user(id, time))
      fixture.usage.push(usage(id, time, 1))
    }
  })
  useFixture(fixture)
  const result = await read()
  expect(result.currentRegisteredUsers).toBe(15)
  expect(result.last30Days.days[0]).toMatchObject(observed(2, 2, 2, 1))
  expect(result.last7Days.days[0]).toMatchObject(observed(2, 2, 2, 1))
  expect(result.last7Days.days[5]).toMatchObject(observed(1, 1, 1, 1))
  expect(result.last7Days.days[6]).toMatchObject(observed(3, 6, 6, 1))
  expect(result.last7Days.summary).toEqual(observed(6, 9, 9, 1))
  expect(result.last30Days.summary).toEqual(observed(9, 12, 12, 1))

  const midnight = await read({ asOf: day(12, 16) })
  expect(midnight.last7Days.days[6]).toMatchObject({ isPartial: true, ...observed(0, 6, 6, 1) })
  expect(midnight.last7Days.days[5]).toMatchObject(observed(1, 1, 1, 1))
})

it('reports the runtime zone and UTC offset at the reference instant', async () => {
  useFixture({ users: [], usage: [] })
  const zones: Record<string, [string, string]> = {
    'Asia/Shanghai': ['+08:00', '2026-12-09T16:00:00.000Z'],
    UTC: ['+00:00', '2026-12-10T00:00:00.000Z'],
    'America/New_York': ['-05:00', '2026-12-10T05:00:00.000Z'],
  }
  const result = await read()
  if (zone in zones) {
    expect(result.timeZone).toBe(zone)
    expect([result.utcOffset, result.last7Days.startAt]).toEqual(zones[zone])
  }
  const intl = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => { throw new Error(privateMarker) })
  try {
    expect((await read()).timeZone).toBe(`UTC${result.utcOffset}`)
  } finally {
    intl.mockRestore()
  }
})

const itInNewYork = zone === 'America/New_York' ? it : it.skip
itInNewYork.each([
  [2, 8, '2026-03-08', '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z', '-04:00'],
  [10, 1, '2026-11-01', '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', '-05:00'],
] as const)('keeps calendar boundaries across a New York offset change (%s, %s)', async (month, date, label, start, end, offset) => {
  useFixture({ users: [], usage: [] })
  const result = await read({ asOf: new Date(2026, month, date, 12) })
  expect(result.last7Days.days[6]).toMatchObject({ date: label, startAt: start, endAtExclusive: end })
  expect(result.utcOffset).toBe(offset)
})

it('returns zeros and a null mean for empty data and zero-count accounts', async () => {
  useFixture({ users: [], usage: [] })
  const empty = await read()
  expect(empty.currentRegisteredUsers).toBe(0)
  expect(empty.coverage).toBe('unverified')
  expect(empty.last7Days.summary).toEqual(zero)
  expect(empty.last30Days.summary).toEqual(zero)
  empty.last30Days.days.forEach(point => expect(point).toMatchObject(zero))
  useFixture({ users: [user('c', day(12, 16))], usage: [usage('c', day(12, 16), 0)] })
  expect((await read()).last7Days.summary).toEqual(observed(1, 0, 0, null))
})

it('marks only days and summaries overlapping explicit historical gaps', async () => {
  useFixture(example())
  const onlyLong = await read({ asOf, knownGaps: [
    { startDate: '2026-11-16', endDateExclusive: '2026-11-17' },
    { startDate: '2026-11-18', endDateExclusive: '2026-11-19' },
    { startDate: '2026-12-17', endDateExclusive: '2026-12-18' },
  ] })
  expect(onlyLong.currentRegisteredUsers).toBe(4)
  expect(onlyLong.last7Days.summary).toEqual(observed(2, 4, 2, 2))
  expect(onlyLong.last30Days.summary).toStrictEqual(gap)
  expect(onlyLong.last30Days.days.filter(point => point.status === 'historical_gap')).toEqual([
    { date: '2026-11-18', startAt: day(11, 18).toISOString(), endAtExclusive: day(11, 19).toISOString(), isPartial: false, ...gap },
  ])
  expect(onlyLong.last30Days.days[2]).toMatchObject(zero)
  const overlapping = await read({ asOf, knownGaps: [
    { startDate: '2026-12-14', endDateExclusive: '2026-12-16' },
    { startDate: '2026-12-15', endDateExclusive: '2026-12-17' },
  ] })
  expect(overlapping.last7Days.summary).toStrictEqual(gap)
  expect(overlapping.last30Days.summary).toStrictEqual(gap)
  expect(overlapping.last7Days.days.slice(-3).map(point => point.status)).toEqual(Array(3).fill('historical_gap'))
  expect(overlapping.last7Days.days[6]).toMatchObject({ isPartial: true, ...gap })
  expect(JSON.stringify(overlapping)).not.toContain(privateMarker)
})

it.each([
  { asOf: new Date(NaN) }, { asOf: '2026-12-16' }, { knownGaps: {} }, { knownGaps: [null] }, null,
  { knownGaps: [{ startDate: '2026-02-30', endDateExclusive: '2026-03-01' }] },
  { knownGaps: [{ startDate: '2026-2-02', endDateExclusive: '2026-03-01' }] },
  { knownGaps: [{ startDate: '2026-12-15', endDateExclusive: '2026-12-15' }] },
  { knownGaps: [{ startDate: '2026-12-16', endDateExclusive: '2026-12-15' }] },
])('rejects invalid input without a database call (%j)', async (options) => {
  expect(await getRegistrationGenerationStats(options as StatsOptions)).toStrictEqual({ status: 'invalid_input' })
  expect(query).not.toHaveBeenCalled()
})

it.each([
  ['missing row', (rows: ReturnType<typeof aggregateFixture>) => rows.pop()],
  ['duplicate slot', (rows: ReturnType<typeof aggregateFixture>) => { rows[1].slot = 0 }],
  ['negative count', (rows: ReturnType<typeof aggregateFixture>) => { rows[0].newUsers = BigInt(-1) }],
  ['negative source row', (rows: ReturnType<typeof aggregateFixture>) => { rows[0].hasNegativeCount = true }],
  ['unsafe count', (rows: ReturnType<typeof aggregateFixture>) => { rows[0].successfulGenerations = BigInt(Number.MAX_SAFE_INTEGER) + BigInt(1) }],
  ['inconsistent stock', (rows: ReturnType<typeof aggregateFixture>) => { rows[1].currentRegisteredUsers = BigInt(5) }],
  ['unexpected null', (rows: ReturnType<typeof aggregateFixture>) => { Object.assign(rows[0], { newUsers: null }) }],
] as const)('rejects malformed query results (%s)', async (_name, invalidate) => {
  query.mockImplementationOnce(async statement => {
    const rows = aggregateFixture(example(), statement)
    invalidate(rows)
    return rows
  })
  expect(await getRegistrationGenerationStats({ asOf })).toStrictEqual({ status: 'query_failed' })
})

it('isolates query rejection and timeout, emits no logs, and can read again', async () => {
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(method =>
    jest.spyOn(console, method).mockImplementation(() => {}))
  try {
    useFixture(example())
    query.mockRejectedValueOnce(new Error(privateMarker)).mockRejectedValueOnce(new Error(`timeout ${privateMarker}`))
    expect(await getRegistrationGenerationStats({ asOf })).toStrictEqual({ status: 'query_failed' })
    expect(await getRegistrationGenerationStats({ asOf })).toStrictEqual({ status: 'query_failed' })
    expect((await read()).last7Days.summary).toEqual(observed(2, 4, 2, 2))
    spies.forEach(spy => expect(spy).not.toHaveBeenCalled())
  } finally {
    spies.forEach(spy => spy.mockRestore())
  }
})

const itWithPostgres = process.env.REGISTRATION_STATS_LOCAL_PG === '1' ? it : it.skip
itWithPostgres('executes the parameterized read on isolated PostgreSQL with a different session time zone', async () => {
  const socket = encodeURIComponent(resolve('../.p'))
  const client = new PrismaClient({
    datasourceUrl: `postgresql://registration_fixture@localhost:55434/registration_fixture?host=${socket}`,
  })
  try {
    await client.$transaction(async tx => {
      await tx.$executeRaw`SET LOCAL TIME ZONE 'Pacific/Honolulu'`
      await tx.$executeRaw`CREATE TEMP TABLE "User" (
        id text PRIMARY KEY, "createdAt" timestamp(3) NOT NULL
      ) ON COMMIT DROP`
      await tx.$executeRaw`CREATE TEMP TABLE "DailyUsage" (
        "userId" text REFERENCES "User"(id) ON DELETE CASCADE,
        date timestamp(3) NOT NULL, count int NOT NULL, UNIQUE ("userId", date)
      ) ON COMMIT DROP`
      query.mockImplementation(statement => tx.$queryRaw(statement))
      expect((await read()).last30Days.summary).toStrictEqual(zero)

      const fixture = example()
      fixture.users.push(user('before-as-of', new Date(asOf.getTime() - 1)), user('at-as-of', asOf))
      for (const account of fixture.users) {
        await tx.$executeRaw`INSERT INTO "User" VALUES (
          ${account.id}, ${account.createdAt.toISOString()}::timestamptz AT TIME ZONE 'UTC'
        )`
      }
      for (const item of fixture.usage) {
        await tx.$executeRaw`INSERT INTO "DailyUsage" VALUES (
          ${item.userId}, ${item.date.toISOString()}::timestamptz AT TIME ZONE 'UTC', ${item.count}::int
        )`
      }
      const result = await read()
      expect(result.currentRegisteredUsers).toBe(6)
      expect(result.last7Days.days[0]).toMatchObject(observed(1, 2, 1, 2))
      expect(result.last7Days.days[6]).toMatchObject(observed(2, 2, 2, 1))
      expect(result.last7Days.summary).toStrictEqual(observed(3, 4, 2, 2))
      expect(result.last30Days.summary).toStrictEqual(observed(4, 4, 2, 2))
      await tx.$executeRaw`UPDATE "DailyUsage" SET count = 3 WHERE "userId" = ${privateMarker} AND count = 2`
      expect((await read()).last7Days.summary).toStrictEqual(observed(3, 5, 2, 2.5))
      await tx.$executeRaw`DELETE FROM "User" WHERE id = ${privateMarker}`
      expect((await read()).last30Days.summary).toStrictEqual(observed(3, 1, 1, 1))
    }, { timeout: 8_000 })
  } finally {
    await client.$disconnect()
  }
}, 10_000)
