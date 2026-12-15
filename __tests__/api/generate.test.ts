/**
 * @jest-environment node
 *
 * /api/generate route tests.
 *
 * The real POST handler and the real generateImage implementation are imported.
 * Only the external boundaries (NextAuth, Prisma, Google SDK) are mocked.
 * src/lib/gemini.ts imports ThinkingLevel and friends as types only, so the
 * SDK mock below needs no additional runtime members.
 */
import { createHash } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'
import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { GoogleGenAI } from '@google/genai'
import { prisma } from '@/lib/prisma'
import { FILE_LIMITS } from '@/lib/constants'
import { POST } from '@/app/api/generate/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  },
}))
jest.mock('@google/genai', () => {
  const generateContent = jest.fn()
  return {
    __mockGenerateContent: generateContent,
    GoogleGenAI: jest.fn(() => ({ models: { generateContent } })),
    Modality: { IMAGE: 'IMAGE', TEXT: 'TEXT' },
  }
})

const { __mockGenerateContent } = jest.requireMock('@google/genai') as {
  __mockGenerateContent: jest.Mock
}
const mockGoogleGenAI = GoogleGenAI as unknown as jest.Mock

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockUserFindUnique = prisma.user.findUnique as jest.Mock
const mockTransaction = prisma.$transaction as jest.Mock
const mockCreate = jest.fn()
const mockUpsert = jest.fn()

const DEFAULT_BASE64_PAYLOAD = 'Z2VuZXJhdGVkLWltYWdl'
const EXPECTED_TOP_LEVEL_KEYS = [
  'generatedImage',
  'id',
  'imageUrl',
  'prompt',
  'remainingUsage',
  'success',
]
const EXPECTED_GENERATED_IMAGE_KEYS = [
  'createdAt',
  'id',
  'location',
  'locationLat',
  'locationLng',
  'prompt',
  'userId',
]

function imageResponse(mimeType?: string, data = DEFAULT_BASE64_PAYLOAD) {
  return {
    candidates: [
      {
        content: {
          parts: [{ inlineData: { data, mimeType } }],
        },
      },
    ],
  }
}

