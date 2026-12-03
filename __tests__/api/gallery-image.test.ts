/**
 * @jest-environment node
 */
import sharp from 'sharp'
import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { GET, runtime } from '@/app/api/gallery/[id]/image/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    generatedImage: {
      findFirst: jest.fn(),
    },
  },
}))

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockFindFirst = prisma.generatedImage.findFirst as jest.Mock

let largePngBuffer: Buffer
let largePngDataUrl: string
let smallPngBuffer: Buffer
let smallPngDataUrl: string

beforeAll(async () => {
  largePngBuffer = await sharp({
    create: {
      width: 1000,
      height: 750,
      channels: 3,
      background: { r: 30, g: 120, b: 220 },
    },
  })
    .png()
    .toBuffer()
  largePngDataUrl = `data:image/png;base64,${largePngBuffer.toString('base64')}`

  smallPngBuffer = await sharp({
    create: {
      width: 240,
      height: 180,
      channels: 3,
      background: { r: 200, g: 80, b: 60 },
    },
  })
    .png()
    .toBuffer()
  smallPngDataUrl = `data:image/png;base64,${smallPngBuffer.toString('base64')}`
})

function buildImageRequest(
  id: string,
  options: { query?: string; headers?: Record<string, string> } = {}
) {
  const qs = options.query ? `?${options.query}` : ''
  const req = new NextRequest(`http://localhost/api/gallery/${encodeURIComponent(id)}/image${qs}`, {
    headers: options.headers,
  })
  const context = { params: Promise.resolve({ id }) }
  return { req, context }
}

