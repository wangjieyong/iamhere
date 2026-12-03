// Mock Prisma
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    account: {
      findFirst: jest.fn(),
    },
    session: {
      findUnique: jest.fn(),
    },
  },
}))

// Mock Email service
jest.mock('@/lib/email', () => ({
  emailService: {
    sendMagicLinkEmail: jest.fn(),
  },
}))

// Mock next-auth providers
jest.mock('next-auth/providers/google', () =>
  jest.fn((options?: Record<string, unknown>) => ({
    id: 'google',
    name: 'Google',
    type: 'oauth',
    options,
  }))
)

jest.mock('next-auth/providers/twitter', () =>
  jest.fn((options?: Record<string, unknown>) => ({
    id: 'twitter',
    name: 'Twitter',
    type: 'oauth',
    options,
  }))
)

jest.mock('next-auth/providers/email', () =>
  jest.fn((options?: Record<string, unknown>) => ({
    id: 'email',
    name: 'Email',
    type: 'email',
    options,
  }))
)

// Mock PrismaAdapter
jest.mock('@next-auth/prisma-adapter', () => ({
  PrismaAdapter: jest.fn(() => ({})),
}))

describe('Auth Configuration', () => {
  const originalEnv = {
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    ENABLE_TWITTER_AUTH: process.env.ENABLE_TWITTER_AUTH,
    TWITTER_CLIENT_ID: process.env.TWITTER_CLIENT_ID,
    TWITTER_CLIENT_SECRET: process.env.TWITTER_CLIENT_SECRET,
  }

  beforeEach(() => {
    jest.resetModules()
    jest.clearAllMocks()

    process.env.GOOGLE_CLIENT_ID = 'test-client-id'
    process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret'
    process.env.NEXTAUTH_SECRET = 'test-secret'
    delete process.env.ENABLE_TWITTER_AUTH
    delete process.env.TWITTER_CLIENT_ID
    delete process.env.TWITTER_CLIENT_SECRET
  })

  afterAll(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  })

  it('should have environment variables configured', () => {
    expect(process.env.GOOGLE_CLIENT_ID).toBe('test-client-id')
    expect(process.env.GOOGLE_CLIENT_SECRET).toBe('test-client-secret')
    expect(process.env.NEXTAUTH_SECRET).toBe('test-secret')
  })

  describe('Provider Registration & Twitter Auth Toggle', () => {
    it('should disable Twitter provider by default when ENABLE_TWITTER_AUTH is unset', async () => {
      process.env.TWITTER_CLIENT_ID = 'tw-client-id'
      process.env.TWITTER_CLIENT_SECRET = 'tw-client-secret'

      const TwitterProvider = (await import('next-auth/providers/twitter')).default
      const { authOptions, isTwitterAuthEnabled } = await import('@/lib/auth')

      expect(isTwitterAuthEnabled()).toBe(false)
      expect(authOptions.providers.map((p) => p.id)).toEqual(['google', 'email'])
      expect(TwitterProvider).not.toHaveBeenCalled()
    })

    it('should not register Twitter provider when ENABLE_TWITTER_AUTH is explicitly false', async () => {
      process.env.ENABLE_TWITTER_AUTH = 'false'
      process.env.TWITTER_CLIENT_ID = 'tw-client-id'
      process.env.TWITTER_CLIENT_SECRET = 'tw-client-secret'

      const TwitterProvider = (await import('next-auth/providers/twitter')).default
      const { authOptions, isTwitterAuthEnabled } = await import('@/lib/auth')

      expect(isTwitterAuthEnabled()).toBe(false)
      expect(authOptions.providers.map((p) => p.id)).toEqual(['google', 'email'])
      expect(TwitterProvider).not.toHaveBeenCalled()
    })

    it('should require strict lowercase "true" for ENABLE_TWITTER_AUTH', async () => {
      const { isTwitterAuthEnabled, buildAuthProviders } = await import('@/lib/auth')

      for (const nonStrictValue of ['TRUE', '1', ' true ', 'yes', '']) {
        const env: NodeJS.ProcessEnv = {
          NODE_ENV: 'test',
          GOOGLE_CLIENT_ID: 'g-id',
          GOOGLE_CLIENT_SECRET: 'g-secret',
          ENABLE_TWITTER_AUTH: nonStrictValue,
          TWITTER_CLIENT_ID: 'tw-id',
          TWITTER_CLIENT_SECRET: 'tw-secret',
        }
        expect(isTwitterAuthEnabled(env)).toBe(false)
        expect(buildAuthProviders(env).map((p) => p.id)).toEqual(['google', 'email'])
      }
    })

    it('should not register Twitter provider when toggle is true but credentials are missing or whitespace', async () => {
      const { isTwitterAuthEnabled, buildAuthProviders } = await import('@/lib/auth')

      const invalidCredentialCases: Array<{
        TWITTER_CLIENT_ID?: string
        TWITTER_CLIENT_SECRET?: string
      }> = [
        { TWITTER_CLIENT_ID: undefined, TWITTER_CLIENT_SECRET: 'tw-secret' },
        { TWITTER_CLIENT_ID: 'tw-id', TWITTER_CLIENT_SECRET: undefined },
        { TWITTER_CLIENT_ID: '   ', TWITTER_CLIENT_SECRET: 'tw-secret' },
        { TWITTER_CLIENT_ID: 'tw-id', TWITTER_CLIENT_SECRET: '  \t ' },
      ]

      for (const creds of invalidCredentialCases) {
        const env: NodeJS.ProcessEnv = {
          NODE_ENV: 'test',
          GOOGLE_CLIENT_ID: 'g-id',
          GOOGLE_CLIENT_SECRET: 'g-secret',
          ENABLE_TWITTER_AUTH: 'true',
          ...creds,
        }
        expect(isTwitterAuthEnabled(env)).toBe(false)
        expect(buildAuthProviders(env).map((p) => p.id)).toEqual(['google', 'email'])
      }
    })

    it('should register Twitter provider with trimmed credentials when toggle is "true" and credentials are present', async () => {
      process.env.ENABLE_TWITTER_AUTH = 'true'
      process.env.TWITTER_CLIENT_ID = '  tw-client-id  '
      process.env.TWITTER_CLIENT_SECRET = '  tw-client-secret  '

      const TwitterProvider = (await import('next-auth/providers/twitter')).default
      const { authOptions, isTwitterAuthEnabled } = await import('@/lib/auth')

      expect(isTwitterAuthEnabled()).toBe(true)
      expect(authOptions.providers.map((p) => p.id)).toEqual([
        'google',
        'twitter',
        'email',
      ])
      expect(TwitterProvider).toHaveBeenCalledTimes(1)
      expect(TwitterProvider).toHaveBeenCalledWith({
        clientId: 'tw-client-id',
        clientSecret: 'tw-client-secret',
        version: '2.0',
      })
    })
  })

  describe('Redirect Callback Security', () => {
    const baseUrl = 'https://snapthere.app'

    const callRedirect = async (url: string, base: string = baseUrl) => {
      const { authOptions } = await import('@/lib/auth')
      const redirect = authOptions.callbacks?.redirect
      if (!redirect) throw new Error('redirect callback missing')
      return redirect({ url, baseUrl: base } as never)
    }

    it('should prefix baseUrl for relative paths', async () => {
      const result = await callRedirect('/dashboard?tab=profile')
      expect(result).toBe(`${baseUrl}/dashboard?tab=profile`)
    })

    it('should allow same-origin absolute URLs', async () => {
      const result = await callRedirect('https://snapthere.app/settings')
      expect(result).toBe('https://snapthere.app/settings')
    })

    it('should compare origins so trailing-slash baseUrl does not break same-origin check', async () => {
      const result = await callRedirect('https://snapthere.app/settings', 'https://snapthere.app/')
      expect(result).toBe('https://snapthere.app/settings')
    })

    it('should fall back to baseUrl for cross-origin URLs', async () => {
      const result = await callRedirect('https://attacker.example/steal')
      expect(result).toBe(baseUrl)
    })

    it.each([
      'not a url',
      'http://',
      'https://',
      '%%%',
      '://missing-scheme',
      '',
    ])('should safely fall back to baseUrl for malformed URL %j without throwing', async (url) => {
      await expect(callRedirect(url)).resolves.toBe(baseUrl)
    })

    it('should fall back to baseUrl for non-HTTP(S) protocols', async () => {
      const javascriptResult = await callRedirect('javascript:alert(1)')
      expect(javascriptResult).toBe(baseUrl)

      const dataResult = await callRedirect('data:text/html,<script>1</script>')
      expect(dataResult).toBe(baseUrl)
    })
  })

  describe('Callback Functions', () => {
    it('should handle JWT callback logic', async () => {
      const { authOptions } = await import('@/lib/auth')

      if (authOptions.callbacks?.jwt) {
        const mockUser = { id: 'user123', email: 'test@example.com' }
        const mockToken = { email: 'test@example.com' }

        const result = await authOptions.callbacks.jwt({
          token: mockToken,
          user: mockUser,
        } as never)

        expect(result).toEqual({
          ...mockToken,
          id: 'user123',
        })
      }
    })

    it('should handle session callback logic', async () => {
      const { authOptions } = await import('@/lib/auth')

      if (authOptions.callbacks?.session) {
        const mockSession = {
          user: { email: 'test@example.com' },
          expires: '2024-01-01',
        }
        const mockToken = { id: 'user123' }

        const result = await authOptions.callbacks.session({
          session: mockSession,
          token: mockToken,
        } as never)

        expect(result).toEqual({
          ...mockSession,
          user: {
            ...mockSession.user,
            id: 'user123',
          },
        })
      }
    })
  })
})
