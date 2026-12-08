'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { useTranslation } from '@/hooks/use-translation'
import {
  COMPARE_DEFAULT_ID,
  COMPARE_MATRIX_IDS,
  getShowcaseDestination,
  type ShowcaseId,
} from '@/lib/showcase-data'
import { formatMessage, localizedText } from './landing-utils'
import styles from './landing.module.css'

interface BeforeAfterCompareProps {
  onSelectAndCompare: (id: ShowcaseId) => void
}

/** 快捷档位：position 语义为「原图可见百分比」 */
const PRESETS = [
  { key: 'landing.compare.preset.original', value: 88 },
  { key: 'landing.compare.preset.half', value: 50 },
  { key: 'landing.compare.preset.result', value: 12 },
] as const

const clampPosition = (value: number) => Math.min(100, Math.max(0, value))

export function BeforeAfterCompare({ onSelectAndCompare }: BeforeAfterCompareProps) {
  const { t, locale } = useTranslation()
  const frameRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [position, setPosition] = useState(88)

  const slider = getShowcaseDestination(COMPARE_DEFAULT_ID)

  const updateFromClientX = useCallback((clientX: number) => {
    const frame = frameRef.current
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    if (!rect || rect.width <= 0) return
    setPosition(clampPosition(((clientX - rect.left) / rect.width) * 100))
  }, [])

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== undefined && event.button !== 0) return
    draggingRef.current = true
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // 某些环境不支持 pointer capture，忽略即可
      }
    }
    updateFromClientX(event.clientX)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    updateFromClientX(event.clientX)
  }

  const stopDragging = (event: PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false
    if (
      typeof event.currentTarget.hasPointerCapture === 'function' &&
      event.currentTarget.hasPointerCapture(event.pointerId)
    ) {
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // 忽略释放失败
      }
    }
  }

  useEffect(() => {
    // 拖拽中组件卸载时的兜底
    return () => {
      draggingRef.current = false
    }
  }, [])

  const handleSliderKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      const delta = event.key === 'ArrowLeft' ? -1 : 1
      setPosition((prev) => clampPosition(Math.round(prev) + delta))
    }
  }

  if (!slider) return null

  const roundedPosition = Math.round(position)
  const valueText = formatMessage(t('landing.compare.valueText'), { percent: roundedPosition })

  return (
    <section id="compare" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
        {/* 左侧：可拖拽对比 */}
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
            {t('landing.compare.kicker')}
          </p>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#f4f1ea] sm:text-4xl">
            {t('landing.compare.title')}
          </h2>
          <p className="mt-4 text-base leading-7 text-[#a0a6b3]">{t('landing.compare.description')}</p>

          <div
            ref={frameRef}
            className={`${styles.compareFrame} mt-8`}
            data-testid="compare-frame"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
          >
            {/* 成片（底层，全部可见） */}
            <Image
              src={slider.image}
              alt={formatMessage(t('landing.compare.matrix.alt'), {
                destination: slider.name[locale],
              })}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
            {/* 原图（上层，左侧裁剪显示 position%） */}
            {slider.beforeImage && (
              <Image
                src={slider.beforeImage}
                alt={t('landing.compare.matrix.originalAlt')}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="absolute inset-0 object-cover"
                style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
              />
            )}

            <span
              className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold tracking-wide text-white backdrop-blur"
              style={{ opacity: position > 12 ? 1 : 0 }}
            >
              {t('landing.compare.original')}
            </span>
            <span
              className="absolute right-3 top-3 rounded-full bg-[#f5a524]/90 px-2.5 py-1 text-xs font-semibold tracking-wide text-[#1a1206]"
              style={{ opacity: position < 88 ? 1 : 0 }}
            >
              {t('landing.compare.result')}
            </span>

            {/* 分割线 + 滑杆手柄 */}
            <div className={styles.divider} style={{ left: `${position}%` }} aria-hidden="true">
              <div className={styles.dividerHandle}>
                <ChevronLeft className="h-4 w-4" />
                <ChevronRight className="h-4 w-4" />
              </div>
            </div>

            {/* 无障碍滑杆（与视觉分割线重合，键盘可聚焦） */}
            <div
              role="slider"
              tabIndex={0}
              aria-label={t('landing.compare.sliderLabel')}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={roundedPosition}
              aria-valuetext={valueText}
              data-testid="compare-slider"
              className="absolute bottom-0 left-0 h-full w-3 -translate-x-1/2 cursor-ew-resize focus:outline-none"
              style={{ left: `${position}%` }}
              onKeyDown={handleSliderKeyDown}
            >
              <span className="sr-only">{valueText}</span>
            </div>
          </div>

          {/* 快捷档位：激活态由当前位置派生 */}
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t('landing.compare.sliderLabel')}>
            {PRESETS.map((preset) => {
              const isActive = roundedPosition === preset.value
              return (
                <button
                  key={preset.key}
                  type="button"
                  className={`${styles.preset} ${isActive ? styles.presetActive : ''} rounded-full px-3 py-1.5 text-xs font-medium`}
                  aria-pressed={isActive}
                  onClick={() => setPosition(preset.value)}
                >
                  {formatMessage(t(preset.key), { percent: preset.value })}
                </button>
              )
            })}
          </div>
        </div>

        {/* 右侧：同人四城矩阵 */}
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f5a524]">
            {t('landing.compare.matrix.kicker')}
          </p>
          <h3 className="mt-3 text-2xl font-bold tracking-tight text-[#f4f1ea] sm:text-3xl">
            {t('landing.compare.matrix.title')}
          </h3>
          <p className="mt-3 text-sm leading-6 text-[#a0a6b3]">{t('landing.compare.matrix.description')}</p>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4" data-testid="compare-matrix">
            {COMPARE_MATRIX_IDS.map((id) => {
              const item = getShowcaseDestination(id)
              if (!item) return null
              const name = item.name[locale]
              return (
                <button
                  key={id}
                  type="button"
                  className={styles.matrixCard}
                  aria-label={formatMessage(t('landing.compare.matrix.open'), { destination: name })}
                  onClick={() => onSelectAndCompare(id)}
                >
                  <div className="relative aspect-[4/5]">
                    <Image
                      src={item.image}
                      alt={formatMessage(t('landing.compare.matrix.alt'), { destination: name })}
                      fill
                      sizes="(max-width: 640px) 50vw, 280px"
                      className="object-cover"
                    />
                    <span className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white backdrop-blur">
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-3 pb-2.5 pt-8 text-left">
                      <span className="block text-sm font-semibold text-white">{localizedText(item.name, locale)}</span>
                      <span className="block truncate text-xs text-white/70">{localizedText(item.subtitle, locale)}</span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
