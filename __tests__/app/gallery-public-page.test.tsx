import { render, screen } from '@testing-library/react'
import Page, { generateMetadata } from '@/app/gallery/[id]/page'
import { activeImageUser } from '@/lib/gallery'
import { prisma } from '@/lib/prisma'

jest.mock('@/lib/gallery', () => ({ activeImageUser: jest.fn() }))
jest.mock('@/lib/prisma', () => ({ prisma: { generatedImage: { findFirst: jest.fn() } } }))
jest.mock('@/app/gallery/[id]/private-gallery-detail', () => ({
  PrivateGalleryDetail: ({ id }: { id: string }) => <div data-testid="detail">{id}</div>,
}))
jest.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND') } }))

const user = activeImageUser as jest.Mock
const find = prisma.generatedImage.findFirst as jest.Mock
const props = { params: Promise.resolve({ id: 'synthetic-photo' }) }

beforeEach(() => jest.resetAllMocks())

test('old detail URL and metadata both require a live owner', async () => {
  user.mockResolvedValue(null)
  await expect(Page(props)).rejects.toThrow('NOT_FOUND')
  await expect(generateMetadata(props)).rejects.toThrow('NOT_FOUND')
  expect(find).not.toHaveBeenCalled()

  user.mockResolvedValue('other-account')
  find.mockResolvedValue(null)
  await expect(Page(props)).rejects.toThrow('NOT_FOUND')
  await expect(generateMetadata(props)).rejects.toThrow('NOT_FOUND')
  expect(find).toHaveBeenCalledWith({
    where: { id: 'synthetic-photo', userId: 'other-account' }, select: { id: true },
  })
})

test('renders only a detail shell and generic metadata for its owner', async () => {
  user.mockResolvedValue('owner')
  find.mockResolvedValue({ id: 'synthetic-photo' })
  render(await Page(props))
  expect(screen.getByTestId('detail')).toHaveTextContent('synthetic-photo')
  expect(await generateMetadata(props)).toEqual({
    title: 'SnapThere', robots: { index: false, follow: false }, openGraph: null, twitter: null,
  })
})
