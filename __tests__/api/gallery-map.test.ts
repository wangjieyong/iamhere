/** @jest-environment node */

import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { GET } from '@/app/api/gallery/map/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    $queryRaw: jest.fn(),
  },
}))

const mockUser = prisma.user.findUnique as jest.Mock
const mockQueryRaw = prisma.$queryRaw as jest.Mock
const mockSession = getServerSession as jest.Mock

function expectPrivateHeaders(response: Response) {
  expect(response.headers.get('cache-control')).toBe(
    'private, no-store, max-age=0, must-revalidate'
  )
  expect(response.headers.get('vary')).toBe('Cookie')
  expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
  expect(response.headers.get('referrer-policy')).toBe('no-referrer')
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
}

beforeEach(() => {
  jest.resetAllMocks()
  mockSession.mockResolvedValue({ user: { id: 'owner' } })
  mockUser.mockResolvedValue({ id: 'owner' })
  mockQueryRaw.mockResolvedValue([])
})

test('requires an authenticated live user before and after querying', async () => {
  mockSession.mockResolvedValueOnce(null)
  const unauth = await GET()
  expect(unauth.status).toBe(401)
  expect(await unauth.json()).toEqual({ success: false, error: { code: 'UNAUTHORIZED' } })
  expectPrivateHeaders(unauth)
  expect(mockUser).not.toHaveBeenCalled()

  mockSession.mockResolvedValueOnce({ user: {} })
  const missingId = await GET()
  expect(missingId.status).toBe(401)
  expectPrivateHeaders(missingId)

  mockUser.mockResolvedValueOnce(null)
  const missingBefore = await GET()
  expect(missingBefore.status).toBe(401)
  expect(mockQueryRaw).not.toHaveBeenCalled()
  expectPrivateHeaders(missingBefore)

  mockUser.mockResolvedValueOnce({ id: 'owner' }).mockResolvedValueOnce(null)
  mockQueryRaw.mockResolvedValueOnce([
    {
      id: 'photo-1',
      location: 'Paris',
      locationLat: 48.8584,
      locationLng: 2.2945,
      createdAt: new Date('2026-02-01T10:00:00.000Z'),
      historicalPlaceholder: false,
    },
  ])
  const vanishedAfter = await GET()
  expect(vanishedAfter.status).toBe(401)
  expectPrivateHeaders(vanishedAfter)
})

test('executes single unpaginated owner-scoped query with placeholder fragment and returns strict 6-field whitelist', async () => {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    id: `photo-${30 - i}`,
    location: `City ${30 - i}`,
    locationLat: 10 + i * 0.5,
    locationLng: 20 + i * 0.5,
    createdAt: new Date(Date.UTC(2026, 1, 1, 0, 30 - i, 0)),
    historicalPlaceholder: false,
    // Extra fields that must never leak even if present on raw row
    userId: 'owner',
    prompt: 'secret prompt',
    imageUrl: 'data:image/png;base64,secret',
  }))
  mockQueryRaw.mockResolvedValueOnce(rows)

  const response = await GET()
  expect(response.status).toBe(200)
  expectPrivateHeaders(response)

  const body = await response.json()
  expect(body.total).toBe(30)
  expect(body.mappedCount).toBe(30)
  expect(body.unmappedCount).toBe(0)
  expect(body.images).toHaveLength(30)
  expect(Object.keys(body.images[0]).sort()).toEqual([
    'createdAt',
    'id',
    'location',
    'locationLat',
    'locationLng',
    'thumbnailUrl',
  ])
  expect(body.images[0]).toEqual({
    id: 'photo-30',
    location: 'City 30',
    locationLat: 10,
    locationLng: 20,
    thumbnailUrl: '/api/gallery/photo-30/image?v=2&w=480',
    createdAt: '2026-02-01T00:30:00.000Z',
  })

  const [sqlStrings, placeholderFragment, boundUserId] = mockQueryRaw.mock.calls[0]
  const joinedSql = sqlStrings.join('?')
  expect(joinedSql).toContain('SELECT id, location, "locationLat", "locationLng", "createdAt"')
  expect(joinedSql).not.toContain('prompt')
  expect(joinedSql).not.toContain('SELECT *')
  expect(joinedSql).toMatch(/WHERE "userId" = \?\s+ORDER BY "createdAt" DESC, id DESC/)
  expect(joinedSql).not.toMatch(/LIMIT|OFFSET/i)
  expect(placeholderFragment.sql).toContain('octet_length("imageUrl") = 50')
  expect(boundUserId).toBe('owner')
})

