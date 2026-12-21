import { readdirSync, readFileSync } from 'fs'
import { join } from 'path'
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
    const dir = join(process.cwd(), 'src', 'components', 'landing')
    const used = new Set<string>()
    readdirSync(dir)
      .filter((file) => file.endsWith('.tsx'))
      .forEach((file) => {
        const source = readFileSync(join(dir, file), 'utf8')
        for (const match of source.matchAll(/\bt\(\s*(['"])(landing\.[A-Za-z0-9_.]+)\1/g)) {
          used.add(match[2])
        }
      })
    expect(used.size).toBeGreaterThan(50)
    const missing = [...used].filter((key) => !(key in translations.zh) || !(key in translations.en))
    expect(missing).toEqual([])
  })

  it('defines every dynamically composed landing key used by steps, trust and testimonials', () => {
    const dynamicKeys = [
      ...['1', '2', '3'].flatMap((step) => [
        `landing.steps.step${step}.label`,
        `landing.steps.step${step}.title`,
        `landing.steps.step${step}.description`,
      ]),
      'landing.steps.step1.imageAlt',
      'landing.steps.step2.coordinates',
      'landing.steps.step2.hint',
      'landing.steps.step3.imageAlt',
      ...['face', 'light', 'bilingual', 'privacy'].flatMap((key) => [
        `landing.trust.${key}.title`,
        `landing.trust.${key}.description`,
      ]),
      ...['1', '2', '3'].flatMap((key) => [
        `landing.testimonials.${key}.quote`,
        `landing.testimonials.${key}.name`,
        `landing.testimonials.${key}.role`,
      ]),
    ];
    const missing = dynamicKeys.filter((key) => !(key in translations.zh) || !(key in translations.en));
    expect(missing).toEqual([]);
    dynamicKeys.forEach((key) => {
      expect(translations.zh[key].length).toBeGreaterThan(0);
      expect(/[㐀-鿿]/.test(translations.en[key])).toBe(false);
    });
  });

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

  it('defines bilingual aspect ratio keys with no Chinese text in English values', () => {
    const aspectRatioKeys = [
      'create.aspectRatio',
      'create.aspectRatio.auto.label',
      'create.aspectRatio.auto.desc',
      'create.aspectRatio.3:4.label',
      'create.aspectRatio.3:4.desc',
      'create.aspectRatio.1:1.label',
      'create.aspectRatio.1:1.desc',
      'create.aspectRatio.16:9.label',
      'create.aspectRatio.16:9.desc',
      'error.invalidAspectRatio',
    ]

    aspectRatioKeys.forEach((key) => {
      expect(translations.zh[key]).toBeDefined()
      expect(translations.en[key]).toBeDefined()
      expect(translations.zh[key].length).toBeGreaterThan(0)
      expect(translations.en[key].length).toBeGreaterThan(0)
      expect(/[\u3400-\u9fff]/.test(translations.en[key])).toBe(false)
    })

    expect(translations.en['error.invalidAspectRatio']).toBe(
      'Unsupported aspect ratio. Choose 3:4, 1:1 or 16:9.'
    )
    expect(translations.zh['error.invalidAspectRatio']).toBe(
      '不支持的画幅比例，请选择 3:4、1:1 或 16:9'
    )
  })

  it('defines bilingual gallery map keys with no Chinese text in English values', () => {
    const galleryMapKeys = [
      'gallery.viewGrid',
      'gallery.viewMap',
      'gallery.viewSwitchLabel',
      'gallery.map.title',
      'gallery.map.markedCount',
      'gallery.map.markedCountSingular',
      'gallery.map.unmappedCount',
      'gallery.map.unmappedCountSingular',
      'gallery.map.emptyNoLocationTitle',
      'gallery.map.emptyNoLocationDesc',
      'gallery.map.backToGrid',
      'gallery.map.loadFailed',
      'gallery.map.fitAll',
      'gallery.map.zoomIn',
      'gallery.map.zoomOut',
      'gallery.map.photoCount',
      'gallery.map.photoCountSingular',
      'gallery.map.clusterTitle',
      'gallery.map.markerLabel',
      'gallery.map.markerLabelSingular',
      'gallery.map.clusterLabel',
      'gallery.map.loadingDetail',
      'gallery.map.detailLoadFailed',
      'gallery.map.thumbnailPlaceholder',
      'gallery.map.regionLabel',
    ]

    galleryMapKeys.forEach((key) => {
      expect(translations.zh[key]).toBeDefined()
      expect(translations.en[key]).toBeDefined()
      expect(translations.zh[key].length).toBeGreaterThan(0)
      expect(translations.en[key].length).toBeGreaterThan(0)
      expect(/[\u3400-\u9fff]/.test(translations.en[key])).toBe(false)
    })

    expect(translations.zh['gallery.map.title']).toBe('我的旅行地图')
    expect(translations.en['gallery.map.title']).toBe('My Travel Map')
  })
})
