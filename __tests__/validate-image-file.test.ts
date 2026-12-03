import { validateImageFile } from '@/lib/utils'
import { FILE_LIMITS } from '@/lib/constants'

function createMockFile(name: string, type: string, sizeBytes = 1024): File {
  const file = new File([new Uint8Array([1, 2, 3])], name, { type })
  Object.defineProperty(file, 'size', {
    configurable: true,
    value: sizeBytes,
  })
  return file
}

describe('validateImageFile (AC-6)', () => {
  it.each([
    ['photo.jpg', 'image/jpeg'],
    ['photo.jpg', 'image/jpg'],
    ['photo.png', 'image/png'],
    ['photo.webp', 'image/webp'],
  ])('accepts allowed format %s (%s) within size limit', (name, mimeType) => {
    const file = createMockFile(name, mimeType, 1024 * 1024)
    expect(validateImageFile(file)).toEqual({ isValid: true })
  })

  it.each([
    ['photo.heic', 'image/heic'],
    ['photo.heif', 'image/heif'],
    ['anim.gif', 'image/gif'],
    ['doc.pdf', 'application/pdf'],
  ])(
    'rejects unsupported format %s (%s) with message aligned to JPG/PNG/WebP and without HEIC',
    (name, mimeType) => {
      const file = createMockFile(name, mimeType, 1024)
      const result = validateImageFile(file)

      expect(result).toEqual({
        isValid: false,
        error: 'Only JPG, PNG, and WebP files are supported',
      })
      expect(result.error).not.toContain('HEIC')
    }
  )

  it('rejects oversized valid format files above 20MB', () => {
    const file = createMockFile(
      'huge.jpg',
      'image/jpeg',
      FILE_LIMITS.MAX_IMAGE_SIZE_BYTES + 1
    )
    const result = validateImageFile(file)

    expect(result).toEqual({
      isValid: false,
      error: 'File size must be less than 20 MB',
    })
  })
})
