import { cookies } from 'next/headers';
import type { Locale } from './i18n';

/**
 * Resolve the locale for Server Components from the same `locale` cookie used
 * by the client-side `useTranslation()` hook. Defaults to English when the
 * cookie is absent or invalid, so SSR is deterministic.
 */
export async function getServerLocale(): Promise<Locale> {
  const value = (await cookies()).get('locale')?.value;
  return value === 'zh' ? 'zh' : 'en';
}
