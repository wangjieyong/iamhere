/**
 * Single source of truth for the public site base URL.
 *
 * `NEXT_PUBLIC_BASE_URL` is inlined at build time for client bundles and read at
 * request/build time on the server. Invalid, empty or non-HTTP(S) values fall
 * back to the production domain so metadata and SEO files never point at a
 * loopback address or an old domain.
 */
export const DEFAULT_BASE_URL = 'https://snapthere.app';

export function getBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_BASE_URL?.trim();
  if (!raw) return DEFAULT_BASE_URL;

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return DEFAULT_BASE_URL;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return DEFAULT_BASE_URL;
  }
  if (!parsed.hostname) return DEFAULT_BASE_URL;

  // Keep a possible sub-path, but drop trailing slashes, query and hash.
  const path = parsed.pathname.replace(/\/+$/, '');
  return path ? `${parsed.origin}${path}` : parsed.origin;
}
