import { render, screen } from '@testing-library/react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import SettingsPage from '@/app/settings/page'
import { useTranslation } from '@/hooks/use-translation'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import { t as translate, type Locale } from '@/lib/i18n'

jest.mock('next-auth/react', () => ({
  useSession: jest.fn(),
  signOut: jest.fn(),
}))
jest.mock('next/navigation', () => ({ useRouter: jest.fn() }))
jest.mock('@/hooks/use-translation', () => ({ useTranslation: jest.fn() }))
jest.mock('@/components/ui/confirm-dialog', () => ({ useConfirmDialog: jest.fn() }))

const mockUseSession = useSession as jest.MockedFunction<typeof useSession>
const mockUseRouter = useRouter as jest.MockedFunction<typeof useRouter>
const mockUseTranslation = useTranslation as jest.MockedFunction<typeof useTranslation>
const mockUseConfirmDialog = useConfirmDialog as jest.MockedFunction<typeof useConfirmDialog>

function setupLocale(locale: Locale) {
  mockUseTranslation.mockReturnValue({
    locale,
    t: (key: string) => translate(key, locale),
    setLocale: jest.fn(),
    isHydrated: true,
    isInitialized: true,
  })
}

describe('SettingsPage provider badge', () => {
  const originalFetch = global.fetch

  beforeEach(() => {
    jest.clearAllMocks()
    global.fetch = jest.fn().mockImplementation((input: string | URL | Request) => {
      const url = String(input)
      if (url === '/api/user/stats') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ totalImages: 0, dailyUsage: 0, dailyLimit: 100 }),
        })
      }
      if (url === '/api/user/provider') {
        return Promise.resolve({
          ok: true,
          json: async () => ({ provider: 'email' }),
        })
      }
      return Promise.resolve({ ok: false })
    }) as unknown as typeof fetch

    mockUseSession.mockReturnValue({
      data: {
        user: {
          id: 'user-1',
          name: 'Test User',
          email: 'user@example.com',
          image: null,
        },
        expires: '2099-01-01',
      },
      status: 'authenticated',
    } as never)
    mockUseRouter.mockReturnValue({ push: jest.fn() } as never)
    mockUseConfirmDialog.mockReturnValue({
      showConfirm: jest.fn(),
      ConfirmDialog: () => null,
    } as never)
  })

  afterEach(() => {
    global.fetch = originalFetch
  })

  it('shows the Chinese email badge when the provider is email', async () => {
    setupLocale('zh')

    render(<SettingsPage />)

    expect(await screen.findByText('邮箱账户')).toBeInTheDocument()
    expect(global.fetch).toHaveBeenCalledWith('/api/user/provider')
  })

  it('shows the English email badge when the provider is email', async () => {
    setupLocale('en')

    render(<SettingsPage />)

    expect(await screen.findByText('Email Account')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'SnapThere' })).toHaveAttribute('href', '/')
  })
})
