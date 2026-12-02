/**
 * Gemini image generation unit tests.
 *
 * Only the external SDK is mocked; the real generateImage implementation is
 * imported so the single-call / modality / mime contracts are exercised.
 */
jest.mock('@google/genai', () => {
  const generateContent = jest.fn()
  return {
    __mockGenerateContent: generateContent,
    GoogleGenAI: jest.fn(() => ({ models: { generateContent } })),
    Modality: { IMAGE: 'IMAGE', TEXT: 'TEXT' },
  }
})

import { generateImage, getImageModelName, classifyGenerationError } from '@/lib/gemini'
import { GoogleGenAI } from '@google/genai'

const { __mockGenerateContent } = jest.requireMock('@google/genai') as {
  __mockGenerateContent: jest.Mock
}
const mockGoogleGenAI = GoogleGenAI as unknown as jest.Mock

const ORIGINAL_API_KEY = process.env.GOOGLE_AI_API_KEY
const ORIGINAL_MODEL = process.env.GEMINI_IMAGE_MODEL

function imageResponse(mimeType?: string) {
  return {
    candidates: [
      {
        content: {
          parts: [
            { text: 'Here is your image' },
            { inlineData: { data: 'aW1hZ2UtYnl0ZXM=', mimeType } },
          ],
        },
      },
    ],
  }
}

const baseRequest = {
  prompt: 'Create a travel photo',
  location: 'Null Island',
  inputImage: 'aW5wdXQ=',
  inputImageMimeType: 'image/jpeg',
}

