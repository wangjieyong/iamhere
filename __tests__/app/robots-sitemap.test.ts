import robots from '@/app/robots';
import sitemap from '@/app/sitemap';

const ENV_KEY = 'NEXT_PUBLIC_BASE_URL';

describe('robots', () => {
  let original: string | undefined;

  beforeEach(() => {
    original = process.env[ENV_KEY];
    delete process.env[ENV_KEY];
  });

  afterEach(() => {
    if (original === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = original;
    }
  });

  it('uses the production domain by default', () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];

    expect(result.sitemap).toBe('https://snapthere.app/sitemap.xml');
    expect(result.host).toBe('https://snapthere.app');
    expect(rules[0].userAgent).toBe('*');
    expect(rules[0].allow).toBe('/');
    expect(rules[0].disallow).toEqual(['/api/', '/settings', '/create', '/auth/']);
  });

  it('follows NEXT_PUBLIC_BASE_URL when it is configured', () => {
    process.env[ENV_KEY] = 'https://example.com/base/';

    expect(robots().sitemap).toBe('https://example.com/base/sitemap.xml');
    expect(robots().host).toBe('https://example.com/base');
  });
});

describe('sitemap', () => {
  let original: string | undefined;

  beforeEach(() => {
    original = process.env[ENV_KEY];
    delete process.env[ENV_KEY];
  });

  afterEach(() => {
    if (original === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = original;
    }
  });

  it('contains exactly the four public indexable pages', () => {
    const entries = sitemap();

    expect(entries.map((entry) => entry.url)).toEqual([
      'https://snapthere.app/',
      'https://snapthere.app/terms',
      'https://snapthere.app/privacy',
      'https://snapthere.app/contact',
    ]);
    entries.forEach((entry) => {
      expect(entry.url.startsWith('https://snapthere.app')).toBe(true);
    });
  });

  it('never includes private or noindex routes', () => {
    const urls = sitemap().map((entry) => entry.url);
    ['/api', '/settings', '/create', '/auth', '/gallery'].forEach((path) => {
      expect(urls.some((url) => url.includes(path))).toBe(false);
    });
  });
});
