'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Camera, Menu, X } from 'lucide-react'
import { LanguageSwitcher } from '@/components/ui/language-switcher'
import { UserAvatar } from '@/components/ui/user-avatar'
import { useTranslation } from '@/hooks/use-translation'
import { buildCreateHref, type ShowcaseId } from '@/lib/showcase-data'
import { scrollToLandingSection } from './landing-utils'
import styles from './landing.module.css'

interface LandingHeaderProps {
  selectedDestId: ShowcaseId
}

/** 桌面居中只保留 4 个锚点；/gallery 仅出现在已登录头像菜单与移动端抽屉 */
const ANCHORS = [
  { id: 'compare', key: 'landing.nav.compare' },
  { id: 'gallery', key: 'landing.nav.gallery' },
  { id: 'map', key: 'landing.nav.map' },
  { id: 'steps', key: 'landing.nav.steps' },
] as const

export function LandingHeader({ selectedDestId }: LandingHeaderProps) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)

  const createHref = buildCreateHref(selectedDestId)

  const handleAnchorClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string
  ) => {
    event.preventDefault()
    setMenuOpen(false)
    scrollToLandingSection(sectionId)
  }

  return (
    <header className={styles.header}>
      <div className={`${styles.container} ${styles.headerInner}`}>
        {/* 品牌 */}
        <Link href="/" className={styles.brand} aria-label="SnapThere">
          <span className={styles.brandIcon} aria-hidden="true">
            <Camera className="h-4 w-4" strokeWidth={2.4} />
          </span>
          <span className={styles.brandTitle}>SnapThere</span>
        </Link>

        {/* 桌面锚点导航 */}
        <nav aria-label={t('landing.nav.primary')} className={styles.primaryNav}>
          {ANCHORS.map((anchor) => (
            <a
              key={anchor.id}
              href={`#${anchor.id}`}
              className={styles.navLink}
              onClick={(event) => handleAnchorClick(event, anchor.id)}
            >
              {t(anchor.key)}
            </a>
          ))}
        </nav>

        {/* 动作区 */}
        <div className={styles.headerActions}>
          <LanguageSwitcher theme="dark" reloadOnSwitch={false} />
          <UserAvatar theme="dark" />
          <Link
            href={createHref}
            className={`${styles.primaryButton} hidden h-10 shrink-0 items-center px-4 text-sm md:inline-flex`}
          >
            {t('landing.nav.tryFree')}
          </Link>
          <button
            type="button"
            className={styles.menuButton}
            aria-label={menuOpen ? t('landing.nav.closeMenu') : t('landing.nav.menu')}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Menu className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* 移动端菜单：4 个锚点 + /gallery + 带参 CTA */}
      {menuOpen && (
        <nav aria-label={t('landing.nav.mobile')} className={styles.mobileNav}>
          <div className="flex flex-col gap-1">
            {ANCHORS.map((anchor) => (
              <a
                key={anchor.id}
                href={`#${anchor.id}`}
                className={styles.mobileNavLink}
                onClick={(event) => handleAnchorClick(event, anchor.id)}
              >
                {t(anchor.key)}
              </a>
            ))}
            <Link
              href="/gallery"
              prefetch={false}
              className={styles.mobileNavLink}
              onClick={() => setMenuOpen(false)}
            >
              {t('ui.myGallery')}
            </Link>
          </div>
          <Link
            href={createHref}
            className={`${styles.primaryButton} mt-3 flex h-11 items-center justify-center px-4 text-sm`}
            onClick={() => setMenuOpen(false)}
          >
            {t('landing.nav.tryFree')}
          </Link>
        </nav>
      )}
    </header>
  )
}
