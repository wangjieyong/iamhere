'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { getLocale, setLocale as setI18nLocale, t as i18nT, type Locale } from '@/lib/i18n';

type LocaleListener = (newLocale: Locale) => void;

const localeListeners = new Set<LocaleListener>();

export function useTranslation() {
  // 初始状态：服务器端和客户端都使用英文，避免SSR不匹配
  const [locale, setLocaleState] = useState<Locale>('en');
  const [isHydrated, setIsHydrated] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    // 客户端hydration后，读取Cookie中的真实locale
    const currentLocale = getLocale();

    // 设置hydration完成标志
    setIsHydrated(true);
    setLocaleState((prev) => (prev === currentLocale ? prev : currentLocale));
    setIsInitialized(true);

    const listener: LocaleListener = (nextLocale) => {
      setIsHydrated(true);
      setLocaleState((prev) => (prev === nextLocale ? prev : nextLocale));
    };

    localeListeners.add(listener);

    return () => {
      localeListeners.delete(listener);
    };
  }, []);

  const handleSetLocale = useCallback((newLocale: Locale) => {
    // 更新Cookie并广播给同页所有已挂载实例
    setI18nLocale(newLocale);
    setIsHydrated(true);
    setLocaleState((prev) => (prev === newLocale ? prev : newLocale));
    for (const listener of Array.from(localeListeners)) {
      listener(newLocale);
    }
  }, []);

  // 翻译函数：在hydration完成前使用英文，完成后使用实际locale
  const translateFunction = useMemo(() => {
    return (key: string) => {
      // 在hydration完成前，强制使用英文避免不匹配
      const effectiveLocale = isHydrated ? locale : 'en';
      return i18nT(key, effectiveLocale);
    };
  }, [locale, isHydrated]);

  return {
    locale,
    setLocale: handleSetLocale,
    t: translateFunction,
    isHydrated,
    isInitialized,
  };
}
