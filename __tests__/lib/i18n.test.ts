import { FILE_LIMITS } from '@/lib/constants'
import { t } from '@/lib/i18n'

describe('i18n upload limits and provider badges', () => {
  it('derives upload.maxSize from the single 4MB source of truth', () => {
    expect(FILE_LIMITS.MAX_IMAGE_SIZE_MB).toBe(4)
    expect(FILE_LIMITS.MAX_IMAGE_SIZE_BYTES).toBe(4 * 1024 * 1024)
    expect(t('upload.maxSize', 'zh')).toBe('最大文件大小：4MB')
    expect(t('upload.maxSize', 'en')).toBe('Maximum file size: 4MB')
  })

  it('provides bilingual email-account badges', () => {
    expect(t('settings.emailAccount', 'zh')).toBe('邮箱账户')
    expect(t('settings.emailAccount', 'en')).toBe('Email Account')
  })
})
