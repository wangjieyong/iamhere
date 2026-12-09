'use client'

import { useMemo, useState, type KeyboardEvent } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, Search, X } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import {
  buildCreateHref,
  SHOWCASE_DESTINATIONS,
  type ShowcaseDestination,
  type ShowcaseId,
  type ShowcaseMapPosition,
} from '@/lib/showcase-data'
import { formatCoordinatesText, formatMessage, localizedText } from './landing-utils'
import styles from './landing.module.css'

interface WorldMapExplorerProps {
  selected: ShowcaseDestination
  onSelectDestination: (id: ShowcaseId) => void
}

/**
 * 欧亚大陆装饰轮廓（0–100 的视觉百分比坐标系，与 Pin 的 mapPosition 同一空间）。
 * 仅用于首页静态 SVG，不加载任何地图 SDK；真实经纬度只用于坐标文案与创作链接。
 */
const EURASIA_OUTLINE = [
  [14, 30], [18, 18], [26, 12], [34, 8], [50, 4], [66, 6], [82, 8], [94, 14], [96, 26], [90, 34],
  [93, 42], [88, 50], [84, 56], [86, 62], [80, 70], [72, 74], [66, 68], [60, 80], [54, 86], [50, 80],
  [46, 70], [40, 64], [34, 56], [28, 52], [22, 46], [16, 38],
] as const

/**
 * 把顶点序列转成闭合平滑路径：以相邻中点为锚点、顶点为控制点做二次贝塞尔，
 * 得到柔和的大陆剪影，而不是折线多边形。
 */
function smoothClosedPath(points: readonly (readonly [number, number])[]): string {
  const mid = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ]
  const n = points.length
  const f = (v: number) => v.toFixed(2)
  let d = `M ${f(mid(points[n - 1], points[0])[0])} ${f(mid(points[n - 1], points[0])[1])}`
  for (let i = 0; i < n; i += 1) {
    const curr = points[i]
    const next = points[(i + 1) % n]
    const m = mid(curr, next)
    d += ` Q ${f(curr[0])} ${f(curr[1])} ${f(m[0])} ${f(m[1])}`
  }
  return `${d} Z`
}

const EURASIA_PATH = smoothClosedPath(EURASIA_OUTLINE)

/** 从当前坐标出发的虚线航线：控制点向极点上抬形成弧线 */
function routePath(from: ShowcaseMapPosition, to: ShowcaseMapPosition): string {
  const controlX = (from.x + to.x) / 2
  const controlY = (from.y + to.y) / 2 - Math.min(14, Math.hypot(to.x - from.x, to.y - from.y) * 0.3)
  return `M ${from.x} ${from.y} Q ${controlX.toFixed(2)} ${controlY.toFixed(2)} ${to.x} ${to.y}`
}

