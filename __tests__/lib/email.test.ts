// 捕获 Resend 客户端的 emails.send 调用参数。
// jest.resetModules() 会重建模块注册表，但测试文件作用域中的 holder 会保留，
// 每次 EmailService 重新懒初始化 Resend 客户端时刷新 holder。
const sendCapture: { send?: jest.Mock } = {}

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => {
    const send = jest.fn().mockResolvedValue({
      data: { id: 'test-message-id' },
      error: null,
    })
    sendCapture.send = send
    return { emails: { send } }
  }),
}))

describe('EmailService', () => {
  const originalApiKey = process.env.RESEND_API_KEY
  const originalEmailFrom = process.env.EMAIL_FROM

  beforeEach(() => {
    jest.resetModules()
    delete process.env.RESEND_API_KEY
    delete process.env.EMAIL_FROM
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  afterAll(() => {
    if (originalApiKey === undefined) {
      delete process.env.RESEND_API_KEY
    } else {
      process.env.RESEND_API_KEY = originalApiKey
    }
    if (originalEmailFrom === undefined) {
      delete process.env.EMAIL_FROM
    } else {
      process.env.EMAIL_FROM = originalEmailFrom
    }
  })

  it('should be importable without RESEND_API_KEY', async () => {
    const { emailService } = await import('@/lib/email')

    expect(emailService).toBeDefined()
  })

  it('should return a configuration error instead of throwing when sending without RESEND_API_KEY', async () => {
    const { emailService } = await import('@/lib/email')

    const result = await emailService.sendEmail({
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>Test</p>',
    })

    expect(result.success).toBe(false)
    expect(result.error).toContain('RESEND_API_KEY')
  })

  it('should not crash when building a magic link email without RESEND_API_KEY and renders SnapThere branding in zh and en', async () => {
    const { emailService } = await import('@/lib/email')
    const legacyBrand = ['Snap', 'Here'].join('')

    const zhHtml = emailService.generateMagicLinkEmail({
      url: 'https://snapthere.app/api/auth/callback/email?token=test',
      email: 'user@example.com',
      locale: 'zh',
    })

    expect(zhHtml).toContain('📸 SnapThere')
    expect(zhHtml).toContain('登录到 SnapThere')
    expect(zhHtml).toContain('您的 SnapThere 账户')
    expect(zhHtml).toContain('此邮件由 SnapThere 自动发送')
    expect(zhHtml).not.toContain(legacyBrand)

    const enHtml = emailService.generateMagicLinkEmail({
      url: 'https://snapthere.app/api/auth/callback/email?token=test',
      email: 'user@example.com',
      locale: 'en',
    })

    expect(enHtml).toContain('📸 SnapThere')
    expect(enHtml).toContain('Sign in to SnapThere')
    expect(enHtml).toContain('your SnapThere account')
    expect(enHtml).toContain('sent automatically by SnapThere')
    expect(enHtml).not.toContain(legacyBrand)
  })

  it('sends localized SnapThere subjects for magic link emails', async () => {
    process.env.RESEND_API_KEY = 'test-api-key'
    const { emailService } = await import('@/lib/email')
    const legacyBrand = ['Snap', 'Here'].join('')

    await emailService.sendMagicLinkEmail({
      to: 'user@example.com',
      url: 'https://snapthere.app/api/auth/callback/email?token=zh',
      locale: 'zh',
    })
    expect(sendCapture.send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        from: 'SnapThere <noreply@snapthere.app>',
        subject: '登录到 SnapThere - 魔法链接',
      })
    )

    await emailService.sendMagicLinkEmail({
      to: 'user@example.com',
      url: 'https://snapthere.app/api/auth/callback/email?token=en',
      locale: 'en',
    })
    const lastPayload = sendCapture.send?.mock.calls.at(-1)?.[0]
    expect(lastPayload.subject).toBe('Sign in to SnapThere - Magic Link')
    expect(lastPayload.html).not.toContain(legacyBrand)
  })

  describe('dynamic EMAIL_FROM resolution and display name formatting', () => {
    const baseOptions = {
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>Test</p>',
    }

    it('should read EMAIL_FROM at send time and attach the SnapThere display name', async () => {
      process.env.RESEND_API_KEY = 'test-api-key'
      const { emailService } = await import('@/lib/email')

      process.env.EMAIL_FROM = 'sender-a@snapthere.app'
      const first = await emailService.sendEmail({ ...baseOptions })
      expect(first.success).toBe(true)
      expect(sendCapture.send).toHaveBeenCalledTimes(1)
      expect(sendCapture.send).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'SnapThere <sender-a@snapthere.app>' })
      )

      // 同一个单例，运行时修改 EMAIL_FROM 后应立即生效
      process.env.EMAIL_FROM = 'sender-b@snapthere.app'
      const second = await emailService.sendEmail({ ...baseOptions })
      expect(second.success).toBe(true)
      expect(sendCapture.send).toHaveBeenCalledTimes(2)
      expect(sendCapture.send).toHaveBeenLastCalledWith(
        expect.objectContaining({ from: 'SnapThere <sender-b@snapthere.app>' })
      )
    })

    it('should fall back to the default SnapThere display address when EMAIL_FROM is unset', async () => {
      process.env.RESEND_API_KEY = 'test-api-key'
      const { emailService } = await import('@/lib/email')

      const result = await emailService.sendEmail({ ...baseOptions })
      expect(result.success).toBe(true)
      expect(sendCapture.send).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'SnapThere <noreply@snapthere.app>' })
      )
    })

    it('should let an explicit options.from take precedence and preserve existing display names without double wrapping', async () => {
      process.env.RESEND_API_KEY = 'test-api-key'
      process.env.EMAIL_FROM = 'sender-a@snapthere.app'
      const { emailService, formatEmailFrom } = await import('@/lib/email')

      const bareExplicit = await emailService.sendEmail({
        ...baseOptions,
        from: 'explicit@snapthere.app',
      })
      expect(bareExplicit.success).toBe(true)
      expect(sendCapture.send).toHaveBeenLastCalledWith(
        expect.objectContaining({ from: 'SnapThere <explicit@snapthere.app>' })
      )

      const namedExplicit = await emailService.sendEmail({
        ...baseOptions,
        from: 'SnapThere Support <support@snapthere.app>',
      })
      expect(namedExplicit.success).toBe(true)
      expect(sendCapture.send).toHaveBeenLastCalledWith(
        expect.objectContaining({
          from: 'SnapThere Support <support@snapthere.app>',
        })
      )

      expect(formatEmailFrom('<noreply@snapthere.app>')).toBe(
        'SnapThere <noreply@snapthere.app>'
      )
      expect(formatEmailFrom('   ')).toBe('SnapThere <noreply@snapthere.app>')
    })
  })
})
