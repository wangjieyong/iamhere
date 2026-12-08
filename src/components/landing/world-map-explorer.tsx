'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { ArrowUpRight, MapPin, Search } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import {
  buildCreateHref,
  projectGeoToPercent,
  SHOWCASE_DESTINATIONS,
  type ShowcaseDestination,
  type ShowcaseId,
} from '@/lib/showcase-data'
import { formatCoordinatesText, formatMessage, localizedText } from './landing-utils'
import styles from './landing.module.css'

interface WorldMapExplorerProps {
  selected: ShowcaseDestination
  onSelectDestination: (id: ShowcaseId) => void
}

/**
 * 粗粒度大陆轮廓（经度, 纬度）。仅用于装饰，Pin 与航线一律由真实经纬度投影计算。
 */
const CONTINENTS: [number, number][][] = [
  // 北美
  [[-168,66],[-165,60],[-158,58],[-152,60],[-145,60],[-136,57],[-130,52],[-125,49],[-124,42],[-118,34],[-112,30],[-110,24],[-105,20],[-97,16],[-92,15],[-88,16],[-84,10],[-80,9],[-83,14],[-87,17],[-90,19],[-91,18],[-95,19],[-97,25],[-93,30],[-89,29],[-84,30],[-81,25],[-80,32],[-76,35],[-74,40],[-70,42],[-66,44],[-64,46],[-60,46],[-66,50],[-60,52],[-56,52],[-58,55],[-62,58],[-65,60],[-68,58],[-73,62],[-78,62],[-77,58],[-80,55],[-85,55],[-90,57],[-93,58],[-95,60],[-97,64],[-102,68],[-110,68],[-118,69],[-125,70],[-133,69],[-140,70],[-148,70],[-156,71],[-162,70]],
  // 格陵兰
  [[-45,60],[-52,64],[-55,67],[-58,72],[-62,76],[-58,80],[-45,83],[-30,83],[-20,80],[-22,75],[-25,70],[-32,68],[-40,64]],
  // 南美
  [[-80,9],[-77,4],[-80,-3],[-81,-6],[-77,-12],[-72,-18],[-70,-25],[-71,-32],[-73,-38],[-74,-45],[-74,-52],[-69,-55],[-66,-55],[-68,-50],[-65,-47],[-64,-42],[-62,-39],[-58,-34],[-54,-30],[-48,-26],[-40,-22],[-39,-15],[-35,-9],[-38,-4],[-44,-2],[-50,0],[-52,4],[-60,8],[-66,11],[-72,12],[-78,8]],
  // 欧亚
  [[-10,36],[-9,43],[-2,44],[-5,48],[-2,50],[3,52],[8,54],[8,57],[5,59],[5,62],[10,64],[14,67],[20,70],[28,71],[40,68],[50,69],[60,70],[70,73],[80,73],[90,76],[100,78],[110,77],[120,74],[130,72],[140,72],[150,70],[160,70],[170,70],[180,66],[178,64],[170,60],[162,58],[158,52],[150,46],[142,45],[140,38],[132,34],[128,38],[126,40],[122,38],[120,34],[122,30],[120,26],[114,22],[108,20],[106,15],[109,12],[105,8],[103,2],[100,5],[98,10],[94,16],[90,22],[86,20],[82,10],[78,8],[76,12],[72,20],[68,24],[62,25],[58,25],[56,27],[52,28],[48,30],[48,26],[52,24],[56,22],[58,18],[54,14],[48,12],[44,12],[42,16],[40,20],[38,24],[34,28],[32,31],[34,36],[30,37],[26,37],[23,36],[20,40],[16,40],[14,44],[12,44],[10,42],[8,44],[6,43],[3,42],[0,39],[-6,36]],
  // 非洲
  [[-6,35],[0,37],[10,37],[12,33],[20,32],[30,31],[34,28],[35,22],[38,18],[43,11],[51,12],[48,6],[42,-2],[40,-10],[36,-18],[33,-26],[28,-33],[20,-35],[18,-33],[15,-27],[12,-18],[9,-10],[9,-2],[6,4],[0,5],[-6,4],[-10,6],[-14,10],[-17,15],[-17,21],[-15,26],[-10,30]],
  // 澳大利亚
  [[114,-22],[114,-26],[116,-32],[120,-34],[126,-32],[132,-32],[136,-35],[140,-38],[146,-39],[150,-37],[153,-30],[153,-25],[150,-22],[146,-19],[142,-11],[137,-12],[135,-15],[130,-12],[126,-14],[122,-17],[118,-20]],
  // 东南亚群岛
  [[95,5],[100,2],[104,-3],[110,-7],[115,-8],[120,-9],[125,-9],[130,-8],[135,-6],[140,-8],[141,-4],[135,-2],[130,-1],[125,-2],[120,0],[115,3],[110,4],[105,5],[100,6]],
  // 日本
  [[130,32],[133,34],[137,35],[140,36],[141,40],[142,44],[145,44],[143,41],[141,38],[138,34],[134,33]],
  // 英国
  [[-5,50],[-3,53],[-5,56],[-3,58],[-1,57],[0,53],[1,51]],
  // 马达加斯加
  [[44,-16],[48,-14],[50,-16],[48,-22],[45,-25],[44,-20]],
  // 新西兰
  [[172,-34],[176,-38],[178,-38],[175,-42],[171,-44],[167,-46],[170,-43],[173,-40]],
]

