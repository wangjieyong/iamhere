import { Profiler } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { getSession, useSession } from 'next-auth/react'
import { AdminStats } from '@/app/settings/admin/AdminStats'
import { sampleTrend } from '../fixtures/admin-stats-trend'

const replace = jest.fn()
const router = { replace }
jest.mock('next/navigation', () => ({ useRouter: () => router }))
jest.mock('next-auth/react', () => ({ getSession: jest.fn(), useSession: jest.fn() }))

const admin = (id = 'admin-a', expires = '2099-01-01') => ({
  data: { user: { id }, expires },
  status: 'authenticated',
}) as const
const visits = {
  since: '2026-11-24',
  until: '2026-11-30',
  total: { pageviews: 70, visitors: 23 },
  days: Array.from({ length: 7 }, (_, index) => ({
    date: `2026-11-${24 + index}`, pageviews: 10, visitors: 5,
  })),
}
const response = (status: number, body: unknown) => ({ status, json: async () => body } as Response)

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

const originalFetch = global.fetch
let business: jest.Mock<Promise<Response>>
let website: jest.Mock<Promise<Response>>

beforeEach(() => {
  replace.mockReset()
  jest.mocked(useSession).mockReturnValue(admin() as never)
  jest.mocked(getSession).mockReset()
  jest.mocked(getSession).mockResolvedValue(admin().data as never)
  business = jest.fn().mockResolvedValue(response(200, sampleTrend()))
  website = jest.fn().mockResolvedValue(response(200, visits))
  global.fetch = jest.fn((url, init) => {
    if (url === '/api/admin/website-visits') return website(init)
    if (url === '/api/admin/stats?view=trend') return business(init)
    throw new Error('Unexpected request')
  })
})

afterEach(() => {
  global.fetch = originalFetch
  jest.useRealTimers()
})

const card = () => within(screen.getByRole('region', { name: 'Website Visits' }))
const total = () => card().queryByText('23', { exact: true })

it('loads visits and business independently, preserves the fixed window on business changes, and uses the full-period estimate', async () => {
  const pending = deferred<Response>()
  website.mockReturnValueOnce(pending.promise)
  render(<AdminStats />)
  expect(await screen.findByTestId('admin-stats-stock')).toBeVisible()
  expect(card().getByRole('status')).toHaveTextContent('Loading website visits')
  expect(website).toHaveBeenCalledWith(expect.objectContaining({ cache: 'no-store', credentials: 'same-origin' }))

  await act(async () => pending.resolve(response(200, visits)))
  expect(card().getByText('70', { exact: true })).toBeVisible()
  expect(total()).toBeVisible()
  expect(card().queryByText('35')).not.toBeInTheDocument()
  expect(card().getByRole('table', { name: 'Daily visits' })).toBeVisible()
  expect(card().getAllByRole('row')).toHaveLength(8)
  expect(card().getAllByRole('cell', { name: '10' })).toHaveLength(7)
  expect(card().getAllByRole('cell', { name: '5' })).toHaveLength(7)

  const dates = card().getAllByText('2026-11-24').length
  fireEvent.click(screen.getByRole('button', { name: 'Last 30 Days' }))
  expect(total()).toBeVisible()
  expect(card().getAllByText('2026-11-24')).toHaveLength(dates)
  expect(website).toHaveBeenCalledTimes(1)
  expect(business).toHaveBeenCalledTimes(1)
})

it('shows zero, handles a source denial without leaving the admin page, and retries only visits', async () => {
  website.mockResolvedValueOnce(response(502, { error: 'UPSTREAM_DENIED', details: 'UPSTREAM_BODY' }))
  render(<AdminStats />)
  expect(await card().findByRole('alert')).toHaveTextContent('Analytics access was denied')
  expect(card().queryByText('UPSTREAM_BODY')).not.toBeInTheDocument()
  expect(await screen.findByTestId('admin-stats-stock')).toBeVisible()
  const zero = { pageviews: 0, visitors: 0 }
  website.mockResolvedValueOnce(response(200, { ...visits, total: zero, days: visits.days.map(day => ({ ...day, ...zero })) }))
  fireEvent.click(card().getByRole('button', { name: 'Retry website visits' }))
  expect(await card().findAllByText('0', { exact: true })).toHaveLength(16)
  expect(replace).not.toHaveBeenCalled()
  expect(business).toHaveBeenCalledTimes(1)
})

it('keeps the visits card usable while business stats are pending, and clears both on current denial', async () => {
  const pending = deferred<Response>()
  business.mockReturnValueOnce(pending.promise)
  render(<AdminStats />)
  expect(await card().findByText('23')).toBeVisible()
  await act(async () => pending.resolve(response(403, {})))
  expect(screen.queryByRole('region', { name: 'Website Visits' })).not.toBeInTheDocument()
  expect(replace).toHaveBeenCalledWith('/settings')
})

