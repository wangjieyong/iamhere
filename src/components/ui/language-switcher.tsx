'use client';

import { useTranslation } from '@/hooks/use-translation';
import Image from 'next/image';

export type SharedTheme = 'light' | 'dark';

interface LanguageSwitcherProps {
  /** 视觉主题，默认 light，保持既有页面外观 */
  theme?: SharedTheme;
  /** 切换后是否刷新页面。默认 true；首页传 false 以实现无刷新实时切换 */
  reloadOnSwitch?: boolean;
}

const TEXT_CLASS: Record<SharedTheme, string> = {
  light: 'text-sm font-medium hover:text-primary transition-colors flex items-center gap-1',
  dark: 'shrink-0 whitespace-nowrap text-xs sm:text-sm font-medium text-gray-200 hover:text-amber-300 transition-colors flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 sm:px-3 sm:py-1.5 backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70',
};

const PLACEHOLDER_CLASS: Record<SharedTheme, string> = {
  light: 'text-sm font-medium text-gray-400 flex items-center gap-1',
  dark: 'shrink-0 whitespace-nowrap text-xs sm:text-sm font-medium text-gray-400 flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 sm:px-3 sm:py-1.5',
};

/** 暗色主题使用 currentColor 细线矢量地球；浅色主题保持既有 /globe.svg 不变 */
function GlobeIcon({ theme }: { theme: SharedTheme }) {
  if (theme === 'dark') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18" />
        <path d="M12 3a14.5 14.5 0 0 1 0 18a14.5 14.5 0 0 1 0-18z" />
      </svg>
    );
  }
  return <Image src="/globe.svg" alt="" width={16} height={16} />;
}

export function LanguageSwitcher({ theme = 'light', reloadOnSwitch = true }: LanguageSwitcherProps) {
  const { locale, setLocale, isHydrated, isInitialized, t } = useTranslation();

  const toggleLanguage = () => {
    const newLocale = locale === 'zh' ? 'en' : 'zh';
    setLocale(newLocale);
    if (reloadOnSwitch) {
      // 既有页面（如服务端按 Cookie 渲染的法律页）依赖刷新以更新服务端内容
      window.location.reload();
    }
  };

  // 在hydration完成前显示加载状态，避免闪烁
  if (!isHydrated || !isInitialized) {
    return (
      <span className={PLACEHOLDER_CLASS[theme]} aria-hidden="true">
        <GlobeIcon theme={theme} />
        EN
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleLanguage}
      className={TEXT_CLASS[theme]}
      title={`Switch to ${locale === 'zh' ? 'English' : '中文'}`}
      aria-label={`${t('language.chinese')} / ${t('language.english')}`}
    >
      <GlobeIcon theme={theme} />
      {locale === 'zh' ? 'EN' : '中文'}
    </button>
  );
}
