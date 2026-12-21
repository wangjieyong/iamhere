/** @jest-environment node */

import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { privateImageStore } from '@/lib/private-image-storage'
import { privateThumbnail } from '@/lib/private-thumbnail'
import { GET, HEAD, runtime } from '@/app/api/gallery/[id]/image/route'
import sharp from 'sharp'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({ prisma: {
  user: { findUnique: jest.fn() }, generatedImage: { findFirst: jest.fn() }, $queryRaw: jest.fn(),
} }))
jest.mock('@/lib/private-image-storage', () => ({
  ...jest.requireActual('@/lib/private-image-storage'), privateImageStore: jest.fn(),
}))
jest.mock('@/lib/private-thumbnail', () => ({ privateThumbnail: jest.fn() }))

const lookup = prisma.generatedImage.findFirst as jest.Mock
const legacyLookup = prisma.$queryRaw as jest.Mock
const session = getServerSession as jest.Mock
const account = prisma.user.findUnique as jest.Mock
const store = privateImageStore as jest.Mock
const thumb = privateThumbnail as jest.Mock
const objectGet = jest.fn()
const props = { params: Promise.resolve({ id: 'photo-1' }) }
const request = (query = '') => new Request(`http://localhost/api/gallery/photo-1/image${query}`, {
  headers: { 'If-None-Match': '*' },
})
const shape = { id: 'photo-1', originalKey: null, thumbnailKey: null, mimeType: null }
let sample: Buffer

beforeAll(async () => {
  sample = await sharp({ create: { width: 640, height: 480, channels: 3, background: '#123456' } }).png().toBuffer()
})

beforeEach(() => {
  jest.resetAllMocks()
  session.mockResolvedValue({ user: { id: 'owner' } })
  account.mockResolvedValue({ id: 'owner' })
  store.mockReturnValue({ get: objectGet })
  lookup.mockResolvedValue(shape)
  legacyLookup.mockResolvedValue([])
})

test('same auth and no-store on HEAD and conditional requests', async () => {
  expect(runtime).toBe('nodejs')
  session.mockResolvedValueOnce(null)
  expect((await HEAD(request(), props)).status).toBe(401)
  expect(lookup).not.toHaveBeenCalled()
  lookup.mockResolvedValueOnce(null)
  const response = await GET(request('?v=2&download=1'), props)
  expect(response.status).toBe(404)
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(store).not.toHaveBeenCalled()
})

test('legacy original streams exactly and previews stay proportional', async () => {
  const legacy = { imageUrl: `data:image/png;base64,${sample.toString('base64')}` }
  legacyLookup.mockResolvedValue([legacy])
  const original = await GET(request('?v=2&download=1'), props)
  expect(original.status).toBe(200)
  expect(original.headers.get('content-disposition')).toContain('attachment')
  expect(original.headers.get('etag')).toBeNull()
  expect(Buffer.from(await original.arrayBuffer())).toEqual(sample)
  const preview = await GET(request('?w=480'), props)
  expect(await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).toMatchObject({
    format: 'webp', width: 480, height: 360,
  })
})

test('a failed legacy preview returns 503 PREVIEW_UNAVAILABLE and never substitutes original bytes', async () => {
  const brokenOriginal = Buffer.from('not-a-valid-image-payload')
  legacyLookup.mockResolvedValueOnce([
    { imageUrl: `data:image/png;base64,${brokenOriginal.toString('base64')}` },
  ])
  const preview = await GET(request('?w=480'), props)
  expect(preview.status).toBe(503)
  expect(await preview.json()).toEqual({
    success: false,
    error: { code: 'PREVIEW_UNAVAILABLE' },
  })
})

test('rejects an unmanaged historical URL without redirecting or including its locator', async () => {
  legacyLookup.mockResolvedValueOnce([{ imageUrl: 'https://unmanaged.example.test/photo.jpg' }])
  const response = await GET(request(), props)
  expect(response.status).toBe(503)
  expect(response.headers.get('location')).toBeNull()
  expect(await response.text()).not.toContain('unmanaged')
})

test.each(['', '?w=480', '?w=800', '?download=1', '?w=480&download=1'])(
  'rejects a placeholder without fetching bytes for GET and HEAD %s', async (query) => {
    legacyLookup.mockResolvedValue([{ imageUrl: null }])
    const response = await GET(request(query), props)
    const head = await HEAD(request(query), props)
    const status = query.includes('w=480&') ? 400 : 404
    expect(response.status).toBe(status)
    expect(head.status).toBe(status)
    expect(await head.text()).toBe('')
    expect(response.headers.get('location')).toBeNull()
    expect(store).not.toHaveBeenCalled()
    expect(thumb).not.toHaveBeenCalled()
  },
)

test('checks ownership after an original finishes reading', async () => {
  lookup.mockResolvedValueOnce({ ...shape, originalKey: 'original', mimeType: 'image/png' }).mockResolvedValueOnce(null)
  objectGet.mockResolvedValue({ bytes: sample, mime: 'image/png' })
  const response = await GET(request(), props)
  expect(response.status).toBe(404)
  expect(response.headers.get('content-type')).not.toBe('image/png')
})

test('a failed new preview returns an independent 503 and never substitutes the original', async () => {
  lookup.mockResolvedValue({ ...shape, originalKey: 'original', mimeType: 'image/png' })
  thumb.mockRejectedValue(new Error('private locator'))
  const result = await GET(request('?w=480'), props)
  expect(result.status).toBe(503)
  expect((await result.json()).error.code).toBe('PREVIEW_UNAVAILABLE')
  expect((await GET(request('?w=800'), props)).status).toBe(400)
  expect(objectGet).not.toHaveBeenCalled()
})

test('streams a 1K PNG above 4.5 MB without changing the original download bytes', async () => {
  const bytes = await sharp({
    create: { width: 1280, height: 1024, channels: 4, background: { r: 13, g: 44, b: 125, alpha: 0.8 } },
  }).png({ compressionLevel: 0 }).toBuffer()
  expect(bytes.length).toBeGreaterThan(4_500_000)
  lookup.mockResolvedValue({ ...shape, originalKey: 'original', mimeType: 'image/png' })
  objectGet.mockResolvedValue({ bytes, mime: 'image/png' })
  const download = await GET(request('?download=1'), props)
  expect(download.status).toBe(200)
  expect(download.headers.get('content-length')).toBe(String(bytes.length))
  expect(Buffer.from(await download.arrayBuffer()).equals(bytes)).toBe(true)

  const head = await HEAD(new Request(request(), { method: 'HEAD' }), props)
  expect(head.body).toBeNull()
  expect(head.headers.get('content-length')).toBe(String(bytes.length))
})
