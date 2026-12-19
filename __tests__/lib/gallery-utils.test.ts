import {
  extractApiErrorMessage,
  getExtensionFromContentType,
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
    it('derives versioned application paths from the encoded id', () => {
      expect(resolveGalleryImageUrls('id/with space')).toEqual({
        imageUrl: '/api/gallery/id%2Fwith%20space/image?v=2',
        thumbnailUrl: '/api/gallery/id%2Fwith%20space/image?v=2&w=480',
      })
    })
  })

  describe('parseThumbnailWidth', () => {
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

  })

  describe('parseBase64ImageDataUrl', () => {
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
