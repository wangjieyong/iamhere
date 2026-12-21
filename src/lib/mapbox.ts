/**
 * Mapbox Configuration & Search Box API
 *
 * 管理Mapbox地图配置，并封装 Mapbox Search Box API v1 的
 * 自动补全建议（suggest）、地点详情（retrieve）与反解析（reverse）。
 *
 * 约定：
 * - 内存对象使用 `{ lat, lng }`；Mapbox URL 使用 `longitude=lng&latitude=lat`；地图/Marker 使用 `[lng, lat]`。
 * - 所有请求支持 `AbortSignal`，网络/接口失败直接抛出可感知错误，不再回退任何 Mock 数据。
 */

import { MAP_CONFIG } from './constants'

export const MAPBOX_CONFIG = {
  // Mapbox访问令牌
  accessToken: MAP_CONFIG.MAPBOX.ACCESS_TOKEN,

  // 默认地图样式
  style: MAP_CONFIG.MAPBOX.DEFAULT_STYLE,

  // 我的旅行地图浅色低饱和底图样式（不影响创作页默认样式）
  galleryLightStyle: 'mapbox://styles/mapbox/light-v11',

  // 默认地图中心点（全球中心）
  defaultCenter: MAP_CONFIG.MAPBOX.DEFAULT_CENTER,

  // 默认缩放级别（全球视角）
  defaultZoom: MAP_CONFIG.MAPBOX.DEFAULT_ZOOM,

  // Search Box API配置
  searchBox: {
    baseUrl: MAP_CONFIG.MAPBOX.SEARCH_BOX.BASE_URL,
    suggestLimit: MAP_CONFIG.MAPBOX.SEARCH_BOX.SUGGEST_LIMIT,
    reverseLimit: MAP_CONFIG.MAPBOX.SEARCH_BOX.REVERSE_LIMIT,
    types: MAP_CONFIG.MAPBOX.SEARCH_BOX.TYPES,
    reverseTypes: MAP_CONFIG.MAPBOX.SEARCH_BOX.REVERSE_TYPES,
  },
} as const

/**
 * 创作页与生图接口共用的地点契约（向后兼容）
 */
export interface Location {
  lat: number
  lng: number
  address: string
  name?: string
}

export type MapboxLanguage = 'zh' | 'en'

export type MapboxErrorCode =
  | 'not_configured'
  | 'invalid_input'
  | 'http'
  | 'network'
  | 'parse'

/**
 * 可感知的 Mapbox 服务错误。message 中不包含 Token 或完整请求 URL。
 */
export class MapboxServiceError extends Error {
  readonly code: MapboxErrorCode
  readonly status?: number

  constructor(code: MapboxErrorCode, message: string, status?: number) {
    super(message)
    this.name = 'MapboxServiceError'
    this.code = code
    this.status = status
  }
}

/**
 * 读取 trim 后的访问令牌
 */
export function getMapboxAccessToken(): string {
  return (MAPBOX_CONFIG.accessToken || '').trim()
}

/**
 * 检查Mapbox配置是否有效（空串、纯空白、占位符均视为未配置）
 */
export function isMapboxConfigured(): boolean {
  const token = getMapboxAccessToken()
  return token.length > 0 && token !== 'your-mapbox-access-token'
}

/**
 * 生成 UUID v4 格式的 session_token，供 Search Box suggest/retrieve 会话使用。
 * 不依赖额外包：优先使用 Web Crypto，缺失时用随机字节兜底。
 */
export function createSessionToken(): string {
  const bytes = new Uint8Array(16)
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256)
    }
  }

  // RFC 4122 version 4 / variant 1
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  )
}

export function isValidLatitude(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= -90 && value <= 90
}

export function isValidLongitude(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= -180 && value <= 180
}

/**
 * 结构校验，与 validators.validateLocation 的规则保持一致（0 为合法坐标）
 */
export function isValidLocation(value: unknown): value is Location {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const { lat, lng, address, name } = value as Record<string, unknown>
  if (!isValidLatitude(lat) || !isValidLongitude(lng)) {
    return false
  }
  if (typeof address !== 'string' || address.trim().length === 0) {
    return false
  }
  if (name !== undefined && (typeof name !== 'string' || name.trim().length === 0)) {
    return false
  }
  return true
}