test('filters historical placeholders and invalid coordinates while preserving valid zeros, boundaries, and counts', async () => {
  mockQueryRaw.mockResolvedValueOnce([
    {
      id: 'valid-origin',
      location: 'Null Island',
      locationLat: -0,
      locationLng: -0,
      createdAt: new Date('2026-02-05T10:00:00.000Z'),
      historicalPlaceholder: false,
    },
    {
      id: 'valid-bounds-min',
      location: 'South Pole West',
      locationLat: -90,
      locationLng: -180,
      createdAt: new Date('2026-02-04T10:00:00.000Z'),
      historicalPlaceholder: false,
    },
    {
      id: 'valid-bounds-max',
      location: 'North Pole East',
      locationLat: 90,
      locationLng: 180,
      createdAt: new Date('2026-02-04T10:00:00.000Z'),
      historicalPlaceholder: false,
    },
    {
      id: 'placeholder-with-coords',
      location: 'Legacy Place',
      locationLat: 48.8584,
      locationLng: 2.2945,
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
      historicalPlaceholder: true,
    },
    {
      id: 'null-coords',
      location: 'No Coords',
      locationLat: null,
      locationLng: null,
      createdAt: new Date('2026-02-03T10:00:00.000Z'),
      historicalPlaceholder: false,
    },
    {
      id: 'out-of-range',
      location: 'Invalid Coords',
      locationLat: 91,
      locationLng: 181,
      createdAt: new Date('2026-02-02T10:00:00.000Z'),
      historicalPlaceholder: false,
    },
  ])

  const response = await GET()
  expect(response.status).toBe(200)
  const body = await response.json()

  expect(body.total).toBe(6)
  expect(body.mappedCount).toBe(3)
  expect(body.unmappedCount).toBe(3)
  expect(body.images.map((item: { id: string }) => item.id)).toEqual([
    'valid-origin',
    'valid-bounds-min',
    'valid-bounds-max',
  ])
  expect(Object.is(body.images[0].locationLat, 0)).toBe(true)
  expect(Object.is(body.images[0].locationLng, 0)).toBe(true)
})

test('handles empty gallery, all-unmapped records, NaN/Infinity/string coordinates, and sanitized 503 errors', async () => {
  // Empty gallery
  mockQueryRaw.mockResolvedValueOnce([])
  const empty = await GET()
  expect(empty.status).toBe(200)
  expect(await empty.json()).toEqual({
    images: [],
    total: 0,
    mappedCount: 0,
    unmappedCount: 0,
  })

  // All invalid (NaN, Infinity, string)
  mockQueryRaw.mockResolvedValueOnce([
    { id: 'nan-1', location: 'A', locationLat: Number.NaN, locationLng: 10, createdAt: '2026-01-01T00:00:00.000Z', historicalPlaceholder: false },
    { id: 'inf-1', location: 'B', locationLat: 10, locationLng: Number.POSITIVE_INFINITY, createdAt: '2026-01-01T00:00:00.000Z', historicalPlaceholder: false },
    { id: 'str-1', location: 'C', locationLat: '48.8' as unknown as number, locationLng: 2.3, createdAt: '2026-01-01T00:00:00.000Z', historicalPlaceholder: false },
  ])
  const allUnmapped = await GET()
  expect(allUnmapped.status).toBe(200)
  expect(await allUnmapped.json()).toEqual({
    images: [],
    total: 3,
    mappedCount: 0,
    unmappedCount: 3,
  })

  // Query error -> sanitized 503
  mockQueryRaw.mockRejectedValueOnce(new Error('db failure data:image/png;base64,c2VjcmV0'))
  const failed = await GET()
  expect(failed.status).toBe(503)
  expectPrivateHeaders(failed)
  const text = await failed.text()
  expect(text).toBe('{"success":false,"error":{"code":"GALLERY_UNAVAILABLE"}}')
  expect(text).not.toContain('c2VjcmV0')
})
