import { resolveSafeCallbackUrl } from '@/lib/auth-callback';

describe('resolveSafeCallbackUrl', () => {
  it.each([
    ['/create', '/create'],
    ['/create?dest=paris', '/create?dest=paris'],
    ['  /create?dest=tokyo&tab=map  ', '/create?dest=tokyo&tab=map'],
    ['/gallery#latest', '/gallery#latest'],
    ['/settings?tab=a%2Fb', '/settings?tab=a%2Fb'],
    ['/create?redirect=https://example.com', '/create?redirect=https://example.com'],
  ])('keeps safe site-relative path %p', (input, expected) => {
    expect(resolveSafeCallbackUrl(input)).toBe(expected);
  });

  it.each([
    [null],
    [undefined],
    [''],
    ['   '],
    ['https://evil.com'],
    ['http://evil.com/create'],
    ['//evil.com'],
    ['///evil.com'],
    ['javascript:alert(1)'],
    ['JavaScript:alert(1)'],
    ['/\\evil.com'],
    ['\\evil.com'],
    ['/%2F%2Fevil.com'],
    ['/%2f%2fevil.com'],
    ['/%5Cevil.com'],
    ['/%252F%252Fevil.com'],
    ['https%3A%2F%2Fevil.com'],
    ['/create%2F..%2F%2Fevil.com'],
    ['/%00evil.com'],
    ['/create\n'],
    ['/\tevil.com'],
    ['/create%'],
    ['create'],
    ['#section'],
  ])('falls back to /create for unsafe input %p', (input) => {
    expect(resolveSafeCallbackUrl(input as string | null | undefined)).toBe('/create');
  });
});
