/** @jest-environment node */

import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { GET, HEAD } from '@/app/api/gallery/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({ prisma: {
  user: { findUnique: jest.fn() },
  generatedImage: { findMany: jest.fn(), count: jest.fn() },
} }))

const user = prisma.user.findUnique as jest.Mock
const images = prisma.generatedImage.findMany as jest.Mock
const count = prisma.generatedImage.count as jest.Mock
const session = getServerSession as jest.Mock
const call = (query = '') => GET(new NextRequest(`http://localhost/api/gallery${query}`))

beforeEach(() => {
  jest.resetAllMocks()
  session.mockResolvedValue({ user: { id: 'owner' } })
  user.mockResolvedValue({ id: 'owner' })
  images.mockResolvedValue([])
  count.mockResolvedValue(0)
})

test('requires a live account before fetching a gallery or accepting HEAD', async () => {
  session.mockResolvedValueOnce(null)
  expect((await call()).status).toBe(401)
  expect(user).not.toHaveBeenCalled()
  user.mockResolvedValue(null)
  expect((await call()).status).toBe(401)
  expect((await HEAD()).status).toBe(401)
  expect(images).not.toHaveBeenCalled()
})

test('projects lightweight owner-scoped rows, stable pagination and only private image paths', async () => {
  images.mockResolvedValue([{ id: 'photo-1', prompt: 'synthetic', location: 'Test City', createdAt: '2026-01-01' }])
  count.mockResolvedValue(30)
  const response = await call('?page=2&limit=10')
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(await response.json()).toEqual({
    images: [{
      id: 'photo-1', prompt: 'synthetic', location: 'Test City', createdAt: '2026-01-01',
      imageUrl: '/api/gallery/photo-1/image?v=2', thumbnailUrl: '/api/gallery/photo-1/image?v=2&w=480',
    }],
    page: 2, limit: 10, total: 30, totalPages: 3, hasMore: true,
  })
  expect(images).toHaveBeenCalledWith({
    where: { userId: 'owner' }, skip: 10, take: 10, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, prompt: true, location: true, locationLat: true, locationLng: true, createdAt: true },
  })
  expect(count).toHaveBeenCalledWith({ where: { userId: 'owner' } })
  expect(await (await call('?page=4&limit=10')).json()).toMatchObject({ hasMore: false })
  expect(await (await call()).json()).toMatchObject({ page: 1, limit: 12 })
})

test('fails without content or raw errors when lookup fails or the account vanishes', async () => {
  user.mockResolvedValueOnce({ id: 'owner' }).mockResolvedValueOnce(null)
  expect((await call()).status).toBe(401)
  images.mockRejectedValueOnce(new Error('internal data:image/png;base64,c2VjcmV0'))
  const response = await call()
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain('c2VjcmV0')
})
