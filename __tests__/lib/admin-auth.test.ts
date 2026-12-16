/**
 * @jest-environment node
 */
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { isValidAdminEmail, parseAdminEmails, verifyAdminAccess } from '@/lib/admin-auth'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
  },
}))

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockUserFindUnique = prisma.user.findUnique as jest.Mock

describe('admin-auth configuration parsing (fail-closed)', () => {
  it('parses single and multiple valid emails with whitespace trimming, empty segments, case normalization, and deduplication', () => {
    const parsed = parseAdminEmails(
      ' , Admin@SnapThere.app , , ops+stats@sub.snapthere.app , admin@snapthere.app , '
    )
    expect(parsed.valid).toBe(true)
    expect(Array.from(parsed.emails).sort()).toEqual([
      'admin@snapthere.app',
      'ops+stats@sub.snapthere.app',
    ])
  })

  it.each([
    undefined,
    '',
    '   ',
    ',,,',
    ' , , ',
    '*',
    '*@snapthere.app',
    'admin@*.app',
    'true',
    '12345',
    'Admin <admin@snapthere.app>',
    'invalid-email',
    'admin@localhost',
    'admin@snapthere..app',
    '.admin@snapthere.app',
    'admin.@snapthere.app',
    'admin..ops@snapthere.app',
    'admin@snapthere.app, *',
    'admin@snapthere.app, invalid',
    'admin@snapthere.app, Admin <ops@snapthere.app>',
    'admin@snapthere.app, ops@example.test:443',
    'admin@snapthere.app, ops@example.test/path',
    'admin@snapthere.app, ops@bad_domain.test',
    'admin@snapthere.app, ops@example.test?q=1',
    'admin@snapthere.app, ops@example.test#frag',
    'admin@snapthere.app, ops@-example.test',
    'admin@snapthere.app, ops@example-.test',
    'admin@snapthere.app, ops@example.test.',
    'admin@snapthere.app, ops@127.0.0.1',
    'admin@snapthere.app, ops/path@example.test',
    'admin@snapthere.app, ops:443@example.test',
    'admin@snapthere.app, ops?q=1@example.test',
    `admin@snapthere.app, ops@${'a'.repeat(64)}.test`,
    `admin@snapthere.app, ${'a'.repeat(65)}@example.test`,
  ])('rejects missing, empty, or malformed ADMIN_EMAILS=%p', (raw) => {
    const parsed = parseAdminEmails(raw)
    expect(parsed.valid).toBe(false)
    expect(parsed.emails.size).toBe(0)
  })

  it('validates individual emails strictly', () => {
    expect(isValidAdminEmail('admin@snapthere.app')).toBe(true)
    expect(isValidAdminEmail('admin@snapthere.app ')).toBe(true)
    expect(isValidAdminEmail('ops+stats_1@sub-1.snapthere.app')).toBe(true)
    expect(isValidAdminEmail('ops@example.xn--fiqs8s')).toBe(true)
    expect(isValidAdminEmail('*@snapthere.app')).toBe(false)
    expect(isValidAdminEmail('a@@b.com')).toBe(false)
    expect(isValidAdminEmail('ops@example.test:443')).toBe(false)
    expect(isValidAdminEmail('ops@example.test/path')).toBe(false)
    expect(isValidAdminEmail('ops@bad_domain.test')).toBe(false)
    expect(isValidAdminEmail('ops/path@example.test')).toBe(false)
    expect(isValidAdminEmail('ops:443@example.test')).toBe(false)
    expect(isValidAdminEmail('ops@127.0.0.1')).toBe(false)
  })
})

describe('verifyAdminAccess server-side authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('short-circuits with unauthenticated when session or user.id is missing without querying DB', async () => {
    mockGetServerSession.mockResolvedValue(null)
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'unauthenticated',
    })
    expect(mockUserFindUnique).not.toHaveBeenCalled()

    mockGetServerSession.mockResolvedValue({ user: { id: '   ', email: 'admin@snapthere.app' } } as never)
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'unauthenticated',
    })
    expect(mockUserFindUnique).not.toHaveBeenCalled()
  })

  it('rejects any user (including first registered user) when ADMIN_EMAILS is missing or invalid', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'first-user-id', email: 'first@snapthere.app', role: 'admin', isAdmin: true },
    } as never)

    expect(await verifyAdminAccess({})).toEqual({ status: 'forbidden' })
    expect(await verifyAdminAccess({ ADMIN_EMAILS: '   ' })).toEqual({ status: 'forbidden' })
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'first@snapthere.app, *' })).toEqual({
      status: 'forbidden',
    })
    expect(
      await verifyAdminAccess({ ADMIN_EMAILS: 'first@snapthere.app, ops@example.test:443' })
    ).toEqual({ status: 'forbidden' })
    expect(
      await verifyAdminAccess({ ADMIN_EMAILS: 'first@snapthere.app, ops@example.test/path' })
    ).toEqual({ status: 'forbidden' })
    expect(
      await verifyAdminAccess({ ADMIN_EMAILS: 'first@snapthere.app, ops@bad_domain.test' })
    ).toEqual({ status: 'forbidden' })
    expect(
      await verifyAdminAccess({ ADMIN_EMAILS: 'first@snapthere.app, ops/path@example.test' })
    ).toEqual({ status: 'forbidden' })
    expect(mockUserFindUnique).not.toHaveBeenCalled()
  })

  it('authorizes strictly by current database email and ignores session email or client fields', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'admin-1', email: 'spoofed@example.com' },
    } as never)
    mockUserFindUnique.mockResolvedValue({
      id: 'admin-1',
      email: '  ADMIN@SnapThere.app ',
    })

    const result = await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })

    expect(result).toEqual({ status: 'authorized' })
    expect(mockUserFindUnique).toHaveBeenCalledTimes(1)
    expect(mockUserFindUnique).toHaveBeenCalledWith({
      where: { id: 'admin-1' },
      select: { id: true, email: true },
    })
    const queryStr = JSON.stringify(mockUserFindUnique.mock.calls[0])
    expect(queryStr).not.toContain('include')
  })

  it('rejects when session claims admin email but DB email was changed, is null, or account was deleted', async () => {
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-1', email: 'admin@snapthere.app' },
    } as never)

    // Email changed in DB
    mockUserFindUnique.mockResolvedValueOnce({ id: 'user-1', email: 'member@snapthere.app' })
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'forbidden',
    })

    // Twitter/OAuth user with null email
    mockUserFindUnique.mockResolvedValueOnce({ id: 'user-1', email: null })
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'forbidden',
    })

    // Deleted account with stale JWT
    mockUserFindUnique.mockResolvedValueOnce(null)
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'forbidden',
    })
  })

  it('returns unavailable when session resolution or DB lookup throws', async () => {
    mockGetServerSession.mockRejectedValueOnce(new Error('secret session failure'))
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'unavailable',
    })

    mockGetServerSession.mockResolvedValueOnce({ user: { id: 'admin-1' } } as never)
    mockUserFindUnique.mockRejectedValueOnce(new Error('postgres://secret connection failed'))
    expect(await verifyAdminAccess({ ADMIN_EMAILS: 'admin@snapthere.app' })).toEqual({
      status: 'unavailable',
    })
  })
})
