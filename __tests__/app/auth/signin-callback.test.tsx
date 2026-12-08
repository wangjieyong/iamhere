import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { signIn, getSession } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import SignIn from '@/app/auth/signin/page'

jest.mock('next-auth/react', () => ({
  signIn: jest.fn(),
  getSession: jest.fn(),
}))

jest.mock('next/navigation', () => ({
  useRouter: jest.fn(),
  useSearchParams: jest.fn(),
}))

type SignInFn = (
  provider?: string,
  options?: Record<string, unknown>
) => Promise<{ ok: boolean; error?: string; url?: string | null } | undefined>

const mockSignIn = signIn as unknown as jest.MockedFunction<SignInFn>
const mockGetSession = getSession as jest.MockedFunction<typeof getSession>
const mockUseRouter = useRouter as unknown as jest.Mock
const mockUseSearchParams = useSearchParams as unknown as jest.Mock

describe('SignIn safe callbackUrl (AC-4)', () => {
  const mockPush = jest.fn()

  const renderWithCallback = (callbackUrl: string | null) => {
    mockUseSearchParams.mockReturnValue(
      new URLSearchParams(callbackUrl === null ? '' : `callbackUrl=${encodeURIComponent(callbackUrl)}`)
    )
    return render(<SignIn />)
  }

  beforeEach(() => {
    jest.clearAllMocks()
    document.cookie = 'locale=en; path=/'
    delete process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH
    mockGetSession.mockResolvedValue(null)
    mockUseRouter.mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      back: jest.fn(),
      prefetch: jest.fn(),
    })
  })

  it('passes a site-relative callbackUrl with query string to Google, Twitter and Email sign-in', async () => {
    process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH = 'true'
    mockSignIn.mockResolvedValue({ ok: true, error: undefined, url: null })
    renderWithCallback('/create?dest=paris')

    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }))
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Twitter/i }))
    fireEvent.change(screen.getByPlaceholderText(/Enter your email address/i), {
      target: { value: 'user@example.com' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Sign in with Email/i }))

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('google', {
        callbackUrl: '/create?dest=paris',
        redirect: true,
      })
    })
    expect(mockSignIn).toHaveBeenCalledWith('twitter', {
      callbackUrl: '/create?dest=paris',
      redirect: true,
    })
    expect(mockSignIn).toHaveBeenCalledWith('email', {
      email: 'user@example.com',
      callbackUrl: '/create?dest=paris',
      redirect: false,
    })
  })

  it('redirects an already signed-in user to the safe callbackUrl', async () => {
    mockGetSession.mockResolvedValue({
      user: { email: 'traveler@example.com' },
      expires: '2099-01-01',
    } as unknown as Awaited<ReturnType<typeof getSession>>)
    renderWithCallback('/create?dest=kyoto')

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith('/create?dest=kyoto')
    })
  })

  it.each([
    ['https://evil.com', '/create'],
    ['//evil.com', '/create'],
    [null, '/create'],
  ])('falls back to /create when callbackUrl is %p', async (callbackUrl, expected) => {
    mockSignIn.mockResolvedValue(undefined)
    renderWithCallback(callbackUrl)

    fireEvent.click(screen.getByRole('button', { name: /Sign in with Google/i }))

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('google', { callbackUrl: expected, redirect: true })
    })
  })
})
