import { act, render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { getSession, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import GalleryPage from '@/app/gallery/page'

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  getSession: jest.fn(),
  signOut: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
}))

const mockUseSession = useSession as jest.Mock
const mockUseRouter = useRouter as jest.Mock

function createJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: () => 'application/json',
    },
    json: async () => body,
    text: async () => JSON.stringify(body),
  }
}

describe('GalleryPage (/gallery)', () => {
  const mockPush = jest.fn()
  let mockFetch: jest.Mock
  let alertSpy: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'

    mockUseRouter.mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      back: jest.fn(),
      prefetch: jest.fn(),
    })

    mockUseSession.mockReturnValue({
      data: {
        user: { id: 'user-1', name: 'Traveler', email: 'traveler@example.com' },
      },
      status: 'authenticated',
    })

    ;(getSession as jest.Mock).mockResolvedValue({ user: { id: 'user-1' } })
    mockFetch = jest.fn().mockResolvedValue(createJsonResponse({}))
    global.fetch = mockFetch as unknown as typeof fetch

    alertSpy = jest.spyOn(window, 'alert').mockImplementation(() => {})
    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders grid skeleton during initial fetch and requests /api/gallery?page=1&limit=12', async () => {
    let resolvePage1!: (value: unknown) => void
    mockFetch.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePage1 = resolve
      })
    )

    render(<GalleryPage />)

    // Skeleton is shown while header remains mounted
    expect(screen.getByTestId('gallery-skeleton')).toBeInTheDocument()
    expect(screen.getByText('My Gallery')).toBeInTheDocument()
    const brandLink = screen.getByRole('link', { name: 'SnapThere' })
    expect(brandLink).toHaveAttribute('href', '/')
    expect(mockFetch).toHaveBeenCalledWith('/api/gallery?page=1&limit=12', expect.objectContaining({ cache: "no-store" }))

    resolvePage1(
      createJsonResponse({
        images: [
          {
            id: 'img-1',
            imageUrl: '/api/gallery/img-1/image',
            thumbnailUrl: '/api/gallery/img-1/image?w=480',
            prompt: 'Sunset at Eiffel Tower',
            location: 'Paris, France',
            locationLat: 48.8584,
            locationLng: 2.2945,
            createdAt: '2026-02-01T10:00:00.000Z',
          },
        ],
        total: 25,
        page: 1,
        limit: 12,
        totalPages: 3,
        hasMore: true,
      })
    )

    expect(await screen.findByText('Paris, France')).toBeInTheDocument()
    expect(screen.queryByTestId('gallery-skeleton')).not.toBeInTheDocument()
    expect(screen.getByText(/Total\s+25\s+records/i)).toBeInTheDocument()

    // Grid image uses thumbnailUrl, lazy loading, async decoding, and placeholder transition
    const gridImg = screen.getByAltText('AI Generated Image - Paris, France')
    expect(gridImg).toHaveAttribute('src', '/api/gallery/img-1/image?w=480')
    expect(gridImg).toHaveAttribute('loading', 'lazy')
    expect(gridImg).toHaveAttribute('decoding', 'async')
    expect(screen.getByTestId('image-placeholder-img-1')).toBeInTheDocument()

    fireEvent.load(gridImg)
    await waitFor(() => {
      expect(screen.queryByTestId('image-placeholder-img-1')).not.toBeInTheDocument()
    })
  })

  it('discards the previous account’s page even when its response arrives after an account switch', async () => {
    let finishFirst!: (response: unknown) => void
    mockFetch.mockReturnValueOnce(new Promise(done => { finishFirst = done }))
    mockFetch.mockResolvedValueOnce(createJsonResponse({
      images: [{ id: 'account-b', imageUrl: '/api/gallery/account-b/image?v=2',
        thumbnailUrl: '/api/gallery/account-b/image?v=2&w=480', location: 'Only Account B', createdAt: '2026-02-01' }],
      total: 1, hasMore: false,
    }))
    const { rerender } = render(<GalleryPage />)
    mockUseSession.mockReturnValue({ data: { user: { id: 'user-2' } }, status: 'authenticated' })
    rerender(<GalleryPage />)
    expect(await screen.findByText('Only Account B')).toBeVisible()

    await act(async () => finishFirst(createJsonResponse({
      images: [{ id: 'account-a', imageUrl: '/api/gallery/account-a/image?v=2',
        location: 'Only Account A', createdAt: '2026-02-01' }],
    })))
    expect(screen.queryByText('Only Account A')).not.toBeInTheDocument()
    expect(screen.getByText('Only Account B')).toBeVisible()
    expect(mockFetch.mock.calls[0][1].signal.aborted).toBe(true)
  })

  it('loads more pages, deduplicates items by id, and hides Load More when hasMore becomes false', async () => {
    mockFetch
      .mockResolvedValueOnce(
        createJsonResponse({
          images: [
            {
              id: 'img-1',
              imageUrl: '/api/gallery/img-1/image',
              thumbnailUrl: '/api/gallery/img-1/image?w=480',
              prompt: 'Prompt 1',
              location: 'Tokyo',
              locationLat: 35.6,
              locationLng: 139.7,
              createdAt: '2026-02-01T00:00:00.000Z',
            },
            {
              id: 'img-2',
              imageUrl: '/api/gallery/img-2/image',
              thumbnailUrl: '/api/gallery/img-2/image?w=480',
              prompt: 'Prompt 2',
              location: 'Osaka',
              locationLat: 34.6,
              locationLng: 135.5,
              createdAt: '2026-02-02T00:00:00.000Z',
            },
          ],
          total: 3,
          page: 1,
          limit: 12,
          totalPages: 2,
          hasMore: true,
        })
      )
      .mockResolvedValueOnce(
        createJsonResponse({
          images: [
            // Duplicate img-2 due to concurrent insertion shift
            {
              id: 'img-2',
              imageUrl: '/api/gallery/img-2/image',
              thumbnailUrl: '/api/gallery/img-2/image?w=480',
              prompt: 'Prompt 2',
              location: 'Osaka',
              locationLat: 34.6,
              locationLng: 135.5,
              createdAt: '2026-02-02T00:00:00.000Z',
            },
            {
              id: 'img-3',
              imageUrl: '/api/gallery/img-3/image',
              thumbnailUrl: '/api/gallery/img-3/image?w=480',
              prompt: 'Prompt 3',
              location: 'Sapporo',
              locationLat: 43.0,
              locationLng: 141.3,
              createdAt: '2026-02-03T00:00:00.000Z',
            },
          ],
          total: 3,
          page: 2,
          limit: 12,
          totalPages: 2,
          hasMore: false,
        })
      )

    render(<GalleryPage />)

    expect(await screen.findByText('Tokyo')).toBeInTheDocument()
    const loadMoreBtn = screen.getByRole('button', { name: 'Load More' })
    fireEvent.click(loadMoreBtn)

    expect(await screen.findByText('Sapporo')).toBeInTheDocument()
    expect(mockFetch).toHaveBeenNthCalledWith(2, '/api/gallery?page=2&limit=12', expect.objectContaining({ cache: 'no-store' }))
    // Osaka appears only once (deduplicated)
    expect(screen.getAllByText('Osaka')).toHaveLength(1)
    // Load More button is hidden when hasMore === false
    expect(screen.queryByRole('button', { name: 'Load More' })).not.toBeInTheDocument()
  })

  it('shows initial error state with retry (not empty state) and recovers on retry; preserves existing items on load-more error', async () => {
    // 1. Initial load fails
    mockFetch.mockResolvedValueOnce(createJsonResponse({ error: 'Server error' }, 500))

    render(<GalleryPage />)

    const initialErr = await screen.findByTestId('gallery-initial-error')
    expect(initialErr).toHaveTextContent('Failed to load gallery. Please try again.')
    expect(screen.queryByText('No creations yet')).not.toBeInTheDocument()

    // 2. Retry initial load succeeds
    mockFetch.mockResolvedValueOnce(
      createJsonResponse({
        images: [
          {
            id: 'img-1',
            imageUrl: '/api/gallery/img-1/image',
            thumbnailUrl: '/api/gallery/img-1/image?w=480',
            prompt: 'Prompt 1',
            location: 'Lisbon',
            locationLat: null,
            locationLng: null,
            createdAt: '2026-02-01T00:00:00.000Z',
          },
        ],
        total: 2,
        page: 1,
        limit: 12,
        totalPages: 2,
        hasMore: true,
      })
    )

    fireEvent.click(within(initialErr).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Lisbon')).toBeInTheDocument()

    // 3. Load More fails -> keeps Lisbon on screen and shows load-more error + retry
    mockFetch.mockRejectedValueOnce(new Error('Network offline'))
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))

    const loadMoreErr = await screen.findByTestId('gallery-load-more-error')
    expect(loadMoreErr).toHaveTextContent('Failed to load more photos. Please try again.')
    expect(screen.getByText('Lisbon')).toBeInTheDocument()

    // 4. Retry Load More succeeds
    mockFetch.mockResolvedValueOnce(
      createJsonResponse({
        images: [
          {
            id: 'img-2',
            imageUrl: '/api/gallery/img-2/image',
            thumbnailUrl: '/api/gallery/img-2/image?w=480',
            prompt: 'Prompt 2',
            location: 'Porto',
            locationLat: null,
            locationLng: null,
            createdAt: '2026-02-02T00:00:00.000Z',
          },
        ],
        total: 2,
        page: 2,
        limit: 12,
        totalPages: 2,
        hasMore: false,
      })
    )

    fireEvent.click(within(loadMoreErr).getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Porto')).toBeInTheDocument()
    expect(screen.getByText('Lisbon')).toBeInTheDocument()
  })

  it('uses original imageUrl for detail modal and downloads with extension matching Content-Type', async () => {
    mockFetch.mockResolvedValueOnce(
      createJsonResponse({
        images: [
          {
            id: 'img-99',
            imageUrl: '/api/gallery/img-99/image',
            thumbnailUrl: '/api/gallery/img-99/image?w=480',
            prompt: 'Northern lights',
            location: 'Tromso',
            locationLat: null,
            locationLng: null,
            createdAt: '2026-02-05T00:00:00.000Z',
          },
        ],
        total: 1,
        page: 1,
        limit: 12,
        totalPages: 1,
        hasMore: false,
      })
    )

    const createObjectURLMock = jest.fn(() => 'blob:mock-download-url')
    const revokeObjectURLMock = jest.fn()
    Object.defineProperty(window.URL, 'createObjectURL', {
      writable: true,
      value: createObjectURLMock,
    })
    Object.defineProperty(window.URL, 'revokeObjectURL', {
      writable: true,
      value: revokeObjectURLMock,
    })

    let downloadedFilename = ''
    const anchorClickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadedFilename = this.download
      })

    render(<GalleryPage />)

    const gridImg = await screen.findByAltText('AI Generated Image - Tromso')
    expect(gridImg).toHaveAttribute('src', '/api/gallery/img-99/image?w=480')

    // Click card to open detail modal -> modal image uses original imageUrl
    fireEvent.click(gridImg)
    expect(screen.getByText('Work Details')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    const allImgs = screen.getAllByAltText('AI Generated Image - Tromso')
    expect(allImgs).toHaveLength(2)
    expect(allImgs[1]).toHaveAttribute('src', '/api/gallery/img-99/image')

    // Download fetches original imageUrl and resolves .png from Content-Type: image/png
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null),
      },
      blob: async () => new Blob(['png-bytes'], { type: 'image/png' }),
    })

    const downloadButtons = screen.getAllByTitle('Download')
    fireEvent.click(downloadButtons[0])

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/gallery/img-99/image?download=1', expect.objectContaining({ cache: "no-store" }))
      expect(downloadedFilename).toBe('snapthere-img-99.png')
    })

    anchorClickSpy.mockRestore()
  })

  it('keeps a paginated historical record metadata-only and deletes it only after confirmation', async () => {
    const createdAt = '2025-01-01T00:00:00.000Z'
    const message = 'Historical record. The original image is unavailable on this site.'
    const photo = { id: 'normal', location: 'Synthetic Archive', createdAt, imageUrl: '/api/gallery/normal/image' }
    const row = { id: 'record', createdAt, status: 'historical-placeholder' }
    let deleted = false
    mockFetch.mockImplementation(async (url, options) => {
      if (options?.method === 'DELETE') {
        deleted = true
        return createJsonResponse({ success: true, cleanupStatus: 'complete' })
      }
      if (url.includes('page=2')) return createJsonResponse({ images: [row], page: 2, total: 2, hasMore: false })
      return createJsonResponse({ images: [photo], page: 1, total: deleted ? 1 : 2, hasMore: !deleted })
    })

    render(<GalleryPage />)
    await screen.findByText(photo.location)
    fireEvent.click(screen.getByRole('button', { name: 'Load More' }))
    const cardButton = await screen.findByRole('button', { name: message })
    const card = cardButton.closest('.group') as HTMLElement
    expect(within(card).queryByRole('img')).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: /download|retry/i })).not.toBeInTheDocument()
    expect(screen.getByText(/Total\s+2\s+records/i)).toBeInTheDocument()
    fireEvent.click(cardButton)
    const modal = screen.getByTestId('gallery-detail-modal')
    expect(within(modal).getByText(message)).toBeInTheDocument()
    expect(within(modal).queryByRole('img')).not.toBeInTheDocument()
    expect(within(modal).queryByRole('button', { name: /download|retry/i })).not.toBeInTheDocument()
    fireEvent.click(within(modal).getByRole('button', { name: 'Close' }))
    const remove = within(card).getByRole('button', { name: 'Delete' })
    fireEvent.click(remove)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(mockFetch.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false)
    expect(cardButton).toBeInTheDocument()
    fireEvent.click(remove)
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })
      .find(button => button.textContent?.trim() === 'Delete')!)
    await waitFor(() => expect(cardButton).not.toBeInTheDocument())
    expect(mockFetch).toHaveBeenCalledWith('/api/gallery/record', expect.objectContaining({ method: 'DELETE' }))
    expect(await screen.findByText(photo.location)).toBeInTheDocument()
  })

  it('never shows [object Object] on structured delete error and decrements total on successful delete', async () => {
    mockFetch.mockResolvedValueOnce(
      createJsonResponse({
        images: [
          {
            id: 'img-del',
            imageUrl: '/api/gallery/img-del/image',
            thumbnailUrl: '/api/gallery/img-del/image?w=480',
            prompt: 'Prompt 1',
            location: 'Santorini',
            locationLat: null,
            locationLng: null,
            createdAt: '2026-02-01T00:00:00.000Z',
          },
          {
            id: 'img-keep',
            imageUrl: '/api/gallery/img-keep/image',
            thumbnailUrl: '/api/gallery/img-keep/image?w=480',
            prompt: 'Prompt 2',
            location: 'Athens',
            locationLat: null,
            locationLng: null,
            createdAt: '2026-02-02T00:00:00.000Z',
          },
        ],
        total: 5,
        page: 1,
        limit: 12,
        totalPages: 1,
        hasMore: false,
      })
    )

    render(<GalleryPage />)
    expect(await screen.findByText('Santorini')).toBeInTheDocument()
    expect(screen.getByText('Athens')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+5\s+records/i)).toBeInTheDocument()

    // 1. Delete fails with structured error object { code, message }
    mockFetch.mockResolvedValueOnce(
      createJsonResponse(
        {
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: '没有权限执行此操作',
          },
        },
        404
      )
    )

    fireEvent.click(screen.getAllByTitle('Delete')[0])
    const confirmDeleteBtn1 = screen
      .getAllByRole('button', { name: 'Delete' })
      .find((btn) => btn.textContent?.trim() === 'Delete')!
    fireEvent.click(confirmDeleteBtn1)

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith('Deletion could not be confirmed. Please try again later.')
    })
    expect(alertSpy.mock.calls.flat().join(' ')).not.toContain('[object Object]')
    expect(screen.getByText('Santorini')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+5\s+records/i)).toBeInTheDocument()

    // 2. Delete succeeds -> removes Santorini card and decrements total from 5 to 4
    mockFetch.mockResolvedValueOnce(
      createJsonResponse({ success: true, message: '图片删除成功' }, 200)
    ).mockResolvedValueOnce(createJsonResponse({})).mockResolvedValueOnce(createJsonResponse({
      images: [{
        id: 'img-keep', imageUrl: '/api/gallery/img-keep/image', prompt: 'Prompt 2',
        location: 'Athens', createdAt: '2026-02-02T00:00:00.000Z',
      }],
      total: 4, hasMore: false,
    }))

    fireEvent.click(screen.getAllByTitle('Delete')[0])
    const confirmDeleteBtn2 = screen
      .getAllByRole('button', { name: 'Delete' })
      .find((btn) => btn.textContent?.trim() === 'Delete')!
    fireEvent.click(confirmDeleteBtn2)

    await waitFor(() => {
      expect(screen.queryByText('Santorini')).not.toBeInTheDocument()
    })
    expect(await screen.findByText('Athens')).toBeInTheDocument()
    expect(screen.getByText(/Total\s+4\s+records/i)).toBeInTheDocument()
  })

  it('displays portrait, square, landscape, and legacy images with object-contain (no crop/zoom), visible card actions, bounded detail modal, and original downloads', async () => {
    const longLocation =
      'Observation Deck at Shibuya Sky with Very Long Location Name That Wraps Cleanly Across Mobile and Desktop Viewports'
    const longPrompt =
      'Photorealistic portrait travel shot '.repeat(12).trim()

    mockFetch.mockResolvedValueOnce(
      createJsonResponse({
        images: [
          {
            id: 'img-portrait',
            imageUrl: '/api/gallery/img-portrait/image',
            thumbnailUrl: '/api/gallery/img-portrait/image?w=480',
            prompt: longPrompt,
            location: longLocation,
            locationLat: 35.6584,
            locationLng: 139.7022,
            createdAt: '2026-02-10T00:00:00.000Z',
          },
          {
            id: 'img-square',
            imageUrl: '/api/gallery/img-square/image',
            thumbnailUrl: '/api/gallery/img-square/image?w=480',
            prompt: 'Square sample',
            location: 'Kyoto',
            locationLat: 35.0116,
            locationLng: 135.7681,
            createdAt: '2026-02-11T00:00:00.000Z',
          },
          {
            id: 'img-landscape',
            imageUrl: '/api/gallery/img-landscape/image',
            thumbnailUrl: '/api/gallery/img-landscape/image?w=480',
            prompt: 'Landscape sample',
            location: 'Interlaken',
            locationLat: 46.6863,
            locationLng: 7.8632,
            createdAt: '2026-02-12T00:00:00.000Z',
          },
          {
            // Legacy record without thumbnailUrl
            id: 'img-legacy',
            imageUrl: '/api/gallery/img-legacy/image',
            prompt: 'Legacy photo without thumbnailUrl',
            location: 'Reykjavik',
            locationLat: null,
            locationLng: null,
            createdAt: '2025-11-01T00:00:00.000Z',
          },
        ],
        total: 4,
        page: 1,
        limit: 12,
        totalPages: 1,
        hasMore: false,
      })
    )

    const createObjectURLMock = jest.fn(() => 'blob:mock-original-url')
    const revokeObjectURLMock = jest.fn()
    Object.defineProperty(window.URL, 'createObjectURL', {
      writable: true,
      value: createObjectURLMock,
    })
    Object.defineProperty(window.URL, 'revokeObjectURL', {
      writable: true,
      value: revokeObjectURLMock,
    })
    const anchorClickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {})

    render(<GalleryPage />)

    const portraitImg = await screen.findByAltText(`AI Generated Image - ${longLocation}`)
    const squareImg = screen.getByAltText('AI Generated Image - Kyoto')
    const landscapeImg = screen.getByAltText('AI Generated Image - Interlaken')
    const legacyImg = screen.getByAltText('AI Generated Image - Reykjavik')

    // List cards keep square grid slots, contain full image without cover or hover scale
    for (const img of [portraitImg, squareImg, landscapeImg, legacyImg]) {
      expect(img.parentElement).toHaveClass('aspect-square')
      expect(img).toHaveClass('w-full', 'h-full', 'object-contain')
      expect(img).not.toHaveClass('object-cover')
      expect(img).not.toHaveClass('group-hover:scale-105')
      expect(img).toHaveAttribute('loading', 'lazy')
    }

    // Legacy record falls back to imageUrl when thumbnailUrl is omitted
    expect(portraitImg).toHaveAttribute('src', '/api/gallery/img-portrait/image?w=480')
    expect(legacyImg).toHaveAttribute('src', '/api/gallery/img-legacy/image')

    // Card download button is always visible (not inside hover-only opacity-0 overlay)
    const cardDownloadButtons = screen.getAllByTitle('Download')
    expect(cardDownloadButtons).toHaveLength(4)
    expect(cardDownloadButtons[0].closest('.opacity-0')).toBeNull()

    // Downloading from a card requests original imageUrl (never ?w=480)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/jpeg' : null),
      },
      blob: async () => new Blob(['legacy-bytes'], { type: 'image/jpeg' }),
    })
    fireEvent.click(cardDownloadButtons[3])
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/gallery/img-legacy/image?download=1', expect.objectContaining({ cache: "no-store" }))
    })

    // Open detail modal for portrait image
    fireEvent.click(portraitImg)
    const modal = screen.getByTestId('gallery-detail-modal')
    expect(modal).toHaveClass(
      'max-h-[90vh]',
      'supports-[max-height:90dvh]:max-h-[90dvh]',
      'lg:h-[90vh]',
      'lg:supports-[height:90dvh]:h-[90dvh]'
    )

    const modalImg = within(modal).getByAltText(`AI Generated Image - ${longLocation}`)
    expect(modalImg).toHaveAttribute('src', '/api/gallery/img-portrait/image')
    expect(modalImg).toHaveClass(
      'w-auto',
      'h-auto',
      'max-w-full',
      'max-h-[65vh]',
      'lg:max-h-full',
      'object-contain'
    )
    expect(modalImg).not.toHaveClass('object-cover')
    expect(modalImg).not.toHaveClass('lg:max-h-[82vh]')
    expect(modalImg.parentElement).toHaveClass(
      'lg:h-full',
      'lg:min-h-0',
      'lg:overflow-hidden',
      'shrink-0'
    )
    const contentRow = modalImg.parentElement?.parentElement
    expect(contentRow).toHaveClass('flex-1', 'min-h-0', 'overflow-y-auto', 'lg:overflow-hidden')
    const detailColumn = contentRow?.children[1]
    expect(detailColumn).toHaveClass('lg:h-full', 'lg:min-h-0', 'shrink-0', 'lg:shrink')
    expect(detailColumn?.children[0]).toHaveClass('lg:min-h-0', 'lg:overflow-y-auto')
    expect(detailColumn?.children[1]).toHaveClass('shrink-0')

    // Close button lives in fixed visible header and closes the modal
    const closeBtn = within(modal).getByRole('button', { name: 'Close' })
    expect(closeBtn).toBeInTheDocument()

    // Download inside modal fetches original imageUrl (no ?w=480)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      headers: {
        get: (name: string) => (name.toLowerCase() === 'content-type' ? 'image/png' : null),
      },
      blob: async () => new Blob(['portrait-png'], { type: 'image/png' }),
    })
    fireEvent.click(within(modal).getByRole('button', { name: 'Download' }))
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/gallery/img-portrait/image?download=1', expect.objectContaining({ cache: "no-store" }))
    })

    fireEvent.click(closeBtn)
    expect(screen.queryByTestId('gallery-detail-modal')).not.toBeInTheDocument()

    anchorClickSpy.mockRestore()
  })
})