export function WorldMapExplorer({ selected, onSelectDestination }: WorldMapExplorerProps) {
  const { t, locale } = useTranslation()
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const name = localizedText(selected.name, locale)
  const coordinates = formatCoordinatesText(selected.lat, selected.lng)

  // 本地检索：只过滤 7 个展示坐标，不发任何网络请求
  const matches = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return []
    return SHOWCASE_DESTINATIONS.filter((item) =>
      [
        item.name.zh,
        item.name.en,
        item.address.zh,
        item.address.en,
        item.searchTerm.zh,
        item.searchTerm.en,
      ].some((text) => text.toLowerCase().includes(normalized))
    )
  }, [query])

  // 搜索词同时驱动下拉结果与地图 Pin：空查询展示全部 7 个，非空查询仅展示匹配项
  const isFiltering = query.trim() !== ''
  const visibleDestinations = useMemo(
    () => (isFiltering ? matches : SHOWCASE_DESTINATIONS),
    [isFiltering, matches]
  )
  // 仅当当前坐标可见时才从它出发绘制航线，避免从隐藏的 Pin 引出虚线
  const routeTargets = useMemo(
    () =>
      visibleDestinations.some((item) => item.id === selected.id)
        ? visibleDestinations.filter((item) => item.id !== selected.id)
        : [],
    [visibleDestinations, selected.id]
  )

  const closeSearch = () => {
    setSearchOpen(false)
    setQuery('')
  }

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      closeSearch()
    }
  }

  const handleSelectFromSearch = (id: ShowcaseId) => {
    onSelectDestination(id)
    closeSearch()
  }

  return (
    <section id="map" className={`${styles.section} ${styles.container}`} aria-labelledby="landing-map-title">
      <div className={styles.sectionHead}>
        <p className={styles.kicker}>{t('landing.map.kicker')}</p>
        <h2 id="landing-map-title" className={styles.sectionTitle}>
          {t('landing.map.title')}
        </h2>
        <p className={styles.sectionDescription}>{t('landing.map.description')}</p>
      </div>

      <div className={styles.mapGrid}>
        {/* 左：静态视觉地图 + 内嵌搜索 */}
        <div className="min-w-0">
          <div className={styles.mapCanvas} data-testid="world-map">
            <svg
              className={styles.mapSvg}
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              role="img"
              aria-label={t('landing.map.mapLabel')}
            >
              {/* 大陆轮廓（平滑闭合路径） */}
              <path
                d={EURASIA_PATH}
                fill="rgba(148,163,184,0.12)"
                stroke="rgba(203,213,225,0.28)"
                strokeWidth="1"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              {/* 不列颠群岛与日本列岛（位于大陆轮廓外侧） */}
              <ellipse cx="10" cy="36" rx="2.2" ry="3.6" fill="rgba(148,163,184,0.12)" stroke="rgba(203,213,225,0.28)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              <path
                d="M98,34 Q99,40 98,46 Q97,50 94,54"
                fill="none"
                stroke="rgba(203,213,225,0.35)"
                strokeWidth="1.6"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />

              {/* 从当前坐标出发的虚线航线（与 Pin 共用 mapPosition） */}
              {routeTargets.map((item) => (
                <path
                  key={item.id}
                  className={styles.mapRoute}
                  data-route-to={item.id}
                  d={routePath(selected.mapPosition, item.mapPosition)}
                />
              ))}
            </svg>

            {/* 内嵌玻璃搜索胶囊：点击后原地切换为输入框 */}
            {searchOpen ? (
              <div
                className={styles.mapSearchPanel}
                id="landing-map-search-panel"
                data-testid="map-search"
                onKeyDown={handleSearchKeyDown}
              >
                <div className={styles.mapSearchRow}>
                  <label htmlFor="landing-map-search" className="sr-only">
                    {t('landing.map.searchLabel')}
                  </label>
                  <input
                    id="landing-map-search"
                    type="search"
                    autoFocus
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={t('landing.map.searchPlaceholder')}
                    className={styles.searchInput}
                  />
                  <button
                    type="button"
                    className={styles.mapSearchClose}
                    aria-label={t('landing.map.searchClose')}
                    onClick={closeSearch}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                {query.trim() !== '' && (
                  <div className={styles.mapSearchResults} data-testid="map-search-results">
                    {matches.length === 0 ? (
                      <p className={styles.mapSearchEmpty}>{t('landing.map.searchNoResults')}</p>
                    ) : (
                      matches.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={styles.mapSearchResult}
                          onClick={() => handleSelectFromSearch(item.id)}
                        >
                          <span>{localizedText(item.name, locale)}</span>
                          <span className={`${styles.mono} text-xs text-[#9aa3b5]`}>
                            {formatCoordinatesText(item.lat, item.lng)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                <Link href="/create" className={styles.mapSearchMore}>
                  {t('landing.map.searchCta')}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <button
                type="button"
                className={styles.mapSearch}
                aria-expanded={false}
                aria-controls="landing-map-search-panel"
                aria-label={t('landing.map.searchLabel')}
                onClick={() => setSearchOpen(true)}
                data-testid="map-search-toggle"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span className={styles.mapSearchLabel}>Mapbox Search</span>
                <span aria-hidden="true">·</span>
                <span className={`${styles.mapSearchTerm} ${styles.mono}`}>{selected.searchTerm[locale]}</span>
              </button>
            )}

            {/* 任意地点直达入口：始终可见，全球检索在创作页完成 */}
            <Link href="/create" className={styles.mapCreateLink} data-testid="map-create-link">
              {t('landing.map.searchCta')}
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>

            {/* 7 个带城市名的胶囊 Pin，按欧亚视觉聚焦布局错落分布；搜索时仅渲染匹配项 */}
            {visibleDestinations.map((item) => {
              const isActive = item.id === selected.id
              const label = formatMessage(t('landing.map.pinLabel'), {
                destination: localizedText(item.name, locale),
              })
              return (
                <button
                  key={item.id}
                  type="button"
                  data-pin-id={item.id}
                  data-map-x={item.mapPosition.x}
                  data-map-y={item.mapPosition.y}
                  className={`${styles.pin} ${isActive ? styles.pinActive : ''}`}
                  style={{ left: `${item.mapPosition.x}%`, top: `${item.mapPosition.y}%` }}
                  aria-label={label}
                  aria-pressed={isActive}
                  onClick={() => onSelectDestination(item.id)}
                >
                  <span className={styles.pinDot} aria-hidden="true" />
                  <span className={styles.pinText}>{localizedText(item.name, locale)}</span>
                </button>
              )
            })}
          </div>

          {/* 仅 < 640px 显示的紧凑城市切换条，防止密集 Pin 拥挤 */}
          <div
            className={styles.mapQuickBar}
            role="group"
            aria-label={t('landing.map.quickSelectLabel')}
            data-testid="map-destination-list"
          >
            {SHOWCASE_DESTINATIONS.map((item) => {
              const active = item.id === selected.id
              const itemName = localizedText(item.name, locale)
              return (
                <button
                  key={item.id}
                  type="button"
                  data-quick-dest={item.id}
                  aria-label={formatMessage(t('landing.map.quickDestAria'), { destination: itemName })}
                  aria-pressed={active}
                  onClick={() => onSelectDestination(item.id)}
                  className={`${styles.pill} ${styles.mapQuickPill} ${active ? styles.pillActive : ''} shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium`}
                >
                  {itemName}
                </button>
              )
            })}
          </div>
        </div>

        {/* 右：坐标预览卡（上下满宽结构） */}
        <aside className={styles.mapPreviewCard} data-testid="map-detail">
          <div className={styles.mapBanner}>
            <Image
              key={selected.id}
              src={selected.image}
              alt={formatMessage(t('landing.map.previewAlt'), { destination: name })}
              fill
              sizes="(max-width: 1024px) 100vw, 420px"
              className={`${styles.stageImage} object-cover`}
            />
            <span className={styles.mapBannerFade} aria-hidden="true" />
          </div>
          <div className={styles.mapBody}>
            <p className={`${styles.mapMeta} ${styles.mono}`} data-testid="map-coordinates">
              <span>{coordinates}</span>
              <span className={styles.mapLightPill}>{t('landing.map.light')} · {selected.lighting[locale]}</span>
            </p>
            <h3 className={styles.mapTitle}>{localizedText(selected.mapTitle, locale)}</h3>
            <p className={styles.mapDescription}>{selected.description[locale]}</p>
            <div className={styles.mapCta}>
              <Link
                href={buildCreateHref(selected.id)}
                className={`${styles.primaryButton} ${styles.ctaRounded} flex h-12 w-full items-center justify-center px-5 text-center text-sm`}
                data-testid="map-cta"
              >
                {formatMessage(t('landing.map.cta'), { destination: name })}
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </section>
  )
}
