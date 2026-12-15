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

function imageResponse(mimeType?: string) {
  return {
    candidates: [
      {
        content: {
          parts: [{ inlineData: { data: 'Z2VuZXJhdGVkLWltYWdl', mimeType } }],
        },
      },
    ],
  }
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

  it('returns 200 with a top-level id and the real JPEG mime type on success', async () => {
    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
    expect(body.id).toBe('generated-1')
    expect(body.generatedImage.id).toBe('generated-1')
    expect(body.id).toBe(body.generatedImage.id)
    expect(body.imageUrl).toMatch(/^data:image\/jpeg;base64,/)
    expect(body.remainingUsage).toBe(99)
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(mockCreate).toHaveBeenCalledTimes(1)
    expect(mockUpsert).toHaveBeenCalledTimes(1)
    expect(mockTransaction).toHaveBeenCalledTimes(1)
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

    const response = await POST(buildRequest())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.imageUrl).toMatch(/^data:image\/png;base64,/)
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
    expect(mockCreate).not.toHaveBeenCalled()
    expect(mockUpsert).not.toHaveBeenCalled()
  })

  it('accepts lat=0 / lng=0 and stores zero coordinates', async () => {
    const response = await POST(
      buildRequest({ lat: 0, lng: 0, address: 'Null Island', name: 'Null Island' })
    )
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.success).toBe(true)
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
        const body = await response.json()

        expect(response.status).toBe(200)
        expect(body).toEqual(
          expect.objectContaining({
            success: true,
            id: 'generated-1',
            imageUrl: expect.stringMatching(/^data:image\/jpeg;base64,/),
            prompt: expect.any(String),
            remainingUsage: 99,
            generatedImage: expect.objectContaining({ id: 'generated-1' }),
          })
        )
        expect(Object.keys(body).sort()).toEqual([
          'generatedImage',
          'id',
          'imageUrl',
          'prompt',
          'remainingUsage',
          'success',
        ])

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
        const body = await response.json()

        expect(response.status).toBe(200)
        expect(body.success).toBe(true)
        expect(body.id).toBe('generated-1')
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
      const body = await response.json()

      expect(response.status).toBe(200)
      expect(body.success).toBe(true)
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
