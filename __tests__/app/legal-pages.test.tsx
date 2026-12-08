import { renderToStaticMarkup } from 'react-dom/server';
import type { Locale } from '@/lib/i18n';

jest.mock('@/lib/locale-server', () => ({
  getServerLocale: jest.fn(),
}));

jest.mock('@/components/ui/language-switcher', () => ({
  LanguageSwitcher: () => <span>Language</span>,
}));

import TermsPage from '@/app/terms/page';
import PrivacyPage from '@/app/privacy/page';
import ContactPage from '@/app/contact/page';
import { getServerLocale } from '@/lib/locale-server';

const mockGetServerLocale = getServerLocale as jest.MockedFunction<typeof getServerLocale>;

async function render(page: () => Promise<React.ReactElement>, locale: Locale) {
  mockGetServerLocale.mockResolvedValue(locale);
  return renderToStaticMarkup(await page());
}

describe('legal and contact pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('English (default)', () => {
    it('renders the Terms of Service with the required sections', async () => {
      const html = await render(TermsPage, 'en');

      expect(html).toContain('Terms of Service');
      expect(html).toContain('snapthere.app');
      expect(html).toContain('Accounts and OAuth Sign-In');
      expect(html).toContain('Your Content and Permission to Process It');
      expect(html).toContain('AI-Generated Content');
      expect(html).toContain('Acceptable Use');
      expect(html).toContain('Limitation of Liability');
      // 品牌统一：SnapThere + © 2026，且无旧品牌残留
      expect(html).toContain('© 2026 SnapThere. All rights reserved.');
      expect(html).not.toContain('SnapHere');
      expect(html).not.toContain('© 2025');
      expect(html).toContain('/contact');
      expect(html.match(/<h1/g)).toHaveLength(1);
    });

    it('renders the Privacy Policy with data, location, and deletion sections', async () => {
      const html = await render(PrivacyPage, 'en');

      expect(html).toContain('Privacy Policy');
      expect(html).toContain('snapthere.app');
      expect(html).toContain('OAuth profile data');
      expect(html).toContain('Uploaded photos, prompts, and selected locations');
      expect(html).toContain('Mapbox');
      expect(html).toContain('Account and Data Deletion');
      expect(html).toContain('Your Rights');
      expect(html.match(/<h1/g)).toHaveLength(1);
    });

    it('renders the Contact page with monitored mailboxes and no form', async () => {
      const html = await render(ContactPage, 'en');

      expect(html).toContain('Contact Us');
      expect(html).toContain('support@snapthere.app');
      expect(html).toContain('privacy@snapthere.app');
      expect(html).toContain('mailto:support@snapthere.app');
      expect(html).toContain('mailto:privacy@snapthere.app');
      expect(html).toContain('Delete Your Account or Data');
      expect(html).toContain('Sign-In Help');
      expect(html).not.toContain('<form');
      expect(html.match(/<h1/g)).toHaveLength(1);
    });
  });

  describe('Chinese (locale=zh)', () => {
    it('renders the Terms of Service in Chinese', async () => {
      const html = await render(TermsPage, 'zh');

      expect(html).toContain('服务条款');
      expect(html).toContain('账号与 OAuth 登录');
      expect(html).toContain('可接受使用');
      expect(html).toContain('责任限制');
    });

    it('renders the Privacy Policy in Chinese', async () => {
      const html = await render(PrivacyPage, 'zh');

      expect(html).toContain('隐私政策');
      expect(html).toContain('OAuth 资料');
      expect(html).toContain('账号与数据删除');
      expect(html).toContain('您的权利');
    });

    it('renders the Contact page in Chinese', async () => {
      const html = await render(ContactPage, 'zh');

      expect(html).toContain('联系我们');
      expect(html).toContain('支持');
      expect(html).toContain('隐私');
      expect(html).toContain('support@snapthere.app');
      expect(html).toContain('privacy@snapthere.app');
    });
  });
});
