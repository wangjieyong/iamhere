/**
 * Gemini image generation unit tests.
 *
 * Only the external SDK is mocked; the real generateImage implementation is
 * imported so the single-call / modality / mime contracts are exercised.
 * src/lib/gemini.ts only pulls type-only symbols (ThinkingLevel etc.) from the
 * SDK, so the runtime mock below needs no extra members.
 */
jest.mock('@google/genai', () => {
  const generateContent = jest.fn()
  return {
    __mockGenerateContent: generateContent,
    GoogleGenAI: jest.fn(() => ({ models: { generateContent } })),
    Modality: { IMAGE: 'IMAGE', TEXT: 'TEXT' },
  }
})

import {
  ALLOWED_ASPECT_RATIOS,
  generateImage,
  getModelInfo,
  getImageModelName,
  classifyGenerationError,
  type ImageAspectRatio,
} from '@/lib/gemini'
import { GoogleGenAI } from '@google/genai'

const { __mockGenerateContent } = jest.requireMock('@google/genai') as {
  __mockGenerateContent: jest.Mock
}
const mockGoogleGenAI = GoogleGenAI as unknown as jest.Mock

const ORIGINAL_API_KEY = process.env.GOOGLE_AI_API_KEY
const ORIGINAL_MODEL = process.env.GEMINI_IMAGE_MODEL
const ORIGINAL_THINKING_LEVEL = process.env.GEMINI_IMAGE_THINKING_LEVEL
const ORIGINAL_IMAGE_SIZE = process.env.GEMINI_IMAGE_SIZE

const FINAL_IMAGE_DATA = 'aW1hZ2UtYnl0ZXM='

type ImagePart = { thought?: boolean; inlineData: { data: string; mimeType?: string } }

function imageResponse(...parts: Array<ImagePart | { text: string }>) {
  return {
    candidates: [
      {
        content: {
          parts:
            parts.length > 0
              ? parts
              : [
                  { text: 'Here is your image' },
                  { inlineData: { data: FINAL_IMAGE_DATA, mimeType: 'image/jpeg' } },
                ],
        },
      },
    ],
  }
}

