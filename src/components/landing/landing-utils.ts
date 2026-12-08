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

/** 平滑滚动到首页锚点区块；不支持的 environments（如测试环境）安全忽略 */
export function scrollToLandingSection(sectionId: string): void {
  if (typeof document === 'undefined') return
  const target = document.getElementById(sectionId)
  if (!target) return
  if (typeof target.scrollIntoView === 'function') {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}
