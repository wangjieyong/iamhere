import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { Camera } from 'lucide-react';
import { getPublicImage } from '@/lib/gallery';
import { t, type Locale } from '@/lib/i18n';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

type PageProps = {
  params: Promise<{ id: string }>;
};

async function resolveLocale(): Promise<Locale> {
  const value = (await cookies()).get('locale')?.value;
  return value === 'zh' ? 'zh' : 'en';
}

function ogImageFor(imageUrl: string): string {
  // data URL 不能作为 OG 图；http:// 会引入混合内容；其余站内相对路径/HTTPS 可用
  if (imageUrl.startsWith('/') || imageUrl.startsWith('https://')) return imageUrl;
  return '/og-image.jpg';
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const image = await getPublicImage(id);
  const locale = await resolveLocale();

  if (!image) {
    return {
      title: `${t('gallery.imageNotFound', locale)} · SnapThere`,
      robots: { index: false, follow: false },
    };
  }

  const title = `${t('gallery.shareTitle', locale)} · ${image.location} · SnapThere`;
  const description = t('gallery.aiTravelAt', locale).replace('{location}', image.location);
  const imageUrl = ogImageFor(image.imageUrl);

  return {
    title,
    description,
    robots: {
      index: false,
      follow: false,
      googleBot: { index: false, follow: false },
    },
    openGraph: {
      title,
      description,
      siteName: 'SnapThere',
      type: 'article',
      images: [{ url: imageUrl }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [imageUrl],
    },
  };
}

export default async function PublicGalleryPage({ params }: PageProps) {
  const { id } = await params;
  const image = await getPublicImage(id);
  if (!image) notFound();

  const locale = await resolveLocale();

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center space-x-2 font-semibold text-base hover:opacity-80 transition-opacity"
          >
            <Camera className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>SnapThere</span>
          </Link>
          <Link href="/" className="text-sm hover:text-primary">
            ← {t('gallery.backToHome', locale)}
          </Link>
        </div>
      </header>

      <article className="container mx-auto px-4 py-8 max-w-4xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- imageUrl 可能是 data URL / 外部 URL，next/image 不适用 */}
        <img
          src={image.imageUrl}
          alt={`${t('gallery.aiGeneratedImage', locale)} - ${image.location}`}
          className="w-full h-auto rounded-lg border border-border"
        />
        <dl className="mt-6 space-y-3">
          <div>
            <dt className="text-sm text-muted-foreground">{t('gallery.location', locale)}</dt>
            <dd className="text-base font-medium">{image.location}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{t('gallery.creationTime', locale)}</dt>
            <dd className="text-base">
              {new Date(image.createdAt).toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US')}
            </dd>
          </div>
        </dl>
      </article>
    </main>
  );
}