function lastRequestConfig() {
  return __mockGenerateContent.mock.calls[__mockGenerateContent.mock.calls.length - 1][0]
    .config as Record<string, unknown>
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
    __mockGenerateContent.mockResolvedValue(imageResponse())
    process.env.GOOGLE_AI_API_KEY = 'test-api-key'
    delete process.env.GEMINI_IMAGE_MODEL
    delete process.env.GEMINI_IMAGE_THINKING_LEVEL
    delete process.env.GEMINI_IMAGE_SIZE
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

    if (ORIGINAL_THINKING_LEVEL === undefined) {
      delete process.env.GEMINI_IMAGE_THINKING_LEVEL
    } else {
      process.env.GEMINI_IMAGE_THINKING_LEVEL = ORIGINAL_THINKING_LEVEL
    }

    if (ORIGINAL_IMAGE_SIZE === undefined) {
      delete process.env.GEMINI_IMAGE_SIZE
    } else {
      process.env.GEMINI_IMAGE_SIZE = ORIGINAL_IMAGE_SIZE
    }
  })

  it('uses the default GA model when GEMINI_IMAGE_MODEL is not set', async () => {
    expect(getImageModelName()).toBe('gemini-nano-banana-3')

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(true)
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(__mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-nano-banana-3' })
    )
    expect(result.metadata?.model).toBe('gemini-nano-banana-3')
  })

  it('pins apiVersion v1beta and the 25s timeout on the GoogleGenAI client', async () => {
    await generateImage(baseRequest)

    const options = mockGoogleGenAI.mock.calls[0][0]
    expect(options.apiVersion).toBe('v1beta')
    expect(options.httpOptions.timeout).toBe(25_000)
    expect(options.httpOptions.retryOptions).toEqual({ attempts: 1 })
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

  describe('GEMINI_IMAGE_THINKING_LEVEL', () => {
    it('defaults Nano Banana 3 to MEDIUM thinking without requesting thoughts', async () => {
      await generateImage(baseRequest)

      expect(lastRequestConfig().thinkingConfig).toEqual({
        thinkingLevel: 'MEDIUM',
        includeThoughts: false,
      })
    })

    it.each([
      ['minimal', 'MINIMAL'],
      ['High', 'HIGH'],
    ])('normalizes the explicit value %p to %p', async (configured, expected) => {
      process.env.GEMINI_IMAGE_THINKING_LEVEL = configured

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(lastRequestConfig().thinkingConfig).toEqual({
        thinkingLevel: expected,
        includeThoughts: false,
      })
    })

    it('treats a blank value as unset', async () => {
      process.env.GEMINI_IMAGE_THINKING_LEVEL = '   '

      await generateImage(baseRequest)

      expect(lastRequestConfig().thinkingConfig).toEqual({
        thinkingLevel: 'MEDIUM',
        includeThoughts: false,
      })
    })

    it.each(['LOW', 'low', 'EXTREME', 'MEDIUM HIGH'])(
      'fails fast with a configuration error for %p without calling the model',
      async (configured) => {
        process.env.GEMINI_IMAGE_THINKING_LEVEL = configured

        const result = await generateImage(baseRequest)

        expect(result.success).toBe(false)
        expect(result.errorKind).toBe('configuration')
        expect(result.error).toContain('GEMINI_IMAGE_THINKING_LEVEL')
        expect(mockGoogleGenAI).not.toHaveBeenCalled()
        expect(__mockGenerateContent).not.toHaveBeenCalled()
      }
    )

    it('does not attach thinkingConfig when rolling back to Nano Banana 2.1', async () => {
      process.env.GEMINI_IMAGE_MODEL = 'gemini-nano-banana-2.1'

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(__mockGenerateContent).toHaveBeenCalledWith(
        expect.objectContaining({ model: 'gemini-nano-banana-2.1' })
      )
      expect(lastRequestConfig()).not.toHaveProperty('thinkingConfig')
      expect(lastRequestConfig().responseModalities).toEqual(
        expect.arrayContaining(['IMAGE', 'TEXT'])
      )
    })
  })

  describe('GEMINI_IMAGE_SIZE', () => {
    it.each(['1K', '1k'])('passes %p through as imageConfig.imageSize', async (configured) => {
      process.env.GEMINI_IMAGE_SIZE = configured

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(lastRequestConfig().imageConfig).toEqual({ imageSize: '1K' })
    })

    it('does not attach imageConfig when unset', async () => {
      await generateImage(baseRequest)

      expect(lastRequestConfig()).not.toHaveProperty('imageConfig')
    })

    it.each(['2K', '4K', '8K', '1024x1024', 'ultra'])(
      'fails fast with a configuration error for %p without calling the model',
      async (configured) => {
        process.env.GEMINI_IMAGE_SIZE = configured

        const result = await generateImage(baseRequest)

        expect(result.success).toBe(false)
        expect(result.errorKind).toBe('configuration')
        expect(result.error).toContain('GEMINI_IMAGE_SIZE')
        expect(mockGoogleGenAI).not.toHaveBeenCalled()
        expect(__mockGenerateContent).not.toHaveBeenCalled()
      }
    )
  })

  describe('aspectRatio and imageConfig merging', () => {
    it('re-exports the shared aspect ratio whitelist', () => {
      expect(ALLOWED_ASPECT_RATIOS).toEqual(['3:4', '1:1', '16:9'])
    })

    it('omits imageConfig completely when neither GEMINI_IMAGE_SIZE nor aspectRatio is set', async () => {
      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      const config = lastRequestConfig()
      expect('imageConfig' in config).toBe(false)
      expect(config.imageConfig).toBeUndefined()
    })

    it.each<ImageAspectRatio>(['3:4', '1:1', '16:9'])(
      'passes only aspectRatio=%p in imageConfig when GEMINI_IMAGE_SIZE is unset',
      async (aspectRatio) => {
        const result = await generateImage({ ...baseRequest, aspectRatio })

        expect(result.success).toBe(true)
        expect(lastRequestConfig().imageConfig).toEqual({ aspectRatio })
        expect(lastRequestConfig().thinkingConfig).toEqual({
          thinkingLevel: 'MEDIUM',
          includeThoughts: false,
        })
      }
    )

    it('passes only imageSize when GEMINI_IMAGE_SIZE=1K and aspectRatio is unset', async () => {
      process.env.GEMINI_IMAGE_SIZE = '1K'

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(lastRequestConfig().imageConfig).toEqual({ imageSize: '1K' })
      expect('aspectRatio' in (lastRequestConfig().imageConfig as Record<string, unknown>)).toBe(false)
    })

    it.each<ImageAspectRatio>(['3:4', '1:1', '16:9'])(
      'merges GEMINI_IMAGE_SIZE=1K and aspectRatio=%p without overwriting either field',
      async (aspectRatio) => {
        process.env.GEMINI_IMAGE_SIZE = '1K'

        const result = await generateImage({ ...baseRequest, aspectRatio })

        expect(result.success).toBe(true)
        expect(lastRequestConfig().imageConfig).toEqual({
          imageSize: '1K',
          aspectRatio,
        })
        expect(lastRequestConfig().thinkingConfig).toEqual({
          thinkingLevel: 'MEDIUM',
          includeThoughts: false,
        })
        expect(mockGoogleGenAI).toHaveBeenCalledTimes(1)
        const options = mockGoogleGenAI.mock.calls[0][0]
        expect(options.httpOptions.timeout).toBe(25_000)
        expect(options.httpOptions.retryOptions).toEqual({ attempts: 1 })
      }
    )

    it('passes aspectRatio through on rollback model without model-name filtering', async () => {
      process.env.GEMINI_IMAGE_MODEL = 'gemini-nano-banana-2.1'

      const result = await generateImage({ ...baseRequest, aspectRatio: '16:9' })

      expect(result.success).toBe(true)
      expect(lastRequestConfig().imageConfig).toEqual({ aspectRatio: '16:9' })
      expect(lastRequestConfig()).not.toHaveProperty('thinkingConfig')
    })

    it.each(['auto', '', '   ', '4:3', '9:16', ' 3:4 ', '3 : 4', null, 123])(
      'rejects invalid internal aspectRatio=%p with configuration error before constructing GoogleGenAI',
      async (invalidRatio) => {
        const errorSpy = jest.spyOn(console, 'error').mockImplementation()
        try {
          const result = await generateImage({
            ...baseRequest,
            aspectRatio: invalidRatio as unknown as ImageAspectRatio,
          })

          expect(result.success).toBe(false)
          expect(result.errorKind).toBe('configuration')
          expect(result.error).toBe('Invalid aspectRatio; expected one of 3:4, 1:1, 16:9')
          expect(mockGoogleGenAI).not.toHaveBeenCalled()
          expect(__mockGenerateContent).not.toHaveBeenCalled()

          const serializedLogs = JSON.stringify(errorSpy.mock.calls)
          expect(serializedLogs).not.toContain('test-api-key')
          expect(serializedLogs).not.toContain(baseRequest.inputImage)
        } finally {
          errorSpy.mockRestore()
        }
      }
    )

    it('records validated aspectRatio (or null for auto) in success, no-image, and failure logs without secrets', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation()
      const errorSpy = jest.spyOn(console, 'error').mockImplementation()
      try {
        // 1. Success with explicit aspectRatio
        await generateImage({ ...baseRequest, aspectRatio: '3:4' })
        expect(logSpy).toHaveBeenCalledWith(
          '[Gemini] Image generated',
          expect.objectContaining({ aspectRatio: '3:4' })
        )

        // 2. Success with auto (omitted)
        logSpy.mockClear()
        await generateImage(baseRequest)
        expect(logSpy).toHaveBeenCalledWith(
          '[Gemini] Image generated',
          expect.objectContaining({ aspectRatio: null })
        )

        // 3. No image response
        __mockGenerateContent.mockResolvedValueOnce({
          candidates: [{ content: { parts: [{ text: 'No image' }] } }],
        })
        await generateImage({ ...baseRequest, aspectRatio: '16:9' })
        expect(errorSpy).toHaveBeenCalledWith(
          '[Gemini] No image data in response',
          expect.objectContaining({ aspectRatio: '16:9' })
        )

        // 4. Upstream exception (also verify timeout does not retry)
        errorSpy.mockClear()
        __mockGenerateContent.mockRejectedValueOnce(
          new Error('Request timed out after 25000ms')
        )
        const timeoutRes = await generateImage({ ...baseRequest, aspectRatio: '1:1' })
        expect(timeoutRes.success).toBe(false)
        expect(timeoutRes.errorReason).toBe('timeout')
        expect(errorSpy).toHaveBeenCalledWith(
          '[Gemini] Image generation failed',
          expect.objectContaining({ aspectRatio: '1:1', errorReason: 'timeout' })
        )

        const allLogs = JSON.stringify([...logSpy.mock.calls, ...errorSpy.mock.calls])
        expect(allLogs).not.toContain('test-api-key')
        expect(allLogs).not.toContain(baseRequest.inputImage)
        expect(allLogs).not.toContain(FINAL_IMAGE_DATA)
      } finally {
        logSpy.mockRestore()
        errorSpy.mockRestore()
      }
    })
  })

  describe('response part filtering', () => {
    it('skips thought images and returns the final image', async () => {
      __mockGenerateContent.mockResolvedValue(
        imageResponse(
          { thought: true, inlineData: { data: 'dGhvdWdodC1pbWFnZQ==', mimeType: 'image/png' } },
          { inlineData: { data: FINAL_IMAGE_DATA, mimeType: 'image/png' } }
        )
      )

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(result.imageData).toBe(FINAL_IMAGE_DATA)
      expect(result.mimeType).toBe('image/png')
    })

    it('does not let a skipped part override an already selected final image', async () => {
      __mockGenerateContent.mockResolvedValue(
        imageResponse(
          { inlineData: { data: FINAL_IMAGE_DATA, mimeType: 'image/png' } },
          { thought: true, inlineData: { data: 'dGhvdWdodC1pbWFnZQ==', mimeType: 'image/png' } },
          { inlineData: { data: 'c3ZnLWltYWdl', mimeType: 'image/svg+xml' } }
        )
      )

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(result.imageData).toBe(FINAL_IMAGE_DATA)
      expect(result.mimeType).toBe('image/png')
    })

    it('returns no_image when the response only contains thought images', async () => {
      __mockGenerateContent.mockResolvedValue(
        imageResponse({
          thought: true,
          inlineData: { data: 'dGhvdWdodC1pbWFnZQ==', mimeType: 'image/png' },
        })
      )

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(false)
      expect(result.errorKind).toBe('upstream')
      expect(result.errorReason).toBe('no_image')
      expect(result.imageData).toBeUndefined()
    })

    it.each(['image/svg+xml', 'text/plain', 'application/octet-stream'])(
      'rejects the non-whitelisted mime type %p instead of storing it as PNG',
      async (mimeType) => {
        __mockGenerateContent.mockResolvedValue(
          imageResponse({ inlineData: { data: 'c3ZnLWltYWdl', mimeType } })
        )

        const result = await generateImage(baseRequest)

        expect(result.success).toBe(false)
        expect(result.errorKind).toBe('upstream')
        expect(result.errorReason).toBe('no_image')
        expect(result.imageData).toBeUndefined()
      }
    )

    it('normalizes image/jpg to image/jpeg', async () => {
      __mockGenerateContent.mockResolvedValue(
        imageResponse({ inlineData: { data: FINAL_IMAGE_DATA, mimeType: 'image/jpg' } })
      )

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(result.mimeType).toBe('image/jpeg')
    })

    it.each(['image/png', 'image/webp', 'image/gif', 'image/avif'])(
      'accepts the whitelisted raster mime type %p',
      async (mimeType) => {
        __mockGenerateContent.mockResolvedValue(
          imageResponse({ inlineData: { data: FINAL_IMAGE_DATA, mimeType } })
        )

        const result = await generateImage(baseRequest)

        expect(result.success).toBe(true)
        expect(result.mimeType).toBe(mimeType)
      }
    )
  })

  it('passes through the mimeType returned by the model', async () => {
    __mockGenerateContent.mockResolvedValue(imageResponse())

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(true)
    expect(result.mimeType).toBe('image/jpeg')
  })

  it.each([undefined, '', '   '])(
    'leaves mimeType %p for the storage boundary to identify',
    async (mimeType) => {
      __mockGenerateContent.mockResolvedValue(
        imageResponse({ inlineData: { data: FINAL_IMAGE_DATA, mimeType } })
      )

      const result = await generateImage(baseRequest)

      expect(result.success).toBe(true)
      expect(result.mimeType).toBeUndefined()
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

  it('classifies upstream overload signals without retrying', async () => {
    __mockGenerateContent.mockRejectedValue(
      new Error('529 UNAVAILABLE: The service is currently overloaded')
    )

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(false)
    expect(result.errorKind).toBe('upstream')
    expect(result.errorReason).toBe('overloaded')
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
    ['overloaded', '529 UNAVAILABLE: The service is currently overloaded'],
    ['overloaded', 'HTTP 503 Service Unavailable'],
    ['overloaded', 'The service is currently overloaded'],
    ['overloaded', 'Service Unavailable'],
    ['overloaded', 'Gemini API is temporarily unavailable'],
    ['unknown', 'Gemini API returned HTTP 500'],
    ['unknown', 'something completely unexpected'],
  ])('classifies %p for message %p', (expected, message) => {
    expect(classifyGenerationError(message)).toBe(expected)
  })

  it('prefers quota over generic wording when both match', () => {
    expect(classifyGenerationError('quota exceeded, please retry')).toBe('quota_exceeded')
  })

  it('keeps quota and timeout ahead of overload wording', () => {
    expect(classifyGenerationError('429 quota exceeded, service unavailable')).toBe('quota_exceeded')
    expect(classifyGenerationError('deadline exceeded while service was unavailable')).toBe('timeout')
  })
})

describe('getModelInfo', () => {
  it('reports the Nano Banana 3 1K pricing', () => {
    const info = getModelInfo()

    expect(info.name).toBe('gemini-nano-banana-3')
    expect(info.pricing.tokensPerImage).toBe(1120)
    expect(info.pricing.perMillionTokens).toBe(30.0)
    expect((info.pricing.tokensPerImage / 1_000_000) * info.pricing.perMillionTokens).toBeCloseTo(
      info.pricing.perImage,
      6
    )
    expect(info.capabilities).toContain('Controllable Thinking Level')
  })
})
