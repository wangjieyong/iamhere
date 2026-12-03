/**
 * @jest-environment node
 */
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { GET } from '@/app/api/user/provider/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    account: { findFirst: jest.fn() },
    user: { findUnique: jest.fn() },
  },
}))

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockFindAccount = prisma.account.findFirst as jest.Mock
const mockFindUser = prisma.user.findUnique as jest.Mock

describe('GET /api/user/provider', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-123', email: 'user@example.com' },
      expires: '2099-01-01',
    } as never)
    mockFindAccount.mockResolvedValue(null)
    mockFindUser.mockResolvedValue({ id: 'user-123', email: 'user@example.com' })
  })

  it('keeps the existing OAuth account branch', async () => {
    mockFindAccount.mockResolvedValue({ provider: 'twitter' })

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ provider: 'twitter' })
    expect(mockFindUser).not.toHaveBeenCalled()
  })

  it('returns email for a magic-link user without an Account record', async () => {
    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ provider: 'email' })
    expect(mockFindAccount).toHaveBeenCalledWith({
      where: { userId: 'user-123' },
      select: { provider: true },
    })
    expect(mockFindUser).toHaveBeenCalledWith({
      where: { id: 'user-123' },
      select: { id: true, email: true },
    })
  })

  it.each([
    ['missing user', null],
    ['missing email', { id: 'user-123', email: null }],
  ])('returns 404 for %s without an Account record', async (_label, user) => {
    mockFindUser.mockResolvedValue(user)

    const response = await GET()
    const body = await response.json()

    expect(response.status).toBe(404)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('UNAUTHORIZED')
  })

  it('returns 401 without database access when unauthenticated', async () => {
    mockGetServerSession.mockResolvedValue(null)

    const response = await GET()

    expect(response.status).toBe(401)
    expect(mockFindAccount).not.toHaveBeenCalled()
    expect(mockFindUser).not.toHaveBeenCalled()
  })
})
