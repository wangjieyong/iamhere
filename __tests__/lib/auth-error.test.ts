import { AUTH_ERROR_KEYS, getAuthErrorKey } from '@/lib/auth-error';
import { t, type Locale } from '@/lib/i18n';

const locales: Locale[] = ['en', 'zh'];
const fallbackKey = 'auth.error.unknown';

describe('getAuthErrorKey', () => {
  it.each(Object.entries(AUTH_ERROR_KEYS))('maps %s to %s', (code, key) => {
    expect(getAuthErrorKey(code)).toBe(key);
  });

  it('maps unknown, null, and undefined values to the unknown key', () => {
    expect(getAuthErrorKey('SomethingElse')).toBe(fallbackKey);
    expect(getAuthErrorKey(null)).toBe(fallbackKey);
    expect(getAuthErrorKey(undefined)).toBe(fallbackKey);
  });
});

describe('auth.error i18n keys', () => {
  const requiredKeys = [
    'auth.error.title',
    'auth.error.codeLabel',
    'auth.error.retry',
    'auth.error.backHome',
    'auth.error.helpPrefix',
    'auth.error.contact',
    fallbackKey,
    ...Object.values(AUTH_ERROR_KEYS),
  ];

  it.each(locales)('has every auth.error key defined in %s', (locale) => {
    requiredKeys.forEach((key) => {
      const value = t(key, locale);
      expect(value).not.toBe(key);
      expect(value.trim().length).toBeGreaterThan(0);
    });
  });

  it('uses English copy for the English locale', () => {
    expect(t('auth.error.accessDenied', 'en')).toContain('Access denied');
  });

  it('uses Chinese copy for the Chinese locale', () => {
    expect(t('auth.error.accessDenied', 'zh')).toContain('访问被拒绝');
  });
});
