import type { Metadata } from 'next';
import Link from 'next/link';
import { getBaseUrl } from '@/lib/site';
import { getServerLocale } from '@/lib/locale-server';
import { legalContent } from '@/lib/legal-content';
import { LegalShell, LegalSections } from '@/components/legal/legal-shell';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const base = getBaseUrl();
  return {
    title: 'Contact Us · SnapThere',
    description: 'Contact SnapThere for account, privacy, deletion, and sign-in support.',
    alternates: { canonical: `${base}/contact` },
    robots: { index: true, follow: true },
  };
}

export default async function ContactPage() {
  const locale = await getServerLocale();
  const doc = legalContent[locale].contact;

  return (
    <LegalShell locale={locale} title={doc.title} effectiveDate={doc.effectiveDate}>
      {doc.intro.map((paragraph) => (
        <p key={paragraph} className="mb-4 leading-7 text-muted-foreground">
          {paragraph}
        </p>
      ))}

      <div className="my-8 grid gap-4 sm:grid-cols-2">
        <a
          href={`mailto:${doc.supportEmail}`}
          className="block rounded-lg border border-border p-5 hover:border-primary transition-colors"
        >
          <span className="block text-sm text-muted-foreground">{doc.supportLabel}</span>
          <span className="block mt-1 font-medium break-all">{doc.supportEmail}</span>
        </a>
        <a
          href={`mailto:${doc.privacyEmail}`}
          className="block rounded-lg border border-border p-5 hover:border-primary transition-colors"
        >
          <span className="block text-sm text-muted-foreground">{doc.privacyLabel}</span>
          <span className="block mt-1 font-medium break-all">{doc.privacyEmail}</span>
        </a>
      </div>

      <p className="mb-8 text-sm text-muted-foreground">{doc.responseNote}</p>

      <LegalSections sections={doc.sections} />

      <nav
        aria-label={legalContent[locale].ui.relatedLinksLabel}
        className="mt-10 flex flex-wrap gap-4 text-sm"
      >
        <Link href="/terms" className="underline hover:text-primary">
          {legalContent[locale].ui.footerTerms}
        </Link>
        <Link href="/privacy" className="underline hover:text-primary">
          {legalContent[locale].ui.footerPrivacy}
        </Link>
        <Link href="/auth/signin" className="underline hover:text-primary">
          {legalContent[locale].ui.signIn}
        </Link>
        <Link href="/" className="underline hover:text-primary">
          {legalContent[locale].ui.backHome}
        </Link>
      </nav>
    </LegalShell>
  );
}
