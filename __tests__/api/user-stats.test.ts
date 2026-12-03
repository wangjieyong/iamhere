/**
 * @jest-environment node
 */
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { GET } from '@/app/api/user/stats/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    generatedImage: { count: jest.fn() },
    dailyUsage: { findFirst: jest.fn() },
  },
}))

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockUserFindUnique = prisma.user.findUnique as jest.Mock
const mockCount = prisma.generatedImage.count as jest.Mock
const mockFindFirst = prisma.dailyUsage.findFirst as jest.Mock

describe('GET /api/user/stats', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-123', email: 'user@example.com' },
      expires: '2099-01-01',
    } as never)
    mockUserFindUnique.mockResolvedValue({ id: 'user-123' })
    mockCount.mockResolvedValue(27)
    mockFindFirst.mockResolvedValue({ count: 3 })
  })

  it('uses aggregate queries instead of loading generatedImages or dailyUsage history', async () => {
    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ totalImages: 27, dailyUsage: 3, dailyLimit: 100 })

    expect(mockUserFindUnique).toHaveBeenCalledTimes(1)
    expect(mockUserFindUnique).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      select: { id: true },
    })
    const userQuery = JSON.stringify(mockUserFindUnique.mock.calls[0])
    expect(userQuery).not.toContain('include')
    expect(userQuery).not.toContain('generatedImages')

    expect(mockCount).toHaveBeenCalledTimes(1)
    expect(mockCount).toHaveBeenCalledWith({ where: { userId: 'user-123' } })

    expect(mockFindFirst).toHaveBeenCalledTimes(1)
    const query = mockFindFirst.mock.calls[0][0]
    expect(query.where.userId).toBe('user-123')
    expect(query.select).toEqual({ count: true })
    const { gte, lt } = query.where.date
    expect(gte).toBeInstanceOf(Date)
    expect(lt).toBeInstanceOf(Date)
    expect(gte.getHours()).toBe(0)
    expect(gte.getMinutes()).toBe(0)
    expect(lt.getHours()).toBe(0)
    expect(lt.getTime()).toBeGreaterThan(gte.getTime())
  })

  it('returns 401 without touching the database when unauthenticated', async () => {
    mockGetServerSession.mockResolvedValue(null)

    const response = await GET()

    expect(response.status).toBe(401)
    expect(mockUserFindUnique).not.toHaveBeenCalled()
    expect(mockCount).not.toHaveBeenCalled()
    expect(mockFindFirst).not.toHaveBeenCalled()
  })

  it('returns 404 and skips aggregates when the user no longer exists', async () => {
    mockUserFindUnique.mockResolvedValue(null)

    const response = await GET()

    expect(response.status).toBe(404)
    expect(mockCount).not.toHaveBeenCalled()
    expect(mockFindFirst).not.toHaveBeenCalled()
  })

  it('defaults daily usage to zero when no current-day row exists', async () => {
    mockFindFirst.mockResolvedValue(null)

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.dailyUsage).toBe(0)
    expect(body.totalImages).toBe(27)
  })

  it('returns 500 on an aggregate query failure', async () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    mockCount.mockRejectedValue(new Error('database unavailable'))

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR')
    errorSpy.mockRestore()
  })
})
