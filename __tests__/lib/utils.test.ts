import { buildDownloadFilename, resolveGeneratedImageId } from '@/lib/utils'

describe('buildDownloadFilename', () => {
  const timestamp = 1700000000000

  it('uses the location name and cleans reserved filename characters', () => {
    expect(
      buildDownloadFilename({ name: 'Paris / Eiffel: Tower' }, timestamp)
    ).toBe('snaphere-Paris-Eiffel-Tower-1700000000000.jpg')
  })

  it('falls back to the address when name is missing', () => {
    expect(buildDownloadFilename({ address: 'Kyoto' }, timestamp)).toBe(
      'snaphere-Kyoto-1700000000000.jpg'
    )
  })

  it.each([{}, null, undefined, { name: '   ' }])(
    'falls back to travel for empty location %p',
    (location) => {
      expect(buildDownloadFilename(location, timestamp)).toBe(
        'snaphere-travel-1700000000000.jpg'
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
    expect(filename.startsWith('snaphere-')).toBe(true)
    expect(filename.endsWith('-1700000000000.jpg')).toBe(true)

    const base = filename.slice('snaphere-'.length, -'-1700000000000.jpg'.length)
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
