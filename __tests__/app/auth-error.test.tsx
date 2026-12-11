import { renderToStaticMarkup } from 'react-dom/server';
import type { Locale } from '@/lib/i18n';

jest.mock('@/lib/locale-server', () => ({
  getServerLocale: jest.fn(),
}));

jest.mock('@/components/ui/language-switcher', () => ({
  LanguageSwitcher: () => <span>Language</span>,
}));

import AuthError, { metadata } from '@/app/auth/error/page';
import { getServerLocale } from '@/lib/locale-server';

const mockGetServerLocale = getServerLocale as jest.MockedFunction<typeof getServerLocale>;

async function renderErrorPage(error: string | null, locale: Locale) {
  mockGetServerLocale.mockResolvedValue(locale);
  const page = await AuthError({
    searchParams: Promise.resolve(error ? { error } : {}),
  });
  return renderToStaticMarkup(page);
}

describe('/auth/error', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders English copy by default', async () => {
    const html = await renderErrorPage('AccessDenied', 'en');

    expect(metadata.title).toBe('Sign-in error · SnapThere');
    expect(html).toContain('SnapThere');
    expect(html).toContain('href="/"');
    expect(html).toContain('Sign-in failed');
    expect(html).toContain('Access denied');
    expect(html).toContain('Error code');
    expect(html).toContain('AccessDenied');
    expect(html).toContain('Try again');
    expect(html).toContain('Back to Home');
    expect(html).toContain('contact us');
    expect(html).toContain('href="/contact"');
    expect(html).not.toContain('访问被拒绝');
  });

  it('renders Chinese copy when the locale is zh', async () => {
    const html = await renderErrorPage('AccessDenied', 'zh');

    expect(html).toContain('登录失败');
    expect(html).toContain('访问被拒绝');
    expect(html).toContain('错误代码');
    expect(html).toContain('重新登录');
    expect(html).toContain('联系我们');
    expect(html).toContain('href="/contact"');
  });

  it('renders the unknown message without an error code block', async () => {
    const html = await renderErrorPage(null, 'en');

    expect(html).toContain('An unknown error occurred');
    expect(html).not.toContain('Error code');
  });
});
