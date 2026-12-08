'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, MapPin } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import {
  buildCreateHref,
  filterShowcaseDestinations,
  SHOWCASE_GALLERY_FILTERS,
  type ShowcaseGalleryFilter,
} from '@/lib/showcase-data'
import { formatCoordinatesText, formatMessage, localizedText } from './landing-utils'
import styles from './landing.module.css'

const FILTER_LABEL_KEYS: Record<ShowcaseGalleryFilter, string> = {
  all: 'landing.gallery.filter.all',
  city: 'landing.gallery.filter.city',
  night: 'landing.gallery.filter.night',
  nature: 'landing.gallery.filter.nature',
  couple: 'landing.gallery.filter.couple',
}

export function PhotoGallery() {
  const { t, locale } = useTranslation()
  const [filter, setFilter] = useState<ShowcaseGalleryFilter>('all')

  const items = filterShowcaseDestinations(filter)

  return (
    <section id="gallery" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
          {t('landing.gallery.kicker')}
        </p>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#f4f1ea] sm:text-4xl">
          {t('landing.gallery.title')}
        </h2>
        <p className="mt-4 text-base leading-7 text-[#a0a6b3]">{t('landing.gallery.description')}</p>
      </div>

      {/* 分类筛选 */}
      <div
        className="mt-8 flex items-center gap-2 overflow-x-auto pb-2"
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
              className={`${styles.pill} ${isActive ? styles.pillActive : ''} rounded-full px-3.5 py-1.5 text-sm font-medium`}
              aria-pressed={isActive}
              onClick={() => setFilter(item)}
            >
              {t(FILTER_LABEL_KEYS[item])}
            </button>
          )
        })}
        <span className="ml-auto shrink-0 pl-3 text-xs text-[#a0a6b3]" data-testid="gallery-count">
          {formatMessage(t('landing.gallery.filterCount'), { count: items.length })}
        </span>
      </div>

      {/* 卡片 */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="gallery-grid">
        {items.map((item) => {
          const name = localizedText(item.name, locale)
          const address = localizedText(item.address, locale)
          return (
            <article key={item.id} className={styles.galleryCard} data-showcase-id={item.id}>
              <Link
                href={buildCreateHref(item.id)}
                className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5a524]"
                aria-label={formatMessage(t('landing.gallery.shootHereAria'), { destination: name })}
              >
                <div className="relative aspect-[4/5]">
                  <Image
                    src={item.image}
                    alt={formatMessage(t('landing.hero.stageAlt'), { destination: name })}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover"
                    style={item.id === 'kyoto' ? { objectPosition: 'center 30%' } : undefined}
                  />
                  <div className={`${styles.galleryOverlay} absolute inset-0`} />
                  <span className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
                    {localizedText(item.tag, locale)}
                  </span>
                  <div className="absolute inset-x-0 bottom-0 p-4">
                    <h3 className="text-lg font-semibold text-white">{name}</h3>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-white/75">
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{address}</span>
                    </p>
                    <p className={`${styles.mono} mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/60`}>
                      <span>{item.exif}</span>
                      <span>{formatCoordinatesText(item.lat, item.lng)}</span>
                    </p>
                    <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#f5a524]">
                      {t('landing.gallery.shootHere')}
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </span>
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