// 南极
const ANTARCTICA: [number, number][] = [[-180,-70],[-150,-73],[-120,-74],[-90,-73],[-60,-64],[-30,-70],[0,-70],[30,-69],[60,-67],[90,-66],[120,-66],[150,-69],[180,-70],[180,-90],[-180,-90]]

const GRID_DEGREES = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150]

/**
 * 为 7 个目的地按钮分配防碰撞交互手柄百分比位置（x/y），
 * 确保欧洲（巴黎/瑞士/威尼斯）与日本（京都/东京）在桌面与移动端均互不遮挡；
 * 真实经纬度仍以独立地理锚点与引线精确保留。
 */
const PIN_HANDLE_POSITIONS: Record<ShowcaseId, { x: number; y: number }> = {
  iceland: { x: 26, y: 16 },
  paris: { x: 33, y: 38 },
  swiss: { x: 52, y: 14 },
  venice: { x: 47, y: 64 },
  santorini: { x: 67, y: 42 },
  kyoto: { x: 78, y: 66 },
  tokyo: { x: 86, y: 18 },
}

function percentToSvgPoint(percent: { x: number; y: number }): { x: number; y: number } {
  return { x: (percent.x / 100) * 360, y: (percent.y / 100) * 180 }
}

function toSvgPoint(lat: number, lng: number): { x: number; y: number } {
  const { x, y } = projectGeoToPercent(lat, lng)
  return { x: (x / 100) * 360, y: (y / 100) * 180 }
}

function polygonPoints(points: [number, number][]): string {
  return points.map(([lng, lat]) => `${lng + 180},${90 - lat}`).join(' ')
}

