'use client'

import Link from 'next/link'
import { useTranslation } from '@/hooks/use-translation'
import { buildCreateHref, type ShowcaseDestination } from '@/lib/showcase-data'
import styles from './landing.module.css'

/** 口碑卡视觉：静态渐变首字头像，文案全部来自 i18n */
const TESTIMONIALS = [
  { key: '1', gradient: 'linear-gradient(135deg, #f5a524 0%, #ff7e47 100%)' },
  { key: '2', gradient: 'linear-gradient(135deg, #38bdf8 0%, #6366f1 100%)' },
  { key: '3', gradient: 'linear-gradient(135deg, #f472b6 0%, #fb923c 100%)' },
] as const

const FOOTER_LINKS = [
  { href: '/#compare', key: 'landing.nav.compare' },
  { href: '/#gallery', key: 'landing.nav.gallery' },
  { href: '/#map', key: 'landing.nav.map' },
  { href: '/privacy', key: 'landing.footer.privacy' },
  { href: '/terms', key: 'landing.footer.terms' },
  { href: '/contact', key: 'landing.footer.contact' },
] as const

export function TestimonialsAndFooter({ selected }: { selected: ShowcaseDestination }) {
  const { t } = useTranslation()

  return (
    <>
      {/* 用户反馈：无 Section 标题，五星 + 彩色头像 */}
      <section className={`${styles.section} ${styles.container}`}>
        <div className={styles.testimonialGrid} data-testid="testimonials">
          {TESTIMONIALS.map(({ key, gradient }) => (
            <figure key={key} className={styles.testimonialCard}>
              <p className={styles.stars} aria-hidden="true">
                ★★★★★
              </p>
              <span className="sr-only">{t('landing.testimonials.ratingAria')}</span>
              <blockquote className={styles.testimonialQuote}>
                {t(`landing.testimonials.${key}.quote`)}
              </blockquote>
              <figcaption className={styles.testimonialAuthor}>
                <span
                  className={styles.testimonialAvatar}
                  style={{ background: gradient }}
                  aria-hidden="true"
                >
                  {t(`landing.testimonials.${key}.name`).slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0">
                  <span className={`${styles.testimonialName} block`}>{t(`landing.testimonials.${key}.name`)}</span>
                  <span className={`${styles.testimonialRole} block`}>{t(`landing.testimonials.${key}.role`)}</span>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {/* 收口 CTA：顶部居中柔和暖光晕 */}
      <section className={`${styles.container} pb-16`}>
        <div className={styles.ctaBanner}>
          <h2 className={styles.ctaTitle}>{t('landing.cta.title')}</h2>
          <p className={styles.ctaDescription}>{t('landing.cta.description')}</p>
          <div className={styles.ctaButton}>
            <Link
              href={buildCreateHref(selected.id)}
              className={`${styles.primaryButton} ${styles.ctaRounded} inline-flex h-12 items-center justify-center px-7 text-base`}
              data-testid="footer-cta"
            >
              {t('landing.cta.button')}
            </Link>
          </div>
        </div>
      </section>

      {/* 极简单行通栏页脚 */}
      <footer className={styles.footer}>
        <div className={`${styles.container} ${styles.footerInner}`}>
          <p className={styles.footerBrand}>
            <strong>SnapThere</strong> · snapthere.app · {t('landing.footer.rights')}
          </p>
          <nav aria-label={t('landing.footer.nav')} className={styles.footerLinks}>
            {FOOTER_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={styles.footerLink}>
                {t(link.key)}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </>
  )
}
