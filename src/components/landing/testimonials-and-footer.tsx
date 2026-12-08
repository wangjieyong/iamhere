'use client'

import Link from 'next/link'
import { Camera, Quote } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import { buildCreateHref, type ShowcaseDestination } from '@/lib/showcase-data'
import { formatMessage, localizedText } from './landing-utils'
import styles from './landing.module.css'

const TESTIMONIAL_KEYS = ['1', '2', '3'] as const

const FOOTER_LINKS = {
  explore: [
    { href: '/#compare', key: 'landing.nav.compare' },
    { href: '/#gallery', key: 'landing.nav.gallery' },
    { href: '/#map', key: 'landing.nav.map' },
  ],
  legal: [
    { href: '/privacy', key: 'auth.privacyPolicy' },
    { href: '/terms', key: 'auth.termsOfService' },
    { href: '/contact', key: 'landing.footer.contact' },
  ],
} as const

export function TestimonialsAndFooter({ selected }: { selected: ShowcaseDestination }) {
  const { t, locale } = useTranslation()
  const name = localizedText(selected.name, locale)

  return (
    <>
      {/* 用户反馈 */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
            {t('landing.testimonials.kicker')}
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#f4f1ea] sm:text-4xl">
            {t('landing.testimonials.title')}
          </h2>
        </div>
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {TESTIMONIAL_KEYS.map((key) => (
            <figure key={key} className={`${styles.card} flex flex-col rounded-2xl p-6`}>
              <Quote className="h-5 w-5 text-[#f5a524]" aria-hidden="true" />
              <blockquote className="mt-4 flex-1 text-sm leading-6 text-[#d4d8e0]">
                {t(`landing.testimonials.${key}.quote`)}
              </blockquote>
              <figcaption className="mt-5 border-t border-white/10 pt-4">
                <span className="block text-sm font-semibold text-[#f4f1ea]">
                  {t(`landing.testimonials.${key}.name`)}
                </span>
                <span className="block text-xs text-[#a0a6b3]">{t(`landing.testimonials.${key}.role`)}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* 收口 CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className={`${styles.ctaBanner} px-6 py-12 text-center sm:px-12 sm:py-16`}>
          <h2 className="mx-auto max-w-2xl text-3xl font-bold tracking-tight text-[#f4f1ea] sm:text-4xl">
            {t('landing.cta.title')}
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-[#a0a6b3]">{t('landing.cta.description')}</p>
          <Link
            href={buildCreateHref(selected.id)}
            className={`${styles.primaryButton} mt-8 inline-flex h-12 items-center justify-center rounded-full px-7 text-base font-semibold`}
            data-testid="footer-cta"
          >
            {formatMessage(t('landing.cta.button'), { destination: name })}
          </Link>
        </div>
      </section>

      {/* 统一页脚 */}
      <footer className="border-t border-white/10 bg-[#0b0d14]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-3 lg:px-8">
          <div>
            <Link href="/" className="flex items-center gap-2" aria-label="SnapThere">
              <span
                className="flex h-7 w-7 items-center justify-center rounded-md"
                style={{ background: 'linear-gradient(135deg, #f5a524, #ff7e47)', color: '#1a1206' }}
              >
                <Camera className="h-3.5 w-3.5" strokeWidth={2.4} />
              </span>
              <span className="text-base font-bold tracking-tight text-[#f4f1ea]">SnapThere</span>
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-6 text-[#a0a6b3]">{t('landing.hero.title')}</p>
          </div>

          <nav aria-label={t('landing.footer.explore')}>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#a0a6b3]">
              {t('landing.footer.explore')}
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {FOOTER_LINKS.explore.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={styles.footerLink}>
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label={t('landing.footer.legal')}>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#a0a6b3]">
              {t('landing.footer.legal')}
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {FOOTER_LINKS.legal.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={styles.footerLink}>
                    {t(link.key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="border-t border-white/5">
          <p className={`${styles.mono} mx-auto max-w-7xl px-4 py-5 text-center text-xs text-[#a0a6b3] sm:px-6 lg:px-8`}>
            SnapThere · snapthere.app · {t('landing.footer.rights')}
          </p>
        </div>
      </footer>
    </>
  )
}