it.each([200, 401, 503])('drops a previous owner response with status %s', async status => {
  const stale = deferred<Response>()
  const fresh = deferred<Response>()
  website.mockReturnValueOnce(stale.promise).mockReturnValueOnce(fresh.promise)
  const { rerender } = render(<AdminStats />)
  const oldSignal = website.mock.calls[0][0].signal as AbortSignal
  jest.mocked(useSession).mockReturnValue(admin('admin-b') as never)
  rerender(<AdminStats />)
  expect(oldSignal.aborted).toBe(true)
  await act(async () => fresh.resolve(response(200, { ...visits, total: { pageviews: 70, visitors: 17 } })))
  await act(async () => stale.resolve(response(status, visits)))
  expect(card().getByText('17')).toBeVisible()
  expect(total()).not.toBeInTheDocument()
  expect(replace).not.toHaveBeenCalled()
})

it('clears ready data on the first commit when the account changes or leaves', async () => {
  const commits: boolean[] = []
  const profile = () => (
    <Profiler id="admin" onRender={() => commits.push(document.body.textContent?.includes('23') === true)}>
      <AdminStats />
    </Profiler>
  )
  const { rerender } = render(profile())
  expect(await card().findByText('23')).toBeVisible()
  website.mockReturnValueOnce(new Promise(() => {}))
  commits.length = 0
  jest.mocked(useSession).mockReturnValue(admin('admin-b') as never)
  rerender(profile())
  expect(commits[0]).toBe(false)
  expect(total()).not.toBeInTheDocument()
  jest.mocked(useSession).mockReturnValue({ status: 'unauthenticated', data: null } as never)
  rerender(profile())
  expect(screen.queryByRole('region', { name: 'Website Visits' })).not.toBeInTheDocument()
  expect(replace).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fsettings%2Fadmin')
})

it('clears synchronously for history and tab recovery, coalesces events, and waits for the same session', async () => {
  const restored = deferred<never>()
  jest.mocked(getSession).mockReturnValueOnce(restored.promise)
  render(<AdminStats />)
  expect(await card().findByText('23')).toBeVisible()
  fireEvent(window, new PageTransitionEvent('pagehide', { persisted: true }))
  expect(screen.queryByRole('region', { name: 'Website Visits' })).not.toBeInTheDocument()
  fireEvent(window, new PageTransitionEvent('pageshow', { persisted: true }))
  fireEvent.focus(window)
  fireEvent(document, new Event('visibilitychange'))
  expect(getSession).toHaveBeenCalledTimes(1)
  expect(website).toHaveBeenCalledTimes(1)
  await act(async () => restored.resolve(admin().data as never))
  expect(await card().findByText('23')).toBeVisible()
  expect(website).toHaveBeenCalledTimes(2)
  expect(getSession).toHaveBeenCalledWith({ broadcast: false })

  jest.mocked(getSession).mockResolvedValueOnce(admin('admin-b').data as never)
  fireEvent(window, new StorageEvent('storage', {
    key: 'nextauth.message', newValue: JSON.stringify({ event: 'session', data: { trigger: 'signout' } }),
  }))
  expect(screen.queryByRole('region', { name: 'Website Visits' })).not.toBeInTheDocument()
  expect(await screen.findByRole('alert')).toHaveTextContent('Statistics temporarily unavailable')
  expect(website).toHaveBeenCalledTimes(2)
})

it('clears expired sessions and ignores a body still in flight during denial from visits', async () => {
  jest.useFakeTimers()
  jest.mocked(useSession).mockReturnValue(admin('admin-a', new Date(Date.now() + 5_000).toISOString()) as never)
  const body = deferred<unknown>()
  business.mockResolvedValueOnce({ status: 200, json: () => body.promise } as Response)
  render(<AdminStats />)
  expect(await card().findByText('23')).toBeVisible()
  jest.mocked(getSession).mockResolvedValueOnce(null)
  await act(async () => { await jest.advanceTimersByTimeAsync(5_000) })
  expect(screen.queryByRole('region', { name: 'Website Visits' })).not.toBeInTheDocument()
  await act(async () => body.resolve(sampleTrend()))
  expect(screen.queryByTestId('admin-stats-stock')).not.toBeInTheDocument()

  website.mockResolvedValueOnce(response(401, {}))
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await waitFor(() => expect(replace).toHaveBeenCalledWith('/auth/signin?callbackUrl=%2Fsettings%2Fadmin'))
  expect(screen.queryByTestId('admin-stats-stock')).not.toBeInTheDocument()
})
