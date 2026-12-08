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

  const renderNavLinks = (itemClass: string) => (
    <>
      {ANCHORS.map((anchor) => (
        <a
          key={anchor.id}
          href={`#${anchor.id}`}
          className={itemClass}
          onClick={(event) => handleAnchorClick(event, anchor.id)}
        >
          {t(anchor.key)}
        </a>
      ))}
      <Link href="/gallery" className={itemClass} onClick={() => setMenuOpen(false)}>
        {t('ui.myGallery')}
      </Link>
    </>
  )

  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-[#08090d]/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
        {/* 品牌 */}
        <Link href="/" className="flex shrink-0 items-center gap-1.5 whitespace-nowrap sm:gap-2" aria-label="SnapThere">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8"
            style={{
              background: 'linear-gradient(135deg, #f5a524, #ff7e47)',
              color: '#1a1206',
            }}
          >
            <Camera className="h-4 w-4" strokeWidth={2.4} />
          </span>
          <span className="text-base font-bold tracking-tight text-[#f4f1ea] sm:text-lg">SnapThere</span>
        </Link>

        {/* 桌面锚点导航 */}
        <nav
          aria-label={t('landing.nav.primary')}
          className="hidden items-center gap-7 text-sm font-medium text-[#a0a6b3] lg:flex"
        >
          {renderNavLinks('transition-colors hover:text-[#f4f1ea]')}
        </nav>

        {/* 动作区 */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <LanguageSwitcher theme="dark" reloadOnSwitch={false} />
          <UserAvatar theme="dark" />
          <Link
            href={createHref}
            className={`${styles.primaryButton} hidden h-9 shrink-0 items-center rounded-full px-4 text-sm font-semibold md:inline-flex`}
          >
            {t('landing.nav.tryFree')}
          </Link>
          <button
            type="button"
            className={`${styles.ghostButton} flex h-9 w-9 shrink-0 items-center justify-center rounded-full lg:hidden`}
            aria-label={menuOpen ? t('landing.nav.closeMenu') : t('landing.nav.menu')}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* 移动端菜单 */}
      {menuOpen && (
        <nav
          aria-label={t('landing.nav.mobile')}
          className="border-t border-white/5 bg-[#08090d]/95 px-4 py-4 backdrop-blur-md lg:hidden"
        >
          <div className="flex flex-col gap-1 text-sm font-medium text-[#a0a6b3]">
            {renderNavLinks('rounded-md px-3 py-2 transition-colors hover:text-[#f4f1ea]')}
          </div>
          <Link
            href={createHref}
            className={`${styles.primaryButton} mt-3 flex h-10 items-center justify-center rounded-full text-sm font-semibold`}
            onClick={() => setMenuOpen(false)}
          >
            {t('landing.nav.tryFree')}
          </Link>
        </nav>
      )}
    </header>
  )
}
