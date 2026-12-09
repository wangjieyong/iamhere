'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Languages, ScanFace, ShieldCheck, Sun } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import styles from './landing.module.css'

const STEP_KEYS = ['1', '2', '3'] as const

/** Step 01 / 03 使用真实样片；Step 02 为纯 CSS 的 GPS 坐标选点可视化 UI */
const STEP_IMAGES = {
  1: '/images/showcase/before-female-bedroom.jpg',
  3: '/images/showcase/after-female-paris.jpg',
} as const

const TRUST_ITEMS = [
  { icon: ScanFace, key: 'face' },
  { icon: Sun, key: 'light' },
  { icon: Languages, key: 'bilingual' },
  { icon: ShieldCheck, key: 'privacy' },
] as const

export function HowItWorksAndTrust() {
  const { t } = useTranslation()

  return (
    <section id="steps" className={`${styles.section} ${styles.container}`} aria-labelledby="landing-steps-title">
      <div className={styles.sectionHead}>
        <p className={styles.kicker}>{t('landing.steps.kicker')}</p>
        <h2 id="landing-steps-title" className={styles.sectionTitle}>
          {t('landing.steps.title')}
        </h2>
        <p className={styles.sectionDescription}>{t('landing.steps.subtitle')}</p>
      </div>

      {/* 三步出片 */}
      <div className={styles.stepsGrid}>
        {STEP_KEYS.map((step) => {
          const image = step === '2' ? undefined : STEP_IMAGES[step]
          return (
            <article key={step} className={styles.stepCard} data-testid={`step-${step}`}>
              <span className={`${styles.stepLabel} ${styles.mono}`}>{t(`landing.steps.step${step}.label`)}</span>
              {image ? (
                <div className={styles.stepVisual}>
                  <Image
                    src={image}
                    alt={t(`landing.steps.step${step}.imageAlt`)}
                    fill
                    sizes="(max-width: 768px) 100vw, 360px"
                    className="object-cover"
                  />
                  <span className={styles.stepVisualFade} aria-hidden="true" />
                </div>
              ) : (
                <div className={styles.gpsUi} data-testid="step-gps-ui">
                  <span className={styles.stepGpsDot} aria-hidden="true" />
                  <span className={`${styles.gpsPill} ${styles.mono}`}>{t('landing.steps.step2.coordinates')}</span>
                  <span className={styles.gpsHint}>{t('landing.steps.step2.hint')}</span>
                </div>
              )}
              <h3 className={styles.stepTitle}>{t(`landing.steps.step${step}.title`)}</h3>
              <p className={styles.stepDescription}>{t(`landing.steps.step${step}.description`)}</p>
            </article>
          )
        })}
      </div>

      {/* 信任背书：紧随步骤卡，无独立标题 */}
      <div className={styles.trustGrid} data-testid="trust-grid">
        {TRUST_ITEMS.map(({ icon: Icon, key }) => (
          <article key={key} className={styles.trustCard}>
            <h3 className={styles.trustTitle}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t(`landing.trust.${key}.title`)}
            </h3>
            <p className={styles.trustDescription}>{t(`landing.trust.${key}.description`)}</p>
            {key === 'privacy' && (
              <Link href="/privacy" className={`${styles.trustLink} ${styles.textLink}`}>
                {t('landing.trust.privacyLink')}
              </Link>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
