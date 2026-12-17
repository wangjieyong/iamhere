import 'server-only'

import {
  completeVisitWindow,
  isWebsiteVisits,
  parseVisitMetrics,
  visitRecord,
  type WebsiteVisitError,
  type WebsiteVisits,
} from '@/lib/website-visits'

const PROJECT_ID = 'iamhere'
const TEAM_SLUG = 'wangjieyongs-projects'
const API = 'https://api.vercel.com/v1/query/web-analytics/visits/'
const PRODUCTION_FILTER = "environment eq 'production'"
const TIMEOUT_MS = 5_000

type Window = ReturnType<typeof completeVisitWindow>

class QueryError extends Error {
  constructor(readonly code: WebsiteVisitError) {
    super(code)
  }
}

function isUtcMidnight(value: unknown, date: string) {
  return value === date + 'T00:00:00Z' || value === date + 'T00:00:00.000Z'
}

function queryForWindow(value: unknown, window: Window) {
  const payload = visitRecord(value)
  const query = visitRecord(payload?.query)
  if (payload?.version !== 1 || !query) throw new QueryError('INVALID_DATA')

  const dateRange = query.since === window.since && query.until === window.until
  const utcRange = isUtcMidnight(query.since, window.since) && isUtcMidnight(query.until, window.exclusiveEnd)
  if (!dateRange && !utcRange) throw new QueryError('INVALID_DATA')
  return { query, data: payload.data }
}

function parseCount(value: unknown, window: Window) {
  const { query, data } = queryForWindow(value, window)
  if (query.filter != null && query.filter !== PRODUCTION_FILTER) throw new QueryError('INVALID_DATA')
  if (data === null) throw new QueryError('NO_DATA')
  const row = visitRecord(data)
  const metrics = parseVisitMetrics(row)
  if (!metrics || (row?.environment != null && row.environment !== 'production')) {
    throw new QueryError('INVALID_DATA')
  }
  return metrics
}

function parseDays(value: unknown, window: Window) {
  const { query, data } = queryForWindow(value, window)
  if (
    // Vercel can omit the by=day echo. The seven UTC buckets are still validated below.
    (Object.hasOwn(query, 'groupBy') &&
      (!Array.isArray(query.groupBy) || query.groupBy.length !== 1 || query.groupBy[0] !== 'day')) ||
    (query.filter != null && query.filter !== PRODUCTION_FILTER)
  ) {
    throw new QueryError('INVALID_DATA')
  }
  if (data === null || (Array.isArray(data) && data.length === 0)) throw new QueryError('NO_DATA')
  if (!Array.isArray(data) || data.length !== 7) throw new QueryError('INVALID_DATA')

  const days: WebsiteVisits['days'] = []
  for (const item of data) {
    const row = visitRecord(item)
    const metrics = parseVisitMetrics(row)
    const date = window.dates.find(date => isUtcMidnight(row?.timestamp, date))
    if (!metrics || !date || (row?.environment != null && row.environment !== 'production')) {
      throw new QueryError('INVALID_DATA')
    }
    days.push({ date, ...metrics })
  }
  // The projection validator checks consecutive dates after sorting, including duplicates.
  return days.sort((left, right) => left.date.localeCompare(right.date))
}

async function queryVisits(
  endpoint: 'count' | 'aggregate',
  window: Window,
  token: string,
  signal: AbortSignal,
): Promise<unknown> {
  const url = new URL(API + endpoint)
  url.search = new URLSearchParams({
    slug: TEAM_SLUG,
    projectId: PROJECT_ID,
    since: window.since,
    until: window.until,
  }).toString()
  if (endpoint === 'aggregate') {
    url.searchParams.set('by', 'day')
    url.searchParams.set('filter', PRODUCTION_FILTER)
  }

  const response = await fetch(url, {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    signal,
  })

  switch (response.status) {
    case 200: {
      const body = await response.text()
      try {
        return JSON.parse(body) as unknown
      } catch {
        throw new QueryError('INVALID_DATA')
      }
    }
    case 204: throw new QueryError('NO_DATA')
    case 401:
    case 403: throw new QueryError('UPSTREAM_DENIED')
    case 429: throw new QueryError('RATE_LIMITED')
    default: throw new QueryError('UPSTREAM_UNAVAILABLE')
  }
}

export async function readWebsiteVisits(
  requestSignal: AbortSignal,
): Promise<{ visits: WebsiteVisits } | { error: WebsiteVisitError }> {
  const token = process.env.VERCEL_WEB_ANALYTICS_TOKEN?.trim()
  if (!token) return { error: 'NOT_CONFIGURED' }

  const window = completeVisitWindow(new Date())
  const controller = new AbortController()
  const deadline = new AbortController()
  const timeout = setTimeout(() => deadline.abort(), TIMEOUT_MS)
  const signal = AbortSignal.any([requestSignal, controller.signal, deadline.signal])
  try {
    signal.throwIfAborted()
    const [total, days] = await Promise.all([
      queryVisits('count', window, token, signal).then(value => parseCount(value, window)),
      queryVisits('aggregate', window, token, signal).then(value => parseDays(value, window)),
    ])
    signal.throwIfAborted()
    const visits = { since: window.since, until: window.until, total, days }
    if (!isWebsiteVisits(visits)) return { error: 'INVALID_DATA' }
    return { visits }
  } catch (error) {
    if (deadline.signal.aborted) return { error: 'TIMEOUT' }
    return { error: error instanceof QueryError ? error.code : 'UPSTREAM_UNAVAILABLE' }
  } finally {
    clearTimeout(timeout)
    controller.abort()
  }
}
