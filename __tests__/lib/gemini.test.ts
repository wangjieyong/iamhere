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

import { generateImage, getImageModelName } from '@/lib/gemini'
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
    expect(getImageModelName()).toBe('gemini-2.5-flash-image')

    const result = await generateImage(baseRequest)

    expect(result.success).toBe(true)
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
    expect(__mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'gemini-2.5-flash-image' })
    )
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
    expect(result.error).toContain('404 NOT_FOUND')
    expect(__mockGenerateContent).toHaveBeenCalledTimes(1)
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
