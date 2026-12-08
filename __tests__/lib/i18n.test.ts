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

describe('i18n homepage keys and brand', () => {
  const translations = (jest.requireActual('@/lib/i18n') as { translations: Record<'zh' | 'en', Record<string, string>> })
    .translations

  it('keeps zh and en key sets identical', () => {
    const zhKeys = Object.keys(translations.zh).sort()
    const enKeys = Object.keys(translations.en).sort()
    expect(enKeys).toEqual(zhKeys)
  })

  it('defines every static landing.* key referenced by the homepage components in both locales', () => {
    // 防止 t('landing.xxx') 引用了不存在的 key 而把原始 key 渲染给用户 / 屏幕阅读器
    const fs = require('fs') as typeof import('fs')
    const path = require('path') as typeof import('path')
    const dir = path.join(process.cwd(), 'src', 'components', 'landing')
    const used = new Set<string>()
    fs.readdirSync(dir)
      .filter((file) => file.endsWith('.tsx'))
      .forEach((file) => {
        const source = fs.readFileSync(path.join(dir, file), 'utf8')
        for (const match of source.matchAll(/\bt\(\s*(['"])(landing\.[A-Za-z0-9_.]+)\1/g)) {
          used.add(match[2])
        }
      })
    expect(used.size).toBeGreaterThan(50)
    const missing = [...used].filter((key) => !(key in translations.zh) || !(key in translations.en))
    expect(missing).toEqual([])
  })

  it('defines bilingual landing keys with no Chinese text in English values', () => {
    const landingKeys = Object.keys(translations.en).filter((key) => key.startsWith('landing.'))
    expect(landingKeys.length).toBeGreaterThan(100)
    landingKeys.forEach((key) => {
      expect(translations.zh[key].length).toBeGreaterThan(0)
      expect(/[\u3400-\u9fff]/.test(translations.en[key])).toBe(false)
    })
  })

  it('uses the SnapThere brand in metadata', () => {
    ;(['zh', 'en'] as const).forEach((locale) => {
      expect(translations[locale]['meta.author']).toBe('SnapThere')
      expect(translations[locale]['meta.siteName']).toBe('SnapThere')
      expect(translations[locale]['meta.title']).toContain('SnapThere')
      expect(translations[locale]['meta.title']).not.toContain('SnapHere')
    })
  })
})
