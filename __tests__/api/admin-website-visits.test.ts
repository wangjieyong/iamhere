/** @jest-environment node */

import { createServer } from 'node:http'
import { getServerSession } from 'next-auth/next'
import { GET } from '@/app/api/admin/website-visits/route'
import { ADMIN_PRIVATE_CACHE_HEADERS } from '@/lib/admin-auth'
import { prisma } from '@/lib/prisma'

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: jest.fn() } } }))

const auth = jest.mocked(getServerSession)
const findUser = jest.mocked(prisma.user.findUnique)
const originalEnv = process.env
const syntheticMarker = 'synthetic-marker-not-a-credential'
const start = new Date('2026-12-01T00:00:00Z')
const dates = Array.from({ length: 7 }, (_, index) => `2026-11-${24 + index}`)
const filter = "environment eq 'production'"

const request = () => new Request(
  'http://localhost/api/admin/website-visits?projectId=wrong&since=wrong&until=wrong&by=wrong&filter=wrong&url=https://wrong.invalid',
  { headers: { Cookie: 'client-session', Authorization: 'client-authorization', 'X-User-Id': 'untrusted-user' } },
)

function fixtures(pageviews = 10, visitors = 5) {
  return {
    count: {
      version: 1,
      query: { since: dates[0], until: dates[6] },
      data: { pageviews: 7 * pageviews, visitors: visitors === 0 ? 0 : 23 },
    },
    aggregate: {
      version: 1,
      query: {
        since: dates[0] + 'T00:00:00.000Z',
        until: '2026-12-01T00:00:00Z',
        groupBy: ['day'],
        filter,
      },
      data: dates.map(date => ({ timestamp: date + 'T00:00:00.000Z', pageviews, visitors })),
    },
  }
}

function respond({ count, aggregate }: ReturnType<typeof fixtures> = fixtures()) {
  jest.mocked(fetch).mockImplementation(async input => {
    const url = new URL(String(input))
    if (url.origin !== 'https://api.vercel.com') throw new Error('Unexpected origin')
    if (url.pathname === '/v1/query/web-analytics/visits/count') return Response.json(count)
    if (url.pathname === '/v1/query/web-analytics/visits/aggregate') return Response.json(aggregate)
    throw new Error('Unexpected path')
  })
}

async function error(status: number, code: string, pending = GET(request())) {
  const response = await pending
  expect(response.status).toBe(status)
  expect(await response.json()).toEqual({ error: code })
  expectPrivate(response)
}

function expectPrivate(response: Response) {
  for (const [header, value] of Object.entries(ADMIN_PRIVATE_CACHE_HEADERS)) {
    expect(response.headers.get(header)).toBe(value)
  }
  expect(response.headers.has('location')).toBe(false)
}

beforeEach(() => {
  jest.resetAllMocks()
  jest.useFakeTimers()
  jest.setSystemTime(start)
  process.env = {
    ...originalEnv,
    ADMIN_EMAILS: 'admin@example.invalid',
    VERCEL_WEB_ANALYTICS_TOKEN: syntheticMarker,
  }
  auth.mockResolvedValue({ user: { id: 'synthetic-admin' } })
  findUser.mockResolvedValue({ id: 'synthetic-admin', email: 'admin@example.invalid' } as never)
  jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('No external requests'))
})

afterEach(() => {
  process.env = originalEnv
  jest.restoreAllMocks()
  jest.useRealTimers()
})

it('projects a frozen UTC window with distinct full-period visitors, fixed queries and no forwarded identity', async () => {
  const sample = fixtures()
  sample.aggregate.data.reverse()
  Object.assign(sample.count.data, { ignored: syntheticMarker })
  Object.assign(sample.aggregate.data[0], { ignored: syntheticMarker })
  respond(sample)
  const response = await GET(request())
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({
    since: dates[0], until: dates[6], total: { pageviews: 70, visitors: 23 },
    days: dates.map(date => ({ date, pageviews: 10, visitors: 5 })),
  })
  expectPrivate(response)

  expect(fetch).toHaveBeenCalledTimes(2)
  for (const [address, options] of jest.mocked(fetch).mock.calls) {
    const url = new URL(String(address))
    const params = {
      projectId: 'iamhere', slug: 'wangjieyongs-projects', since: dates[0], until: dates[6],
      ...(url.pathname.endsWith('/aggregate') ? { by: 'day', filter } : {}),
    }
    expect(Object.fromEntries(url.searchParams)).toEqual(params)
    expect(options).toEqual({
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      headers: { Authorization: `Bearer ${syntheticMarker}`, Accept: 'application/json' },
      signal: expect.any(AbortSignal),
    })
  }
  await GET(request())
  expect(auth).toHaveBeenCalledTimes(2)
  expect(fetch).toHaveBeenCalledTimes(4)
})

