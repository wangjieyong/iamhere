import React from 'react'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { useSearchParams } from 'next/navigation'
import CreatePage from '@/app/create/page'
import { isMapboxConfigured, type Location } from '@/lib/mapbox'

jest.mock('mapbox-gl/dist/mapbox-gl.css', () => ({}), { virtual: true })

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  signOut: jest.fn(),
}))

const mockPush = jest.fn()
const mockUseSearchParams = useSearchParams as unknown as jest.Mock

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({
    push: mockPush,
    replace: jest.fn(),
    back: jest.fn(),
    forward: jest.fn(),
    refresh: jest.fn(),
    prefetch: jest.fn(),
  })),
  useSearchParams: jest.fn(() => new URLSearchParams()),
}))

jest.mock('@/lib/mapbox', () => {
  const actual = jest.requireActual('@/lib/mapbox')
  return {
    ...actual,
    isMapboxConfigured: jest.fn(() => true),
  }
})

const TEST_LOCATION: Location = {
  lat: 48.8584,
  lng: 2.2945,
  name: 'Eiffel Tower',
  address: 'Eiffel Tower, Paris, France',
}

jest.mock('@/components/ui/image-upload', () => ({
  ImageUpload: ({
    onImageSelect,
    onImageRemove,
    selectedImage,
  }: {
    onImageSelect: (file: File) => void
    onImageRemove: () => void
    selectedImage?: File
  }) => (
    <div>
      <div data-testid="selected-image">{selectedImage ? selectedImage.name : 'none'}</div>
      <button
        type="button"
        onClick={() =>
          onImageSelect(
            new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'portrait-768x1024.jpg', {
              type: 'image/jpeg',
            })
          )
        }
      >
        Mock Upload Portrait
      </button>
      <button
        type="button"
        onClick={() =>
          onImageSelect(
            new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'landscape-1024x576.png', {
              type: 'image/png',
            })
          )
        }
      >
        Mock Upload Landscape
      </button>
      <button type="button" onClick={onImageRemove}>
        Mock Remove Image
      </button>
    </div>
  ),
}))

jest.mock('@/components/ui/map-selector', () => ({
  MapSelector: ({
    onLocationSelect,
    selectedLocation,
  }: {
    onLocationSelect: (location: Location | null) => void
    selectedLocation?: Location
  }) => (
    <div>
      <div data-testid="selected-location">
        {selectedLocation ? selectedLocation.address : 'none'}
      </div>
      <button type="button" onClick={() => onLocationSelect(TEST_LOCATION)}>
        Mock Pick Location
      </button>
    </div>
  ),
}))

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>
const mockIsMapboxConfigured = isMapboxConfigured as jest.MockedFunction<
  typeof isMapboxConfigured
>

function mockAuthenticated() {
  mockUseSession.mockReturnValue({
    data: {
      user: { id: 'user-1', name: 'Traveler', email: 'traveler@example.com' },
      expires: '2099-01-01',
    },
    status: 'authenticated',
    update: jest.fn(),
  } as unknown as ReturnType<typeof useSession>)
}

function createJsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }
}

