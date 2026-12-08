'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Languages, MapPin, ScanFace, ShieldCheck, Sun, Upload, Wand2 } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import styles from './landing.module.css'

const STEP_KEYS = ['1', '2', '3'] as const
const STEP_ICONS = [Upload, MapPin, Wand2] as const
const STEP_IMAGES = [
  '/images/showcase/before-female-bedroom.jpg',
  '/images/showcase/gallery-iceland-aurora.jpg',
  '/images/showcase/after-female-paris.jpg',
] as const
const STEP_POSITIONS = ['center 30%', 'center 60%', 'center 30%'] as const

const TRUST_ITEMS = [
  { icon: ScanFace, key: 'face' },
  { icon: Sun, key: 'light' },
  { icon: Languages, key: 'bilingual' },
  { icon: ShieldCheck, key: 'privacy' },
] as const

export function HowItWorksAndTrust() {
  const { t } = useTranslation()

  return (
    <section id="steps" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      {/* 三步出片 */}
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
          {t('landing.steps.kicker')}
        </p>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#f4f1ea] sm:text-4xl">
          {t('landing.steps.title')}
        </h2>
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        {STEP_KEYS.map((step, index) => {
          const Icon = STEP_ICONS[index]
          return (
            <article key={step} className={styles.stepCard}>
              <div className="relative aspect-[16/9] overflow-hidden">
                <Image
                  src={STEP_IMAGES[index]}
                  alt=""
                  fill
                  sizes="(max-width: 768px) 100vw, 33vw"
                  className="object-cover opacity-80"
                  style={{ objectPosition: STEP_POSITIONS[index] }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#11131b] via-[#11131b]/40 to-transparent" />
                <span className={`${styles.mono} absolute left-4 top-4 text-xs tracking-[0.2em] text-white/80`}>
                  0{step}
                </span>
                <span className="absolute bottom-4 left-4 flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#f5a524] to-[#ff7e47] text-[#1a1206]">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
              </div>
              <div className="p-5">
                <h3 className="text-lg font-semibold text-[#f4f1ea]">
                  {t(`landing.steps.step${step}.title`)}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#a0a6b3]">
                  {t(`landing.steps.step${step}.description`)}
                </p>
              </div>
            </article>
          )
        })}
      </div>

      {/* 信任背书 */}
      <h3 className="mt-20 text-2xl font-bold tracking-tight text-[#f4f1ea] sm:text-3xl">
        {t('landing.trust.title')}
      </h3>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {TRUST_ITEMS.map(({ icon: Icon, key }) => (
          <article key={key} className={`${styles.card} rounded-2xl p-5`}>
            <span className="flex h-10 w-10 items-center justify-center rounded-full border border-[#f5a524]/40 bg-[#f5a524]/10 text-[#f5a524]">
              <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <h4 className="mt-4 text-base font-semibold text-[#f4f1ea]">{t(`landing.trust.${key}.title`)}</h4>
            <p className="mt-2 text-sm leading-6 text-[#a0a6b3]">{t(`landing.trust.${key}.description`)}</p>
            {key === 'privacy' && (
              <Link
                href="/privacy"
                className="mt-3 inline-block text-sm font-medium text-[#f5a524] underline-offset-4 hover:underline"
              >
                {t('landing.trust.privacyLink')}
              </Link>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