function createDeterministicLargePng() {
  const u32 = (n: number) => {
    const buf = Buffer.alloc(4)
    buf.writeUInt32BE(n)
    return buf
  }
  const chunk = (name: string, data: Buffer) => {
    const bytes = Buffer.concat([Buffer.from(name), data])
    return Buffer.concat([u32(data.length), bytes, u32(crc32(bytes))])
  }
  const size = 768
  const stride = 1 + 3 * size
  const rows = Buffer.alloc(stride * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * stride + 1 + 3 * x
      rows[idx] = x & 255
      rows[idx + 1] = y & 255
      rows[idx + 2] = (x ^ y) & 255
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(rows, { level: 0 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
  const base64 = png.toString('base64')
  const sha256 = createHash('sha256').update(png).digest('hex')
  return { png, base64, sha256, mimeType: 'image/png' as const }
}

function countOccurrences(haystack: string, needle: string) {
  return haystack.split(needle).length - 1
}

async function assertSingleImageSuccessResponse(
  response: Response,
  expectedMimeType: string,
  expectedPayload = DEFAULT_BASE64_PAYLOAD
) {
  expect(response.status).toBe(200)
  const raw = await response.text()
  const body = JSON.parse(raw)
  const prefix = `data:${expectedMimeType};base64,`
  const expectedImageUrl = `${prefix}${expectedPayload}`

  expect(Object.keys(body).sort()).toEqual(EXPECTED_TOP_LEVEL_KEYS)
  expect(body.success).toBe(true)
  expect(body.id).toBe('generated-1')
  expect(body.imageUrl).toBe(expectedImageUrl)
  expect(body.generatedImage).toBeDefined()
  expect(Object.keys(body.generatedImage).sort()).toEqual(EXPECTED_GENERATED_IMAGE_KEYS)
  expect(body.generatedImage.id).toBe('generated-1')
  expect(body.id).toBe(body.generatedImage.id)
  expect('imageUrl' in body.generatedImage).toBe(false)
  expect(body.generatedImage.imageUrl).toBeUndefined()
  expect(countOccurrences(raw, prefix)).toBe(1)
  expect(countOccurrences(raw, expectedPayload)).toBe(1)

  return { raw, body }
}

function successCreateResult(mimeType = 'image/jpeg') {
  return {
    id: 'generated-1',
    userId: 'user-1',
    imageUrl: `data:${mimeType};base64,Z2VuZXJhdGVkLWltYWdl`,
    prompt: 'prompt',
    location: 'Null Island',
    locationLat: 0,
    locationLng: 0,
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
  }
}

function buildRequest(
  location: unknown = { lat: 0, lng: 0, address: 'Null Island' },
  aspectRatio?: FormDataEntryValue
) {
  const formData = new FormData()
  formData.append(
    'image',
    new File([new Uint8Array([1, 2, 3])], 'photo.jpg', { type: 'image/jpeg' })
  )
  formData.append(
    'location',
    typeof location === 'string' ? location : JSON.stringify(location)
  )
  if (aspectRatio !== undefined) {
    formData.append('aspectRatio', aspectRatio)
  }

  return new NextRequest('http://localhost/api/generate', {
    method: 'POST',
    body: formData,
  })
}

describe('POST /api/generate', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    __mockGenerateContent.mockReset()
    __mockGenerateContent.mockResolvedValue(imageResponse('image/jpeg'))

    process.env.GOOGLE_AI_API_KEY = 'test-api-key'
    delete process.env.GEMINI_IMAGE_MODEL
    delete process.env.GEMINI_IMAGE_THINKING_LEVEL
    delete process.env.GEMINI_IMAGE_SIZE

    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-1', email: 'user@example.com' },
      expires: '2099-01-01',
    } as never)

    mockUserFindUnique.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      dailyUsage: [],
    } as never)

    mockCreate.mockResolvedValue(successCreateResult())
    mockUpsert.mockResolvedValue({})

    mockTransaction.mockReset()
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({
          generatedImage: { create: mockCreate },
          dailyUsage: { upsert: mockUpsert },
        })
    )
  })

  it('returns 401 without touching the database or the model when unauthenticated', async () => {
    mockGetServerSession.mockResolvedValue(null)

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(401)
    expect(body.error.code).toBe('UNAUTHORIZED')
    expect(mockUserFindUnique).not.toHaveBeenCalled()
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns 400 without calling the model when the image is missing', async () => {
    const formData = new FormData()
    formData.append('location', JSON.stringify({ lat: 0, lng: 0, address: 'Null Island' }))
    const request = new NextRequest('http://localhost/api/generate', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(request)
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error.code).toBe('INVALID_IMAGE_FORMAT')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns 400 without calling the model when the image is empty', async () => {
    const formData = new FormData()
    formData.append('image', new File([], 'empty.jpg', { type: 'image/jpeg' }))
    formData.append('location', JSON.stringify({ lat: 0, lng: 0, address: 'Null Island' }))
    const request = new NextRequest('http://localhost/api/generate', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(request)
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error.code).toBe('INVALID_IMAGE_FORMAT')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 400 for an unsupported MIME type without calling the model or writing data', async () => {
    const formData = new FormData()
    formData.append(
      'image',
      new File([new Uint8Array([1, 2, 3])], 'photo.txt', { type: 'text/plain' })
    )
    formData.append('location', JSON.stringify({ lat: 0, lng: 0, address: 'Null Island' }))
    const request = new NextRequest('http://localhost/api/generate', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(request)
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error.code).toBe('INVALID_IMAGE_FORMAT')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 400 for an image larger than 4MiB without calling the model or writing data', async () => {
    const formData = new FormData()
    formData.append(
      'image',
      new File(
        [new Uint8Array(FILE_LIMITS.MAX_IMAGE_SIZE_BYTES + 1)],
        'photo.jpg',
        { type: 'image/jpeg' }
      )
    )
    formData.append('location', JSON.stringify({ lat: 0, lng: 0, address: 'Null Island' }))
    const request = new NextRequest('http://localhost/api/generate', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(request)
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error.code).toBe('IMAGE_TOO_LARGE')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('allows an image at the exact 4MiB boundary and returns a single image payload', async () => {
    const formData = new FormData()
    formData.append(
      'image',
      new File(
        [new Uint8Array(FILE_LIMITS.MAX_IMAGE_SIZE_BYTES)],
        'boundary.jpg',
        { type: 'image/jpeg' }
      )
    )
    formData.append('location', JSON.stringify({ lat: 0, lng: 0, address: 'Null Island' }))
    const request = new NextRequest('http://localhost/api/generate', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(request)
    const { body } = await assertSingleImageSuccessResponse(response, 'image/jpeg')

    expect(body.remainingUsage).toBe(99)
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockUpsert).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['missing', undefined],
    ['malformed', '{not-json'],
    ['missing coordinates', { address: 'Null Island' }],
  ])('returns 400 for %s location data', async (_label, location) => {
    const formData = new FormData()
    formData.append(
      'image',
      new File([new Uint8Array([1, 2, 3])], 'photo.jpg', { type: 'image/jpeg' })
    )
    if (location !== undefined) {
      formData.append('location', typeof location === 'string' ? location : JSON.stringify(location))
    }
    const request = new NextRequest('http://localhost/api/generate', {
      method: 'POST',
      body: formData,
    })

    const response = await POST(request)
    const body = await response.json()

    expect(response.status).toBe(400)
    expect(body.error.code).toBe('LOCATION_REQUIRED')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns 429 without calling the model when the daily limit is reached', async () => {
    mockUserFindUnique.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.com',
      dailyUsage: [{ date: new Date(), count: 100 }],
    } as never)

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(429)
    expect(body.error.code).toBe('DAILY_LIMIT_EXCEEDED')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns 404 without calling the model when the authenticated user no longer exists', async () => {
    mockUserFindUnique.mockResolvedValue(null)

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(404)
    expect(body.error.code).toBe('UNAUTHORIZED')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 500 for an unexpected internal error without touching the model', async () => {
    mockUserFindUnique.mockRejectedValue(new Error('unexpected failure'))

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(500)
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 502 with a safe reason code when the model quota is exceeded', async () => {
    __mockGenerateContent.mockRejectedValue(
      new Error('429 RESOURCE_EXHAUSTED: You exceeded your current quota')
    )

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(502)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    expect(body.error.reason).toBe('quota_exceeded')
    // 原始上游错误细节不透传给客户端
    expect(body.error.details).toBeUndefined()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 502 with the overloaded reason and never stores or charges usage on upstream 529', async () => {
    __mockGenerateContent.mockRejectedValue(
      new Error('529 UNAVAILABLE: The service is currently overloaded')
    )

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(502)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    expect(body.error.reason).toBe('overloaded')
    expect(body.error.details).toBeUndefined()
    expect(body.imageUrl).toBeUndefined()
    expect(body.remainingUsage).toBeUndefined()
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 503 with a configuration reason when the API key is missing', async () => {
    delete process.env.GOOGLE_AI_API_KEY

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('returns 200 with a top-level id, single JPEG base64 payload, and full DB persistence', async () => {
    const frozenRow = Object.freeze(successCreateResult('image/jpeg'))
    mockCreate.mockResolvedValueOnce(frozenRow)

    const response = await POST(buildRequest())
    const { body } = await assertSingleImageSuccessResponse(response, 'image/jpeg')

    expect(body.prompt).toBe(
      '生成一张逼真的旅行照片：把上传照片中的人物自然地放到 Null Island 的真实场景中。'
    )
    expect(body.remainingUsage).toBe(99)
    expect(body.generatedImage).toEqual({
      id: 'generated-1',
      userId: 'user-1',
      prompt: 'prompt',
      location: 'Null Island',
      locationLat: 0,
      locationLng: 0,
      createdAt: '2026-12-01T00:00:00.000Z',
    })
    expect(frozenRow.imageUrl).toBe(`data:image/jpeg;base64,${DEFAULT_BASE64_PAYLOAD}`)
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(mockTransaction).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockUpsert).toHaveBeenCalledTimes(1)
    expect(mockCreate.mock.invocationCallOrder[0]).toBeLessThan(
      mockUpsert.mock.invocationCallOrder[0]
    )
    expect(mockCreate.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        userId: 'user-1',
        imageUrl: `data:image/jpeg;base64,${DEFAULT_BASE64_PAYLOAD}`,
        location: 'Null Island',
        locationLat: 0,
        locationLng: 0,
      })
    )

    const expectedToday = new Date()
    expectedToday.setHours(0, 0, 0, 0)
    expect(mockUpsert).toHaveBeenCalledWith({
      where: {
        userId_date: {
          userId: 'user-1',
          date: expectedToday,
        },
      },
      update: {
        count: {
          increment: 1,
        },
      },
      create: {
        userId: 'user-1',
        date: expectedToday,
        count: 1,
      },
    })
  })

  it('returns remainingUsage 0 on the final allowed daily generation', async () => {
    mockUserFindUnique.mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@example.com',
      dailyUsage: [{ date: new Date(), count: 99 }],
    } as never)

    const response = await POST(buildRequest())
    const { body } = await assertSingleImageSuccessResponse(response, 'image/jpeg')

    expect(body.remainingUsage).toBe(0)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockUpsert).toHaveBeenCalledTimes(1)
  })

  it('returns only one large PNG base64 payload while persisting the full image to the database', async () => {
    const sample = createDeterministicLargePng()
    const prefix = `data:${sample.mimeType};base64,`
    const expectedImageUrl = `${prefix}${sample.base64}`
    const fixedCreatedAt = new Date('2026-12-01T00:00:00.000Z')
    const expectedPrompt =
      '生成一张逼真的旅行照片：把上传照片中的人物自然地放到 Null Island 的真实场景中。'

    __mockGenerateContent.mockResolvedValueOnce(imageResponse(sample.mimeType, sample.base64))

    const capturedRows: Array<Readonly<Record<string, unknown>>> = []
    mockCreate.mockImplementationOnce(async ({ data }: { data: Record<string, unknown> }) => {
      const row = Object.freeze({
        id: 'generated-1',
        ...data,
        createdAt: fixedCreatedAt,
      })
      capturedRows.push(row)
      return row
    })

    const response = await POST(buildRequest())
    const raw = await response.text()
    const body = JSON.parse(raw)

    expect(response.status).toBe(200)
    expect(capturedRows).toHaveLength(1)
    const createdRow = capturedRows[0]

    const legacyJson = JSON.stringify({
      success: true,
      id: 'generated-1',
      imageUrl: expectedImageUrl,
      prompt: expectedPrompt,
      remainingUsage: 99,
      generatedImage: createdRow,
    })

    const beforeBytes = Buffer.byteLength(legacyJson, 'utf8')
    const afterBytes = Buffer.byteLength(raw, 'utf8')
    const deltaBytes = beforeBytes - afterBytes
    const reductionPercent = Number(((deltaBytes / beforeBytes) * 100).toFixed(4))

    console.info('[#20-A0 large-image metrics]', {
      node: process.version,
      zlib: process.versions.zlib,
      mimeType: sample.mimeType,
      pngBytes: sample.png.length,
      base64Length: sample.base64.length,
      sha256: sample.sha256,
      beforeBytes,
      afterBytes,
      deltaBytes,
      reductionPercent,
    })

    expect(Object.keys(body).sort()).toEqual(EXPECTED_TOP_LEVEL_KEYS)
    expect(body.success).toBe(true)
    expect(body.id).toBe('generated-1')
    expect(body.prompt).toBe(expectedPrompt)
    expect(body.remainingUsage).toBe(99)
    expect(body.imageUrl).toBe(expectedImageUrl)

    const decodedSha256 = createHash('sha256')
      .update(Buffer.from(body.imageUrl.slice(prefix.length), 'base64'))
      .digest('hex')
    expect(decodedSha256).toBe(sample.sha256)

    expect(Object.keys(body.generatedImage).sort()).toEqual(EXPECTED_GENERATED_IMAGE_KEYS)
    expect(body.generatedImage).toEqual({
      id: 'generated-1',
      userId: 'user-1',
      prompt: expectedPrompt,
      location: 'Null Island',
      locationLat: 0,
      locationLng: 0,
      createdAt: fixedCreatedAt.toISOString(),
    })
    expect('imageUrl' in body.generatedImage).toBe(false)
    expect(body.generatedImage.imageUrl).toBeUndefined()

    expect(countOccurrences(raw, prefix)).toBe(1)
    expect(countOccurrences(raw, sample.base64)).toBe(1)
    expect(deltaBytes).toBe(
      Buffer.byteLength(`,"imageUrl":${JSON.stringify(expectedImageUrl)}`, 'utf8')
    )
    expect(reductionPercent).toBeGreaterThan(49.9)

    expect(createdRow?.imageUrl).toBe(expectedImageUrl)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockCreate.mock.calls[0][0].data.imageUrl).toBe(expectedImageUrl)
    expect(mockUpsert).toHaveBeenCalledTimes(1)
    expect(mockCreate.mock.invocationCallOrder[0]).toBeLessThan(
      mockUpsert.mock.invocationCallOrder[0]
    )
  })

  it('returns 502 without storing or charging usage when the model only returns a thought image', async () => {
    __mockGenerateContent.mockResolvedValueOnce({
      candidates: [
        {
          content: {
            parts: [
              {
                thought: true,
                inlineData: { data: DEFAULT_BASE64_PAYLOAD, mimeType: 'image/png' },
              },
            ],
          },
        },
      ],
    })

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(502)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    expect(body.error.reason).toBe('no_image')
    expect(body.imageUrl).toBeUndefined()
    expect(body.generatedImage).toBeUndefined()
    expect(body.remainingUsage).toBeUndefined()
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 502 without storing or charging usage when the model only returns an SVG image', async () => {
    __mockGenerateContent.mockResolvedValue(imageResponse('image/svg+xml'))

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(502)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    expect(body.error.reason).toBe('no_image')
    expect(body.imageUrl).toBeUndefined()
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('falls back to image/png when the model omits mimeType', async () => {
    __mockGenerateContent.mockResolvedValue(imageResponse(undefined))
    mockCreate.mockResolvedValueOnce(successCreateResult('image/png'))

    const response = await POST(buildRequest())
    await assertSingleImageSuccessResponse(response, 'image/png')
    expect(mockCreate.mock.calls[0][0].data.imageUrl).toBe(
      `data:image/png;base64,${DEFAULT_BASE64_PAYLOAD}`
    )
  })

  it('fails closed with 502 and never stores or charges usage when generation fails', async () => {
    __mockGenerateContent.mockRejectedValue(new Error('404 NOT_FOUND'))

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(502)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    // 禁止回退到随机占位图服务；域名拆开拼接，避免静态扫描把测试断言误判为业务代码使用。
    expect(JSON.stringify(body)).not.toContain(['pic', 'sum', 'photos'].join('.'))
    expect(body.imageUrl).toBeUndefined()
    expect(body.generatedImage).toBeUndefined()
    expect(body.remainingUsage).toBeUndefined()
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(mockTransaction).not.toHaveBeenCalled()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 503 without calling the model when the API key is missing', async () => {
    delete process.env.GOOGLE_AI_API_KEY

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.error.code).toBe('AI_SERVICE_ERROR')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('returns 503 instead of 200 when the database transaction fails', async () => {
    mockTransaction.mockRejectedValue(new Error('database unavailable'))

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('DATABASE_ERROR')
    expect(body.id).toBeUndefined()
    expect(body.imageUrl).toBeUndefined()
    expect(body.generatedImage).toBeUndefined()
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 503 and skips usage upsert when generatedImage.create fails inside the transaction', async () => {
    mockCreate.mockRejectedValueOnce(new Error('insert failed'))

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('DATABASE_ERROR')
    expect(body.id).toBeUndefined()
    expect(body.imageUrl).toBeUndefined()
    expect(body.generatedImage).toBeUndefined()
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('returns 503 without returning created record fields when dailyUsage.upsert fails inside the transaction', async () => {
    mockUpsert.mockRejectedValueOnce(new Error('upsert failed'))

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(503)
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('DATABASE_ERROR')
    expect(body.id).toBeUndefined()
    expect(body.imageUrl).toBeUndefined()
    expect(body.generatedImage).toBeUndefined()
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockUpsert).toHaveBeenCalledTimes(1)
  })

  it('accepts lat=0 / lng=0 and stores zero coordinates', async () => {
    const response = await POST(
      buildRequest({ lat: 0, lng: 0, address: 'Null Island', name: 'Null Island' })
    )
    const { body } = await assertSingleImageSuccessResponse(response, 'image/jpeg')

    expect(body.generatedImage.locationLat).toBe(0)
    expect(body.generatedImage.locationLng).toBe(0)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockCreate.mock.calls[0][0].data).toEqual(
      expect.objectContaining({ locationLat: 0, locationLng: 0 })
    )
  })

  describe('aspectRatio validation and passthrough', () => {
    it.each([
      ['omitted', undefined],
      ['empty string', ''],
      ['whitespace only', '   '],
      ['auto lowercase', 'auto'],
      ['AUTO uppercase', 'AUTO'],
      ['mixed-case auto with whitespace', '  AuTo \t'],
    ])(
      'treats %s aspectRatio as auto mode without attaching imageConfig.aspectRatio',
      async (_label, aspectRatio) => {
        const response = await POST(buildRequest(undefined, aspectRatio))
        const { body } = await assertSingleImageSuccessResponse(response, 'image/jpeg')

        expect(body.prompt).toEqual(expect.any(String))
        expect(body.remainingUsage).toBe(99)

        expect(mockGoogleGenAI).toHaveBeenCalledTimes(1)
        expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
        const sdkConfig = __mockGenerateContent.mock.calls[0][0].config as Record<string, unknown>
        expect('imageConfig' in sdkConfig).toBe(false)
        expect(mockTransaction).toHaveBeenCalledTimes(1)
        expect(mockCreate).toHaveBeenCalledTimes(1)
        expect(mockUpsert).toHaveBeenCalledTimes(1)
      }
    )

    it.each([
      ['3:4', '3:4'],
      [' 3:4 ', '3:4'],
      ['1:1', '1:1'],
      ['16:9', '16:9'],
      ['  16:9\n', '16:9'],
    ])(
      'passes validated aspectRatio %p as %p to Gemini imageConfig',
      async (rawRatio, expectedRatio) => {
        const response = await POST(buildRequest(undefined, rawRatio))
        const { body } = await assertSingleImageSuccessResponse(response, 'image/jpeg')

        expect(body.remainingUsage).toBe(99)
        expect(mockGoogleGenAI).toHaveBeenCalledTimes(1)
        expect(__mockGenerateContent).toHaveBeenCalledTimes(1)

        const sdkCall = __mockGenerateContent.mock.calls[0][0]
        expect(sdkCall.config.imageConfig).toEqual({ aspectRatio: expectedRatio })
        expect(mockTransaction).toHaveBeenCalledTimes(1)
        expect(mockCreate).toHaveBeenCalledTimes(1)
        expect(mockUpsert).toHaveBeenCalledTimes(1)
      }
    )

    it('merges GEMINI_IMAGE_SIZE=1K with explicit aspectRatio through the route', async () => {
      process.env.GEMINI_IMAGE_SIZE = '1K'

      const response = await POST(buildRequest(undefined, '16:9'))
      await assertSingleImageSuccessResponse(response, 'image/jpeg')
      expect(__mockGenerateContent.mock.calls[0][0].config.imageConfig).toEqual({
        imageSize: '1K',
        aspectRatio: '16:9',
      })
    })

    it.each([
      ['File entry', new File([new Uint8Array([1, 2])], 'ratio.bin', { type: 'text/plain' })],
      ['4:3', '4:3'],
      ['9:16', '9:16'],
      ['spaced 3 : 4', '3 : 4'],
      ['string null', 'null'],
      ['script injection', '<script>alert(1)</script>'],
      ['arbitrary string', 'wide'],
    ])(
      'rejects invalid aspectRatio (%s) with 400 before reading image bytes, constructing SDK, or writing DB',
      async (_label, invalidRatio) => {
        // 使用固定 FormData 请求替身监听 image.arrayBuffer，避免把 multipart 解析计入业务读取
        const imageFile = new File([new Uint8Array([1, 2, 3])], 'photo.jpg', {
          type: 'image/jpeg',
        })
        const arrayBufferSpy = jest.spyOn(imageFile, 'arrayBuffer')
        const formData = new FormData()
        formData.append('image', imageFile)
        formData.append('location', JSON.stringify({ lat: 0, lng: 0, address: 'Null Island' }))
        formData.append('aspectRatio', invalidRatio)

        const requestDouble = {
          formData: async () => formData,
        } as unknown as NextRequest

        const response = await POST(requestDouble)
        const body = await response.json()

        expect(response.status).toBe(400)
        expect(body).toEqual({
          success: false,
          error: {
            code: 'INVALID_ASPECT_RATIO',
            message: '不支持的画幅比例，请选择 3:4、1:1 或 16:9',
          },
        })
        expect(arrayBufferSpy).not.toHaveBeenCalled()
        expect(mockGoogleGenAI).not.toHaveBeenCalled()
        expect(__mockGenerateContent).not.toHaveBeenCalled()
        expect(mockTransaction).not.toHaveBeenCalled()
        expect(mockCreate).not.toHaveBeenCalled()
        expect(mockUpsert).not.toHaveBeenCalled()
      }
    )

    it('preserves 401/404/429 priority ahead of aspectRatio validation', async () => {
      mockGetServerSession.mockResolvedValueOnce(null)
      const unauthRes = await POST(buildRequest(undefined, '9:16'))
      expect(unauthRes.status).toBe(401)

      mockUserFindUnique.mockResolvedValueOnce(null)
      const notFoundRes = await POST(buildRequest(undefined, '9:16'))
      expect(notFoundRes.status).toBe(404)

      mockUserFindUnique.mockResolvedValueOnce({
        id: 'user-1',
        email: 'user@example.com',
        dailyUsage: [{ date: new Date(), count: 100 }],
      } as never)
      const limitRes = await POST(buildRequest(undefined, '9:16'))
      expect(limitRes.status).toBe(429)
    })
  })
})