describe('CreatePage aspect ratio selector and uncropped comparison view', () => {
  let mockFetch: jest.Mock
  let createObjectURLMock: jest.Mock
  let revokeObjectURLMock: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    mockAuthenticated()
    mockIsMapboxConfigured.mockReturnValue(true)
    mockUseSearchParams.mockReturnValue(new URLSearchParams())

    mockFetch = jest.fn()
    global.fetch = mockFetch as unknown as typeof fetch

    createObjectURLMock = jest.fn(() => 'blob:mock-object-url')
    revokeObjectURLMock = jest.fn()
    Object.defineProperty(window.URL, 'createObjectURL', {
      writable: true,
      value: createObjectURLMock,
    })
    Object.defineProperty(window.URL, 'revokeObjectURL', {
      writable: true,
      value: revokeObjectURLMock,
    })

    jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    document.cookie = 'locale=en; path=/'
    jest.restoreAllMocks()
  })

  it('renders native radio group with legend, four options, decorative frames, and defaults to auto in English and Chinese', async () => {
    const { unmount } = render(<CreatePage />)

    const groupEn = screen.getByRole('group', { name: 'Aspect Ratio' })
    const radiosEn = within(groupEn).getAllByRole('radio')
    expect(radiosEn).toHaveLength(4)
    expect(radiosEn.map((r) => (r as HTMLInputElement).value)).toEqual([
      'auto',
      '3:4',
      '1:1',
      '16:9',
    ])
    expect(within(groupEn).getByRole('radio', { name: /Auto.*Smart fit/i })).toBeChecked()
    expect(within(groupEn).getByRole('radio', { name: /3:4.*Portrait/i })).not.toBeChecked()
    expect(within(groupEn).getByRole('radio', { name: /1:1.*Square/i })).not.toBeChecked()
    expect(within(groupEn).getByRole('radio', { name: /16:9.*Widescreen/i })).not.toBeChecked()

    // Decorative preview frames are aria-hidden
    expect(groupEn.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(4)

    unmount()

    document.cookie = 'locale=zh; path=/'
    render(<CreatePage />)

    await waitFor(() => {
      expect(screen.getByRole('group', { name: '画幅比例' })).toBeInTheDocument()
    })
    const groupZh = screen.getByRole('group', { name: '画幅比例' })
    expect(within(groupZh).getByRole('radio', { name: /自动.*智能适配构图/ })).toBeChecked()
    expect(within(groupZh).getByRole('radio', { name: /3:4.*竖版旅拍/ })).not.toBeChecked()
    expect(within(groupZh).getByRole('radio', { name: /1:1.*方形构图/ })).not.toBeChecked()
    expect(within(groupZh).getByRole('radio', { name: /16:9.*电影横幅/ })).not.toBeChecked()
  })

  it('omits aspectRatio from FormData when auto is selected, disables radio group while generating, and renders uncropped comparison', async () => {
    let resolveGenerate!: (value: unknown) => void
    mockFetch.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveGenerate = resolve
      })
    )

    render(<CreatePage />)
    fireEvent.click(screen.getByRole('button', { name: 'Mock Upload Portrait' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mock Pick Location' }))

    const generateBtn = screen.getByRole('button', { name: /Start Generation/i })
    fireEvent.click(generateBtn)

    // Radio group is disabled while request is in flight
    const group = screen.getByRole('group', { name: 'Aspect Ratio' }) as HTMLFieldSetElement
    expect(group).toBeDisabled()
    within(group)
      .getAllByRole('radio')
      .forEach((radio) => expect(radio).toBeDisabled())

    expect(mockFetch).toHaveBeenCalledTimes(1)
    const [url, options] = mockFetch.mock.calls[0]
    expect(url).toBe('/api/generate')
    const submittedFormData = options.body as FormData
    expect(submittedFormData.has('aspectRatio')).toBe(false)

    resolveGenerate(
      createJsonResponse({
        success: true,
        id: 'img-auto-1',
        imageUrl: 'data:image/png;base64,ZmFrZS1hdXRv',
        prompt: 'Travel photo',
        remainingUsage: 99,
        generatedImage: { id: 'img-auto-1' },
      })
    )

    const originalImg = await screen.findByAltText('Original Image')
    const generatedImg = screen.getByAltText('AI Generated Image')

    // Neither comparison image nor its wrapper uses aspect-square or object-cover
    expect(originalImg).toHaveClass('object-contain', 'max-h-[70vh]', 'w-full', 'h-auto')
    expect(originalImg).not.toHaveClass('object-cover')
    expect(originalImg.parentElement).not.toHaveClass('aspect-square')

    expect(generatedImg).toHaveClass('object-contain', 'max-h-[70vh]', 'w-full', 'h-auto')
    expect(generatedImg).not.toHaveClass('object-cover')
    expect(generatedImg.parentElement).not.toHaveClass('aspect-square')
    expect(generatedImg).toHaveAttribute('src', 'data:image/png;base64,ZmFrZS1hdXRv')
  })

  it.each([
    ['3:4', /3:4.*Portrait/i, 'Mock Upload Landscape'],
    ['1:1', /1:1.*Square/i, 'Mock Upload Portrait'],
    ['16:9', /16:9.*Widescreen/i, 'Mock Upload Portrait'],
  ] as const)(
    'submits explicit aspectRatio=%s once, supports original download, and resets to auto on Create Again',
    async (ratio, radioPattern, uploadButtonLabel) => {
      mockFetch
        .mockResolvedValueOnce(
          createJsonResponse({
            success: true,
            id: `img-${ratio}`,
            imageUrl: 'data:image/jpeg;base64,ZmFrZS1pbWFnZQ==',
            prompt: 'Travel photo',
            remainingUsage: 98,
            generatedImage: { id: `img-${ratio}` },
          })
        )
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          blob: async () => new Blob(['original-jpeg-bytes'], { type: 'image/jpeg' }),
        })

      let downloadedFilename = ''
      const anchorClickSpy = jest
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(function (this: HTMLAnchorElement) {
          downloadedFilename = this.download
        })

      render(<CreatePage />)
      fireEvent.click(screen.getByRole('button', { name: uploadButtonLabel }))
      fireEvent.click(screen.getByRole('button', { name: 'Mock Pick Location' }))

      const targetRadio = screen.getByRole('radio', { name: radioPattern })
      targetRadio.focus()
      fireEvent.click(targetRadio)
      expect(targetRadio).toBeChecked()

      fireEvent.click(screen.getByRole('button', { name: /Start Generation/i }))

      await screen.findByAltText('AI Generated Image')

      const submittedFormData = mockFetch.mock.calls[0][1].body as FormData
      expect(submittedFormData.getAll('aspectRatio')).toEqual([ratio])

      // Verify original image download fetches generatedImage.url directly
      fireEvent.click(screen.getByRole('button', { name: /Download Image/i }))
      await waitFor(() => {
        expect(mockFetch).toHaveBeenNthCalledWith(2, 'data:image/jpeg;base64,ZmFrZS1pbWFnZQ==')
        expect(downloadedFilename).toMatch(/\.jpg$/)
      })

      // Click Create Again -> resets image, location, and aspect ratio back to auto
      fireEvent.click(screen.getByRole('button', { name: /Create Again/i }))
      expect(screen.getByTestId('selected-image')).toHaveTextContent('none')
      expect(screen.getByTestId('selected-location')).toHaveTextContent('none')
      expect(screen.getByRole('radio', { name: /Auto.*Smart fit/i })).toBeChecked()

      anchorClickSpy.mockRestore()
    }
  )

  it('displays localized INVALID_ASPECT_RATIO error and preserves the selected aspect ratio on failure', async () => {
    mockFetch.mockResolvedValueOnce(
      createJsonResponse(
        {
          success: false,
          error: {
            code: 'INVALID_ASPECT_RATIO',
            message: '不支持的画幅比例，请选择 3:4、1:1 或 16:9',
          },
        },
        400
      )
    )

    render(<CreatePage />)
    fireEvent.click(screen.getByRole('button', { name: 'Mock Upload Portrait' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mock Pick Location' }))

    const portraitRadio = screen.getByRole('radio', { name: /3:4.*Portrait/i })
    fireEvent.click(portraitRadio)
    expect(portraitRadio).toBeChecked()

    fireEvent.click(screen.getByRole('button', { name: /Start Generation/i }))

    expect(
      await screen.findByText('Unsupported aspect ratio. Choose 3:4, 1:1 or 16:9.')
    ).toBeInTheDocument()
    expect(portraitRadio).toBeChecked()
  })
})