describe('GET /api/gallery/[id]/image', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com' },
      expires: '2099-01-01',
    } as never)
  })

  it('declares nodejs runtime explicitly', () => {
    expect(runtime).toBe('nodejs')
  })

  it('returns 401 when unauthenticated without querying Prisma', async () => {
    mockGetServerSession.mockResolvedValue(null)
    const { req, context } = buildImageRequest('img-1')

    const response = await GET(req, context)
    expect(response.status).toBe(401)
    expect(mockFindFirst).not.toHaveBeenCalled()
  })

  it('returns 404 when id is blank', async () => {
    const { req, context } = buildImageRequest('   ')
    const response = await GET(req, context)

    expect(response.status).toBe(404)
    expect(mockFindFirst).not.toHaveBeenCalled()
  })

  it('returns 404 when image does not exist or belongs to another user even if If-None-Match is sent', async () => {
    mockFindFirst.mockResolvedValueOnce(null)
    const { req, context } = buildImageRequest('other-users-img', {
      headers: { 'if-none-match': '"img-other-users-img-orig"' },
    })

    const response = await GET(req, context)
    expect(response.status).toBe(404)
    expect(mockFindFirst).toHaveBeenCalledTimes(1)
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { id: 'other-users-img', userId: 'user-1' },
      select: { id: true },
    })
  })

  it('streams decoded original binary image with private immutable cache headers when ?w is omitted', async () => {
    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-1' })
      .mockResolvedValueOnce({ imageUrl: largePngDataUrl })

    const { req, context } = buildImageRequest('img-1')
    const response = await GET(req, context)
    const bodyBuffer = Buffer.from(await response.arrayBuffer())

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('content-length')).toBe(String(largePngBuffer.byteLength))
    expect(response.headers.get('cache-control')).toBe(
      'private, max-age=31536000, immutable'
    )
    expect(response.headers.get('etag')).toBe('"img-img-1-orig"')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(bodyBuffer.equals(largePngBuffer)).toBe(true)
  })

  it('generates WebP thumbnail for whitelisted ?w=480 and respects withoutEnlargement', async () => {
    // Case A: 1000px image -> resized down to 480px WebP
    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-large' })
      .mockResolvedValueOnce({ imageUrl: largePngDataUrl })

    const { req: reqLarge, context: ctxLarge } = buildImageRequest('img-large', {
      query: 'w=480',
    })
    const resLarge = await GET(reqLarge, ctxLarge)
    const webpLarge = Buffer.from(await resLarge.arrayBuffer())
    const metaLarge = await sharp(webpLarge).metadata()

    expect(resLarge.status).toBe(200)
    expect(resLarge.headers.get('content-type')).toBe('image/webp')
    expect(resLarge.headers.get('etag')).toBe('"img-img-large-w480"')
    expect(resLarge.headers.get('cache-control')).toBe(
      'private, max-age=31536000, immutable'
    )
    expect(resLarge.headers.get('x-content-type-options')).toBe('nosniff')
    expect(metaLarge.format).toBe('webp')
    expect(metaLarge.width).toBe(480)

    // Case B: 240px image with ?w=800 -> withoutEnlargement keeps width at 240px
    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-small' })
      .mockResolvedValueOnce({ imageUrl: smallPngDataUrl })

    const { req: reqSmall, context: ctxSmall } = buildImageRequest('img-small', {
      query: 'w=800',
    })
    const resSmall = await GET(reqSmall, ctxSmall)
    const webpSmall = Buffer.from(await resSmall.arrayBuffer())
    const metaSmall = await sharp(webpSmall).metadata()

    expect(resSmall.status).toBe(200)
    expect(resSmall.headers.get('etag')).toBe('"img-img-small-w800"')
    expect(metaSmall.format).toBe('webp')
    expect(metaSmall.width).toBe(240)
  })

  it.each(['9999', 'abc', '480px', '0', '-1', '480.5'])(
    'ignores non-whitelisted ?w=%s and falls back to original image',
    async (invalidW) => {
      mockFindFirst
        .mockResolvedValueOnce({ id: 'img-1' })
        .mockResolvedValueOnce({ imageUrl: largePngDataUrl })

      const { req, context } = buildImageRequest('img-1', { query: `w=${invalidW}` })
      const response = await GET(req, context)
      const outBuffer = Buffer.from(await response.arrayBuffer())

      expect(response.status).toBe(200)
      expect(response.headers.get('content-type')).toBe('image/png')
      expect(response.headers.get('etag')).toBe('"img-img-1-orig"')
      expect(outBuffer.equals(largePngBuffer)).toBe(true)
    }
  )

  it('gracefully falls back to original binary stream when sharp fails to decode/resize, without leaking Base64 in logs', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})
    const nonImageBytes = Buffer.from('corrupted-binary-payload-not-a-valid-png-stream')
    const base64Payload = nonImageBytes.toString('base64')
    const brokenPngDataUrl = `data:image/png;base64,${base64Payload}`

    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-corrupt' })
      .mockResolvedValueOnce({ imageUrl: brokenPngDataUrl })

    const { req, context } = buildImageRequest('img-corrupt', { query: 'w=480' })
    const response = await GET(req, context)
    const outBuffer = Buffer.from(await response.arrayBuffer())

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toBe('private, max-age=300')
    expect(response.headers.get('cache-control')).not.toContain('immutable')
    expect(response.headers.get('etag')).toBeNull()
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(outBuffer.equals(nonImageBytes)).toBe(true)

    const warnLogs = JSON.stringify(warnSpy.mock.calls)
    expect(warnLogs).not.toContain(base64Payload)
    warnSpy.mockRestore()
  })

  it.each([
    ['"img-img-1-w480"'],
    ['"other-tag", W/"img-img-1-w480"'],
    ['*'],
  ])(
    'returns 304 Not Modified on If-None-Match (%s) without querying full imageUrl',
    async (ifNoneMatch) => {
      mockFindFirst.mockResolvedValueOnce({ id: 'img-1' })

      const { req, context } = buildImageRequest('img-1', {
        query: 'w=480',
        headers: { 'if-none-match': ifNoneMatch },
      })
      const response = await GET(req, context)
      const body = await response.arrayBuffer()

      expect(response.status).toBe(304)
      expect(body.byteLength).toBe(0)
      expect(response.headers.get('etag')).toBe('"img-img-1-w480"')
      expect(response.headers.get('cache-control')).toBe(
        'private, max-age=31536000, immutable'
      )
      expect(response.headers.get('x-content-type-options')).toBe('nosniff')
      // Only the lightweight { id: true } ownership query was executed
      expect(mockFindFirst).toHaveBeenCalledTimes(1)
      expect(mockFindFirst).toHaveBeenCalledWith({
        where: { id: 'img-1', userId: 'user-1' },
        select: { id: true },
      })
    }
  )

  it('redirects (302) for valid https:// URLs and site-relative paths', async () => {
    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-ext' })
      .mockResolvedValueOnce({ imageUrl: 'https://cdn.example.com/travel/1.webp' })

    const { req: reqExt, context: ctxExt } = buildImageRequest('img-ext')
    const resExt = await GET(reqExt, ctxExt)
    expect(resExt.status).toBe(302)
    expect(resExt.headers.get('location')).toBe('https://cdn.example.com/travel/1.webp')
    expect(resExt.headers.get('cache-control')).toBe('private, no-store')

    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-rel' })
      .mockResolvedValueOnce({ imageUrl: '/uploads/local-1.jpg' })

    const { req: reqRel, context: ctxRel } = buildImageRequest('img-rel')
    const resRel = await GET(reqRel, ctxRel)
    expect(resRel.status).toBe(302)
    expect(resRel.headers.get('location')).toBe('http://localhost/uploads/local-1.jpg')
  })

  it.each([
    'http://insecure.example.com/photo.jpg',
    '//evil.example.com/photo.jpg',
    'javascript:alert(1)',
  ])('rejects unsafe external URL "%s" with 400', async (unsafeUrl) => {
    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-unsafe' })
      .mockResolvedValueOnce({ imageUrl: unsafeUrl })

    const { req, context } = buildImageRequest('img-unsafe')
    const response = await GET(req, context)
    expect(response.status).toBe(400)
  })

  it.each([
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:text/html;base64,PGh0bWw+PC9odG1sPg==',
    'data:image/png;base64,not-valid-base64!!!',
  ])('rejects disallowed or malformed Data URL "%s" with 422', async (badDataUrl) => {
    mockFindFirst
      .mockResolvedValueOnce({ id: 'img-bad-data' })
      .mockResolvedValueOnce({ imageUrl: badDataUrl })

    const { req, context } = buildImageRequest('img-bad-data')
    const response = await GET(req, context)
    expect(response.status).toBe(422)
  })
})
