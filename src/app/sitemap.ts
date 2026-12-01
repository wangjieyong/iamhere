import type { MetadataRoute } from 'next';
import { getBaseUrl } from '@/lib/site';

const ENTRIES = [
  { path: '/', changeFrequency: 'weekly' as const, priority: 1 },
  { path: '/terms', changeFrequency: 'yearly' as const, priority: 0.5 },
  { path: '/privacy', changeFrequency: 'yearly' as const, priority: 0.5 },
  { path: '/contact', changeFrequency: 'yearly' as const, priority: 0.5 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = getBaseUrl();

  return ENTRIES.map(({ path, changeFrequency, priority }) => ({
    url: `${base}${path}`,
    changeFrequency,
    priority,
  }));
}
