/**
 * @jest-environment node
 *
 * HealthChecker Google AI 检查测试。
 * 验证健康检查真实调用 Gemini models.list 并校验配置的生图模型可用，
 * 而不只是检查密钥是否存在。
 */
import { healthChecker } from '@/lib/monitoring'

const ORIGINAL_API_KEY = process.env.GOOGLE_AI_API_KEY
const ORIGINAL_MODEL = process.env.GEMINI_IMAGE_MODEL
const originalFetch = global.fetch

function mockModelsFetch(models: Array<{ name: string }>, ok = true, status = 200) {
  global.fetch = jest.fn().mockResolvedValue({
    ok,
    status,
    json: async () => ({ models }),
  }) as unknown as typeof fetch
}

describe('HealthChecker.checkExternalServices google_ai', () => {
  beforeEach(() => {
    process.env.GOOGLE_AI_API_KEY = 'test-api-key'
    delete process.env.GEMINI_IMAGE_MODEL
    mockModelsFetch([
      { name: 'models/gemini-nano-banana-3' },
      { name: 'models/gemini-nano-banana-2.1' },
      { name: 'models/gemini-3.1-flash-image' },
    ])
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
    global.fetch = originalFetch
  })

  it('reports healthy when the API answers and the default model is listed', async () => {
    const results = await healthChecker.checkExternalServices()

    expect(results.google_ai.status).toBe('healthy')
    const fetchMock = global.fetch as jest.Mock
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('generativelanguage.googleapis.com/v1beta/models')
    expect(init.headers['x-goog-api-key']).toBe('test-api-key')
  })

  it('reports unhealthy when the API key is not configured', async () => {
    delete process.env.GOOGLE_AI_API_KEY

    const results = await healthChecker.checkExternalServices()

    expect(results.google_ai.status).toBe('unhealthy')
    expect(results.google_ai.details).toBe('API key not configured')
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('reports unhealthy when the default Nano Banana 3 model is missing from the API', async () => {
    // 旧默认模型可用并不代表新默认模型对当前 Key 可用
    mockModelsFetch([{ name: 'models/gemini-nano-banana-2.1' }])

    const results = await healthChecker.checkExternalServices()

    expect(results.google_ai.status).toBe('unhealthy')
    expect(results.google_ai.details).toContain('gemini-nano-banana-3')
  })

  it('reports unhealthy when the configured model is missing from the API', async () => {
    process.env.GEMINI_IMAGE_MODEL = 'gemini-not-a-model'

    const results = await healthChecker.checkExternalServices()

    expect(results.google_ai.status).toBe('unhealthy')
    expect(results.google_ai.details).toContain('gemini-not-a-model')
  })

  it('reports unhealthy with an invalid-key hint on HTTP 401/403', async () => {
    mockModelsFetch([], false, 403)

    const results = await healthChecker.checkExternalServices()

    expect(results.google_ai.status).toBe('unhealthy')
    expect(results.google_ai.details).toContain('invalid or lacks access')
  })

  it('reports unhealthy when the Gemini API is unreachable', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('fetch failed')) as unknown as typeof fetch

    const results = await healthChecker.checkExternalServices()

    expect(results.google_ai.status).toBe('unhealthy')
    expect(results.google_ai.details).toContain('unreachable')
  })
})
