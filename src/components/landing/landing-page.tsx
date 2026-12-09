'use client'

import { useCallback, useState, type CSSProperties } from 'react'
import localFont from 'next/font/local'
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
 * 首页专用字体：本地托管的 OFL 字体文件，通过 next/font/local 仅挂载在首页根节点，
 * 不依赖在线字体加载器，离线构建时只读取仓库内文件。
 */
const landingSans = localFont({
  src: [
    { path: '../../../public/fonts/plus-jakarta-sans-400.woff2', weight: '400', style: 'normal' },
    { path: '../../../public/fonts/plus-jakarta-sans-500.woff2', weight: '500', style: 'normal' },
    { path: '../../../public/fonts/plus-jakarta-sans-600.woff2', weight: '600', style: 'normal' },
    { path: '../../../public/fonts/plus-jakarta-sans-700.woff2', weight: '700', style: 'normal' },
    { path: '../../../public/fonts/plus-jakarta-sans-800.woff2', weight: '800', style: 'normal' },
  ],
  variable: '--font-landing-sans',
  display: 'swap',
  fallback: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
})

const landingMono = localFont({
  src: [
    { path: '../../../public/fonts/jetbrains-mono-400.woff2', weight: '400', style: 'normal' },
    { path: '../../../public/fonts/jetbrains-mono-500.woff2', weight: '500', style: 'normal' },
  ],
  variable: '--font-landing-mono',
  display: 'swap',
  preload: false,
  fallback: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
})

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

  // 切换目的地时只更新根节点上的环境光变量；渐变过渡由 CSS 完成
  const ambientStyle = {
    '--ambient-1': selected.ambientLight.primary,
    '--ambient-2': selected.ambientLight.secondary,
  } as CSSProperties

  return (
    <div
      className={`${styles.root} ${landingSans.variable} ${landingMono.variable}`}
      style={ambientStyle}
      data-testid="landing-root"
    >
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
