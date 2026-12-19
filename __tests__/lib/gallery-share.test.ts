/** @jest-environment node */
import { activeImageUser, isSameOrigin } from '@/lib/gallery'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({ prisma: { user: { findUnique: jest.fn() } } }))

const session = getServerSession as jest.Mock
const user = prisma.user.findUnique as jest.Mock

beforeEach(() => jest.resetAllMocks())

test('requires a current account and never infers identity from an email', async () => {
  session.mockResolvedValue({ user: { email: 'owner@example.test' } })
  expect(await activeImageUser()).toBeNull()
  expect(user).not.toHaveBeenCalled()
  session.mockResolvedValue({ user: { id: 'deleted-user', email: 'owner@example.test' } })
  user.mockResolvedValue(null)
  expect(await activeImageUser()).toBeNull()
  expect(user).toHaveBeenCalledWith({ where: { id: 'deleted-user' }, select: { id: true } })
})

test('rejects cross-site and same-site cross-origin mutations', () => {
  for (const [origin, site] of [['https://elsewhere.test', 'cross-site'], ['https://other.example.test', 'same-site']]) {
    expect(isSameOrigin(new Request('https://example.test/api/generate', {
      headers: { origin, 'sec-fetch-site': site },
    }))).toBe(false)
  }
  expect(isSameOrigin(new Request('https://example.test/api/generate', {
    headers: { origin: 'https://example.test', 'sec-fetch-site': 'same-origin' },
  }))).toBe(true)
})
