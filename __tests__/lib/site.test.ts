import { DEFAULT_BASE_URL, getBaseUrl } from '@/lib/site';

const ENV_KEY = 'NEXT_PUBLIC_BASE_URL';

describe('getBaseUrl', () => {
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

  it('falls back to the production domain when the env var is missing', () => {
    expect(getBaseUrl()).toBe(DEFAULT_BASE_URL);
    expect(DEFAULT_BASE_URL).toBe('https://snapthere.app');
  });

  it('falls back to the production domain for blank values', () => {
    process.env[ENV_KEY] = '   ';
    expect(getBaseUrl()).toBe(DEFAULT_BASE_URL);
  });

  it('removes a trailing slash', () => {
    process.env[ENV_KEY] = 'https://snapthere.app/';
    expect(getBaseUrl()).toBe('https://snapthere.app');
  });

  it('preserves a configured sub-path without its trailing slash', () => {
    process.env[ENV_KEY] = 'https://example.com/base/';
    expect(getBaseUrl()).toBe('https://example.com/base');
  });

  it('ignores query strings and hashes', () => {
    process.env[ENV_KEY] = 'https://example.com/base/?foo=bar#baz';
    expect(getBaseUrl()).toBe('https://example.com/base');
  });

  it('falls back for invalid URLs', () => {
    process.env[ENV_KEY] = 'not a url';
    expect(getBaseUrl()).toBe(DEFAULT_BASE_URL);
  });

  it('falls back for non-http(s) protocols', () => {
    process.env[ENV_KEY] = 'ftp://example.com';
    expect(getBaseUrl()).toBe(DEFAULT_BASE_URL);
  });

  it('reads the env var on every call', () => {
    process.env[ENV_KEY] = 'https://first.example';
    expect(getBaseUrl()).toBe('https://first.example');

    process.env[ENV_KEY] = 'https://second.example';
    expect(getBaseUrl()).toBe('https://second.example');
  });
});
