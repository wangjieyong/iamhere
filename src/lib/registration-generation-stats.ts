import 'server-only'

export type KnownGap = { startDate: string; endDateExclusive: string }

export type Metrics = {
  newUsers: number
  successfulGenerations: number
  generatingUsers: number
  generationsPerGeneratingUser: number | null
}

type Bounds = { startAt: string; endAtExclusive: string }
type MetricResult =
  | { status: 'observed'; metrics: Metrics }
  | { status: 'historical_gap'; metrics: null }
type Day = Bounds & MetricResult & { date: string; isPartial: boolean }
type Window = Bounds & { days: readonly Day[]; summary: MetricResult }

export type StatsResult =
  | {
      status: 'ok'
      asOf: string
      timeZone: string
      utcOffset: string
      coverage: 'unverified'
      currentRegisteredUsers: number
      last7Days: Window
      last30Days: Window
    }
  | { status: 'query_failed' }
  | { status: 'invalid_input' }

export type StatsOptions = { asOf?: Date; knownGaps?: readonly KnownGap[] }

const DAYS = 30
const SHORT_WINDOW_START = DAYS - 7

type AggregateRow = {
  slot: number
  currentRegisteredUsers: bigint
  newUsers: bigint
  successfulGenerations: bigint
  generatingUsers: bigint
  hasNegativeCount: boolean
}

function localDate(date: Date): string {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    return false
  }
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function prepare(options: StatsOptions) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return null
  const { asOf = new Date(), knownGaps = [] } = options
  if (!(asOf instanceof Date) || !Array.isArray(knownGaps)) return null
  const now = new Date(asOf.getTime())
  if (!Number.isFinite(now.getTime())) return null
  for (const gap of knownGaps) {
    if (!isCalendarDate(gap?.startDate) || !isCalendarDate(gap.endDateExclusive) ||
        gap.startDate >= gap.endDateExclusive) return null
  }

  // Use the same local-midnight rule as the generation writer for each calendar day.
  const boundaries = Array.from({ length: DAYS + 1 }, (_, index) => {
    const boundary = new Date(now)
    boundary.setDate(now.getDate() + index - (DAYS - 1))
    boundary.setHours(0, 0, 0, 0)
    return boundary
  })
  if (boundaries.some((boundary, index) =>
    !isCalendarDate(localDate(boundary)) || boundary.getUTCFullYear() < 1 ||
    boundary.getUTCFullYear() > 9999 || (index > 0 && boundary <= boundaries[index - 1])
  )) return null

  const end = boundaries[DAYS]
  const bounds = (start: Date, finish: Date): Bounds => ({
    startAt: start.toISOString(),
    endAtExclusive: finish.toISOString(),
  })
  const days = boundaries.slice(0, DAYS).map((start, index) => {
    const date = localDate(start)
    return {
      ...bounds(start, boundaries[index + 1]),
      date,
      isPartial: index === DAYS - 1,
      hasGap: knownGaps.some(gap => gap.startDate <= date && date < gap.endDateExclusive),
    }
  })
  return {
    now,
    days,
    shortBounds: bounds(boundaries[SHORT_WINDOW_START], end),
    longBounds: bounds(boundaries[0], end),
  }
}

function timeZoneAt(now: Date) {
  const minutes = -now.getTimezoneOffset()
  const hours = String(Math.floor(Math.abs(minutes) / 60)).padStart(2, '0')
  const remainder = String(Math.abs(minutes) % 60).padStart(2, '0')
  const utcOffset = `${minutes < 0 ? '-' : '+'}${hours}:${remainder}`
  let timeZone: string | undefined
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone?.trim()
  } catch {
    // The offset is still available from the same Date used to build the buckets.
  }
  return { timeZone: timeZone || `UTC${utcOffset}`, utcOffset }
}

