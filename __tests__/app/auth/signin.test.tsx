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

interface MockSignInResult {
  error?: string
  status?: number
  ok: boolean
  url?: string | null
}

type SignInFn = (
  provider?: string,
  options?: Record<string, unknown>
) => Promise<MockSignInResult | undefined>

const mockSignIn = signIn as unknown as jest.MockedFunction<SignInFn>
const mockGetSession = getSession as jest.MockedFunction<typeof getSession>
const mockUseRouter = useRouter as unknown as jest.Mock
const mockUseSearchParams = useSearchParams as unknown as jest.Mock

describe('SignIn Page (/auth/signin)', () => {
  const originalPublicTwitterEnv = process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH
  const mockPush = jest.fn()

  const clearLocaleCookie = () => {
    document.cookie = 'locale=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
  }

  beforeEach(() => {
    jest.clearAllMocks()
    clearLocaleCookie()
    delete process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH

    mockGetSession.mockResolvedValue(null)
    mockUseRouter.mockReturnValue({
      push: mockPush,
      replace: jest.fn(),
      back: jest.fn(),
      prefetch: jest.fn(),
    })
    mockUseSearchParams.mockReturnValue(new URLSearchParams())
  })

  afterEach(() => {
    jest.restoreAllMocks()
    clearLocaleCookie()
  })

  afterAll(() => {
    if (originalPublicTwitterEnv === undefined) {
      delete process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH
    } else {
      process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH = originalPublicTwitterEnv
    }
  })

  describe('Twitter Sign-In Button Visibility', () => {
    it('hides Twitter button by default and keeps Google and Email sign-in visible', async () => {
      render(<SignIn />)

      expect(screen.getByRole('link', { name: 'SnapThere' })).toHaveAttribute('href', '/')
      expect(
        await screen.findByRole('button', { name: /Sign in with Google/i })
      ).toBeInTheDocument()
      expect(
        screen.getByRole('button', { name: /Sign in with Email/i })
      ).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Twitter/i })
      ).not.toBeInTheDocument()
    })

    it('hides Twitter button when NEXT_PUBLIC_ENABLE_TWITTER_AUTH is "false"', () => {
      process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH = 'false'

      render(<SignIn />)

      expect(
        screen.queryByRole('button', { name: /Twitter/i })
      ).not.toBeInTheDocument()
    })

    it('renders Twitter button and triggers signIn("twitter") when NEXT_PUBLIC_ENABLE_TWITTER_AUTH is "true"', async () => {
      process.env.NEXT_PUBLIC_ENABLE_TWITTER_AUTH = 'true'
      mockSignIn.mockResolvedValue(undefined)

      render(<SignIn />)

      const twitterButton = screen.getByRole('button', {
        name: /Sign in with Twitter/i,
      })
      expect(twitterButton).toBeInTheDocument()

      fireEvent.click(twitterButton)

      await waitFor(() => {
        expect(mockSignIn).toHaveBeenCalledWith('twitter', {
          callbackUrl: '/create',
          redirect: true,
        })
      })
    })
  })

  describe('URL ?error= Alert Banner (Bilingual)', () => {
    it('does not render an alert when ?error is absent or empty', () => {
      mockUseSearchParams.mockReturnValue(new URLSearchParams('error='))

      render(<SignIn />)

      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it.each([
      [
        'OAuthCallback',
        'Sign-in callback failed. Please try again or use another sign-in method.',
      ],
      [
        'OAuthAccountNotLinked',
        'This email is already linked to another sign-in method. Please sign in with your original provider.',
      ],
      [
        'AccessDenied',
        'Access denied. You do not have permission to sign in.',
      ],
    ])(
      'displays readable English error alert for ?error=%s',
      (errorCode, expectedMessage) => {
        mockUseSearchParams.mockReturnValue(
          new URLSearchParams(`error=${errorCode}`)
        )

        render(<SignIn />)

        const alert = screen.getByRole('alert')
        expect(alert).toHaveTextContent(expectedMessage)
        expect(alert.textContent).not.toContain('auth.error.')
      }
    )

    it('displays readable Chinese error alert when locale cookie is zh', async () => {
      document.cookie = 'locale=zh; path=/'
      mockUseSearchParams.mockReturnValue(
        new URLSearchParams('error=OAuthCallback')
      )

      render(<SignIn />)

      const alert = await screen.findByRole('alert')
      await waitFor(() => {
        expect(alert).toHaveTextContent(
          '第三方登录回调失败，请重试或改用其他登录方式。'
        )
      })
    })

    it.each(['UnknownCustomError', 'toString', 'constructor'])(
      'falls back safely to generic error message for unmapped code %s',
      (errorCode) => {
        mockUseSearchParams.mockReturnValue(
          new URLSearchParams(`error=${errorCode}`)
        )

        render(<SignIn />)

        const alert = screen.getByRole('alert')
        expect(alert).toHaveTextContent('Sign-in failed. Please try again.')
        expect(alert).not.toHaveTextContent(errorCode)
      }
    )
  })

  describe('Email Magic Link & OAuth Error Handling', () => {
    it('shows error alert and stays on form when email signIn returns ok: false', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockSignIn.mockResolvedValue({
        ok: false,
        error: 'EmailSignin',
        status: 500,
        url: null,
      })

      render(<SignIn />)

      const emailInput = screen.getByPlaceholderText(/Enter your email address/i)
      fireEvent.change(emailInput, { target: { value: 'user@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /Sign in with Email/i }))

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent(
        'Failed to send the sign-in email. Please check your email address or try again later.'
      )
      expect(screen.queryByText('Email Sent')).not.toBeInTheDocument()
    })

    it('shows error alert when email signIn returns ok: true with a non-empty error or returns undefined', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockSignIn.mockResolvedValueOnce({
        ok: true,
        error: 'EmailSignin',
        status: 200,
        url: null,
      })

      render(<SignIn />)

      const emailInput = screen.getByPlaceholderText(/Enter your email address/i)
      fireEvent.change(emailInput, { target: { value: 'user@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /Sign in with Email/i }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Failed to send the sign-in email. Please check your email address or try again later.'
      )
      expect(screen.queryByText('Email Sent')).not.toBeInTheDocument()

      mockSignIn.mockResolvedValueOnce(undefined)
      fireEvent.click(screen.getByRole('button', { name: /Sign in with Email/i }))

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Failed to send the sign-in email. Please check your email address or try again later.'
      )
    })

    it('shows error alert and resets loading state when email signIn rejects', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockSignIn.mockRejectedValue(new Error('Network failure'))

      render(<SignIn />)

      const emailInput = screen.getByPlaceholderText(/Enter your email address/i)
      fireEvent.change(emailInput, { target: { value: 'user@example.com' } })
      const submitButton = screen.getByRole('button', {
        name: /Sign in with Email/i,
      })
      fireEvent.click(submitButton)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Failed to send the sign-in email. Please check your email address or try again later.'
      )
      expect(submitButton).not.toBeDisabled()
      expect(screen.queryByText('Email Sent')).not.toBeInTheDocument()
    })

    it('transitions to Email Sent card and clears prior URL error when email signIn succeeds', async () => {
      mockUseSearchParams.mockReturnValue(
        new URLSearchParams('error=OAuthCallback')
      )
      mockSignIn.mockResolvedValue({
        ok: true,
        error: undefined,
        status: 200,
        url: 'http://localhost:3000/create',
      })

      render(<SignIn />)

      expect(screen.getByRole('alert')).toBeInTheDocument()

      const emailInput = screen.getByPlaceholderText(/Enter your email address/i)
      fireEvent.change(emailInput, { target: { value: 'user@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: /Sign in with Email/i }))

      expect(await screen.findByText('Email Sent')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(mockSignIn).toHaveBeenCalledWith('email', {
        email: 'user@example.com',
        callbackUrl: '/create',
        redirect: false,
      })
    })

    it('triggers signIn("google") on click and displays alert if Google signIn throws', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => {})
      mockSignIn.mockRejectedValueOnce(new Error('OAuth init error'))

      render(<SignIn />)

      const googleButton = screen.getByRole('button', {
        name: /Sign in with Google/i,
      })
      fireEvent.click(googleButton)

      await waitFor(() => {
        expect(mockSignIn).toHaveBeenCalledWith('google', {
          callbackUrl: '/create',
          redirect: true,
        })
      })

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Unable to start sign-in with the third-party provider. Please try again.'
      )
      expect(googleButton).not.toBeDisabled()
    })
  })
})
