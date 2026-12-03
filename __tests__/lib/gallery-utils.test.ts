import { AsyncLocalStorage } from 'async_hooks'
import {
  buildImageEtag,
  classifyExternalImageRedirect,
  extractApiErrorMessage,
  getExtensionFromContentType,
  matchesIfNoneMatch,
  mergeUniqueById,
  parseBase64ImageDataUrl,
  parseGalleryPagination,
  parseThumbnailWidth,
  resolveGalleryImageUrls,
  sanitizeLogMessage,
} from '@/lib/utils'
import { t } from '@/lib/i18n'

describe('Gallery & image stream utility functions', () => {
  describe('parseGalleryPagination', () => {
    it('uses page=1, limit=12 by default and clamps limit > 24', () => {
      expect(parseGalleryPagination(new URLSearchParams())).toEqual({
        page: 1,
        limit: 12,
        offset: 0,
      })
      expect(parseGalleryPagination(new URLSearchParams('page=2&limit=10'))).toEqual({
        page: 2,
        limit: 10,
        offset: 10,
      })
      expect(parseGalleryPagination(new URLSearchParams('page=3&limit=99'))).toEqual({
        page: 3,
        limit: 24,
        offset: 48,
      })
    })

    it('falls back safely on invalid page or limit inputs', () => {
      expect(parseGalleryPagination(new URLSearchParams('page=0&limit=0'))).toEqual({
        page: 1,
        limit: 12,
        offset: 0,
      })
      expect(parseGalleryPagination(new URLSearchParams('page=-3&limit=-8'))).toEqual({
        page: 1,
        limit: 12,
        offset: 0,
      })
      expect(parseGalleryPagination(new URLSearchParams('page=1.2&limit=abc'))).toEqual({
        page: 1,
        limit: 12,
        offset: 0,
      })
      expect(
        parseGalleryPagination(new URLSearchParams('page=999999999999&limit=24'))
      ).toEqual({
        page: 1,
        limit: 24,
        offset: 0,
      })
    })
  })

  describe('resolveGalleryImageUrls', () => {
    it('maps null or data: URLs to binary stream endpoints', () => {
      expect(resolveGalleryImageUrls('clx123', null)).toEqual({
        imageUrl: '/api/gallery/clx123/image',
        thumbnailUrl: '/api/gallery/clx123/image?w=480',
      })
      expect(resolveGalleryImageUrls('id/special', 'data:image/png;base64,YWJj')).toEqual({
        imageUrl: '/api/gallery/id%2Fspecial/image',
        thumbnailUrl: '/api/gallery/id%2Fspecial/image?w=480',
      })
    })

    it('preserves external https:// and site-relative URLs', () => {
      expect(
        resolveGalleryImageUrls('clx123', 'https://cdn.example.com/a.webp')
      ).toEqual({
        imageUrl: 'https://cdn.example.com/a.webp',
        thumbnailUrl: 'https://cdn.example.com/a.webp',
      })
      expect(resolveGalleryImageUrls('clx123', '/uploads/a.png')).toEqual({
        imageUrl: '/uploads/a.png',
        thumbnailUrl: '/uploads/a.png',
      })
    })
  })

  describe('parseThumbnailWidth & ETag helpers', () => {
    it('accepts only whitelisted positive integer widths', () => {
      expect(parseThumbnailWidth('480')).toBe(480)
      expect(parseThumbnailWidth('800')).toBe(800)
      expect(parseThumbnailWidth(null)).toBeNull()
      expect(parseThumbnailWidth('')).toBeNull()
      expect(parseThumbnailWidth('480px')).toBeNull()
      expect(parseThumbnailWidth('600')).toBeNull()
      expect(parseThumbnailWidth('0')).toBeNull()
      expect(parseThumbnailWidth('-480')).toBeNull()
    })

    it('builds variant-specific ETags and matches If-None-Match per RFC 9110', () => {
      const origTag = buildImageEtag('abc', null)
      const thumbTag = buildImageEtag('abc', 480)
      expect(origTag).toBe('"img-abc-orig"')
      expect(thumbTag).toBe('"img-abc-w480"')

      expect(matchesIfNoneMatch('"img-abc-w480"', thumbTag)).toBe(true)
      expect(matchesIfNoneMatch('W/"img-abc-w480"', thumbTag)).toBe(true)
      expect(matchesIfNoneMatch('"other", W/"img-abc-w480"', thumbTag)).toBe(true)
      expect(matchesIfNoneMatch('*', thumbTag)).toBe(true)
      expect(matchesIfNoneMatch('"img-abc-orig"', thumbTag)).toBe(false)
      expect(matchesIfNoneMatch(null, thumbTag)).toBe(false)
    })
  })

  describe('parseBase64ImageDataUrl & classifyExternalImageRedirect', () => {
    it('parses safe raster image Data URLs and rejects SVG or malformed payloads', () => {
      expect(parseBase64ImageDataUrl('data:image/png;base64,YWJjZA==')).toEqual({
        mimeType: 'image/png',
        base64Data: 'YWJjZA==',
      })
      expect(parseBase64ImageDataUrl('data:image/jpg;charset=utf-8;base64,YWJjZA==')).toEqual({
        mimeType: 'image/jpeg',
        base64Data: 'YWJjZA==',
      })
      expect(
        parseBase64ImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')
      ).toBeNull()
      expect(parseBase64ImageDataUrl('data:image/png,not-base64')).toBeNull()
      expect(parseBase64ImageDataUrl('data:image/png;base64,====')).toBeNull()
    })

    it('allows only https:// or single-slash relative redirects', () => {
      expect(classifyExternalImageRedirect('https://cdn.example.com/p.png')).toBe(
        'https://cdn.example.com/p.png'
      )
      expect(classifyExternalImageRedirect('/uploads/p.png')).toBe('/uploads/p.png')
      expect(classifyExternalImageRedirect('http://cdn.example.com/p.png')).toBeNull()
      expect(classifyExternalImageRedirect('//evil.example.com/p.png')).toBeNull()
      expect(classifyExternalImageRedirect('/\\evil.example.com')).toBeNull()
      expect(classifyExternalImageRedirect('javascript:alert(1)')).toBeNull()
    })
  })

  describe('frontend & logging helpers', () => {
    it('maps Content-Type to file extension', () => {
      expect(getExtensionFromContentType('image/png')).toBe('png')
      expect(getExtensionFromContentType('image/webp; charset=binary')).toBe('webp')
      expect(getExtensionFromContentType('image/jpeg')).toBe('jpg')
      expect(getExtensionFromContentType('image/jpg')).toBe('jpg')
      expect(getExtensionFromContentType('image/gif')).toBe('gif')
      expect(getExtensionFromContentType('image/avif')).toBe('avif')
      expect(getExtensionFromContentType('application/octet-stream')).toBe('png')
      expect(getExtensionFromContentType(null)).toBe('png')
    })

    it('extracts readable error string from structured or string error payloads', () => {
      expect(
        extractApiErrorMessage({
          success: false,
          error: { code: 'FORBIDDEN', message: '没有权限执行此操作' },
        })
      ).toBe('没有权限执行此操作')
      expect(extractApiErrorMessage({ error: 'Direct error text' })).toBe(
        'Direct error text'
      )
      expect(extractApiErrorMessage({ message: 'Top-level message' })).toBe(
        'Top-level message'
      )
      expect(extractApiErrorMessage({ error: { code: 'FORBIDDEN' } })).toBeNull()
      expect(extractApiErrorMessage(null)).toBeNull()
    })

    it('deduplicates items by id while preserving order', () => {
      const existing = [
        { id: '1', name: 'first' },
        { id: '2', name: 'second' },
      ]
      const incoming = [
        { id: '2', name: 'duplicate-second' },
        { id: '3', name: 'third' },
      ]
      expect(mergeUniqueById(existing, incoming)).toEqual([
        { id: '1', name: 'first' },
        { id: '2', name: 'second' },
        { id: '3', name: 'third' },
      ])
    })

    it('redacts data: URLs from log messages', () => {
      const secret = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
      const sanitized = sanitizeLogMessage(
        new Error(`Failed decoding data:image/png;base64,${secret}`)
      )
      expect(sanitized).toContain('[REDACTED_DATA_URL]')
      expect(sanitized).not.toContain(secret)
    })
  })
})

