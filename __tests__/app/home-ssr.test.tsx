import { renderToString } from 'react-dom/server';

jest.mock('@/components/ui/user-avatar', () => ({
  UserAvatar: () => <span>Avatar</span>,
}));

jest.mock('@/components/ui/language-switcher', () => ({
  LanguageSwitcher: () => <span>Language</span>,
}));

import fs from 'fs';
import path from 'path';
import Home, { generateMetadata } from '@/app/page';

// 英文模式下允许出现的唯一中文字符：无（语言切换器已 mock，业务文案不得残留中文）
const CJK_PATTERN = /[\u3400-\u9fff]/;

const read = (relative: string) => fs.readFileSync(path.join(process.cwd(), relative), 'utf8');

describe('Home server rendering', () => {
  const rawHtml = renderToString(<Home />);
  // React 在相邻文本 / 元素之间插入注释分隔，断言可见文本前先移除
  const html = rawHtml.replace(/<!-- -->/g, '');

  it('renders the full English hero and all six sections before hydration', () => {
    expect(html).toContain('<h1');
    const heroTitle = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
    expect(heroTitle).not.toBeNull();
    expect(heroTitle![1].replace(/<[^>]+>/g, '')).toBe('One selfie. Photographed anywhere on Earth.');
    expect(heroTitle![1]).toContain('<span class="gradientText">anywhere on Earth</span>');
    expect(html).toContain('href="/create"');
    expect(html).toContain('One selfie. Photographed ');
    expect(html).toContain('AI Real-Location Travel Photography · Any Coordinate');
    expect(html).toContain('Pick a destination to preview the exact same person');
    expect(html).toContain('48.8606° N, 2.3376° E · 35mm f/1.8');
    expect(html).toContain('AFTER · Real Scene');
    expect(html).toContain('Create in Paris →');
    expect(html).toContain('Try Free');
    expect(html).toContain('Your real face. Re-lit for any corner of the world.');
    expect(html).toContain('AFTER · Venice Grand Canal Dusk');
    expect(html).toContain('Shot like a 35mm camera, never looks AI-generated');
    expect(html).toContain('Not just presets. Pick any street corner on Earth.');
    expect(html).toContain('From bedroom selfie to travel gallery in under a minute');
    expect(html).toContain('35.6595° N, 139.7004° E');
    expect(html).toContain('Your next travel shot, no leave or flight needed');
    expect(html).toContain('Generate my first travel shot →');
    expect(html).not.toContain('Loading...');
  });

  it('does not render the CONCEPT label and uses the SnapThere brand with the 2026 copyright', () => {
    expect(html).not.toContain('CONCEPT');
    expect(html).not.toContain('SnapHere');
    expect(html).toContain('SnapThere');
    expect(html).toContain('<strong>SnapThere</strong> · snapthere.app ·');
    expect(html).toContain('© 2026 SnapThere. All rights reserved.');
    expect(html).not.toContain('© 2025');
  });

  it('references every local showcase photo and no external image hosts', () => {
    const sources = Array.from(rawHtml.matchAll(/\/_next\/image\?url=([^"&]+)/g)).map((match) =>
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
    expect(html).not.toMatch(/https?:\/\/[^\s"\\<]+\.(jpg|jpeg|png|webp)/i);
  });

  it('renders destination CTAs that carry the destination parameter and real footer links', () => {
    expect(html).toContain('href="/create?dest=paris"');
    expect(html).toContain('href="/create?dest=kyoto"');
    expect(html).toContain('href="/create?dest=iceland"');
    expect(html).toContain('href="/create"');
    expect(html).toContain('href="/#compare"');
    expect(html).toContain('href="/#gallery"');
    expect(html).toContain('href="/#map"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/contact"');
    // 桌面主导航不再占用 /gallery 位置；该入口只存在于登录态头像菜单与移动端抽屉
    expect(html).not.toContain('href="/gallery"');
    expect(html).toContain('--ambient-1:#ff9a4d');
  });

  it('contains no Chinese characters in English mode', () => {
    // 去掉图片 URL 编码后检查可见文本
    expect(CJK_PATTERN.test(html)).toBe(false);
  });

  it('exports explicit homepage canonical metadata pointing to snapthere.app and respects NEXT_PUBLIC_BASE_URL', () => {
    const prevBaseUrl = process.env.NEXT_PUBLIC_BASE_URL;
    try {
      delete process.env.NEXT_PUBLIC_BASE_URL;
      expect(generateMetadata()).toEqual({
        alternates: { canonical: 'https://snapthere.app' },
      });

      process.env.NEXT_PUBLIC_BASE_URL = 'https://preview.snapthere.app/';
      expect(generateMetadata()).toEqual({
        alternates: { canonical: 'https://preview.snapthere.app' },
      });
    } finally {
      if (prevBaseUrl === undefined) {
        delete process.env.NEXT_PUBLIC_BASE_URL;
      } else {
        process.env.NEXT_PUBLIC_BASE_URL = prevBaseUrl;
      }
    }
  });

  it('never imports mapbox-gl in homepage source files', () => {
    const dir = path.join(process.cwd(), 'src/components/landing');
    const files = [...fs.readdirSync(dir).map((name: string) => path.join(dir, name)), path.join(process.cwd(), 'src/app/page.tsx')];
    files.filter((file) => /\.(tsx|ts)$/.test(file)).forEach((file) => {
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(/from\s+['"]mapbox-gl/);
    });
  });
});

describe('Homepage static guards (AC-1, theme isolation)', () => {
  const landingDir = path.join(process.cwd(), 'src/components/landing');
  const sources = fs
    .readdirSync(landingDir)
    .filter((file) => /\.(tsx|ts)$/.test(file))
    .map((file) => ({ file, source: fs.readFileSync(path.join(landingDir, file), 'utf8') }));

  it('uses CSS-first animations: no JS timers, no google font loader, no mapbox-gl', () => {
    sources.forEach(({ source }) => {
      expect(source).not.toMatch(/setTimeout|setInterval|requestAnimationFrame/);
      expect(source).not.toMatch(/next\/font\/google/);
      expect(source).not.toMatch(/mapbox-gl/);
    });
    expect(read('src/components/landing/landing-page.tsx')).toMatch(/next\/font\/local/);
  });

  it('loads Plus Jakarta Sans and JetBrains Mono from local woff2 files with their OFL licenses', () => {
    [
      'public/fonts/plus-jakarta-sans-400.woff2',
      'public/fonts/plus-jakarta-sans-500.woff2',
      'public/fonts/plus-jakarta-sans-600.woff2',
      'public/fonts/plus-jakarta-sans-700.woff2',
      'public/fonts/plus-jakarta-sans-800.woff2',
      'public/fonts/jetbrains-mono-400.woff2',
      'public/fonts/jetbrains-mono-500.woff2',
      'public/fonts/LICENSE-plus-jakarta-sans.txt',
      'public/fonts/LICENSE-jetbrains-mono.txt',
    ].forEach((file) => {
      const bytes = fs.readFileSync(path.join(process.cwd(), file));
      expect(bytes.length).toBeGreaterThan(100);
      if (file.endsWith('.woff2')) {
        expect(bytes.subarray(0, 4).toString('binary')).toBe('wOF2');
      } else {
        expect(bytes.toString('utf8')).toContain('SIL Open Font License');
      }
    });
  });

  it('defines the design tokens, 3-layer ambient glow, grain and reduced-motion inside the landing CSS module', () => {
    const css = read('src/components/landing/landing.module.css');
    [
      '--bg: #08090d',
      '--bg-elevated: #11131b',
      '--bg-card: #151822',
      '--border: rgba(255, 255, 255, 0.09)',
      '--border-strong: rgba(255, 255, 255, 0.16)',
      '--text: #f7f6f2',
      '--text-muted: #9aa3b5',
      '--text-dim: #6f7788',
      '--amber: #f5a524',
      '--amber-2: #ff7e47',
      '--sky: #38bdf8',
      'max-width: 1220px',
      'min-height: calc(100vh - 66px)',
      'grid-template-columns: minmax(0, 1.06fr) minmax(0, 0.94fr)',
      'grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr)',
      'grid-template-columns: minmax(0, 1.38fr) minmax(0, 0.82fr)',
      'at 74% 18%',
      'at 18% 12%',
      'at 50% 95%',
      'rgba(56, 189, 248, 0.06)',
      'var(--ambient-1)',
      'var(--ambient-2)',
      '@property --ambient-1',
      'opacity: 0.035',
      '@media (prefers-reduced-motion: reduce)',
      'scroll-behavior: auto',
      'padding-block: 64px',
      'border-top: 1px solid var(--border)',
    ].forEach((token) => {
      expect(css).toContain(token);
    });
    expect(css).toMatch(/@keyframes landingFade/);
  });

  it('keeps header controls, the hero AFTER badge, compare badges and the footer copyright inside narrow viewports', () => {
    const css = read('src/components/landing/landing.module.css');
    /** 取出某个规则头之后第一个花括号块的文本 */
    const block = (header: string): string => {
      const start = css.indexOf(header);
      expect(start).toBeGreaterThan(-1);
      const open = css.indexOf('{', start);
      let depth = 0;
      for (let index = open; index < css.length; index += 1) {
        if (css[index] === '{') depth += 1;
        if (css[index] === '}') {
          depth -= 1;
          if (depth === 0) return css.slice(open + 1, index);
        }
      }
      throw new Error(`unterminated block: ${header}`);
    }

    // 320px：品牌仅保留图标，语言切换 / 登录 / 菜单按钮留在视口内
    const compactHeader = block('@media (max-width: 379px)');
    expect(block('.brandTitle')).not.toContain('display: none');
    expect(compactHeader).toMatch(/\.brandTitle\s*\{[^}]*display:\s*none/);

    // < 480px：AFTER 徽标优先独占首行，GPS HUD 可换行，不被相框裁切
    expect(block('.hud')).toContain('flex-wrap: wrap');
    const compactHud = block('@media (max-width: 479px)');
    expect(compactHud).toMatch(/\.afterBadge\s*\{[^}]*order:\s*1/);
    expect(compactHud).toMatch(/\.hudItem\s*\{[^}]*white-space:\s*normal/);

    // < 640px：两枚对比角标由可换行容器分列，长文案可折行
    expect(block('.compareBadges')).toContain('flex-wrap: wrap');
    const mobileBlocks = css.match(/@media \(max-width: 639px\) \{[\s\S]*?\n\}/g) ?? [];
    expect(mobileBlocks.some((rule) => /\.compareBadge\s*\{[^}]*white-space:\s*normal/.test(rule))).toBe(true);

    // 页脚版权行：桌面单行，移动端允许自然换行
    expect(block('.footerBrand')).toContain('white-space: nowrap');
    expect(mobileBlocks.some((rule) => /\.footerBrand\s*\{[^}]*white-space:\s*normal/.test(rule))).toBe(true);
  });

  it('keeps narrow screens usable: scrollable filter row starts at flex-start, the hero and step GPS dots are separate classes, and mobile map quick buttons reach 44px', () => {
    const css = read('src/components/landing/landing.module.css');
    /** 取出某个规则头之后第一个花括号块的文本 */
    const block = (header: string): string => {
      const start = css.indexOf(header);
      expect(start).toBeGreaterThan(-1);
      const open = css.indexOf('{', start);
      let depth = 0;
      for (let index = open; index < css.length; index += 1) {
        if (css[index] === '{') depth += 1;
        if (css[index] === '}') {
          depth -= 1;
          if (depth === 0) return css.slice(open + 1, index);
        }
      }
      throw new Error(`unterminated block: ${header}`);
    }

    // 横向滚动的筛选条不能居中溢出：窄屏 flex-start，Pill 不收缩；仅在 >= 768px 居中并换行
    const filters = block('.galleryFilters');
    expect(filters).toContain('overflow-x: auto');
    expect(filters).toMatch(/justify-content:\s*flex-start/);
    expect(filters).not.toContain('justify-content: center');
    expect(block('.galleryFilters .pill')).toContain('flex-shrink: 0');
    const wideFilters = css.match(/@media \(min-width: 768px\) \{[\s\S]*?\n\}/g) ?? [];
    expect(
      wideFilters.some((rule) =>
        /\.galleryFilters\s*\{[^}]*justify-content:\s*center[^}]*\}/.test(rule) &&
        /\.galleryFilters\s*\{[^}]*flex-wrap:\s*wrap[^}]*\}/.test(rule)
      )
    ).toBe(true);

    // Hero 的绿色 6px GPS 点与 STEP 02 的天蓝 10px 脉动点是两个独立类，后者不再覆盖前者
    expect(css.match(/^\.gpsDot\s*\{/gm)).toHaveLength(1);
    expect(css.match(/^\.stepGpsDot\s*\{/gm)).toHaveLength(1);
    expect(block('.gpsDot')).toContain('background: #4ade80');
    expect(block('.gpsDot')).toContain('width: 6px');
    expect(block('.gpsDot')).toContain('height: 6px');
    expect(css).not.toMatch(/\.gpsDot::(after|before)/);
    expect(block('.stepGpsDot')).toContain('background: var(--sky)');
    expect(block('.stepGpsDot')).toContain('width: 10px');
    expect(block('.stepGpsDot::after')).toContain('animation: landingPulseRing');
    expect(read('src/components/landing/hero-showcase.tsx')).toContain('styles.gpsDot');
    expect(read('src/components/landing/hero-showcase.tsx')).not.toContain('styles.stepGpsDot');
    const steps = read('src/components/landing/how-it-works-and-trust.tsx');
    expect(steps).toContain('styles.stepGpsDot');
    expect(steps).not.toContain('styles.gpsDot');

    // < 640px 地图城市快捷按钮：44px 触控目标，且保持条内横向滚动
    expect(block('.mapQuickBar')).toContain('overflow-x: auto');
    expect(block('.mapQuickPill')).toContain('flex-shrink: 0');
    expect(block('.mapQuickPill')).toContain('min-height: 44px');
    expect(read('src/components/landing/world-map-explorer.tsx')).toContain('styles.mapQuickPill');
  });

  it('keeps the dark theme scoped: globals.css light tokens are untouched and the font is only mounted on the landing root', () => {
    const globals = read('src/app/globals.css');
    expect(globals).not.toContain('--amber');
    expect(globals).not.toContain('#08090d');
    expect(globals).toContain('--background: #F7F7F5');
    const page = read('src/components/landing/landing-page.tsx');
    expect(page).toContain('landingSans.variable');
    expect(page).toContain('landingMono.variable');
    expect(read('src/app/layout.tsx')).not.toContain('next/font');
  });

  it('removes the four defects: thumbActive wiring, single gallery arrow, data-driven likes and a centred slider', () => {
    const hero = read('src/components/landing/hero-showcase.tsx');
    expect(hero).toContain('styles.thumbActive');
    expect(hero).not.toContain('2418');
    expect(hero).toContain('selected.social.likes');
    const gallery = read('src/components/landing/photo-gallery.tsx');
    expect(gallery).not.toContain('ArrowUpRight');
    const compare = read('src/components/landing/before-after-compare.tsx');
    expect(compare).toContain('const POSITION_DEFAULT = 50');
    expect(compare).not.toMatch(/opacity:\s*position/);
  });
});
