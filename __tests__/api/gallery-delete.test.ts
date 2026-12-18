/** @jest-environment node */

import { DELETE, GET } from '@/app/api/gallery/[id]/route'
import { DELETE as deleteAccount } from '@/app/api/user/delete/route'
import { activeImageUser } from '@/lib/gallery'
import { imageCleanupStatus, lockImageOwner, revokeImageFiles } from '@/lib/image-file-tasks'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/gallery', () => ({
  ...jest.requireActual('@/lib/gallery'), activeImageUser: jest.fn(),
}))
jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('@/lib/image-file-tasks', () => ({
  imageCleanupStatus: jest.fn(), lockImageOwner: jest.fn(), revokeImageFiles: jest.fn(),
}))
jest.mock('@/lib/prisma', () => ({ prisma: {
  $transaction: jest.fn(), $queryRaw: jest.fn(), generatedImage: { findFirst: jest.fn() },
} }))

const user = activeImageUser as jest.Mock
const lookup = prisma.generatedImage.findFirst as jest.Mock
const details = prisma.$queryRaw as jest.Mock
const lock = lockImageOwner as jest.Mock
const cleanup = imageCleanupStatus as jest.Mock
const revoke = revokeImageFiles as jest.Mock
const tx = prisma.$transaction as jest.Mock
const deleteImage = jest.fn()
const deleteUser = jest.fn()
const request = new Request('http://localhost/api/gallery/image', { method: 'DELETE' })
const props = { params: Promise.resolve({ id: 'image' }) }

beforeEach(() => {
  jest.resetAllMocks()
  user.mockResolvedValue('owner')
  lookup.mockResolvedValue({ id: 'image' })
  details.mockResolvedValue([])
  lock.mockResolvedValue(true)
  revoke.mockResolvedValue(['cleanup-1'])
  cleanup.mockResolvedValue('complete')
  tx.mockImplementation(callback => callback({
    generatedImage: { delete: deleteImage, findFirst: lookup }, user: { delete: deleteUser },
  }))
})

test('deletes only the owner image and distinguishes pending cleanup after commit', async () => {
  cleanup.mockResolvedValue('pending')
  const response = await DELETE(request, props)
  expect(response.status).toBe(202)
  expect((await response.json()).cleanupStatus).toBe('pending')
  expect(deleteImage).toHaveBeenCalledWith({ where: { id: 'image', userId: 'owner' } })
  expect(revoke.mock.invocationCallOrder[0]).toBeLessThan(deleteImage.mock.invocationCallOrder[0])
  expect(deleteImage.mock.invocationCallOrder[0]).toBeLessThan(cleanup.mock.invocationCallOrder[0])
})

test('refuses missing and non-owner images and cross-origin mutations', async () => {
  lookup.mockResolvedValue(null)
  expect((await DELETE(request, props)).status).toBe(404)
  expect((await GET(request, props)).status).toBe(404)
  expect((await DELETE(new Request(request, { headers: { origin: 'http://other.example.test' } }), props)).status).toBe(403)
  expect(revoke).not.toHaveBeenCalled()
  expect(cleanup).not.toHaveBeenCalled()
})

test('owner-only detail exposes the placeholder status and date without private source fields', async () => {
  details.mockResolvedValueOnce([{
    id: 'image', location: 'fixture place', createdAt: '2025-01-01', historicalPlaceholder: true,
  }])
  const response = await GET(request, props)
  expect(await response.json()).toEqual({ id: 'image', createdAt: '2025-01-01', status: 'historical-placeholder' })
  expect(response.headers.get('cache-control')).toContain('no-store')
  const [sql, , id, owner] = details.mock.calls[0]
  expect(sql.join('?')).toContain('WHERE id = ? AND "userId" = ?')
  expect([id, owner]).toEqual(['image', 'owner'])
  user.mockResolvedValueOnce(null)
  expect((await GET(request, props)).status).toBe(401)
  expect(details).toHaveBeenCalledTimes(1)
})

test('aborts deletion before revocation when tasks cannot be persisted', async () => {
  revoke.mockRejectedValue(new Error('storage location example.test/internal-file'))
  const response = await DELETE(request, props)
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain('internal-file')
  expect(deleteImage).not.toHaveBeenCalled()
  expect(cleanup).not.toHaveBeenCalled()
})

test('account deletion uses the owner lock and revokes all files before cascading', async () => {
  const response = await deleteAccount(request)
  expect(response.status).toBe(200)
  expect(revoke).toHaveBeenCalledWith(expect.anything(), 'owner')
  expect(deleteUser).toHaveBeenCalledWith({ where: { id: 'owner' } })
  expect(lock.mock.invocationCallOrder[0]).toBeLessThan(revoke.mock.invocationCallOrder[0])
  expect(revoke.mock.invocationCallOrder[0]).toBeLessThan(deleteUser.mock.invocationCallOrder[0])
})
