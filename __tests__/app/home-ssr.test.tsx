import { renderToString } from 'react-dom/server';

jest.mock('@/components/ui/user-avatar', () => ({
  UserAvatar: () => <span>Avatar</span>,
}));

jest.mock('@/components/ui/language-switcher', () => ({
  LanguageSwitcher: () => <span>Language</span>,
}));

import fs from 'fs';
import path from 'path';
import Home from '@/app/page';

// 英文模式下允许出现的唯一中文字符：无（语言切换器已 mock，业务文案不得残留中文）
const CJK_PATTERN = /[\u3400-\u9fff]/;

describe('Home server rendering', () => {
  const html = renderToString(<Home />);

  it('renders the full English hero and all six sections before hydration', () => {
    expect(html).toContain('<h1');
    expect(html).toContain('One selfie. Photographed anywhere on Earth.');
    expect(html).toContain('Create with Paris →');
    expect(html).toContain('Try Free');
    expect(html).toContain('Skip the copy. Look at the pixels.');
    expect(html).toContain('No more plastic AI look.');
    expect(html).toContain('Pick a spot on the map where you want to stand.');
    expect(html).toContain('Three steps from selfie to location shot.');
    expect(html).toContain('Looks real, because the details hold up.');
    expect(html).toContain('What People Say');
    expect(html).not.toContain('Loading...');
  });

  it('does not render the CONCEPT label and uses the SnapThere brand with the 2026 copyright', () => {
    expect(html).not.toContain('CONCEPT');
    expect(html).not.toContain('SnapHere');
    expect(html).toContain('SnapThere');
    expect(html).toContain('SnapThere · snapthere.app ·');
    expect(html).toContain('© 2026 SnapThere. All rights reserved.');
    expect(html).not.toContain('© 2025');
  });

  it('references every local showcase photo and no external image hosts', () => {
    const sources = Array.from(html.matchAll(/\/_next\/image\?url=([^"&]+)/g)).map((match) =>
      decodeURIComponent(match[1])
    );
    const unique = new Set(sources);
    [
      'before-female-bedroom.jpg',
      'after-female-paris.jpg',
      'after-female-tokyo.jpg',
      'after-female-santorini.jpg',
      'after-female-swiss.jpg',
      'before-male-livingroom.jpg',
      'after-male-venice.jpg',
      'gallery-kyoto-couple.jpg',
      'gallery-iceland-aurora.jpg',
    ].forEach((file) => {
      expect(unique.has(`/images/showcase/${file}`)).toBe(true);
    });
    expect(html).not.toContain('file://');
    expect(html).not.toMatch(/https?:\/\/[^\s"\\\\<]+\.(jpg|jpeg|png|webp)/i);
  });

  it('renders destination CTAs that carry the destination parameter and real footer links', () => {
    expect(html).toContain('href="/create?dest=paris"');
    expect(html).toContain('href="/create?dest=kyoto"');
    expect(html).toContain('href="/create?dest=iceland"');
    expect(html).toContain('href="/#compare"');
    expect(html).toContain('href="/#gallery"');
    expect(html).toContain('href="/#map"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/contact"');
    expect(html).toContain('href="/gallery"');
  });

  it('contains no Chinese characters in English mode', () => {
    // 去掉图片 URL 编码后检查可见文本
    expect(CJK_PATTERN.test(html)).toBe(false);
  });

  it('never imports mapbox-gl in homepage source files', () => {
    const dir = path.join(process.cwd(), 'src/components/landing');
    const files = [...fs.readdirSync(dir).map((name: string) => path.join(dir, name)), path.join(process.cwd(), 'src/app/page.tsx')];
    files.filter((file) => /\.(tsx|ts)$/.test(file)).forEach((file) => {
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(/from\s+['"]mapbox-gl/);
    });
  });
});