function routePath(from: ShowcaseDestination, to: ShowcaseDestination): string {
  const a = toSvgPoint(from.lat, from.lng)
  const b = toSvgPoint(to.lat, to.lng)
  // 控制点向极点上抬，形成平滑弧线
  const controlX = (a.x + b.x) / 2
  const controlY = (a.y + b.y) / 2 - Math.min(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.25)
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} Q ${controlX.toFixed(2)} ${controlY.toFixed(2)} ${b.x.toFixed(2)} ${b.y.toFixed(2)}`
}

export function WorldMapExplorer({ selected, onSelectDestination }: WorldMapExplorerProps) {
  const { t, locale } = useTranslation()
  const [query, setQuery] = useState('')
  const name = localizedText(selected.name, locale)

  const matches = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return []
    return SHOWCASE_DESTINATIONS.filter((item) =>
      [item.name.zh, item.name.en, item.address.zh, item.address.en].some((text) =>
        text.toLowerCase().includes(normalized)
      )
    ).slice(0, 5)
  }, [query])

  return (
    <section id="map" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
          {t('landing.map.kicker')}
        </p>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#f4f1ea] sm:text-4xl">
          {t('landing.map.title')}
        </h2>
        <p className="mt-4 text-base leading-7 text-[#a0a6b3]">{t('landing.map.description')}</p>
      </div>

      <div className="mt-10 grid gap-6 lg:grid-cols-12">
        {/* 左：地图 */}
        <div className="lg:col-span-7">
          {/* 模拟搜索栏：本地过滤 7 个展示坐标，不请求 Mapbox */}
          <div className="relative" data-testid="map-search">
            <label htmlFor="landing-map-search" className="sr-only">
              {t('landing.map.searchLabel')}
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a0a6b3]"
              aria-hidden="true"
            />
            <input
              id="landing-map-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('landing.map.searchPlaceholder')}
              className={`${styles.searchInput} ${styles.mono} h-11 rounded-full pl-10 pr-4 text-sm`}
            />
          </div>
          {query.trim() !== '' && (
            <div
              className="relative z-10 mt-2 rounded-xl border border-white/10 bg-[#11131b] p-1.5 shadow-xl shadow-black/40"
              data-testid="map-search-results"
            >
              {matches.length === 0 ? (
                <p className="px-3 py-2 text-sm text-[#a0a6b3]">{t('landing.map.searchNoResults')}</p>
              ) : (
                matches.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-[#f4f1ea] hover:bg-white/10"
                    onClick={() => {
                      onSelectDestination(item.id)
                      setQuery('')
                    }}
                  >
                    <span>{localizedText(item.name, locale)}</span>
                    <span className={`${styles.mono} text-xs text-[#a0a6b3]`}>
                      {formatCoordinatesText(item.lat, item.lng)}
                    </span>
                  </button>
                ))
              )}
              <Link
                href="/create"
                className="mt-1 flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-medium text-[#38bdf8] hover:bg-white/10"
              >
                {t('landing.map.searchCta')}
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}

          <div className={`${styles.mapFrame} mt-4`} data-testid="world-map">
            <svg
              className={styles.mapSvg}
              viewBox="0 0 360 180"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={t('landing.map.mapLabel')}
            >
              {/* 经纬网格 */}
              {GRID_DEGREES.map((degree) => (
                <line
                  key={`v${degree}`}
                  x1={degree + 180}
                  y1={0}
                  x2={degree + 180}
                  y2={180}
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth={0.6}
                />
              ))}
              {[-60, -30, 0, 30, 60].map((degree) => (
                <line
                  key={`h${degree}`}
                  x1={0}
                  y1={90 - degree}
                  x2={360}
                  y2={90 - degree}
                  stroke="rgba(255,255,255,0.07)"
                  strokeWidth={0.6}
                />
              ))}

              {/* 大陆轮廓 */}
              {CONTINENTS.map((points, index) => (
                <polygon
                  key={index}
                  points={polygonPoints(points)}
                  fill="rgba(148,163,184,0.14)"
                  stroke="rgba(203,213,225,0.35)"
                  strokeWidth={0.8}
                  strokeLinejoin="round"
                />
              ))}
              <polygon
                points={polygonPoints(ANTARCTICA)}
                fill="rgba(148,163,184,0.14)"
                stroke="rgba(203,213,225,0.35)"
                strokeWidth={0.8}
                strokeLinejoin="round"
              />

              {/* 从当前坐标出发的航线 */}
              {SHOWCASE_DESTINATIONS.filter((item) => item.id !== selected.id).map((item) => (
                <path
                  key={item.id}
                  d={routePath(selected, item)}
                  fill="none"
                  stroke="rgba(245,165,36,0.55)"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  strokeLinecap="round"
                />
              ))}

              {/* 引线与真实地理锚点（锚点按真实经纬度投影，不可点击，避免与邻近手柄互挡） */}
              {SHOWCASE_DESTINATIONS.map((item) => {
                const geoPercent = projectGeoToPercent(item.lat, item.lng)
                const anchor = percentToSvgPoint(geoPercent)
                const handle = percentToSvgPoint(PIN_HANDLE_POSITIONS[item.id])
                const isActive = item.id === selected.id
                return (
                  <g key={item.id}>
                    <line
                      data-pin-leader={item.id}
                      x1={anchor.x.toFixed(2)}
                      y1={anchor.y.toFixed(2)}
                      x2={handle.x.toFixed(2)}
                      y2={handle.y.toFixed(2)}
                      stroke={isActive ? 'rgba(245,165,36,0.75)' : 'rgba(148,163,184,0.4)'}
                      strokeWidth={isActive ? 0.9 : 0.6}
                    />
                    <circle
                      cx={anchor.x}
                      cy={anchor.y}
                      r={isActive ? 5.5 : 3.2}
                      fill={isActive ? 'rgba(245,165,36,0.18)' : 'rgba(56,189,248,0.14)'}
                    />
                    <circle
                      data-geo-anchor={item.id}
                      data-geo-x={geoPercent.x.toFixed(4)}
                      data-geo-y={geoPercent.y.toFixed(4)}
                      cx={anchor.x}
                      cy={anchor.y}
                      r={isActive ? 2.2 : 1.5}
                      fill={isActive ? '#f5a524' : '#38bdf8'}
                    />
                  </g>
                )
              })}
            </svg>

            {/* 可点击交互手柄：按防碰撞坐标分布，绝不互挡指针事件 */}
            {SHOWCASE_DESTINATIONS.map((item) => {
              const geo = projectGeoToPercent(item.lat, item.lng)
              const handle = PIN_HANDLE_POSITIONS[item.id]
              const isActive = item.id === selected.id
              const label = formatMessage(t('landing.map.pinLabel'), {
                destination: localizedText(item.name, locale),
              })
              const labelBelow = handle.y < 28
              return (
                <button
                  key={item.id}
                  type="button"
                  data-pin-id={item.id}
                  data-geo-x={geo.x.toFixed(4)}
                  data-geo-y={geo.y.toFixed(4)}
                  className={`${styles.pin} ${isActive ? styles.pinActive : ''}`}
                  style={{ left: `${handle.x}%`, top: `${handle.y}%` }}
                  aria-label={label}
                  aria-pressed={isActive}
                  title={label}
                  onClick={() => onSelectDestination(item.id)}
                >
                  <span className={styles.pinCore} aria-hidden="true" />
                  {isActive && (
                    <span
                      className={`${styles.pinLabel} ${labelBelow ? styles.pinLabelBelow : ''} ${styles.mono}`}
                    >
                      {localizedText(item.name, locale)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* 右：坐标详情 */}
        <aside className={`${styles.card} lg:col-span-5`} data-testid="map-detail">
          <div className="grid gap-5 p-5 sm:grid-cols-2 sm:p-6">
            <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-white/10">
              <Image
                key={selected.id}
                src={selected.image}
                alt={formatMessage(t('landing.map.previewAlt'), { destination: name })}
                fill
                sizes="(max-width: 640px) 100vw, 260px"
                className="object-cover"
              />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">{name}</p>
              <h3 className="mt-1 text-xl font-bold text-[#f4f1ea]">{localizedText(selected.subtitle, locale)}</h3>
              <p className="mt-3 text-sm leading-6 text-[#a0a6b3]">{localizedText(selected.description, locale)}</p>

              <dl className={`${styles.mono} mt-4 space-y-1.5 text-xs text-[#d4d8e0]`}>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#a0a6b3]">{t('landing.map.latitude')}</dt>
                  <dd>{selected.lat.toFixed(4)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#a0a6b3]">{t('landing.map.longitude')}</dt>
                  <dd>{selected.lng.toFixed(4)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#a0a6b3]">{t('landing.map.light')}</dt>
                  <dd>{selected.exif}</dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="flex items-center gap-1 text-[#a0a6b3]">
                    <MapPin className="h-3 w-3" aria-hidden="true" />
                    {t('landing.map.scene')}
                  </dt>
                  <dd className="text-right">{localizedText(selected.tag, locale)}</dd>
                </div>
              </dl>
            </div>
          </div>
          <div className="border-t border-white/10 p-5 sm:p-6">
            <Link
              href={buildCreateHref(selected.id)}
              className={`${styles.primaryButton} flex h-12 w-full items-center justify-center rounded-full px-5 text-center text-sm font-semibold`}
              data-testid="map-cta"
            >
              {formatMessage(t('landing.map.cta'), { destination: name })}
            </Link>
          </div>
        </aside>
      </div>
    </section>
  )
}
