/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { GET } from '@/app/api/gallery/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
    },
    $queryRaw: jest.fn(),
    generatedImage: {
      count: jest.fn(),
    },
  },
}))

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockUserFindUnique = prisma.user.findUnique as jest.Mock
const mockQueryRaw = prisma.$queryRaw as jest.Mock
const mockCount = prisma.generatedImage.count as jest.Mock

function buildRequest(query = '') {
  const url = query
    ? `http://localhost/api/gallery?${query}`
    : 'http://localhost/api/gallery'
  return new NextRequest(url)
}

describe('GET /api/gallery', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('returns 401 when unauthenticated without querying the database', async () => {
    mockGetServerSession.mockResolvedValue(null)

    const response = await GET(buildRequest('page=1&limit=12'))
    const data = await response.json()

    expect(response.status).toBe(401)
    expect(data.success).toBe(false)
    expect(data.error.code).toBe('UNAUTHORIZED')
    expect(mockUserFindUnique).not.toHaveBeenCalled()
    expect(mockQueryRaw).not.toHaveBeenCalled()
    expect(mockCount).not.toHaveBeenCalled()
  })

  it('returns paginated lightweight metadata, strips data: Base64 at SQL level, and skips user.findUnique', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-123', email: 'test@example.com' },
      expires: '2099-01-01',
    } as never)

    const rows = Array.from({ length: 12 }, (_, idx) => {
      const id = `img-${idx + 1}`
      if (idx === 1) {
        return {
          id,
          prompt: `Prompt ${idx + 1}`,
          externalImageUrl: 'https://cdn.example.com/photo-2.webp',
          location: 'Kyoto, Japan',
          locationLat: 35.0116,
          locationLng: 135.7681,
          createdAt: new Date('2026-02-02T00:00:00.000Z'),
        }
      }
      if (idx === 2) {
        return {
          id,
          prompt: `Prompt ${idx + 1}`,
          externalImageUrl: '/uploads/local-3.png',
          location: 'Reykjavik, Iceland',
          locationLat: 64.1466,
          locationLng: -21.9426,
          createdAt: new Date('2026-02-03T00:00:00.000Z'),
        }
      }
      return {
        id,
        prompt: `Travel portrait at scenic landmark #${idx + 1}`,
        externalImageUrl: null, // SQL stripped data:image/png;base64,...
        location: `Paris, France #${idx + 1}`,
        locationLat: 48.8584,
        locationLng: 2.2945,
        createdAt: new Date('2026-02-01T00:00:00.000Z'),
      }
    })

    // Verify parallel execution: count should be invoked before $queryRaw resolves
    let resolveRows!: (val: unknown) => void
    const pendingRows = new Promise((resolve) => {
      resolveRows = resolve
    })
    mockQueryRaw.mockReturnValueOnce(pendingRows)
    mockCount.mockImplementationOnce(async () => {
      expect(mockQueryRaw).toHaveBeenCalledTimes(1)
      resolveRows(rows)
      return 25
    })

    const response = await GET(buildRequest('page=1&limit=12'))
    const rawBody = await response.text()
    const data = JSON.parse(rawBody)

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('private, no-store')

    // No redundant user lookup
    expect(mockUserFindUnique).not.toHaveBeenCalled()
    expect(mockCount).toHaveBeenCalledWith({ where: { userId: 'user-123' } })

    // Verify SQL template strips data: prefix in DB without selecting raw imageUrl directly
    const [sqlStrings, ...sqlParams] = mockQueryRaw.mock.calls[0]
    const joinedSql = Array.isArray(sqlStrings) ? sqlStrings.join(' ') : String(sqlStrings)
    expect(joinedSql).toContain('LOWER(LEFT("imageUrl", 5)) = \'data:\'')
    expect(joinedSql).toContain('FROM "GeneratedImage"')
    expect(joinedSql).toContain('ORDER BY "createdAt" DESC, "id" DESC')
    expect(sqlParams).toEqual(['user-123', 12, 0])

    // Pagination metadata
    expect(data.total).toBe(25)
    expect(data.page).toBe(1)
    expect(data.limit).toBe(12)
    expect(data.totalPages).toBe(3)
    expect(data.hasMore).toBe(true)
    expect(data.images).toHaveLength(12)

    // Mapped URLs for Base64 items vs external/relative items
    expect(data.images[0]).toMatchObject({
      id: 'img-1',
      imageUrl: '/api/gallery/img-1/image',
      thumbnailUrl: '/api/gallery/img-1/image?w=480',
    })
    expect(data.images[1]).toMatchObject({
      id: 'img-2',
      imageUrl: 'https://cdn.example.com/photo-2.webp',
      thumbnailUrl: 'https://cdn.example.com/photo-2.webp',
    })
    expect(data.images[2]).toMatchObject({
      id: 'img-3',
      imageUrl: '/uploads/local-3.png',
      thumbnailUrl: '/uploads/local-3.png',
    })

    // Strict payload guarantees: zero data:/base64 strings and < 20 KB
    expect(rawBody).not.toContain('data:')
    expect(rawBody).not.toContain(';base64,')
    expect(Buffer.byteLength(rawBody, 'utf8')).toBeLessThan(20 * 1024)
  })

  it('uses default page=1 and limit=12 when query parameters are omitted', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-123' },
      expires: '2099-01-01',
    } as never)
    mockQueryRaw.mockResolvedValue([])
    mockCount.mockResolvedValue(0)

    const response = await GET(buildRequest())
    const data = await response.json()

    expect(response.status).toBe(200)
    expect(data).toEqual({
      images: [],
      total: 0,
      page: 1,
      limit: 12,
      totalPages: 0,
      hasMore: false,
    })
  })

  it.each([
    ['page=0&limit=0', 1, 12, 0],
    ['page=-2&limit=-10', 1, 12, 0],
    ['page=abc&limit=xyz', 1, 12, 0],
    ['page=1.5&limit=12.5', 1, 12, 0],
    ['page=2&limit=100', 2, 24, 24],
    ['page=3&limit=8', 3, 8, 16],
  ])(
    'sanitizes pagination query "%s" to page=%i, limit=%i, offset=%i',
    async (query, expectedPage, expectedLimit, expectedOffset) => {
      mockGetServerSession.mockResolvedValue({
        user: { id: 'user-123' },
        expires: '2099-01-01',
      } as never)
      mockQueryRaw.mockResolvedValue([])
      mockCount.mockResolvedValue(40)

      const response = await GET(buildRequest(query))
      const data = await response.json()

      expect(response.status).toBe(200)
      expect(data.page).toBe(expectedPage)
      expect(data.limit).toBe(expectedLimit)
      const [, ...sqlParams] = mockQueryRaw.mock.calls[0]
      expect(sqlParams).toEqual(['user-123', expectedLimit, expectedOffset])
    }
  )

  it('sets hasMore=false on the last page and beyond totalPages', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-123' },
      expires: '2099-01-01',
    } as never)
    mockQueryRaw.mockResolvedValue([
      {
        id: 'img-25',
        prompt: 'Last one',
        externalImageUrl: null,
        location: 'Rome',
        locationLat: null,
        locationLng: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ])
    mockCount.mockResolvedValue(25)

    const lastPageRes = await GET(buildRequest('page=3&limit=12'))
    const lastPageData = await lastPageRes.json()
    expect(lastPageData.totalPages).toBe(3)
    expect(lastPageData.hasMore).toBe(false)

    mockQueryRaw.mockResolvedValueOnce([])
    mockCount.mockResolvedValueOnce(25)
    const overPageRes = await GET(buildRequest('page=5&limit=12'))
    const overPageData = await overPageRes.json()
    expect(overPageData.images).toEqual([])
    expect(overPageData.totalPages).toBe(3)
    expect(overPageData.hasMore).toBe(false)
  })

  it('returns 500 on database error and redacts any accidental data: Base64 from logs', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-123' },
      expires: '2099-01-01',
    } as never)

    const fakeSecretBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
    mockQueryRaw.mockRejectedValue(
      new Error(`DB failure near data:image/png;base64,${fakeSecretBase64}`)
    )
    mockCount.mockResolvedValue(0)

    const response = await GET(buildRequest())
    const data = await response.json()

    expect(response.status).toBe(500)
    expect(data.success).toBe(false)
    expect(data.error.code).toBe('INTERNAL_SERVER_ERROR')

    const loggedText = JSON.stringify(errorSpy.mock.calls)
    expect(loggedText).not.toContain(fakeSecretBase64)
    errorSpy.mockRestore()
  })
})
