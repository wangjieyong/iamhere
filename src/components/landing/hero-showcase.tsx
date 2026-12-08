'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Check, Heart, MoveHorizontal } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import {
  buildCreateHref,
  getShowcaseDestination,
  HERO_SHOWCASE_IDS,
  type ShowcaseDestination,
  type ShowcaseId,
} from '@/lib/showcase-data'
import { formatMessage, scrollToLandingSection } from './landing-utils'
import styles from './landing.module.css'

interface HeroShowcaseProps {
  selected: ShowcaseDestination
  onSelectDestination: (id: ShowcaseId) => void
  onOpenCompare: () => void
}

const HERO_IMAGES = HERO_SHOWCASE_IDS.map((id) => getShowcaseDestination(id)).filter(
  (item): item is ShowcaseDestination => item !== null
)

const CORNERS = [
  { top: 14, left: 14, borderTopWidth: 2, borderLeftWidth: 2 },
  { top: 14, right: 14, borderTopWidth: 2, borderRightWidth: 2 },
  { bottom: 14, left: 14, borderBottomWidth: 2, borderLeftWidth: 2 },
  { bottom: 14, right: 14, borderBottomWidth: 2, borderRightWidth: 2 },
] as const

export function HeroShowcase({ selected, onSelectDestination, onOpenCompare }: HeroShowcaseProps) {
  const { t, locale } = useTranslation()
  const name = selected.name[locale]
  const createHref = buildCreateHref(selected.id)

  const featureKeys = [
    'landing.hero.feature.fast',
    'landing.hero.feature.privacy',
    'landing.hero.feature.free',
  ] as const

  return (
    <section className="relative mx-auto max-w-7xl px-4 pb-20 pt-12 sm:px-6 sm:pt-16 lg:px-8 lg:pb-28 lg:pt-20">
      <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
        {/* 左侧文案与目的地选择 */}
        <div className="lg:col-span-5">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium tracking-wide text-[#e8ebf1]">
            <span className={styles.pulseDot} aria-hidden="true" />
            {t('landing.hero.badge')}
          </span>

          <h1 className="mt-6 text-4xl font-bold leading-[1.1] tracking-tight text-[#f4f1ea] sm:text-5xl lg:text-6xl">
            {t('landing.hero.title')}
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[#a0a6b3] sm:text-lg">
            {t('landing.hero.subtitle')}
          </p>

          {/* 目的地缩略卡 */}
          <div className="mt-7 grid grid-cols-4 gap-2 sm:gap-3" role="group" aria-label={t('landing.hero.destinationGroup')}>
            {HERO_IMAGES.map((item) => {
              const isActive = item.id === selected.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.thumb} min-w-0 rounded-xl p-1.5 text-left sm:p-2`}
                  aria-pressed={isActive}
                  onClick={() => onSelectDestination(item.id)}
                >
                  <div className="relative aspect-[4/5] overflow-hidden rounded-lg">
                    <Image
                      src={item.image}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 20vw, 110px"
                      className="object-cover"
                    />
                  </div>
                  <span
                    className={`mt-2 block truncate text-xs sm:text-sm ${
                      isActive ? 'font-semibold text-[#f5a524]' : 'text-[#a0a6b3]'
                    }`}
                  >
                    {item.name[locale]}
                  </span>
                </button>
              )
            })}
          </div>

          {/* CTA */}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link
              href={createHref}
              data-testid="hero-primary-cta"
              className={`${styles.primaryButton} inline-flex h-12 items-center justify-center rounded-full px-6 text-base font-semibold`}
            >
              {formatMessage(t('landing.hero.cta'), { destination: name })}
            </Link>
            <button
              type="button"
              className={`${styles.ghostButton} inline-flex h-12 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium`}
              onClick={() => scrollToLandingSection('compare')}
            >
              <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
              {t('landing.hero.secondaryCta')}
            </button>
          </div>

          <ul className="mt-7 flex flex-col gap-2 text-sm text-[#a0a6b3] sm:flex-row sm:flex-wrap sm:gap-x-5 sm:gap-y-2">
            {featureKeys.map((key) => (
              <li key={key} className="flex items-center gap-2">
                <Check className="h-4 w-4 text-[#f5a524]" aria-hidden="true" />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        {/* 右侧视觉舞台 */}
        <div className="min-w-0 lg:col-span-7">
          <div className="relative mx-auto w-full max-w-[520px]">
            <div className={styles.stage} data-testid="hero-stage">
              <Image
                key={selected.id}
                src={selected.image}
                alt={formatMessage(t('landing.hero.stageAlt'), { destination: name })}
                fill
                priority
                sizes="(max-width: 640px) 100vw, 520px"
                className={`${styles.stageImage} object-cover`}
              />

              {/* 取景器四角 */}
              {CORNERS.map((corner, index) => (
                <span
                  key={index}
                  className={styles.corner}
                  style={corner}
                  aria-hidden="true"
                />
              ))}

              {/* GPS / 相机参数 HUD */}
              <div className={styles.hud} aria-label={t('landing.hero.viewfinder')}>
                <span className={`${styles.hudItem} ${styles.mono}`}>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#38bdf8]" aria-hidden="true" />
                  {t('landing.hero.hud.gps')} {selected.lat.toFixed(4)}, {selected.lng.toFixed(4)}
                </span>
                <span className={`${styles.hudItem} ${styles.mono} hidden sm:inline-flex`}>
                  {t('landing.hero.hud.cam')} {selected.exif}
                </span>
              </div>
            </div>

            {/* 浮层：< 640px 进入正常文档流，避免与成片或彼此重叠 */}
            <div className="mt-3 flex flex-col gap-3 sm:mt-0 sm:block">
              {selected.beforeImage && (
                <button
                  type="button"
                  className={`${styles.beforeCard} flex w-full items-center gap-3 rounded-xl p-2 sm:absolute sm:bottom-24 sm:left-[-16px] sm:w-auto sm:max-w-[190px] sm:flex-col sm:items-start sm:gap-2 sm:p-2.5`}
                  onClick={onOpenCompare}
                  data-testid="hero-before-card"
                >
                  <div className="relative aspect-square w-20 shrink-0 overflow-hidden rounded-lg sm:aspect-[4/5] sm:w-full">
                    <Image
                      src={selected.beforeImage}
                      alt={t('landing.hero.beforeAlt')}
                      fill
                      sizes="160px"
                      className="object-cover"
                    />
                  </div>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold tracking-wide text-[#f4f1ea]">
                      {t('landing.hero.beforeBadge')}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-[#a0a6b3]">
                      {t('landing.hero.beforeHint')}
                    </span>
                  </span>
                </button>
              )}

              <div
                className={`${styles.socialCard} w-full rounded-xl p-3 sm:absolute sm:bottom-4 sm:right-4 sm:w-[240px]`}
                data-testid="hero-social-card"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#f5a524] to-[#ff7e47] text-xs font-bold text-[#1a1206]">
                    {selected.social.username.slice(1, 2).toUpperCase()}
                  </span>
                  <span className="truncate text-xs font-semibold text-[#f4f1ea]">
                    {selected.social.username}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#d4d8e0]">{selected.social.body[locale]}</p>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[#a0a6b3]">
                  <span className="truncate">{selected.social.context[locale]}</span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <Heart className="h-3 w-3 text-[#ff7e47]" aria-hidden="true" />
                    {formatMessage(t('landing.hero.socialLikes'), { count: 2418 })}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
