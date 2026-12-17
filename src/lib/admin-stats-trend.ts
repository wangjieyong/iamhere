import type { Metrics } from './registration-generation-stats'

export type TrendPoint =
  | { status: 'observed'; metrics: Metrics }
  | { status: 'historical_gap'; metrics: null }
export type TrendDay = TrendPoint & { date: string; isPartial: boolean }

export interface AdminStatsTrend {
  status: 'ok'
  asOf: string
  timeZone: string
  utcOffset: string
  coverage: 'unverified'
  currentRegisteredUsers: number
  days: TrendDay[]
  last7Days: { summary: TrendPoint }
  last30Days: { summary: TrendPoint }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isPoint(point: unknown, stock: number): point is TrendPoint {
  if (!isRecord(point)) return false
  if (point.status === 'historical_gap') return point.metrics === null
  if (point.status !== 'observed' || !isRecord(point.metrics)) return false

  const { newUsers, successfulGenerations, generatingUsers, generationsPerGeneratingUser } = point.metrics
  return isCount(newUsers) && newUsers <= stock &&
    isCount(successfulGenerations) && isCount(generatingUsers) &&
    generatingUsers <= stock && generatingUsers <= successfulGenerations &&
    (generatingUsers === 0
      ? successfulGenerations === 0 && generationsPerGeneratingUser === null
      : generationsPerGeneratingUser === successfulGenerations / generatingUsers)
}

function offsetMinutes(utcOffset: string): number {
  const hours = Number(utcOffset.slice(1, 3))
  const minutes = Number(utcOffset.slice(4, 6))
  const sign = utcOffset.startsWith('-') ? -1 : 1
  return sign * (hours * 60 + minutes)
}

// Shift the UTC instant by the server's offset before formatting its wall-clock time.
export function localSnapshotTime(asOf: string, utcOffset: string): string {
  return new Date(Date.parse(asOf) + offsetMinutes(utcOffset) * 60_000).toISOString()
}

function lastCalendarDate(asOf: unknown, timeZone: unknown, utcOffset: unknown): string | null {
  if (typeof asOf !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(asOf) ||
      asOf.startsWith('0000') || typeof timeZone !== 'string' ||
      typeof utcOffset !== 'string' || !/^[+-](?:[01]\d|2[0-3]):[0-5]\d$/.test(utcOffset)) return null

  const instant = new Date(asOf)
  if (!Number.isFinite(instant.getTime()) || instant.toISOString() !== asOf) return null
  if (timeZone !== `UTC${utcOffset}`) {
    // A bare offset is accepted by some Intl implementations. The service prefixes it with UTC.
    if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(timeZone)) return null
    try {
      const zoneOffset = new Intl.DateTimeFormat('en', { timeZone, timeZoneName: 'longOffset' })
        .formatToParts(instant).find(part => part.type === 'timeZoneName')?.value
      // Historical offsets can include seconds. The server reports whole minutes.
      const offset = zoneOffset === 'GMT' ? '+00:00' : zoneOffset?.match(/^GMT([+-]\d\d:\d\d)(?::\d\d)?$/)?.[1]
      if (!offset || offsetMinutes(offset) !== offsetMinutes(utcOffset)) return null
    } catch {
      return null
    }
  }
  return localSnapshotTime(asOf, utcOffset).slice(0, 10)
}

function isWindow(window: unknown, days: TrendDay[], stock: number): window is { summary: TrendPoint } {
  if (!isRecord(window) || !isPoint(window.summary, stock)) return false
  const { summary } = window
  if (days.some(day => day.status === 'historical_gap')) return summary.status === 'historical_gap'
  if (summary.status !== 'observed') return false

  let registrations = 0
  let successes = 0
  let maxDailyAccounts = 0
  let sumDailyAccounts = 0
  for (const day of days) {
    if (!day.metrics) return false
    registrations += day.metrics.newUsers
    successes += day.metrics.successfulGenerations
    maxDailyAccounts = Math.max(maxDailyAccounts, day.metrics.generatingUsers)
    sumDailyAccounts += day.metrics.generatingUsers
  }
  return summary.metrics.newUsers === registrations && summary.metrics.successfulGenerations === successes &&
    summary.metrics.generatingUsers >= maxDailyAccounts && summary.metrics.generatingUsers <= sumDailyAccounts
}

export function isAdminStatsTrend(value: unknown): value is AdminStatsTrend {
  if (!isRecord(value) || value.status !== 'ok' || value.coverage !== 'unverified' ||
      !isCount(value.currentRegisteredUsers) || !Array.isArray(value.days) || value.days.length !== 30) return false

  const lastDate = lastCalendarDate(value.asOf, value.timeZone, value.utcOffset)
  if (!lastDate || !/^\d{4}-\d\d-\d\d$/.test(lastDate)) return false

  const date = new Date(`${lastDate}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() - 29)
  const days: TrendDay[] = []
  for (let index = 0; index < 30; index++) {
    const point: unknown = value.days[index]
    const expectedDate = date.toISOString().slice(0, 10)
    const isPartial = index === 29
    if (expectedDate.startsWith('0000') || !isRecord(point) || point.date !== expectedDate ||
        point.isPartial !== isPartial || !isPoint(point, value.currentRegisteredUsers)) return false
    days.push({ ...point, date: expectedDate, isPartial })
    date.setUTCDate(date.getUTCDate() + 1)
  }

  if (!isWindow(value.last7Days, days.slice(-7), value.currentRegisteredUsers) ||
      !isWindow(value.last30Days, days, value.currentRegisteredUsers)) return false

  const shortWindow = value.last7Days.summary
  const longWindow = value.last30Days.summary
  if (shortWindow.status !== 'observed' || longWindow.status !== 'observed') return true

  // Every short-window account is in the long window. Only earlier buckets can add accounts.
  const additionalAccounts = longWindow.metrics.generatingUsers - shortWindow.metrics.generatingUsers
  const earlierDailyAccounts = days.slice(0, -7).reduce((total, day) => (
    day.status === 'observed' ? total + day.metrics.generatingUsers : total
  ), 0)
  return additionalAccounts >= 0 && additionalAccounts <= earlierDailyAccounts
}
