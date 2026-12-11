import { FILE_LIMITS } from '@/lib/constants'
import {
  buildDownloadFilename,
  resolveGeneratedImageId,
  validateImageFile,
} from '@/lib/utils'

describe('buildDownloadFilename', () => {
  const timestamp = 1700000000000

  it('uses the location name and cleans reserved filename characters', () => {
    expect(
      buildDownloadFilename({ name: 'Paris / Eiffel: Tower' }, timestamp)
    ).toBe('snapthere-Paris-Eiffel-Tower-1700000000000.jpg')
  })

  it('falls back to the address when name is missing', () => {
    expect(buildDownloadFilename({ address: 'Kyoto' }, timestamp)).toBe(
      'snapthere-Kyoto-1700000000000.jpg'
    )
  })

  it.each([
    ['image/png', 'png'],
    ['image/webp', 'webp'],
    ['image/jpeg', 'jpg'],
    ['image/jpg', 'jpg'],
    ['IMAGE/PNG', 'png'],
  ])('derives the extension from mimeType %p', (mimeType, extension) => {
    expect(buildDownloadFilename({ name: 'Paris' }, timestamp, mimeType)).toBe(
      `snapthere-Paris-${timestamp}.${extension}`
    )
  })

  it('keeps the legacy .jpg extension when mimeType is omitted', () => {
    expect(buildDownloadFilename({ name: 'Paris' }, timestamp, undefined)).toBe(
      'snapthere-Paris-1700000000000.jpg'
    )
    expect(buildDownloadFilename({ name: 'Paris' }, timestamp)).toBe(
      'snapthere-Paris-1700000000000.jpg'
    )
  })

  it.each([{}, null, undefined, { name: '   ' }])(
    'falls back to travel for empty location %p',
    (location) => {
      expect(buildDownloadFilename(location, timestamp)).toBe(
        'snapthere-travel-1700000000000.jpg'
      )
    }
  )

  it('never emits undefined or forbidden characters', () => {
    const filename = buildDownloadFilename(
      { name: 'a\\b/c:d*e?f"g<h>i|j\u0000k' },
      timestamp
    )

    expect(filename).not.toContain('undefined')
    expect(filename).not.toMatch(/[\\/:*?"<>|\u0000-\u001f\u007f]/)
    expect(filename.startsWith('snapthere-')).toBe(true)
    expect(filename.endsWith('-1700000000000.jpg')).toBe(true)

    const base = filename.slice('snapthere-'.length, -'-1700000000000.jpg'.length)
    expect(base.length).toBeLessThanOrEqual(60)
    expect(base.length).toBeGreaterThan(0)
  })
})

describe('resolveGeneratedImageId', () => {
  it('prefers the top-level id', () => {
    expect(resolveGeneratedImageId({ id: 'a', generatedImage: { id: 'b' } })).toBe('a')
  })

  it('falls back to generatedImage.id', () => {
    expect(resolveGeneratedImageId({ generatedImage: { id: 'b' } })).toBe('b')
  })

  it.each([
    null,
    undefined,
    {},
    { id: 123 },
    { generatedImage: null },
    { generatedImage: { id: 42 } },
    { id: '   ', generatedImage: { id: '   ' } },
  ])('returns null when no valid id exists (%p)', (payload) => {
    expect(resolveGeneratedImageId(payload)).toBeNull()
  })
})

describe('validateImageFile', () => {
  function fileWithSize(type: string, size: number) {
    const file = new File([new Uint8Array([1])], 'photo.jpg', { type })
    Object.defineProperty(file, 'size', { value: size, configurable: true })
    return file
  }

  it('reports only whitelisted formats when the MIME type is unsupported', () => {
    const result = validateImageFile(fileWithSize('text/plain', 1))

    expect(result.isValid).toBe(false)
    expect(result.error).toBe('Only JPG, PNG, and WebP files are supported')
    expect(result.error).not.toContain('HEIC')
  })

  it('accepts a file exactly at the 4MiB limit', () => {
    const result = validateImageFile(
      fileWithSize('image/png', FILE_LIMITS.MAX_IMAGE_SIZE_BYTES)
    )

    expect(result).toEqual({ isValid: true })
  })

  it('rejects a file one byte over the 4MiB limit', () => {
    const result = validateImageFile(
      fileWithSize('image/png', FILE_LIMITS.MAX_IMAGE_SIZE_BYTES + 1)
    )

    expect(result.isValid).toBe(false)
    expect(result.error).toContain('4 MB')
  })
})
