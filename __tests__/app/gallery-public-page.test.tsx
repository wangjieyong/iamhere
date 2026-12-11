import { renderToStaticMarkup } from 'react-dom/server';

const mockGetPublicImage = jest.fn();
const mockCookies = jest.fn();
const mockNotFound = jest.fn(() => {
  throw new Error('NEXT_NOT_FOUND');
});

jest.mock('@/lib/gallery', () => ({
  getPublicImage: (...args: unknown[]) => mockGetPublicImage(...args),
}));

jest.mock('next/headers', () => ({
  cookies: () => mockCookies(),
}));

jest.mock('next/navigation', () => ({
  notFound: () => mockNotFound(),
}));

import PublicGalleryPage, { generateMetadata } from '@/app/gallery/[id]/page';

describe('/gallery/[id] public share page branding & metadata', () => {
  const sampleImage = {
    id: 'img-public-1',
    imageUrl: '/api/gallery/img-public-1/image',
    location: 'Kyoto, Japan',
    createdAt: new Date('2026-04-01T08:00:00.000Z'),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockCookies.mockResolvedValue({
      get: (name: string) => (name === 'locale' ? { value: 'en' } : undefined),
    });
  });

  it('includes SnapThere branding and keeps noindex/nofollow in metadata for an existing image', async () => {
    mockGetPublicImage.mockResolvedValue(sampleImage);

    const meta = await generateMetadata({
      params: Promise.resolve({ id: 'img-public-1' }),
    });

    expect(meta.title).toContain('Kyoto, Japan');
    expect(meta.title).toMatch(/· SnapThere$/);
    expect(meta.robots).toEqual({
      index: false,
      follow: false,
      googleBot: { index: false, follow: false },
    });
    expect(meta.openGraph).toEqual(
      expect.objectContaining({
        siteName: 'SnapThere',
        title: meta.title,
      })
    );
  });

  it('includes SnapThere suffix and noindex in metadata when the image is not found', async () => {
    mockGetPublicImage.mockResolvedValue(null);

    const meta = await generateMetadata({
      params: Promise.resolve({ id: 'missing-id' }),
    });

    expect(meta.title).toMatch(/· SnapThere$/);
    expect(meta.robots).toEqual({ index: false, follow: false });
  });

  it('renders a SnapThere header link to home and exposes no PII', async () => {
    mockGetPublicImage.mockResolvedValue(sampleImage);

    const element = await PublicGalleryPage({
      params: Promise.resolve({ id: 'img-public-1' }),
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('SnapThere');
    expect(html).toContain('href="/"');
    expect(html).toContain('Kyoto, Japan');
    expect(html).not.toContain('email');
    expect(html).not.toContain('userId');
  });
});
