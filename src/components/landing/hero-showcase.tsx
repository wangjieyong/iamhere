'use client'

import Image from 'next/image'
import Link from 'next/link'
import { Check, CircleCheck, Heart, MapPin, MoveHorizontal, ShieldCheck, Zap } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import {
  buildCreateHref,
  getShowcaseDestination,
  HERO_SHOWCASE_IDS,
  type ShowcaseDestination,
  type ShowcaseId,
} from '@/lib/showcase-data'
import { formatCoordinatesText, formatMessage, localizedText, scrollToLandingSection } from './landing-utils'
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
  { top: 14, left: 14, borderTopWidth: 1, borderLeftWidth: 1 },
  { top: 14, right: 14, borderTopWidth: 1, borderRightWidth: 1 },
  { bottom: 14, left: 14, borderBottomWidth: 1, borderLeftWidth: 1 },
  { bottom: 14, right: 14, borderBottomWidth: 1, borderRightWidth: 1 },
] as const

/** 特性速览条：闪电 / 盾牌 / 圆勾 三个语义图标 */
const FEATURES = [
  { key: 'landing.hero.feature.fast', Icon: Zap },
  { key: 'landing.hero.feature.privacy', Icon: ShieldCheck },
  { key: 'landing.hero.feature.free', Icon: CircleCheck },
] as const