describe('getPublicImage request-level deduplication via React cache()', () => {
  it('deduplicates repeated calls with the same id within one server request scope', async () => {
    const requestStore = new AsyncLocalStorage<Map<string, unknown>>()
    const mockFindUnique = jest.fn()

    let getPublicImageIsolated!: (id: string) => Promise<unknown>

    jest.isolateModules(() => {
      jest.doMock('react', () => {
        const actual = jest.requireActual('react')
        return {
          ...actual,
          cache: <T extends (...args: unknown[]) => unknown>(fn: T): T => {
            return ((...args: unknown[]) => {
              const store = requestStore.getStore()
              if (!store) return fn(...args)
              const key = JSON.stringify(args)
              if (store.has(key)) return store.get(key)
              const result = fn(...args)
              store.set(key, result)
              return result
            }) as T
          },
        }
      })
      jest.doMock('@/lib/prisma', () => ({
        prisma: {
          generatedImage: {
            findUnique: mockFindUnique,
          },
        },
      }))

      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const galleryModule = require('@/lib/gallery')
      getPublicImageIsolated = galleryModule.getPublicImage
    })

    const mockRow = {
      id: 'share-1',
      imageUrl: 'data:image/png;base64,YWJj',
      location: 'Mount Fuji',
      createdAt: new Date('2026-03-01T00:00:00.000Z'),
    }
    mockFindUnique.mockResolvedValue(mockRow)

    // Simulate a single RSC request calling getPublicImage in both generateMetadata and Page
    await requestStore.run(new Map(), async () => {
      const [metaResult, pageResult] = await Promise.all([
        getPublicImageIsolated('share-1'),
        getPublicImageIsolated('share-1'),
      ])
      expect(metaResult).toEqual(mockRow)
      expect(pageResult).toEqual(mockRow)
      expect(mockFindUnique).toHaveBeenCalledTimes(1)
    })

    // A separate server request starts a fresh cache scope
    await requestStore.run(new Map(), async () => {
      await getPublicImageIsolated('share-1')
      expect(mockFindUnique).toHaveBeenCalledTimes(2)
    })

    jest.resetModules()
  })
})

describe('Gallery bilingual i18n keys', () => {
  const requiredKeys = [
    'gallery.loadMore',
    'gallery.loadingMore',
    'gallery.loadFailed',
    'gallery.loadMoreFailed',
    'gallery.retry',
    'gallery.copyLinkFailed',
    'gallery.downloadFailed',
  ]

  it.each(requiredKeys)('defines non-empty zh and en translations for %s', (key) => {
    const zhText = t(key, 'zh')
    const enText = t(key, 'en')

    expect(zhText).toBeTruthy()
    expect(enText).toBeTruthy()
    expect(zhText).not.toBe(key)
    expect(enText).not.toBe(key)
  })
})
