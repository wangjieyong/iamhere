"use client"

import { useState, useRef, useEffect } from "react"
import { useSession, signOut } from "next-auth/react"
import { User, LogOut, Settings } from "lucide-react"
import { Button } from "./button"
import Link from "next/link"
import { useTranslation } from "@/hooks/use-translation"
import type { SharedTheme } from "./language-switcher"

interface UserAvatarProps {
  /** 视觉主题，默认 light，保持既有页面外观 */
  theme?: SharedTheme
}

const LOGIN_BUTTON_CLASS: Record<SharedTheme, string> = {
  light: "",
  dark:
    "shrink-0 whitespace-nowrap px-2.5 text-xs sm:px-3 sm:text-sm border-white/20 bg-white/5 text-gray-100 hover:bg-white/10 hover:text-amber-300 backdrop-blur",
}

const TRIGGER_CLASS: Record<SharedTheme, string> = {
  light: "flex items-center space-x-2 p-2 rounded-lg hover:bg-accent transition-colors",
  dark:
    "shrink-0 whitespace-nowrap flex items-center space-x-2 p-1.5 sm:p-2 rounded-lg text-gray-100 hover:bg-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70",
}

const AVATAR_FALLBACK_CLASS: Record<SharedTheme, string> = {
  light: "w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center",
  dark: "w-8 h-8 rounded-full bg-amber-400/15 flex items-center justify-center",
}

const AVATAR_FALLBACK_LARGE_CLASS: Record<SharedTheme, string> = {
  light: "w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center",
  dark: "w-10 h-10 rounded-full bg-amber-400/15 flex items-center justify-center",
}

const AVATAR_ICON_CLASS: Record<SharedTheme, string> = {
  light: "text-primary",
  dark: "text-amber-300",
}

const MENU_CLASS: Record<SharedTheme, string> = {
  light: "absolute right-0 mt-2 w-56 bg-background border border-border rounded-lg shadow-lg z-50",
  dark:
    "absolute right-0 mt-2 w-56 bg-[#151822] border border-white/10 rounded-lg shadow-xl shadow-black/40 z-50 text-gray-100 backdrop-blur",
}

const MENU_DIVIDER_CLASS: Record<SharedTheme, string> = {
  light: "p-3 border-b border-border",
  dark: "p-3 border-b border-white/10",
}

const MENU_TEXT_CLASS: Record<SharedTheme, string> = {
  light: "text-xs text-muted-foreground truncate",
  dark: "text-xs text-gray-400 truncate",
}

const MENU_ITEM_CLASS: Record<SharedTheme, string> = {
  light: "flex items-center space-x-3 px-3 py-2 text-sm rounded-md hover:bg-accent transition-colors w-full",
  dark:
    "flex items-center space-x-3 px-3 py-2 text-sm rounded-md text-gray-100 hover:bg-white/10 hover:text-amber-300 transition-colors w-full",
}

export function UserAvatar({ theme = "light" }: UserAvatarProps = {}) {
  const { t } = useTranslation()
  const { data: session } = useSession()
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
    }
  }, [])

  if (!session?.user) {
    return (
      <Link href="/auth/signin">
        <Button variant="outline" size="sm" className={LOGIN_BUTTON_CLASS[theme]}>
          {t('ui.login')}
        </Button>
      </Link>
    )
  }

  const handleSignOut = async () => {
    await signOut({ callbackUrl: "/" })
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={TRIGGER_CLASS[theme]}
        aria-label={session.user.name || t('ui.user')}
      >
        {session.user.image ? (
          <img
            src={session.user.image}
            alt={session.user.name || "User"}
            className="w-8 h-8 rounded-full"
          />
        ) : (
          <div className={AVATAR_FALLBACK_CLASS[theme]}>
            <User className={`w-4 h-4 ${AVATAR_ICON_CLASS[theme]}`} />
          </div>
        )}
        <span className="text-sm font-medium hidden sm:block">
          {session.user.name || t('ui.user')}
        </span>
      </button>

      {isOpen && (
        <div className={MENU_CLASS[theme]}>
          <div className={MENU_DIVIDER_CLASS[theme]}>
            <div className="flex items-center space-x-3">
              {session.user.image ? (
                <img
                  src={session.user.image}
                  alt={session.user.name || "User"}
                  className="w-10 h-10 rounded-full"
                />
              ) : (
                <div className={AVATAR_FALLBACK_LARGE_CLASS[theme]}>
                  <User className={`w-5 h-5 ${AVATAR_ICON_CLASS[theme]}`} />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {session.user.name || t('ui.user')}
                </p>
                {session.user.email && (
                  <p className={MENU_TEXT_CLASS[theme]}>
                    {session.user.email}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="p-1">
            <Link
              href="/gallery"
              className={MENU_ITEM_CLASS[theme]}
              onClick={() => setIsOpen(false)}
            >
              <User className="w-4 h-4" />
              <span>{t('ui.myGallery')}</span>
            </Link>
            
            <Link
              href="/settings"
              className={MENU_ITEM_CLASS[theme]}
              onClick={() => setIsOpen(false)}
            >
              <Settings className="w-4 h-4" />
              <span>{t('ui.accountSettings')}</span>
            </Link>
            
            <button
              onClick={handleSignOut}
              className={`${MENU_ITEM_CLASS[theme]} text-left`}
            >
              <LogOut className="w-4 h-4" />
              <span>{t('ui.logout')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}