it.each([
  ['2026-11-30T23:59:59.999Z', '2026-11-23', '2026-11-29'],
  ['2026-12-01T00:00:00Z', '2026-11-24', '2026-11-30'],
  ['2027-01-01T00:00:00Z', '2026-12-25', '2026-12-31'],
])('freezes both requests at %s even when the response arrives later', async (now, since, until) => {
  jest.setSystemTime(new Date(now))
  jest.mocked(fetch).mockImplementationOnce(async () => {
    jest.setSystemTime(new Date('2027-01-02T00:00:00Z'))
    return new Response(null, { status: 204 })
  })
  await error(503, 'NO_DATA')
  expect(fetch).toHaveBeenCalledTimes(2)
  for (const [address] of jest.mocked(fetch).mock.calls) {
    expect(Object.fromEntries(new URL(String(address)).searchParams)).toMatchObject({ since, until })
  }
})

it.each([
  ['no session', () => auth.mockResolvedValue(null), 401, 'UNAUTHENTICATED'],
  ['non-admin', () => findUser.mockResolvedValue({ email: 'other@example.invalid' } as never), 403, 'FORBIDDEN'],
  ['deleted account', () => findUser.mockResolvedValue(null), 403, 'FORBIDDEN'],
  ['invalid allowlist', () => { process.env.ADMIN_EMAILS = 'invalid' }, 403, 'FORBIDDEN'],
  ['broken auth', () => auth.mockRejectedValue(new Error(syntheticMarker)), 503, 'UNAVAILABLE'],
  ['broken database', () => findUser.mockRejectedValue(new Error(syntheticMarker)), 503, 'UNAVAILABLE'],
  ['no integration configuration', () => { delete process.env.VERCEL_WEB_ANALYTICS_TOKEN }, 503, 'NOT_CONFIGURED'],
] as const)('makes zero upstream calls for %s', async (_name, setup, status, code) => {
  setup()
  await error(status, code)
  expect(fetch).not.toHaveBeenCalled()
})

it('accepts seven complete UTC days without a groupBy echo and keeps whole-window visitors', async () => {
  const sample = fixtures()
  Reflect.deleteProperty(sample.aggregate.query, 'groupBy')
  Object.assign(sample.aggregate.data[0], { pageviews: 0, visitors: 0 })
  sample.count.data.pageviews = 60
  respond(sample)
  const response = await GET(request())
  expect(response.status).toBe(200)
  expectPrivate(response)
  expect(await response.json()).toEqual({
    since: dates[0], until: dates[6], total: { pageviews: 60, visitors: 23 },
    days: dates.map((date, i) => ({ date, pageviews: i ? 10 : 0, visitors: i ? 5 : 0 })),
  })
  expect(fetch).toHaveBeenCalledTimes(2)
})

it.each([
  { groupBy: null }, { groupBy: 'day' }, { groupBy: {} }, { groupBy: false },
  { groupBy: [] }, { groupBy: ['hour'] }, { groupBy: ['day', 'country'] },
])('rejects an explicit invalid groupBy echo %j', async override => {
  const sample = fixtures()
  Object.assign(sample.aggregate.query, override)
  respond(sample)
  await error(502, 'INVALID_DATA')
})

it.each([
  ['wrong count start', (x) => { x.count.query.since = '2026-11-23' }],
  ['wrong count date end', (x) => { x.count.query.until = '2026-12-01' }],
  ['wrong aggregate exclusive end', (x) => { x.aggregate.query.until = '2026-11-30T00:00:00Z' }],
  ['both endpoints agree on the wrong range', (x) => {
    x.count.query.since = '2026-11-23'; x.aggregate.query.since = '2026-11-23T00:00:00Z'
  }],
  ['non-UTC boundary', (x) => { x.aggregate.query.until = '2026-12-01T08:00:00+08:00' }],
  ['invalid calendar date', (x) => { x.count.query.since = '2026-11-31' }],
  ['missing boundary', (x) => { Object.assign(x.count.query, { since: undefined }) }],
  ['unknown version', (x) => { x.aggregate.version = 2 }],
  ['extra count filter', (x) => { Object.assign(x.count.query, { filter: "requestPath eq '/'" }) }],
  ['otherwise valid preview filter', (x) => { x.aggregate.query.filter = "environment eq 'preview'" }],
  ['conflicting environment in count', (x) => { Object.assign(x.count.data, { environment: 'preview' }) }],
  ['conflicting environment in a bucket', (x) => { Object.assign(x.aggregate.data[0], { environment: 'preview' }) }],
  ['missing bucket', (x) => { x.aggregate.data.pop() }],
  ['extra bucket', (x) => { x.aggregate.data.push(x.aggregate.data[0]) }],
  ['duplicate bucket', (x) => { x.aggregate.data[1] = x.aggregate.data[0] }],
  ['wrong bucket date', (x) => { x.aggregate.data[0].timestamp = '2026-11-23T00:00:00Z' }],
  ['wrong bucket time', (x) => { x.aggregate.data[0].timestamp = '2026-11-24T01:00:00Z' }],
  ['PV mismatch', (x) => { x.count.data.pageviews += 1 }],
  ['PV overflow', (x) => { x.aggregate.data[0].pageviews = Number.MAX_SAFE_INTEGER }],
] satisfies Array<[string, (x: ReturnType<typeof fixtures>) => void]>)('rejects %s', async (_name, corrupt) => {
  for (const omitEcho of [false, true]) {
    const sample = fixtures()
    if (omitEcho) Reflect.deleteProperty(sample.aggregate.query, 'groupBy')
    corrupt(sample)
    respond(sample)
    await error(502, 'INVALID_DATA')
  }
})

