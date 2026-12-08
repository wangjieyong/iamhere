import Link from 'next/link';
import { LanguageSwitcher } from '@/components/ui/language-switcher';
import { legalContent, type LegalSection } from '@/lib/legal-content';
import type { Locale } from '@/lib/i18n';

type LegalShellProps = {
  locale: Locale;
  title: string;
  effectiveDate: string;
  children: React.ReactNode;
};

export function LegalShell({ locale, title, effectiveDate, children }: LegalShellProps) {
  const ui = legalContent[locale].ui;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="text-lg font-bold hover:text-primary transition-colors">
            SnapThere
          </Link>
          <div className="flex items-center gap-4">
            <Link
              href="/"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              {ui.backHome}
            </Link>
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-3xl">
        <article lang={locale}>
          <h1 className="text-4xl font-bold mb-2">{title}</h1>
          <p className="text-sm text-muted-foreground mb-8">{effectiveDate}</p>
          {children}
        </article>
      </main>

      <footer className="border-t border-border py-8">
        <div className="container mx-auto px-4 max-w-3xl">
          <nav aria-label={ui.footerNavLabel} className="flex flex-wrap gap-4 text-sm">
            <Link href="/terms" className="hover:text-primary transition-colors">
              {ui.footerTerms}
            </Link>
            <Link href="/privacy" className="hover:text-primary transition-colors">
              {ui.footerPrivacy}
            </Link>
            <Link href="/contact" className="hover:text-primary transition-colors">
              {ui.footerContact}
            </Link>
          </nav>
          <p className="mt-4 text-sm text-muted-foreground">{ui.copyright}</p>
        </div>
      </footer>
    </div>
  );
}

export function LegalSections({ sections }: { sections: LegalSection[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.heading} className="mb-8">
          <h2 className="text-2xl font-semibold mb-3">{section.heading}</h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph} className="mb-3 leading-7 text-muted-foreground">
              {paragraph}
            </p>
          ))}
          {section.bullets && (
            <ul className="list-disc pl-6 space-y-2 leading-7 text-muted-foreground">
              {section.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
