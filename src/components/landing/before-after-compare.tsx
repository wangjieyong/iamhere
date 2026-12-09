'use client'

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import Image from 'next/image'
import { useTranslation } from '@/hooks/use-translation'
import {
  COMPARE_DEFAULT_ID,
  COMPARE_MATRIX_IDS,
  getShowcaseDestination,
  type ShowcaseId,
} from '@/lib/showcase-data'
import { formatMessage } from './landing-utils'
import styles from './landing.module.css'

interface BeforeAfterCompareProps {
  onSelectAndCompare: (id: ShowcaseId) => void
}

/** 滑杆有效范围：防止手柄贴边裁切 */
const POSITION_MIN = 4
const POSITION_MAX = 96
const POSITION_DEFAULT = 50

/** 快捷档位：position 语义为「原图可见百分比」 */
const PRESETS = [
  { key: 'landing.compare.preset.original', value: 88 },
  { key: 'landing.compare.preset.half', value: 50 },
  { key: 'landing.compare.preset.result', value: 12 },
] as const

/** 所有写入口（指针、键盘、档位）共用同一钳制 */
const clampPosition = (value: number) => Math.min(POSITION_MAX, Math.max(POSITION_MIN, value))

export function BeforeAfterCompare({ onSelectAndCompare }: BeforeAfterCompareProps) {
  const { t, locale } = useTranslation()
  const frameRef = useRef<HTMLDivElement>(null)
  const draggingRef = useRef(false)
  const [position, setPosition] = useState(POSITION_DEFAULT)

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
  const sliderName = slider.name[locale]

  return (
    <section id="compare" className={`${styles.section} ${styles.container}`} aria-labelledby="landing-compare-title">
      <div className={styles.compareGrid}>
        {/* 左侧：可拖拽对比 + 控制条 */}
        <div className="min-w-0">
          <div
            ref={frameRef}
            className={styles.compareFrame}
            data-testid="compare-frame"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
          >
            {/* 成片（底层，全部可见） */}
            <Image
              src={slider.image}
              alt={formatMessage(t('landing.compare.matrix.alt'), { destination: sliderName })}
              fill
              sizes="(max-width: 1024px) 100vw, 560px"
              className="object-cover"
            />
            {/* 原图（上层，左侧裁剪显示 position%） */}
            {slider.beforeImage && (
              <Image
                src={slider.beforeImage}
                alt={t('landing.compare.matrix.originalAlt')}
                fill
                sizes="(max-width: 1024px) 100vw, 560px"
                className="absolute inset-0 object-cover"
                style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
              />
            )}

            {/* 两个角标常驻可见，不随位置隐藏；窄屏由 CSS 容器换行，避免相互重叠 */}
            <div className={styles.compareBadges}>
              <span className={`${styles.compareBadge} ${styles.compareBadgeBefore}`} data-testid="compare-badge-before">
                {t('landing.compare.originalBadge')}
              </span>
              <span className={`${styles.compareBadge} ${styles.compareBadgeAfter}`} data-testid="compare-badge-after">
                {t('landing.compare.resultBadge')}
              </span>
            </div>

            {/* 分割线 + 滑杆手柄 */}
            <div className={styles.divider} style={{ left: `${position}%` }} aria-hidden="true">
              <div className={styles.dividerHandle}>⇄</div>
            </div>

            {/* 无障碍滑杆（与视觉分割线重合，键盘可聚焦） */}
            <div
              role="slider"
              tabIndex={0}
              aria-label={t('landing.compare.sliderLabel')}
              aria-valuemin={POSITION_MIN}
              aria-valuemax={POSITION_MAX}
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

          {/* 控制条：左 3 档按钮，右等宽拖拽提示 */}
          <div className={styles.compareControls}>
            <div className={styles.presets} role="group" aria-label={t('landing.compare.presetsLabel')}>
              {PRESETS.map((preset) => {
                const isActive = roundedPosition === preset.value
                return (
                  <button
                    key={preset.key}
                    type="button"
                    className={`${styles.preset} ${isActive ? styles.presetActive : ''} rounded-full px-3.5 py-1.5 text-xs font-medium`}
                    aria-pressed={isActive}
                    onClick={() => setPosition(preset.value)}
                  >
                    {t(preset.key)}
                  </button>
                )
              })}
            </div>
            <span className={`${styles.dragHint} ${styles.mono}`}>{t('landing.compare.dragHint')}</span>
          </div>
        </div>

        {/* 右侧：整屏唯一主标题 + 同人四城矩阵 */}
        <div className="min-w-0">
          <p className={styles.kicker}>{t('landing.compare.kicker')}</p>
          <h2 id="landing-compare-title" className={`${styles.sectionTitle} mt-3`}>
            {t('landing.compare.title')}
          </h2>
          <p className={`${styles.sectionDescription} mt-4 max-w-none text-left`}>{t('landing.compare.description')}</p>

          <div className={styles.contactSheetCard} data-testid="compare-sheet">
            <div className={styles.sheetHead}>
              <span className={styles.sheetAvatar}>
                <Image
                  src="/images/showcase/before-female-bedroom.jpg"
                  alt={t('landing.compare.matrix.avatarAlt')}
                  fill
                  sizes="48px"
                  className="object-cover"
                />
              </span>
              <div className="min-w-0">
                <p className={styles.sheetTitle}>{t('landing.compare.matrix.title')}</p>
                <p className={styles.sheetHint}>{t('landing.compare.matrix.description')}</p>
              </div>
            </div>

            <div className={styles.matrixGrid} data-testid="compare-matrix">
              {COMPARE_MATRIX_IDS.map((id) => {
                const item = getShowcaseDestination(id)
                if (!item) return null
                const itemName = item.name[locale]
                return (
                  <button
                    key={id}
                    type="button"
                    data-showcase-id={id}
                    className={styles.matrixCard}
                    aria-label={formatMessage(t('landing.compare.matrix.open'), { destination: itemName })}
                    onClick={() => onSelectAndCompare(id)}
                  >
                    <span className={styles.matrixMedia}>
                      <Image
                        src={item.image}
                        alt={formatMessage(t('landing.compare.matrix.alt'), { destination: itemName })}
                        fill
                        sizes="(max-width: 640px) 50vw, 280px"
                        className="object-cover"
                      />
                      <span className={styles.matrixOverlay} aria-hidden="true" />
                      <span className={styles.matrixFooter}>
                        <span className={styles.matrixName}>{item.heroName[locale]}</span>
                        <span className={`${styles.matrixPill} ${styles.mono}`}>{item.lighting[locale]}</span>
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
