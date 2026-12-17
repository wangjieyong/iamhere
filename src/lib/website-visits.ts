const DAY_MS = 86_400_000
const DATE = /^\d{4}-\d{2}-\d{2}$/

export type VisitMetrics = { pageviews: number; visitors: number }
type VisitDay = VisitMetrics & { date: string }

export type WebsiteVisits = {
  since: string
  until: string
  total: VisitMetrics
  days: VisitDay[]
}

export const websiteVisitErrors = {
  UNAVAILABLE: 'adminStats.visits.unavailable',
  NOT_CONFIGURED: 'adminStats.visits.notConfigured',
  TIMEOUT: 'adminStats.visits.timeout',
  UPSTREAM_DENIED: 'adminStats.visits.upstreamDenied',
  RATE_LIMITED: 'adminStats.visits.rateLimited',
  NO_DATA: 'adminStats.visits.noData',
  INVALID_DATA: 'adminStats.visits.invalidData',
  UPSTREAM_UNAVAILABLE: 'adminStats.visits.upstreamUnavailable',
} as const

export type WebsiteVisitError = keyof typeof websiteVisitErrors

export function visitRecord(value: unknown): Record<string, unknown> | undefined {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
}

export function parseVisitMetrics(value: unknown): VisitMetrics | undefined {
  const record = visitRecord(value)
  if (!record) return
  const { pageviews, visitors } = record
  if (
    typeof pageviews === 'number' && Number.isSafeInteger(pageviews) && pageviews >= 0 &&
    typeof visitors === 'number' && Number.isSafeInteger(visitors) && visitors >= 0
  ) {
    return { pageviews, visitors }
  }
}

function dateKey(timestamp: number) {
  return new Date(timestamp).toISOString().slice(0, 10)
}

export function completeVisitWindow(now: Date) {
  // UTC midnight computed from the Unix epoch, independent of the host time zone.
  const midnight = Math.floor(now.getTime() / DAY_MS) * DAY_MS
  const dates = Array.from({ length: 7 }, (_, index) => dateKey(midnight - (7 - index) * DAY_MS))
  return { since: dates[0], until: dates[6], exclusiveEnd: dateKey(midnight), dates }
}

export function isWebsiteVisits(value: unknown): value is WebsiteVisits {
  const record = visitRecord(value)
  if (!record) return false
  const { since, until, total, days } = record
  if (typeof until !== 'string' || !DATE.test(until) || !Array.isArray(days) || days.length !== 7) {
    return false
  }
  const last = Date.parse(until + 'T00:00:00Z')
  if (!Number.isFinite(last) || dateKey(last) !== until) return false
  const window = completeVisitWindow(new Date(last + DAY_MS))
  const metrics = parseVisitMetrics(total)
  if (!metrics || since !== window.since) return false

  let pageviews = 0
  for (const [index, day] of days.entries()) {
    const record = visitRecord(day)
    const daily = parseVisitMetrics(record)
    if (!daily || record?.date !== window.dates[index]) return false
    pageviews += daily.pageviews
    if (!Number.isSafeInteger(pageviews)) return false
  }
  return pageviews === metrics.pageviews
}
