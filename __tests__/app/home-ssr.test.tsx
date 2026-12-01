import { renderToString } from 'react-dom/server';

jest.mock('@/components/ui/user-avatar', () => ({
  UserAvatar: () => <span>Avatar</span>,
}));

jest.mock('@/components/ui/language-switcher', () => ({
  LanguageSwitcher: () => <span>Language</span>,
}));

import Home from '@/app/page';

describe('Home server rendering', () => {
  it('renders the full English hero before hydration', () => {
    const html = renderToString(<Home />);

    expect(html).toContain('<h1');
    expect(html).toContain('Anywhere, Everywhere.');
    expect(html).toContain('One snap. AI does the rest.');
    expect(html).toContain('Try Free Now');
    expect(html).toContain('Three Steps to Time Travel');
    expect(html).toContain('AI Travel Image Generation');
    expect(html).toContain('Generate Your First AI Travel Photo');
    expect(html).not.toContain('Loading...');
  });
});