export function HeroShowcase({ selected, onSelectDestination, onOpenCompare }: HeroShowcaseProps) {
  const { t, locale } = useTranslation()
  const name = selected.name[locale]
  const createHref = buildCreateHref(selected.id)
  const coordinates = formatCoordinatesText(selected.lat, selected.lng)

  return (
    <section className={`${styles.hero} ${styles.container}`} aria-labelledby="landing-hero-title">
      <div className={styles.heroGrid}>
        {/* 左侧文案与目的地选择 */}
        <div className={styles.heroCopy}>
          <span className={styles.heroBadge}>
            <span className={styles.heroPulseDot} aria-hidden="true" />
            {t('landing.hero.badge')}
          </span>

          <h1 id="landing-hero-title" className={styles.heroTitle}>
            {t('landing.hero.titlePrefix')}
            <span className={styles.gradientText}>{t('landing.hero.titleHighlight')}</span>
            {t('landing.hero.titleSuffix')}
          </h1>
          <p className={styles.heroSubtitle}>{t('landing.hero.subtitle')}</p>

          {/* 目的地选择器玻璃容器 */}
          <div className={styles.destPicker}>
            <div className={styles.pickerHead}>
              <span className={styles.pickerHint}>
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {t('landing.hero.picker.label')}
              </span>
              <span className={`${styles.pickerCoords} ${styles.mono}`} data-testid="hero-coordinates">
                <span className="sr-only">{t('landing.hero.picker.coordinates')}: </span>
                {coordinates}
              </span>
            </div>
            <div
              className={styles.thumbGrid}
              role="group"
              aria-label={t('landing.hero.destinationGroup')}
              data-testid="hero-destinations"
            >
              {HERO_IMAGES.map((item) => {
                const isActive = item.id === selected.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-showcase-id={item.id}
                    className={`${styles.thumb} ${isActive ? styles.thumbActive : ''}`}
                    aria-pressed={isActive}
                    onClick={() => onSelectDestination(item.id)}
                  >
                    <span className={styles.thumbMedia}>
                      <Image
                        src={item.image}
                        alt=""
                        fill
                        sizes="(max-width: 640px) 22vw, 140px"
                        className="object-cover"
                      />
                      <span className={styles.thumbOverlay} aria-hidden="true" />
                      <span className={styles.thumbText}>
                        <span className={styles.thumbName}>{item.heroName[locale]}</span>
                        <span className={styles.thumbLighting}>{item.lighting[locale]}</span>
                      </span>
                      <span className={styles.thumbCheck} aria-hidden="true">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* CTA */}
          <div className={styles.heroCtas}>
            <Link
              href={createHref}
              data-testid="hero-primary-cta"
              className={`${styles.primaryButton} ${styles.ctaRounded} inline-flex h-12 items-center justify-center px-6 text-base`}
            >
              {formatMessage(t('landing.hero.cta'), { destination: name })}
            </Link>
            <button
              type="button"
              className={`${styles.ghostButton} ${styles.ctaRounded} inline-flex h-12 items-center justify-center gap-2 px-5 text-sm font-medium`}
              onClick={() => scrollToLandingSection('compare')}
            >
              <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
              {t('landing.hero.secondaryCta')}
            </button>
          </div>

          <ul className={styles.heroFeatures}>
            {FEATURES.map(({ key, Icon }) => (
              <li key={key}>
                <Icon className="h-4 w-4" aria-hidden="true" />
                {t(key)}
              </li>
            ))}
          </ul>
        </div>

        {/* 右侧视觉舞台 */}
        <div className={styles.heroStage}>
          <div className={styles.heroFrame}>
            <div className={styles.stage} data-testid="hero-stage">
              <Image
                key={selected.id}
                src={selected.image}
                alt={formatMessage(t('landing.hero.stageAlt'), { destination: name })}
                fill
                priority
                sizes="(max-width: 640px) 100vw, 449px"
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

              {/* 顶部 HUD：左 GPS 药丸，右 AFTER 徽标 */}
              <div className={styles.hud} aria-label={t('landing.hero.viewfinder')}>
                <span className={`${styles.hudItem} ${styles.mono}`} data-testid="hero-hud">
                  <span className={styles.gpsDot} aria-hidden="true" />
                  {coordinates} · {selected.camera}
                </span>
                <span className={styles.afterBadge}>{t('landing.hero.afterBadge')}</span>
              </div>
            </div>

            {/* 浮层：< 640px 进入正常文档流；≥ 640px 绝对定位 */}
            <div className={styles.heroOverlays}>
              {selected.beforeImage && (
                <>
                  <svg
                    className={styles.beforeArrow}
                    viewBox="0 0 84 84"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray="5 6"
                    aria-hidden="true"
                  >
                    <path d="M8 80 C 14 44, 36 18, 72 10" />
                    <path d="M58 8 L 74 9 L 70 24" strokeWidth="2.2" strokeDasharray="none" />
                  </svg>
                  <button
                    type="button"
                    className={styles.beforeCard}
                    onClick={onOpenCompare}
                    aria-label={formatMessage(t('landing.hero.beforeAria'), { destination: name })}
                    data-testid="hero-before-card"
                  >
                    <span className={styles.beforeMedia}>
                      <Image
                        src={selected.beforeImage}
                        alt={t('landing.hero.beforeAlt')}
                        fill
                        sizes="138px"
                        className="object-cover"
                      />
                      <span className={styles.beforePill}>{t('landing.hero.beforeBadge')}</span>
                    </span>
                    <span className={styles.beforeCaption}>{t('landing.hero.beforeHint')}</span>
                  </button>
                </>
              )}

              {/* 好友社交通知：内容随目的地整体切换，仅用 CSS 淡入 */}
              <div
                key={selected.id}
                className={styles.socialCard}
                data-testid="hero-social-card"
              >
                <span
                  className={styles.socialAvatar}
                  style={{ background: selected.social.avatarGradient }}
                  aria-hidden="true"
                >
                  {selected.social.username.slice(1, 2).toUpperCase()}
                </span>
                <span className={styles.socialBody}>
                  <span className={styles.socialMeta}>
                    <strong>{selected.social.username}</strong>
                    <span className={styles.socialTime}>{localizedText(selected.social.time, locale)}</span>
                  </span>
                  <span className={styles.socialSource}>
                    {localizedText(selected.social.channel, locale)}
                  </span>
                  <span className={styles.socialText}>{selected.social.body[locale]}</span>
                </span>
                <span
                  className={`${styles.socialLikes} ${styles.mono}`}
                  aria-label={formatMessage(t('landing.hero.socialLikes'), { count: selected.social.likes })}
                  data-testid="hero-social-likes"
                >
                  <Heart className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
                  <span aria-hidden="true">{selected.social.likes}</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
