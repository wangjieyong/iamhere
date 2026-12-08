import type { Metadata } from 'next';
import Link from 'next/link';
import { Camera, AlertCircle } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { LanguageSwitcher } from '@/components/ui/language-switcher';
import { t } from '@/lib/i18n';
import { getServerLocale } from '@/lib/locale-server';
import { getAuthErrorKey } from '@/lib/auth-error';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Sign-in error · SnapThere',
  robots: { index: false, follow: false },
};

type AuthErrorProps = {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export default async function AuthError({ searchParams }: AuthErrorProps) {
  const params = await searchParams;
  const error = typeof params.error === 'string' ? params.error : null;
  const locale = await getServerLocale();
  const messageKey = getAuthErrorKey(error);

  return (
    <div lang={locale} className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-md text-center">
        <div className="mb-8">
          <div className="flex items-center justify-between mb-6">
            <Link href="/" className="inline-flex items-center space-x-2">
              <Camera className="h-8 w-8 text-primary" aria-hidden="true" />
              <span className="text-2xl font-bold">SnapThere</span>
            </Link>
            <LanguageSwitcher />
          </div>

          <div className="flex justify-center mb-4">
            <AlertCircle className="h-16 w-16 text-destructive" aria-hidden="true" />
          </div>

          <h1 className="text-2xl font-semibold mb-2">{t('auth.error.title', locale)}</h1>
          <p className="text-muted-foreground mb-6">{t(messageKey, locale)}</p>

          {error && (
            <div className="bg-muted p-3 rounded-md mb-6">
              <p className="text-sm text-muted-foreground">
                {t('auth.error.codeLabel', locale)}:{' '}
                <code className="bg-background px-2 py-1 rounded">{error}</code>
              </p>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <Link href="/auth/signin" className={buttonVariants({ className: 'w-full' })}>
            {t('auth.error.retry', locale)}
          </Link>

          <Link
            href="/"
            className={buttonVariants({ variant: 'outline', className: 'w-full' })}
          >
            {t('auth.error.backHome', locale)}
          </Link>
        </div>

        <p className="mt-8 text-sm text-muted-foreground">
          {t('auth.error.helpPrefix', locale)}{' '}
          <Link href="/contact" className="underline hover:text-foreground">
            {t('auth.error.contact', locale)}
          </Link>
        </p>
      </div>
    </div>
  );
}
