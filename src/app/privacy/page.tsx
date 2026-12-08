import type { Metadata } from 'next';
import { getBaseUrl } from '@/lib/site';
import { getServerLocale } from '@/lib/locale-server';
import { legalContent } from '@/lib/legal-content';
import { LegalShell, LegalSections } from '@/components/legal/legal-shell';

export const dynamic = 'force-dynamic';

export function generateMetadata(): Metadata {
  const base = getBaseUrl();
  return {
    title: 'Privacy Policy · SnapThere',
    description: 'How SnapThere collects, uses, and protects personal data at snapthere.app.',
    alternates: { canonical: `${base}/privacy` },
    robots: { index: true, follow: true },
  };
}

export default async function PrivacyPage() {
  const locale = await getServerLocale();
  const doc = legalContent[locale].privacy;

  return (
    <LegalShell locale={locale} title={doc.title} effectiveDate={doc.effectiveDate}>
      {doc.intro.map((paragraph) => (
        <p key={paragraph} className="mb-4 leading-7 text-muted-foreground">
          {paragraph}
        </p>
      ))}
      <LegalSections sections={doc.sections} />
    </LegalShell>
  );
}
