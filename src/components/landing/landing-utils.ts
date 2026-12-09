import type { MapboxLanguage } from '@/lib/mapbox'

/** 简单占位符替换：`{name}`，供动态目的地 CTA 文案使用（t() 不做隐式插值） */
export function formatMessage(
  template: string,
  values: Record<string, string | number>
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match
  )
}

export function formatLatitude(lat: number): string {
  return `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`
}

export function formatLongitude(lng: number): string {
  return `${Math.abs(lng).toFixed(4)}° ${lng >= 0 ? 'E' : 'W'}`
}

export function formatCoordinatesText(lat: number, lng: number): string {
  return `${formatLatitude(lat)}, ${formatLongitude(lng)}`
}

export function localizedText(
  text: Record<MapboxLanguage, string>,
  locale: MapboxLanguage
): string {
  return text[locale] ?? text.en
}

/** 是否请求减少动态效果；不支持的 environments（如测试环境）视为未请求 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** 滚动到首页锚点区块；减少动态效果时使用瞬时滚动，不支持的 environments（如测试环境）安全忽略 */
export function scrollToLandingSection(sectionId: string): void {
  if (typeof document === 'undefined') return
  const target = document.getElementById(sectionId)
  if (!target) return
  if (typeof target.scrollIntoView === 'function') {
    // 显式传入的 behavior: 'smooth' 不会被 CSS scroll-behavior: auto 覆盖，因此在此按偏好选择
    target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }
}