async function readAggregates(ranges: readonly Bounds[], asOf: string, fullRange: Bounds) {
  const { Prisma } = await import('@prisma/client')
  const { prisma } = await import('@/lib/prisma')
  // Prisma stores these TIMESTAMP(3) columns as UTC, regardless of the session time zone.
  const utcTimestamp = (value: string) => Prisma.sql`(${value}::timestamptz AT TIME ZONE 'UTC')`
  const slots = ranges.map(({ startAt, endAtExclusive }, slot) => {
    const registrationEnd = endAtExclusive < asOf ? endAtExclusive : asOf
    return Prisma.sql`(${slot}::int, ${utcTimestamp(startAt)}, ${utcTimestamp(endAtExclusive)}, ${utcTimestamp(registrationEnd)})`
  })

  return prisma.$queryRaw<AggregateRow[]>(Prisma.sql`
    WITH ranges(slot, lo, hi, reg_hi) AS (VALUES ${Prisma.join(slots)}),
    stock AS (SELECT COUNT(*) AS total FROM "User"),
    registrations AS (
      SELECT r.slot, COUNT(*) AS total
      FROM "User" u JOIN ranges r ON u."createdAt" >= r.lo AND u."createdAt" < r.reg_hi
      WHERE u."createdAt" >= ${utcTimestamp(fullRange.startAt)} AND u."createdAt" < ${utcTimestamp(asOf)}
      GROUP BY r.slot
    ),
    usage_per_account AS (
      SELECT r.slot, d."userId", SUM(d.count) AS total, BOOL_OR(d.count < 0) AS has_negative
      FROM "DailyUsage" d JOIN ranges r ON d.date >= r.lo AND d.date < r.hi
      WHERE d.date >= ${utcTimestamp(fullRange.startAt)} AND d.date < ${utcTimestamp(fullRange.endAtExclusive)}
      GROUP BY r.slot, d."userId"
    ),
    usage_totals AS (
      SELECT slot, SUM(total)::bigint AS successes,
        COUNT(*) FILTER (WHERE total > 0) AS accounts, BOOL_OR(has_negative) AS has_negative
      FROM usage_per_account
      GROUP BY slot
    )
    SELECT r.slot, stock.total AS "currentRegisteredUsers",
      COALESCE(registrations.total, 0) AS "newUsers",
      COALESCE(usage_totals.successes, 0) AS "successfulGenerations",
      COALESCE(usage_totals.accounts, 0) AS "generatingUsers",
      COALESCE(usage_totals.has_negative, false) AS "hasNegativeCount"
    FROM ranges r CROSS JOIN stock
    LEFT JOIN registrations ON registrations.slot = r.slot
    LEFT JOIN usage_totals ON usage_totals.slot = r.slot
    ORDER BY r.slot
  `)
}

function safeCount(value: unknown): number {
  if (typeof value !== 'bigint' || value < 0 || value > Number.MAX_SAFE_INTEGER) {
    throw new Error('Invalid aggregate count')
  }
  return Number(value)
}

function parseAggregates(rows: AggregateRow[], slotCount: number) {
  if (!Array.isArray(rows) || rows.length !== slotCount) throw new Error('Invalid aggregate rows')
  const currentRegisteredUsers = safeCount(rows[0]?.currentRegisteredUsers)
  const metrics = Array.from(rows, (row, slot): Metrics => {
    if (row?.slot !== slot || row.hasNegativeCount !== false ||
        safeCount(row.currentRegisteredUsers) !== currentRegisteredUsers) {
      throw new Error('Invalid aggregate row')
    }
    const newUsers = safeCount(row.newUsers)
    const successfulGenerations = safeCount(row.successfulGenerations)
    const generatingUsers = safeCount(row.generatingUsers)
    if (newUsers > currentRegisteredUsers || generatingUsers > currentRegisteredUsers ||
        generatingUsers > successfulGenerations || (generatingUsers === 0 && successfulGenerations > 0)) {
      throw new Error('Inconsistent aggregate counts')
    }
    return {
      newUsers,
      successfulGenerations,
      generatingUsers,
      generationsPerGeneratingUser: generatingUsers === 0 ? null : successfulGenerations / generatingUsers,
    }
  })
  return { currentRegisteredUsers, metrics }
}

function metricResult(hasGap: boolean, metrics: Metrics): MetricResult {
  return hasGap ? { status: 'historical_gap', metrics: null } : { status: 'observed', metrics }
}

export async function getRegistrationGenerationStats(options: StatsOptions = {}): Promise<StatsResult> {
  const prepared = prepare(options)
  if (!prepared) return { status: 'invalid_input' }

  const { now, days, shortBounds, longBounds } = prepared
  const asOf = now.toISOString()
  const ranges = [...days, shortBounds, longBounds]
  try {
    const rows = await readAggregates(ranges, asOf, longBounds)
    const { currentRegisteredUsers, metrics } = parseAggregates(rows, ranges.length)
    const longDays = days.map(({ hasGap, ...day }, slot) => ({ ...day, ...metricResult(hasGap, metrics[slot]) }))
    const shortDays = longDays.slice(SHORT_WINDOW_START)
    return {
      status: 'ok',
      asOf,
      ...timeZoneAt(now),
      coverage: 'unverified',
      currentRegisteredUsers,
      last7Days: {
        ...shortBounds,
        days: shortDays,
        summary: metricResult(shortDays.some(day => day.status === 'historical_gap'), metrics[DAYS]),
      },
      last30Days: {
        ...longBounds,
        days: longDays,
        summary: metricResult(longDays.some(day => day.status === 'historical_gap'), metrics[DAYS + 1]),
      },
    }
  } catch {
    return { status: 'query_failed' }
  }
}