describe('generateImage', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    __mockGenerateContent.mockReset()
    __mockGenerateContent.mockResolvedValue(imageResponse('image/jpeg'))
    process.env.GOOGLE_AI_API_KEY = 'test-api-key'
    delete process.env.GEMINI_IMAGE_MODEL
  })

  afterAll(() => {
    if (ORIGINAL_API_KEY === undefined) {
      delete process.env.GOOGLE_AI_API_KEY
    } else {
      process.env.GOOGLE_AI_API_KEY = ORIGINAL_API_KEY
    }

    if (ORIGINAL_MODEL === undefined) {
      delete process.env.GEMINI_IMAGE_MODEL
    } else {
      process.env.GEMINI_IMAGE_MODEL = ORIGINAL_MODEL
    }
  })

  it('uses the default GA model when GEMINI_IMAGE_MODEL is not set', async () => {
    expect(getImageModelName()).toBe('gemini-nano-banana-2.1')

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(true)
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(__mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-nano-banana-2.1' })
    )
  })

  it('builds a photorealistic prompt with fidelity as the top priority', async () => {
    const result = await generateImage(baseRequest)
    const prompt = result.metadata?.prompt ?? ''

    expect(prompt).toContain('Photorealistic travel photograph')
    expect(prompt).toContain('Null Island')
    expect(prompt).toContain('Subject fidelity (highest priority)')
    expect(prompt).toContain('35mm lens')
    // 避免插画向形容词推高饱和度、稀释关键指令权重
    expect(prompt).not.toMatch(/vibrant colors|high quality|beautiful/i)
  })

  it('uses GEMINI_IMAGE_MODEL when configured', async () => {
    process.env.GEMINI_IMAGE_MODEL = 'custom-model'

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(true)
    expect(__mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'custom-model' })
    )
    expect(result.metadata?.model).toBe('custom-model')
  })

  it('fails fast with a configuration error for an invalid model name', async () => {
    process.env.GEMINI_IMAGE_MODEL = 'bad model name'

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('configuration')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('explicitly requests IMAGE and TEXT output modalities', async () => {
    await generateImage(baseRequest)

    const params = __mockGenerateContent.mock.calls[0][0]
    expect(params.config.responseModalities).toEqual(
      expect.arrayContaining(['IMAGE', 'TEXT'])
    )
  })

  it('disables SDK retries so exactly one model call is made', async () => {
    await generateImage(baseRequest)

    expect(mockGoogleGenAI).toHaveBeenCalledTimes(1)
    const options = mockGoogleGenAI.mock.calls[0][0]
    expect(options.httpOptions.retryOptions.attempts).toBe(1)
    expect(typeof options.httpOptions.timeout).toBe('number')
    expect(options.apiKey).toBe('test-api-key')
  })

  it('passes through the mimeType returned by the model', async () => {
    __mockGenerateContent.mockResolvedValue(imageResponse('image/jpeg'))

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(true)
    expect(result.mimeType).toBe('image/jpeg')
  })

  it.each([undefined, '', 'text/plain'])(
    'falls back to image/png for mimeType %p',
    async (mimeType) => {
      __mockGenerateContent.mockResolvedValue(imageResponse(mimeType))

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(result.mimeType).toBe('image/png')
    }
  )

  it('fails without throwing when the response contains no image data', async () => {
    __mockGenerateContent.mockResolvedValue({
      candidates: [{ content: { parts: [{ text: 'No image for you' }] } }],
    })

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('upstream')
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
  })

  it('fails without retrying when the upstream call rejects', async () => {
    __mockGenerateContent.mockRejectedValue(new Error('404 NOT_FOUND'))

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('upstream')
    expect(result.errorReason).toBe('model_not_found')
    expect(result.error).toContain('404 NOT_FOUND')
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
  })

  it('classifies quota rejections so the frontend can show an actionable message', async () => {
    __mockGenerateContent.mockRejectedValue(
      new Error('429 RESOURCE_EXHAUSTED: You exceeded your current quota')
    )

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('upstream')
    expect(result.errorReason).toBe('quota_exceeded')
  })

  it('classifies timeouts and network failures distinctly', async () => {
    __mockGenerateContent.mockRejectedValue(
      new Error('Request timed out: deadline exceeded after 25000ms')
    )

    const timeoutResult = await generateImage(baseRequest)
    expect(timeoutResult.errorReason).toBe('timeout')

    __mockGenerateContent.mockRejectedValue(new Error('fetch failed: ECONNREFUSED'))
    const networkResult = await generateImage(baseRequest)
    expect(networkResult.errorReason).toBe('network')
  })

  it('reports safety blocks when the model returns no image with a SAFETY finish reason', async () => {
    __mockGenerateContent.mockResolvedValue({
      candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }],
    })

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('upstream')
    expect(result.errorReason).toBe('safety_blocked')
  })

  it('returns a configuration error and makes no call when the API key is missing', async () => {
    delete process.env.GOOGLE_AI_API_KEY

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('configuration')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })

  it('rejects an input image without a mime type before calling the model', async () => {
    const result = await generateImage({
      ...baseRequest,
      inputImageMimeType: undefined,
    })

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('upstream')
    expect(__mockGenerateContent).not.toHaveBeenCalled()
  })
})

describe('classifyGenerationError', () => {
  it.each([
    ['quota_exceeded', '429 RESOURCE_EXHAUSTED: quota exceeded'],
    ['quota_exceeded', 'Rate limit hit for gemini-2.5'],
    ['timeout', 'deadline exceeded after 25000ms'],
    ['network', 'fetch failed'],
    ['network', 'connect ECONNREFUSED 127.0.0.1:443'],
    ['permission_denied', '403 PERMISSION_DENIED: API key not valid'],
    ['model_not_found', '404 NOT_FOUND: model does not exist'],
    ['safety_blocked', 'Candidate blocked due to SAFETY'],
    ['unknown', 'something completely unexpected'],
  ])('classifies %p for message %p', (expected, message) => {
    expect(classifyGenerationError(message)).toBe(expected)
  })

  it('prefers quota over generic wording when both match', () => {
    expect(classifyGenerationError('quota exceeded, please retry')).toBe('quota_exceeded')
  })
})
