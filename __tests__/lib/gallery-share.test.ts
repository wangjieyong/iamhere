import { getPublicImage, PUBLIC_IMAGE_SELECT } from '@/lib/gallery'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/prisma', () => ({
  prisma: {
    generatedImage: {
      findUnique: jest.fn(),
    },
  },
}))

const mockFindUnique = prisma.generatedImage.findUnique as jest.MockedFunction<
  typeof prisma.generatedImage.findUnique
>

describe('getPublicImage', () => {
  beforeEach(() => jest.clearAllMocks())

  it('returns only share-safe fields by primary key', async () => {
    const row = {
      id: 'img1',
      imageUrl: 'data:image/png;base64,abc',
      location: 'Tokyo Tower',
      createdAt: new Date('2026-01-01'),
    }
    mockFindUnique.mockResolvedValue(row as never)

    await expect(getPublicImage('img1')).resolves.toEqual(row)
    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { id: 'img1' },
      select: PUBLIC_IMAGE_SELECT,
    })
    expect(PUBLIC_IMAGE_SELECT).not.toHaveProperty('userId')
    expect(PUBLIC_IMAGE_SELECT).not.toHaveProperty('prompt')
    expect(PUBLIC_IMAGE_SELECT).not.toHaveProperty('locationLat')
    expect(PUBLIC_IMAGE_SELECT).not.toHaveProperty('locationLng')
  })

  it('returns null for an unknown id', async () => {
    mockFindUnique.mockResolvedValue(null)
    await expect(getPublicImage('missing')).resolves.toBeNull()
  })

  it('does not query for an empty id', async () => {
    await expect(getPublicImage('')).resolves.toBeNull()
    expect(mockFindUnique).not.toHaveBeenCalled()
  })

  it('propagates database errors instead of turning them into 404', async () => {
    mockFindUnique.mockRejectedValue(new Error('db down'))
    await expect(getPublicImage('img1')).rejects.toThrow('db down')
  })
})
