'use client'

import { useCallback, useState, type CSSProperties } from 'react'
import { getShowcaseDestination, type ShowcaseId } from '@/lib/showcase-data'
import { LandingHeader } from './landing-header'
import { HeroShowcase } from './hero-showcase'
import { BeforeAfterCompare } from './before-after-compare'
import { PhotoGallery } from './photo-gallery'
import { WorldMapExplorer } from './world-map-explorer'
import { HowItWorksAndTrust } from './how-it-works-and-trust'
import { TestimonialsAndFooter } from './testimonials-and-footer'
import { ShowcaseDialog } from './showcase-dialog'
import styles from './landing.module.css'

/**
 * 首页组合根：持有唯一的选中目的地状态，
 * Header / Hero / 地图 / 收口 CTA 共用，所有目的地入口均生成 /create?dest=<id>。
 */
export function LandingPage() {
  const [selectedDestId, setSelectedDestId] = useState<ShowcaseId>('paris')
  const [dialogDestId, setDialogDestId] = useState<ShowcaseId | null>(null)

  // 四城矩阵：先更新共享选中态，再打开对比弹窗，不改变滚动位置
  const handleSelectAndCompare = useCallback((id: ShowcaseId) => {
    setSelectedDestId(id)
    setDialogDestId(id)
  }, [])

  const selected = getShowcaseDestination(selectedDestId) ?? getShowcaseDestination('paris')
  if (!selected) return null

  const dialogDestination = dialogDestId ? getShowcaseDestination(dialogDestId) : null

  // 切换目的地时同步更新暗色舞台的环境光变量（仅作用于首页根节点）
  const ambientStyle = {
    '--ambient-primary': selected.ambientLight.primary,
    '--ambient-secondary': selected.ambientLight.secondary,
  } as CSSProperties

  return (
    <div className={styles.root} style={ambientStyle} data-testid="landing-root">
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.grain} aria-hidden="true" />

      <LandingHeader selectedDestId={selected.id} />

      <main id="main">
        <HeroShowcase
          selected={selected}
          onSelectDestination={setSelectedDestId}
          onOpenCompare={() => setDialogDestId(selected.id)}
        />
        <BeforeAfterCompare onSelectAndCompare={handleSelectAndCompare} />
        <PhotoGallery />
        <WorldMapExplorer selected={selected} onSelectDestination={setSelectedDestId} />
        <HowItWorksAndTrust />
        <TestimonialsAndFooter selected={selected} />
      </main>

      <ShowcaseDialog
        destination={dialogDestination}
        onOpenChange={(open) => {
          if (!open) setDialogDestId(null)
        }}
      />
    </div>
  )
}
