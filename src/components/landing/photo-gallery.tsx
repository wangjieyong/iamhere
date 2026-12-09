'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useTranslation } from '@/hooks/use-translation'
import {
  buildCreateHref,
  filterShowcaseDestinations,
  SHOWCASE_GALLERY_FILTERS,
  type ShowcaseGalleryFilter,
} from '@/lib/showcase-data'
import { formatLatitude, formatMessage, localizedText } from './landing-utils'
import styles from './landing.module.css'

const FILTER_LABEL_KEYS: Record<ShowcaseGalleryFilter, string> = {
  all: 'landing.gallery.filter.all',
  city: 'landing.gallery.filter.city',
  night: 'landing.gallery.filter.night',
  nature: 'landing.gallery.filter.nature',
  couple: 'landing.gallery.filter.couple',
}

/** 卡片 EXIF：纬度 + 相机短参数 + 光影，单行等宽显示（与完整坐标分开展示，避免单行截断） */
function buildExif(item: ReturnType<typeof filterShowcaseDestinations>[number], locale: 'zh' | 'en'): string {
  return `${formatLatitude(item.lat)} · ${item.camera} · ${item.lighting[locale]}`
}

export function PhotoGallery() {
  const { t, locale } = useTranslation()
  const [filter, setFilter] = useState<ShowcaseGalleryFilter>('all')

  const items = filterShowcaseDestinations(filter)

  return (
    <section id="gallery" className={`${styles.section} ${styles.container}`} aria-labelledby="landing-gallery-title">
      <div className={styles.sectionHead}>
        <p className={styles.kicker}>{t('landing.gallery.kicker')}</p>
        <h2 id="landing-gallery-title" className={styles.sectionTitle}>
          {t('landing.gallery.title')}
        </h2>
        <p className={styles.sectionDescription}>{t('landing.gallery.description')}</p>
      </div>

      {/* 分类筛选：选中态为纯白底黑字 */}
      <div
        className={styles.galleryFilters}
        role="group"
        aria-label={t('landing.gallery.filterLabel')}
        data-testid="gallery-filters"
      >
        {SHOWCASE_GALLERY_FILTERS.map((item) => {
          const isActive = item === filter
          return (
            <button
              key={item}
              type="button"
              aria-pressed={isActive}
              className={`${styles.pill} ${isActive ? styles.pillActive : ''} rounded-full px-4 py-1.5 text-sm font-medium`}
              onClick={() => setFilter(item)}
            >
              {t(FILTER_LABEL_KEYS[item])}
            </button>
          )
        })}
      </div>

      {/* 4 列 Bento：仅 all 态下京都跨 2 列，构成 4 + 2 + 1 + 1 的完整两行 */}
      <div className={styles.galleryGrid} data-testid="gallery-grid">
        {items.map((item) => {
          const name = localizedText(item.name, locale)
          const isWide = filter === 'all' && item.id === 'kyoto'
          return (
            <article
              key={item.id}
              className={`${styles.galleryCard} ${isWide ? styles.galleryCardWide : ''}`}
              data-showcase-id={item.id}
            >
              <Link
                href={buildCreateHref(item.id)}
                className={styles.galleryLink}
                aria-label={formatMessage(t('landing.gallery.shootHereAria'), { destination: name })}
              >
                <div className={styles.galleryMedia}>
                  <Image
                    src={item.image}
                    alt={formatMessage(t('landing.hero.stageAlt'), { destination: name })}
                    fill
                    sizes={isWide ? '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 50vw' : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw'}
                    className="object-cover"
                    style={{ objectPosition: item.id === 'kyoto' ? 'center 25%' : 'center 20%' }}
                  />
                  <div className={styles.galleryOverlay} aria-hidden="true" />
                  <span className={styles.galleryScene}>{localizedText(item.sceneLabel, locale)}</span>
                  <div className={styles.galleryInfo}>
                    <span className={styles.galleryLocation}>{localizedText(item.galleryLocation, locale)}</span>
                    <span className={`${styles.galleryExif} ${styles.mono}`}>{buildExif(item, locale)}</span>
                    <span className={styles.galleryCta}>{t('landing.gallery.shootHere')}</span>
                  </div>
                </div>
              </Link>
            </article>
          )
        })}
      </div>
    </section>
  )
}