it.each([undefined, null, '10', -1, false, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  'rejects invalid metric %s', async value => {
    const sample = fixtures()
    Object.assign(sample.count.data, { visitors: value })
    respond(sample)
    await error(502, 'INVALID_DATA')
  },
)

it('keeps explicit zeros, including isolated zero days, and reports empty data separately', async () => {
  const allZero = fixtures(0, 0)
  respond(allZero)
  const response = await GET(request())
  expect(response.status).toBe(200)
  expect((await response.json()).days).toEqual(dates.map(date => ({ date, pageviews: 0, visitors: 0 })))

  const partial = fixtures()
  Object.assign(partial.aggregate.data[0], { pageviews: 0, visitors: 0 })
  partial.count.data.pageviews = 60
  respond(partial)
  expect((await (await GET(request())).json()).days[0]).toEqual({ date: dates[0], pageviews: 0, visitors: 0 })

  partial.aggregate.data = []
  await error(503, 'NO_DATA')
})

it.each([
  [401, 502, 'UPSTREAM_DENIED'],
  [403, 502, 'UPSTREAM_DENIED'],
  [429, 429, 'RATE_LIMITED'],
  [503, 502, 'UPSTREAM_UNAVAILABLE'],
] as const)('returns a safe error for upstream %s and authenticates a successful retry', async (upstream, status, code) => {
  respond()
  const raw = { status: upstream, json: jest.fn(), text: jest.fn(), headers: new Headers({ Location: syntheticMarker }) }
  jest.mocked(fetch).mockResolvedValueOnce(raw as unknown as Response)
  await error(status, code)
  expect(raw.json).not.toHaveBeenCalled()
  expect(raw.text).not.toHaveBeenCalled()
  expect((await GET(request())).status).toBe(200)
  expect(auth).toHaveBeenCalledTimes(2)
})

it('handles network failures and invalid JSON without forwarding exceptions', async () => {
  respond()
  jest.mocked(fetch).mockRejectedValueOnce(new Error(syntheticMarker))
  await error(502, 'UPSTREAM_UNAVAILABLE')
  jest.mocked(fetch).mockResolvedValueOnce(new Response(syntheticMarker, { status: 200 }))
  await error(502, 'INVALID_DATA')
})

function waitForAbort(signal: AbortSignal) {
  return new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
}

it.each(['connection', 'body'] as const)('limits time spent waiting for the %s and recovers', async phase => {
  respond()
  const pendingSibling = jest.fn()
  jest.mocked(fetch).mockImplementationOnce(async (_url, init) => {
    if (phase === 'connection') return waitForAbort(init!.signal!)
    const response = new Response()
    jest.spyOn(response, 'text').mockImplementation(() => waitForAbort(init!.signal!))
    return response
  }).mockImplementationOnce(async (_url, init) => {
    init!.signal!.addEventListener('abort', pendingSibling)
    return waitForAbort(init!.signal!)
  })
  const result = GET(request())
  await jest.advanceTimersByTimeAsync(5_000)
  await error(504, 'TIMEOUT', result)
  expect(pendingSibling).toHaveBeenCalledTimes(1)
  expect((await GET(request())).status).toBe(200)
})

it.each([302, 307])('rejects real HTTP %s redirects without contacting the destination', async status => {
  jest.mocked(fetch).mockRestore()
  const fetchHttp = globalThis.fetch
  let followed = 0
  const server = createServer((req, res) => {
    if (req.url === '/destination') {
      followed += 1
      res.end(syntheticMarker)
    } else {
      res.writeHead(status, { Location: '/destination' }).end()
    }
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Missing loopback listener')
    jest.spyOn(globalThis, 'fetch').mockImplementation((input, options) => {
      const url = new URL(String(input))
      expect(url.origin).toBe('https://api.vercel.com')
      return fetchHttp(`http://127.0.0.1:${address.port}/redirect`, options)
    })
    await error(502, 'UPSTREAM_UNAVAILABLE')
    expect(followed).toBe(0)
  } finally {
    server.closeAllConnections()
    await new Promise<void>(resolve => server.close(() => resolve()))
  }
})