export function formatCoordinates(lat: number, lng: number): string {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`
}

export interface SearchBoxOptions {
  language: MapboxLanguage
  sessionToken: string
  signal?: AbortSignal
}

export interface ReverseOptions {
  language: MapboxLanguage
  signal?: AbortSignal
}

export interface LocationSuggestion {
  mapboxId: string
  name: string
  address: string
  featureType: string
}

// ---------- 内部工具 ----------

function assertConfigured(): string {
  if (!isMapboxConfigured()) {
    throw new MapboxServiceError('not_configured', 'Mapbox access token is not configured')
  }
  return getMapboxAccessToken()
}

function assertCoordinates(lng: number, lat: number): void {
  if (!isValidLongitude(lng) || !isValidLatitude(lat)) {
    throw new MapboxServiceError('invalid_input', 'Invalid coordinates for reverse geocoding')
  }
}

function assertLanguage(language: string): void {
  if (language !== 'zh' && language !== 'en') {
    throw new MapboxServiceError('invalid_input', 'Unsupported Mapbox language')
  }
}

async function requestJson(url: URL, label: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url.toString(), { signal })
  } catch (error) {
    if (isAbortError(error)) {
      throw error
    }
    throw new MapboxServiceError('network', `Mapbox ${label} request failed due to a network error`)
  }

  if (!response.ok) {
    throw new MapboxServiceError('http', `Mapbox ${label} request failed with status ${response.status}`, response.status)
  }

  try {
    return await response.json()
  } catch (error) {
    if (isAbortError(error)) {
      throw error
    }
    throw new MapboxServiceError('parse', `Mapbox ${label} response is not valid JSON`)
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

/**
 * 判断文本是否为纯邮编噪声，例如 "100031" 或 "100031, Xicheng District, Beijing"
 */
export function isPostcodeText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) {
    return false
  }
  const firstSegment = trimmed.split(',')[0].trim()
  return /^\d{3,8}(-\d{3,8})?$/.test(firstSegment)
}

/**
 * 组合清晰地址：优先 place_formatted，其次 full_address；
 * 若 name 未包含在地址中，则拼接为 `${name}, ${formatted}`，确保包含地标 + 城市 + 国家。
 */
export function formatLocationAddress(name: string, placeFormatted?: string | null, fullAddress?: string | null): string {
  const formatted = nonEmptyString(placeFormatted) ?? nonEmptyString(fullAddress) ?? ''
  const normalizedName = name.trim().toLowerCase()
  if (!normalizedName) {
    return formatted
  }
  if (formatted.toLowerCase().includes(normalizedName)) {
    return formatted
  }
  return formatted ? `${name.trim()}, ${formatted}` : name.trim()
}

function extractFeatureCoordinates(feature: Record<string, unknown>): [number, number] | null {
  const properties = asRecord(feature.properties)
  const coordinates = properties ? asRecord(properties.coordinates) : null
  if (coordinates) {
    const { longitude, latitude } = coordinates
    if (isValidLongitude(longitude) && isValidLatitude(latitude)) {
      return [longitude, latitude]
    }
  }
  const geometry = asRecord(feature.geometry)
  const raw = geometry ? geometry.coordinates : null
  if (Array.isArray(raw) && raw.length >= 2) {
    const [lng, lat] = raw
    if (isValidLongitude(lng) && isValidLatitude(lat)) {
      return [lng, lat]
    }
  }
  return null
}

function readFeatureText(feature: Record<string, unknown>): { name: string; address: string; featureType: string; mapboxId: string } | null {
  const properties = asRecord(feature.properties)
  if (!properties) {
    return null
  }
  const name = nonEmptyString(properties.name)
  const address = formatLocationAddress(
    name ?? '',
    nonEmptyString(properties.place_formatted),
    nonEmptyString(properties.full_address)
  )
  if (!address) {
    return null
  }
  const featureType = nonEmptyString(properties.feature_type) ?? 'unknown'
  if (featureType === 'postcode') {
    return null
  }
  return {
    name: name ?? '',
    address,
    featureType,
    mapboxId: nonEmptyString(properties.mapbox_id) ?? '',
  }
}

// ---------- Search Box: suggest ----------

/**
 * 自动补全建议：GET /search/searchbox/v1/suggest
 */
export async function suggestLocations(query: string, options: SearchBoxOptions): Promise<LocationSuggestion[]> {
  const token = assertConfigured()
  assertLanguage(options.language)
  const trimmedQuery = query.trim()
  if (!trimmedQuery) {
    return []
  }
  const sessionToken = (options.sessionToken || '').trim()
  if (!sessionToken) {
    throw new MapboxServiceError('invalid_input', 'session_token is required for suggest')
  }

  const url = new URL(`${MAPBOX_CONFIG.searchBox.baseUrl}/suggest`)
  url.searchParams.set('q', trimmedQuery)
  url.searchParams.set('access_token', token)
  url.searchParams.set('session_token', sessionToken)
  url.searchParams.set('language', options.language)
  url.searchParams.set('limit', MAPBOX_CONFIG.searchBox.suggestLimit.toString())
  url.searchParams.set('types', MAPBOX_CONFIG.searchBox.types.join(','))

  const data = asRecord(await requestJson(url, 'suggest', options.signal))
  // 顶层结构不符合契约（非对象、缺失或非数组 suggestions）视为解析错误，而非「无结果」
  if (!data || !Array.isArray(data.suggestions)) {
    throw new MapboxServiceError('parse', 'Mapbox suggest response is missing a suggestions list')
  }
  const suggestions: unknown[] = data.suggestions
  const results: LocationSuggestion[] = []

  for (const raw of suggestions) {
    const suggestion = asRecord(raw)
    if (!suggestion) {
      continue
    }
    const mapboxId = nonEmptyString(suggestion.mapbox_id)
    const name = nonEmptyString(suggestion.name)
    const address = formatLocationAddress(
      name ?? '',
      nonEmptyString(suggestion.place_formatted),
      nonEmptyString(suggestion.full_address)
    )
    const featureType = nonEmptyString(suggestion.feature_type) ?? 'unknown'
    if (!mapboxId || !address || featureType === 'postcode' || isPostcodeText(address)) {
      continue
    }
    results.push({ mapboxId, name: name ?? '', address, featureType })
  }

  return results
}

// ---------- Search Box: retrieve ----------

/**
 * 地点详情解析：GET /search/searchbox/v1/retrieve/{mapbox_id}
 */
export async function retrieveLocation(mapboxId: string, options: SearchBoxOptions): Promise<Location> {
  const token = assertConfigured()
  assertLanguage(options.language)
  const trimmedId = (mapboxId || '').trim()
  if (!trimmedId) {
    throw new MapboxServiceError('invalid_input', 'mapbox_id is required for retrieve')
  }
  const sessionToken = (options.sessionToken || '').trim()
  if (!sessionToken) {
    throw new MapboxServiceError('invalid_input', 'session_token is required for retrieve')
  }

  const url = new URL(`${MAPBOX_CONFIG.searchBox.baseUrl}/retrieve/${encodeURIComponent(trimmedId)}`)
  url.searchParams.set('access_token', token)
  url.searchParams.set('session_token', sessionToken)
  url.searchParams.set('language', options.language)

  const data = asRecord(await requestJson(url, 'retrieve', options.signal))
  if (!data || !Array.isArray(data.features)) {
    throw new MapboxServiceError('parse', 'Mapbox retrieve response is missing a features list')
  }
  const feature = data.features.length > 0 ? asRecord(data.features[0]) : null
  if (!feature) {
    throw new MapboxServiceError('parse', 'Mapbox retrieve response does not contain a feature')
  }

  const text = readFeatureText(feature)
  const coordinates = extractFeatureCoordinates(feature)
  if (!text || !coordinates) {
    throw new MapboxServiceError('parse', 'Mapbox retrieve response is missing coordinates or readable address')
  }

  return {
    lat: coordinates[1],
    lng: coordinates[0],
    address: text.address,
    ...(text.name ? { name: text.name } : {}),
  }
}

// ---------- Search Box: reverse ----------

function reverseTypePriority(featureType: string): number {
  switch (featureType) {
    case 'poi':
      return 0
    case 'place':
    case 'locality':
      return 1
    case 'region':
      return 2
    case 'country':
      return 3
    default:
      return 4
  }
}

function locationKey(name: string, address: string): string {
  const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, ' ').trim()
  return `${normalize(name)}|${normalize(address)}`
}

function coordinateKey(lat: number, lng: number): string {
  return `${lat.toFixed(6)},${lng.toFixed(6)}`
}

/**
 * 反解析附近候选：GET /search/searchbox/v1/reverse
 *
 * - 严格按 (lng, lat) 入参，URL 使用 longitude=lng&latitude=lat。
 * - 过滤邮编噪声，优先 POI/地标，其次城市/地区，最多返回 3 个去重地点；
 *   第 0 项为主地点（使用调用方传入的原始坐标），其余为可切换附近候选。
 * - 仅在成功响应但没有任何可读地名（合法空列表 / 邮编或可读性规则过滤）时，降级为坐标格式地点；
 *   HTTP/网络/解析错误以及结构损坏的 200 响应直接抛出，不走坐标降级。
 */
export async function reverseGeocodeCandidates(lng: number, lat: number, options: ReverseOptions): Promise<Location[]> {
  const token = assertConfigured()
  assertLanguage(options.language)
  assertCoordinates(lng, lat)

  const url = new URL(`${MAPBOX_CONFIG.searchBox.baseUrl}/reverse`)
  url.searchParams.set('longitude', lng.toString())
  url.searchParams.set('latitude', lat.toString())
  url.searchParams.set('access_token', token)
  url.searchParams.set('language', options.language)
  url.searchParams.set('limit', MAPBOX_CONFIG.searchBox.reverseLimit.toString())
  url.searchParams.set('types', MAPBOX_CONFIG.searchBox.reverseTypes.join(','))

  const data = asRecord(await requestJson(url, 'reverse', options.signal))
  if (!data || !Array.isArray(data.features)) {
    throw new MapboxServiceError('parse', 'Mapbox reverse response is missing a features list')
  }
  const features: unknown[] = data.features

  const candidates: Array<{
    key: string
    order: number
    priority: number
    location: Location
  }> = []
  // 结构损坏（非对象 feature、缺 properties、有可读名称却无合法坐标）与「合法但被过滤」严格区分：
  // 只有后者允许坐标降级，前者必须作为解析错误透出。
  let malformed = false

  features.forEach((raw, index) => {
    const feature = asRecord(raw)
    if (!feature) {
      malformed = true
      return
    }
    const text = readFeatureText(feature)
    if (!text) {
      // 无 properties 属于结构损坏；仅无可读名称或邮编噪声属于合法过滤
      if (!asRecord(feature.properties)) {
        malformed = true
      }
      return
    }
    if (isPostcodeText(text.address) || isPostcodeText(text.name)) {
      return
    }
    const coordinates = extractFeatureCoordinates(feature)
    if (!coordinates) {
      // 含可读地名却没有合法坐标：不得静默丢弃或伪造坐标地点
      malformed = true
      return
    }
    const location: Location = {
      lat: coordinates[1],
      lng: coordinates[0],
      address: text.address,
      ...(text.name ? { name: text.name } : {}),
    }
    const key = text.mapboxId || `${locationKey(text.name, text.address)}|${coordinateKey(location.lat, location.lng)}`
    if (candidates.some((candidate) => candidate.key === key)) {
      return
    }
    candidates.push({ key, order: index, priority: reverseTypePriority(text.featureType), location })
  })

  if (malformed) {
    throw new MapboxServiceError('parse', 'Mapbox reverse response contains malformed features')
  }

  if (candidates.length === 0) {
    return [{ lat, lng, address: formatCoordinates(lat, lng) }]
  }

  candidates.sort((a, b) => a.priority - b.priority || a.order - b.order)

  return candidates.slice(0, 3).map((candidate, index) =>
    index === 0 ? { ...candidate.location, lat, lng } : candidate.location
  )
}

/**
 * 反向地理编码：根据坐标获取主地点（复用 reverseGeocodeCandidates 的第 0 项）
 */
export async function reverseGeocode(lng: number, lat: number, options: ReverseOptions): Promise<Location> {
  const candidates = await reverseGeocodeCandidates(lng, lat, options)
  return candidates[0]
}
