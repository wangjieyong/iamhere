"use client"

import { useState, useCallback, useEffect, useRef, useId } from "react"
import { MapPin, Search, Loader2, Navigation, X, Map as MapIcon, LocateFixed } from "lucide-react"
import * as Dialog from "@radix-ui/react-dialog"
import "mapbox-gl/dist/mapbox-gl.css"
import { Button } from "./button"
import { cn } from "@/lib/utils"
import {
  suggestLocations,
  retrieveLocation,
  reverseGeocodeCandidates,
  createSessionToken,
  formatCoordinates,
  getMapboxAccessToken,
  isAbortError,
  isValidLocation,
  MAPBOX_CONFIG,
  isMapboxConfigured,
  type Location,
  type LocationSuggestion,
  type MapboxLanguage,
} from "@/lib/mapbox"
import {
  FEATURED_POPULAR_LOCATIONS,
  popularLocationIdentity,
  popularLocationToLocation,
  searchPopularLocations,
  type PopularLocation,
} from "@/lib/popular-locations"
import { MAP_CONFIG, UI_CONFIG } from "@/lib/constants"
import { useTranslation } from "@/hooks/use-translation"

export type { Location }

interface MapSelectorProps {
  onLocationSelect: (location: Location | null) => void
  selectedLocation?: Location
}

// ---------- 最近使用地点（localStorage） ----------
// 历史持久化兼容键：老用户浏览器已按此键名存储最近使用地点，严禁改名以免丢失历史记录。
const RECENT_LOCATIONS_KEY = 'iamhere.recentLocations.v1'
const RECENT_LOCATIONS_LIMIT = MAP_CONFIG.RECENT_LOCATIONS_LIMIT

function normalizeIdentityText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim()
}

function locationIdentity(location: Location): string {
  return `${normalizeIdentityText(location.name ?? '')}|${normalizeIdentityText(location.address)}|${location.lat.toFixed(6)},${location.lng.toFixed(6)}`
}

function sanitizeLocation(value: unknown): Location | null {
  if (!isValidLocation(value)) {
    return null
  }
  const { lat, lng, address, name } = value
  return name ? { lat, lng, address, name } : { lat, lng, address }
}

function readRecentLocations(): Location[] {
  try {
    const raw = window.localStorage.getItem(RECENT_LOCATIONS_KEY)
    if (!raw) {
      return []
    }
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) {
      return []
    }
    const seen = new Set<string>()
    const result: Location[] = []
    for (const item of parsed) {
      const location = sanitizeLocation(item)
      if (!location) {
        continue
      }
      const key = locationIdentity(location)
      if (seen.has(key)) {
        continue
      }
      seen.add(key)
      result.push(location)
    }
    return result.slice(0, RECENT_LOCATIONS_LIMIT)
  } catch {
    // localStorage 不可用或 JSON 损坏时降级为空列表
    return []
  }
}

function writeRecentLocations(locations: Location[]): void {
  try {
    window.localStorage.setItem(RECENT_LOCATIONS_KEY, JSON.stringify(locations))
  } catch {
    // 写入失败（容量/隐私策略）时仅保留内存状态
  }
}

function addRecentLocation(locations: Location[], location: Location): Location[] {
  const key = locationIdentity(location)
  return [location, ...locations.filter((item) => locationIdentity(item) !== key)].slice(
    0,
    RECENT_LOCATIONS_LIMIT
  )
}

// ---------- 搜索结果合并 ----------

type MergedSearchItem =
  | { source: 'mapbox'; key: string; suggestion: LocationSuggestion }
  | { source: 'popular'; key: string; location: PopularLocation }

function toPopularItems(locations: PopularLocation[]): MergedSearchItem[] {
  return locations.map((location) => ({
    source: 'popular' as const,
    key: `popular:${location.id}`,
    location,
  }))
}

function mergeSearchItems(
  suggestions: LocationSuggestion[],
  popular: PopularLocation[],
  locale: MapboxLanguage
): MergedSearchItem[] {
  const items: MergedSearchItem[] = []
  const seenMapboxIds = new Set<string>()

  for (const suggestion of suggestions) {
    if (seenMapboxIds.has(suggestion.mapboxId)) {
      continue
    }
    seenMapboxIds.add(suggestion.mapboxId)
    items.push({ source: 'mapbox', key: `mapbox:${suggestion.mapboxId}`, suggestion })
  }

  const onlineIdentities = new Set(
    suggestions.map(
      (suggestion) =>
        `${normalizeIdentityText(suggestion.name)}|${normalizeIdentityText(suggestion.address)}`
    )
  )
  const seenPopularIds = new Set<string>()

  for (const location of popular) {
    if (seenPopularIds.has(location.id) || onlineIdentities.has(popularLocationIdentity(location, locale))) {
      continue
    }
    seenPopularIds.add(location.id)
    items.push({ source: 'popular', key: `popular:${location.id}`, location })
  }

  return items
}

// ---------- 搜索框（卡片与弹窗各自实例化） ----------

interface LocationSearchProps {
  language: MapboxLanguage
  onSelect: (location: Location) => void
  /**
   * 用户点选某个候选（热门或在线建议）时的同步通知：
   * 在任何异步 retrieve 开始之前触发，宿主必须借此立即登记新的选点意图
   * （使旧定位/旧反解析失效），保证「最后一次用户操作」决定最终地点。
   */
  onSelectStart?: () => void
  onDropdownOpenChange?: (open: boolean) => void
  /**
   * 宿主（弹窗）持有的取消句柄：宿主开启新的选点意图（点地图/拖拽/候选/定位）时，
   * 通过它取消本搜索框在途的 suggest/retrieve 并清理加载态，避免旧 retrieve 抢回草稿。
   */
  cancelRef?: React.MutableRefObject<(() => void) | null>
}

function LocationSearch({ language, onSelect, onSelectStart, onDropdownOpenChange, cancelRef }: LocationSearchProps) {
  const { t } = useTranslation()
  const baseId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const listId = `${baseId}-listbox`
  const optionId = (index: number) => `${baseId}-option-${index}`

  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<MergedSearchItem[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [isLoading, setIsLoading] = useState(false)
  const [isRetrieving, setIsRetrieving] = useState(false)
  const [error, setError] = useState<{ kind: 'search' | 'retrieve'; message: string } | null>(null)

  const mountedRef = useRef(true)
  const languageRef = useRef(language)
  const queryRef = useRef('')
  // session_token 在挂载 effect 中惰性创建，避免每次渲染都生成无用的 UUID
  const sessionTokenRef = useRef<string>('')
  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const failedItemRef = useRef<MergedSearchItem | null>(null)
  const tRef = useRef(t)
  const onSelectRef = useRef(onSelect)
  const onSelectStartRef = useRef(onSelectStart)
  const onDropdownOpenChangeRef = useRef(onDropdownOpenChange)

  // 注意：languageRef 只在下方 effect 中更新，用于识别真实的语言切换
  tRef.current = t
  onSelectRef.current = onSelect
  onSelectStartRef.current = onSelectStart
  onDropdownOpenChangeRef.current = onDropdownOpenChange

  const setDropdownOpen = useCallback((open: boolean) => {
    setIsOpen(open)
    if (!open) {
      setActiveIndex(-1)
    }
    onDropdownOpenChangeRef.current?.(open)
  }, [])

  const cancelPendingRequests = useCallback(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current)
      debounceRef.current = null
    }
    abortRef.current?.abort()
    abortRef.current = null
    requestIdRef.current += 1
  }, [])

  // 使所有在途请求失效并同步清理加载/错误态：
  // 过期请求的 finally 会跳过清理，因此必须在使请求失效的入口同步复位，避免加载态残留
  const invalidateRequests = useCallback(() => {
    cancelPendingRequests()
    failedItemRef.current = null
    setIsLoading(false)
    setIsRetrieving(false)
    setError(null)
  }, [cancelPendingRequests])

  // 向宿主登记取消句柄，卸载时注销
  useEffect(() => {
    if (!cancelRef) {
      return
    }
    cancelRef.current = invalidateRequests
    return () => {
      if (cancelRef.current === invalidateRequests) {
        cancelRef.current = null
      }
    }
  }, [cancelRef, invalidateRequests])

  const executeSearch = useCallback(
    (rawQuery: string) => {
      cancelPendingRequests()
      const requestId = requestIdRef.current
      const trimmedQuery = rawQuery.trim()
      const localMatches = searchPopularLocations(trimmedQuery)
      setItems(toPopularItems(localMatches))
      setActiveIndex(-1)
      setError(null)

      if (!trimmedQuery) {
        setIsLoading(false)
        return
      }

      const controller = new AbortController()
      abortRef.current = controller
      setIsLoading(true)

      suggestLocations(trimmedQuery, {
        language: languageRef.current,
        sessionToken: sessionTokenRef.current,
        signal: controller.signal,
      })
        .then((suggestions) => {
          if (!mountedRef.current || requestId !== requestIdRef.current) {
            return
          }
          setItems(mergeSearchItems(suggestions, localMatches, languageRef.current))
        })
        .catch((requestError: unknown) => {
          if (!mountedRef.current || isAbortError(requestError) || requestId !== requestIdRef.current) {
            return
          }
          setError({ kind: 'search', message: tRef.current('map.searchFailed') })
        })
        .finally(() => {
          if (!mountedRef.current || requestId !== requestIdRef.current) {
            return
          }
          setIsLoading(false)
          if (abortRef.current === controller) {
            abortRef.current = null
          }
        })
    },
    [cancelPendingRequests]
  )

  useEffect(() => {
    mountedRef.current = true
    sessionTokenRef.current = createSessionToken()
    return () => {
      mountedRef.current = false
      cancelPendingRequests()
    }
  }, [cancelPendingRequests])

  // 语言切换：取消在途请求、轮换 session_token，并按当前关键词重新搜索
  useEffect(() => {
    if (languageRef.current === language) {
      return
    }
    languageRef.current = language
    sessionTokenRef.current = createSessionToken()

    cancelPendingRequests()
    setError(null)
    setIsLoading(false)
    setIsRetrieving(false)
    const currentQuery = queryRef.current.trim()
    setItems(toPopularItems(searchPopularLocations(currentQuery)))
    if (currentQuery) {
      setIsLoading(true)
      debounceRef.current = setTimeout(
        () => executeSearch(currentQuery),
        UI_CONFIG.DEBOUNCE.SEARCH_MS
      )
    }
  }, [language, cancelPendingRequests, executeSearch])

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value
    setQuery(value)
    queryRef.current = value
    setDropdownOpen(true)
    invalidateRequests()
    setItems(toPopularItems(searchPopularLocations(value)))

    if (!value.trim()) {
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    debounceRef.current = setTimeout(
      () => executeSearch(value),
      UI_CONFIG.DEBOUNCE.SEARCH_MS
    )
  }

  const handleSelectItem = async (item: MergedSearchItem) => {
    if (item.source === 'popular') {
      setDropdownOpen(false)
      // 用户点选即为新的选点意图：先同步通知宿主（使旧定位等失效），
      // 再清理本组件在途 retrieve 并提交热门地点
      onSelectStartRef.current?.()
      invalidateRequests()
      onSelectRef.current(popularLocationToLocation(item.location, languageRef.current))
      return
    }

    setDropdownOpen(false)
    // 在启动 retrieve 之前同步登记新的选点意图：宿主使旧定位/旧反解析失效，
    // 本组件取消在途 suggest；此后旧回调一律不得提交，也不得取消这次 retrieve
    //（注意：宿主取消发生在新 controller 创建之前，不会误伤即将启动的请求）
    onSelectStartRef.current?.()
    cancelPendingRequests()
    failedItemRef.current = null
    setError(null)
    const requestId = requestIdRef.current
    const sessionToken = sessionTokenRef.current
    const controller = new AbortController()
    abortRef.current = controller
    setIsRetrieving(true)
    setError(null)

    let retrieveSucceeded = false
    try {
      const location = await retrieveLocation(item.suggestion.mapboxId, {
        language: languageRef.current,
        sessionToken,
        signal: controller.signal,
      })
      retrieveSucceeded = true
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        return
      }
      failedItemRef.current = null
      setQuery(location.name || location.address)
      queryRef.current = location.name || location.address
      onSelectRef.current(location)
    } catch (retrieveError) {
      if (!mountedRef.current || isAbortError(retrieveError) || requestId !== requestIdRef.current) {
        return
      }
      failedItemRef.current = item
      setError({ kind: 'retrieve', message: tRef.current('map.retrieveFailed') })
    } finally {
      // session_token 生命周期与 UI 加载态解耦：仅成功完成 retrieve 后轮换；
      // 失败/中止时保留原 token，使「重试」仍匹配原 suggest 会话（Mapbox retrieve 契约）。
      // 宿主在 onSelect 中可能同步 bump requestId（如弹窗 beginIntent），因此轮换不能放在 requestId 守卫内。
      if (retrieveSucceeded && sessionTokenRef.current === sessionToken) {
        sessionTokenRef.current = createSessionToken()
      }
      if (mountedRef.current && requestId === requestIdRef.current) {
        setIsRetrieving(false)
        if (abortRef.current === controller) {
          abortRef.current = null
        }
      }
    }
  }

  const handleRetry = () => {
    if (error?.kind === 'retrieve' && failedItemRef.current) {
      void handleSelectItem(failedItemRef.current)
      return
    }
    executeSearch(queryRef.current)
  }

  const handleClear = () => {
    setQuery('')
    queryRef.current = ''
    invalidateRequests()
    setItems([])
    setDropdownOpen(false)
    inputRef.current?.focus()
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (!isOpen) {
        setDropdownOpen(true)
        return
      }
      setActiveIndex((previous) =>
        items.length === 0 ? -1 : Math.min(previous + 1, items.length - 1)
      )
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      if (!isOpen) {
        setDropdownOpen(true)
        return
      }
      setActiveIndex((previous) => (items.length === 0 ? -1 : Math.max(previous - 1, 0)))
      return
    }
    if (event.key === 'Enter') {
      if (isOpen && activeIndex >= 0 && items[activeIndex]) {
        event.preventDefault()
        void handleSelectItem(items[activeIndex])
      }
      return
    }
    if (event.key === 'Escape' && isOpen) {
      event.preventDefault()
      setDropdownOpen(false)
    }
  }

  const typeLabel = (item: MergedSearchItem) => {
    if (item.source === 'popular') {
      return t('map.locationTypePopular')
    }
    switch (item.suggestion.featureType) {
      case 'poi':
        return t('map.locationTypePoi')
      case 'place':
      case 'locality':
      case 'neighborhood':
      case 'district':
        return t('map.locationTypeCity')
      case 'region':
      case 'country':
        return t('map.locationTypeRegion')
      default:
        return t('map.locationTypePoi')
    }
  }

  const showList = isOpen && !error && items.length > 0
  const showSearching = isOpen && !error && items.length === 0 && isLoading
  const showEmpty = isOpen && !error && items.length === 0 && !isLoading && query.trim().length > 0

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && activeIndex >= 0 ? optionId(activeIndex) : undefined}
          aria-label={t('map.search')}
          autoComplete="off"
          value={query}
          onChange={handleInputChange}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (query.trim()) {
              setDropdownOpen(true)
            }
          }}
          onBlur={() => setDropdownOpen(false)}
          placeholder={t('map.searchPlaceholder')}
          className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-9 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
        {isLoading || isRetrieving ? (
          <Loader2
            className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground"
            aria-hidden="true"
          />
        ) : query ? (
          <button
            type="button"
            aria-label={t('map.clearSearch')}
            onMouseDown={(event) => event.preventDefault()}
            onClick={handleClear}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-2 flex items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-destructive"
        >
          <span>{error.message}</span>
          <button
            type="button"
            onClick={handleRetry}
            className="rounded-md px-2 py-1 font-medium hover:bg-destructive/10"
          >
            {t('map.retry')}
          </button>
        </div>
      )}

      {showList && (
        <div
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-background shadow-md"
        >
          {items.map((item, index) => {
            const label =
              item.source === 'popular' ? item.location.name[language] : item.suggestion.name
            const subtitle =
              item.source === 'popular' ? item.location.address[language] : item.suggestion.address
            return (
              <div
                key={item.key}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => void handleSelectItem(item)}
                className={cn(
                  'flex cursor-pointer items-start gap-2 px-3 py-2 text-sm',
                  index === activeIndex ? 'bg-accent' : 'hover:bg-accent'
                )}
              >
                <MapPin className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-foreground">{label}</div>
                  <div className="truncate text-xs text-muted-foreground">{subtitle}</div>
                </div>
                <span className="flex-shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] text-secondary-foreground">
                  {typeLabel(item)}
                </span>
              </div>
            )
          })}
        </div>
      )}

      {showSearching && (
        <div className="absolute z-20 mt-1 w-full rounded-md border bg-background px-3 py-3 text-center text-sm text-muted-foreground shadow-md">
          {t('map.searching')}
        </div>
      )}

      {showEmpty && (
        <div className="absolute z-20 mt-1 w-full rounded-md border bg-background px-3 py-4 text-center text-sm text-muted-foreground shadow-md">
          <div>{t('map.noResults')}</div>
          <div className="mt-1 text-xs">{t('map.noResultsTip')}</div>
        </div>
      )}
    </div>
  )
}

// ---------- 大尺寸地图选点弹窗 ----------

type MapboxGlModule = typeof import('mapbox-gl').default

interface MapPickerDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  language: MapboxLanguage
  selectedLocation?: Location
  onConfirm: (location: Location) => void
}

function MapPickerDialog({ open, onOpenChange, language, selectedLocation, onConfirm }: MapPickerDialogProps) {
  const { t } = useTranslation()
  const [draftLocation, setDraftLocation] = useState<Location | null>(null)
  const [draftCoordinates, setDraftCoordinates] = useState<{ lat: number; lng: number } | null>(null)
  const [nearbyCandidates, setNearbyCandidates] = useState<Location[]>([])
  const [isResolving, setIsResolving] = useState(false)
  const [resolveError, setResolveError] = useState<string | null>(null)
  const [isLocating, setIsLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)
  const [mapFailed, setMapFailed] = useState(false)

  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<import('mapbox-gl').Map | null>(null)
  const markerRef = useRef<import('mapbox-gl').Marker | null>(null)
  const mapboxGlRef = useRef<MapboxGlModule | null>(null)
  const openRef = useRef(false)
  const languageRef = useRef(language)
  const tRef = useRef(t)
  const selectedLocationRef = useRef(selectedLocation)
  const draftLocationRef = useRef<Location | null>(null)
  const lastCoordinatesRef = useRef<{ lat: number; lng: number } | null>(null)
  const reverseRequestIdRef = useRef(0)
  const reverseAbortRef = useRef<AbortController | null>(null)
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchDropdownOpenRef = useRef(false)
  const searchCancelRef = useRef<(() => void) | null>(null)
  const onConfirmRef = useRef(onConfirm)
  const resolveCoordinatesRef = useRef<(coordinates: { lat: number; lng: number }) => void>(() => {})

  languageRef.current = language
  tRef.current = t
  selectedLocationRef.current = selectedLocation
  onConfirmRef.current = onConfirm

  const applyDraftLocation = useCallback((location: Location | null) => {
    draftLocationRef.current = location
    setDraftLocation(location)
  }, [])

  const ensureMarker = useCallback((lng: number, lat: number) => {
    const map = mapRef.current
    const mapboxgl = mapboxGlRef.current
    if (!map || !mapboxgl) {
      return
    }
    if (!markerRef.current) {
      const marker = new mapboxgl.Marker({ draggable: true, color: '#2563eb' })
      marker.setLngLat([lng, lat])
      marker.addTo(map)
      marker.on('dragend', () => {
        const lngLat = marker.getLngLat()
        resolveCoordinatesRef.current({ lat: lngLat.lat, lng: lngLat.lng })
      })
      markerRef.current = marker
      return
    }
    markerRef.current.setLngLat([lng, lat])
  }, [])

  // 使更早的选点意图失效：abort 旧 reverse、递增统一意图序号、取消搜索框在途 retrieve。
  // 不触发 setState，供关闭/卸载清理路径使用。
  const invalidateIntent = useCallback(() => {
    reverseAbortRef.current?.abort()
    reverseAbortRef.current = null
    reverseRequestIdRef.current += 1
    searchCancelRef.current?.()
    return reverseRequestIdRef.current
  }, [])

  // 开启新的选点意图（点地图 / 拖拽 / 搜索选点 / 候选切换 / 浏览器定位）：
  // 旧请求全部失效并复位旧的解析/定位状态，回调必须校验返回的意图序号才能写入草稿
  const beginIntent = useCallback(() => {
    const intent = invalidateIntent()
    setIsResolving(false)
    setResolveError(null)
    setIsLocating(false)
    setLocateError(null)
    return intent
  }, [invalidateIntent])

  // 点击地图 / 拖拽 Marker / 定位：只更新草稿，不关闭弹窗、不回填父级
  const resolveCoordinates = useCallback(
    (coordinates: { lat: number; lng: number }) => {
      if (!openRef.current) {
        return
      }
      const intent = beginIntent()
      const controller = new AbortController()
      reverseAbortRef.current = controller
      const { lat, lng } = coordinates

      lastCoordinatesRef.current = { lat, lng }
      setDraftCoordinates({ lat, lng })
      ensureMarker(lng, lat)
      applyDraftLocation(null)
      setNearbyCandidates([])
      setResolveError(null)
      setIsResolving(true)

      reverseGeocodeCandidates(lng, lat, {
        language: languageRef.current,
        signal: controller.signal,
      })
        .then((candidates) => {
          if (!openRef.current || intent !== reverseRequestIdRef.current) {
            return
          }
          const [primary, ...rest] = candidates
          applyDraftLocation(primary ? { ...primary, lat, lng } : null)
          setNearbyCandidates(rest.slice(0, 2))
        })
        .catch((error: unknown) => {
          if (!openRef.current || isAbortError(error) || intent !== reverseRequestIdRef.current) {
            return
          }
          setResolveError(tRef.current('map.reverseFailed'))
        })
        .finally(() => {
          if (!openRef.current || intent !== reverseRequestIdRef.current) {
            return
          }
          setIsResolving(false)
          if (reverseAbortRef.current === controller) {
            reverseAbortRef.current = null
          }
        })
    },
    [applyDraftLocation, beginIntent, ensureMarker]
  )

  resolveCoordinatesRef.current = resolveCoordinates

  const flyToLocation = useCallback((location: Location, zoom: number) => {
    ensureMarker(location.lng, location.lat)
    mapRef.current?.flyTo({ center: [location.lng, location.lat], zoom, essential: true })
  }, [ensureMarker])

  // 搜索建议 / 热门项选中：开启新意图（取消在途 retrieve、reverse 与定位），再落草稿
  const handleSearchSelect = useCallback(
    (location: Location) => {
      if (!openRef.current) {
        return
      }
      beginIntent()
      lastCoordinatesRef.current = { lat: location.lat, lng: location.lng }
      setDraftCoordinates({ lat: location.lat, lng: location.lng })
      applyDraftLocation(location)
      setNearbyCandidates([])
      setResolveError(null)
      flyToLocation(location, 15)
    },
    [applyDraftLocation, beginIntent, flyToLocation]
  )

  const handleCandidateSelect = useCallback(
    (candidate: Location) => {
      if (!openRef.current) {
        return
      }
      beginIntent()
      lastCoordinatesRef.current = { lat: candidate.lat, lng: candidate.lng }
      setDraftCoordinates({ lat: candidate.lat, lng: candidate.lng })
      applyDraftLocation(candidate)
      flyToLocation(candidate, 15)
    },
    [applyDraftLocation, beginIntent, flyToLocation]
  )

  const handleReverseRetry = useCallback(() => {
    const coordinates = lastCoordinatesRef.current
    if (coordinates) {
      resolveCoordinatesRef.current(coordinates)
    }
  }, [])

  const handleConfirm = () => {
    const draft = draftLocationRef.current
    if (!draft || isResolving) {
      return
    }
    // 确认后关闭弹窗：立即使所有未决操作失效，杜绝旧回调再改动草稿
    invalidateIntent()
    onConfirmRef.current(draft)
  }

  const locateCurrentPosition = useCallback(() => {
    if (!openRef.current) {
      return
    }
    if (!navigator.geolocation) {
      setLocateError(tRef.current('map.geolocationNotSupported'))
      return
    }
    const intent = beginIntent()
    const isCurrent = () => openRef.current && reverseRequestIdRef.current === intent
    setIsLocating(true)
    setLocateError(null)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!isCurrent()) {
          return
        }
        const { latitude, longitude } = position.coords
        setIsLocating(false)
        mapRef.current?.flyTo({ center: [longitude, latitude], zoom: 15, essential: true })
        resolveCoordinatesRef.current({ lat: latitude, lng: longitude })
      },
      (error) => {
        if (!isCurrent()) {
          return
        }
        setIsLocating(false)
        setLocateError(
          error.code === error.PERMISSION_DENIED
            ? tRef.current('map.locationPermissionDenied')
            : tRef.current('map.locationUnavailable')
        )
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    )
  }, [beginIntent])

  // 弹窗打开：初始化地图与草稿；关闭/卸载：取消请求并销毁地图实例
  useEffect(() => {
    if (!open) {
      return
    }

    let cancelled = false
    const initial = selectedLocationRef.current ?? null
    const initialCoordinates = initial ? { lat: initial.lat, lng: initial.lng } : null
    openRef.current = true
    applyDraftLocation(initial)
    lastCoordinatesRef.current = initialCoordinates
    setDraftCoordinates(initialCoordinates)
    setNearbyCandidates([])
    setIsResolving(false)
    setResolveError(null)
    setIsLocating(false)
    setLocateError(null)
    setMapFailed(false)

    const initMap = async () => {
      try {
        const mapboxModule = await import('mapbox-gl')
        const mapboxgl = (mapboxModule.default ?? mapboxModule) as MapboxGlModule
        if (cancelled || !openRef.current || !mapContainerRef.current) {
          return
        }

        mapContainerRef.current.innerHTML = ''
        // 若地图加载完成前用户已通过搜索选点，则以最新草稿坐标作为初始视野
        const focusCoordinates = lastCoordinatesRef.current
        const mapInstance = new mapboxgl.Map({
          container: mapContainerRef.current,
          style: MAPBOX_CONFIG.style || 'mapbox://styles/mapbox/streets-v12',
          center: focusCoordinates
            ? [focusCoordinates.lng, focusCoordinates.lat]
            : [MAPBOX_CONFIG.defaultCenter.lng, MAPBOX_CONFIG.defaultCenter.lat],
          zoom: focusCoordinates ? 12 : MAPBOX_CONFIG.defaultZoom,
          accessToken: getMapboxAccessToken(),
        })
        mapRef.current = mapInstance
        mapboxGlRef.current = mapboxgl

        mapInstance.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'top-right')
        mapInstance.on('click', (event: import('mapbox-gl').MapMouseEvent) => {
          if (!openRef.current) {
            return
          }
          resolveCoordinatesRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng })
        })

        if (focusCoordinates) {
          ensureMarker(focusCoordinates.lng, focusCoordinates.lat)
        }

        resizeTimerRef.current = setTimeout(() => {
          if (!cancelled) {
            mapInstance.resize()
          }
        }, 0)
      } catch {
        if (!cancelled) {
          setMapFailed(true)
        }
      }
    }

    void initMap()

    return () => {
      cancelled = true
      openRef.current = false
      // 关闭：使全部未决意图（reverse / retrieve / 定位）失效
      invalidateIntent()
      if (resizeTimerRef.current) {
        clearTimeout(resizeTimerRef.current)
        resizeTimerRef.current = null
      }
      if (markerRef.current) {
        markerRef.current.remove()
        markerRef.current = null
      }
      if (mapRef.current) {
        mapRef.current.remove()
        mapRef.current = null
      }
      mapboxGlRef.current = null
    }
  }, [open, applyDraftLocation, ensureMarker, invalidateIntent])

  const previewCoordinates = draftLocation
    ? { lat: draftLocation.lat, lng: draftLocation.lng }
    : draftCoordinates

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[95vh] w-[calc(100vw-1rem)] max-w-4xl -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded-lg border bg-background p-4 shadow-lg"
          onEscapeKeyDown={(event) => {
            // 搜索下拉打开时，Esc 仅关闭下拉，不关闭弹窗
            if (searchDropdownOpenRef.current) {
              event.preventDefault()
            }
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <Dialog.Title className="text-base font-semibold text-foreground">
              {t('map.mapPickerTitle')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" size="icon" aria-label={t('map.close')}>
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{t('map.mapPickerDescription')}</Dialog.Description>

          <LocationSearch
            language={language}
            onSelect={handleSearchSelect}
            onSelectStart={beginIntent}
            cancelRef={searchCancelRef}
            onDropdownOpenChange={(dropdownOpen) => {
              searchDropdownOpenRef.current = dropdownOpen
            }}
          />

          <div className="relative h-[60vh] min-h-[320px] w-full max-h-[70vh] overflow-hidden rounded-md border">
            <div ref={mapContainerRef} data-testid="map-picker-container" className="h-full w-full" />
            {mapFailed && (
              <div className="absolute inset-0 flex items-center justify-center bg-muted text-sm text-muted-foreground">
                {t('map.mapLoadFailed')}
              </div>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="absolute bottom-3 left-3 shadow"
              onClick={locateCurrentPosition}
              disabled={isLocating || mapFailed}
            >
              {isLocating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <LocateFixed className="mr-2 h-4 w-4" />
              )}
              {isLocating ? t('map.locating') : t('map.locateOnMap')}
            </Button>
          </div>

          <div className="flex flex-col gap-3 rounded-md border bg-background p-3">
            {isResolving && (
              <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{t('map.resolvingLocation')}</span>
                {draftCoordinates && (
                  <span className="text-xs">
                    ({formatCoordinates(draftCoordinates.lat, draftCoordinates.lng)})
                  </span>
                )}
              </div>
            )}

            {!isResolving && resolveError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 text-sm text-destructive"
              >
                <span>{resolveError}</span>
                <Button type="button" variant="outline" size="sm" onClick={handleReverseRetry}>
                  {t('map.retry')}
                </Button>
              </div>
            )}

            {!isResolving && draftLocation && (
              <div className="min-w-0">
                <div className="truncate font-medium text-foreground">
                  {draftLocation.name || draftLocation.address}
                </div>
                {draftLocation.name && (
                  <div className="truncate text-sm text-muted-foreground">{draftLocation.address}</div>
                )}
                {previewCoordinates && (
                  <div className="text-xs text-muted-foreground">
                    {t('map.coordinates')}: {formatCoordinates(previewCoordinates.lat, previewCoordinates.lng)}
                  </div>
                )}
              </div>
            )}

            {!isResolving && !resolveError && !draftLocation && (
              <div className="text-sm text-muted-foreground">{t('map.mapPickerHint')}</div>
            )}

            {nearbyCandidates.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">{t('map.nearbyLocations')}</span>
                {nearbyCandidates.map((candidate, index) => (
                  <button
                    key={`${candidate.lat},${candidate.lng},${index}`}
                    type="button"
                    onClick={() => handleCandidateSelect(candidate)}
                    className="rounded-full border px-3 py-1 text-xs text-foreground hover:bg-accent"
                  >
                    {candidate.name || candidate.address}
                  </button>
                ))}
              </div>
            )}

            {locateError && (
              <div role="alert" className="text-xs text-destructive">
                {locateError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <Dialog.Close asChild>
                <Button type="button" variant="outline">
                  {t('map.cancel')}
                </Button>
              </Dialog.Close>
              <Button
                type="button"
                onClick={handleConfirm}
                disabled={!draftLocation || isResolving}
              >
                {t('map.confirmSelection')}
              </Button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

// ---------- 创作页右侧地点卡片 ----------

export function MapSelector({ onLocationSelect, selectedLocation }: MapSelectorProps) {
  const { t, locale } = useTranslation()
  const language: MapboxLanguage = locale === 'zh' ? 'zh' : 'en'
  const mapboxAvailable = isMapboxConfigured()

  const [isMapDialogOpen, setIsMapDialogOpen] = useState(false)
  const [recentLocations, setRecentLocations] = useState<Location[]>([])
  const [isLocating, setIsLocating] = useState(false)
  const [locateError, setLocateError] = useState<string | null>(null)

  const mountedRef = useRef(true)
  const languageRef = useRef(language)
  const tRef = useRef(t)
  const onLocationSelectRef = useRef(onLocationSelect)
  const locateOperationRef = useRef(0)
  const locateAbortRef = useRef<AbortController | null>(null)
  // 卡片搜索框的取消句柄：定位/弹窗等新选点意图开始时取消在途 suggest/retrieve
  const cardSearchCancelRef = useRef<(() => void) | null>(null)

  languageRef.current = language
  tRef.current = t
  onLocationSelectRef.current = onLocationSelect

  useEffect(() => {
    mountedRef.current = true
    setRecentLocations(readRecentLocations())
    return () => {
      mountedRef.current = false
      locateOperationRef.current += 1
      locateAbortRef.current?.abort()
      locateAbortRef.current = null
    }
  }, [])

  // 使卡片在途的浏览器定位（含其反解析）失效并复位定位态。
  // 不触发父级回调；供定位自身的重复点击与卸载清理使用。
  const cancelLocate = useCallback(() => {
    locateAbortRef.current?.abort()
    locateAbortRef.current = null
    locateOperationRef.current += 1
    setIsLocating(false)
  }, [])

  // 写最近使用并通知父级（不处理定位失效；定位自身的提交走这里，避免被误取消）
  const commitLocationInternal = useCallback((location: Location) => {
    if (!isValidLocation(location)) {
      return
    }
    setRecentLocations((previous) => {
      const next = addRecentLocation(previous, location)
      writeRecentLocations(next)
      return next
    })
    onLocationSelectRef.current(location)
  }, [])

  // 所有非定位选点入口（热门 / 最近 / 搜索 / 地图确认）的唯一出口：
  // 先使在途定位失效，确保旧定位回调绝不会覆盖用户后续明确选择的地点
  const commitLocation = useCallback(
    (location: Location) => {
      cancelLocate()
      setLocateError(null)
      commitLocationInternal(location)
    },
    [cancelLocate, commitLocationInternal]
  )

  // 「更换地点」：清空已选，同样使在途定位失效，避免清空后被旧定位结果重新填入
  const clearLocation = useCallback(() => {
    cancelLocate()
    setLocateError(null)
    onLocationSelectRef.current(null)
  }, [cancelLocate])

  // 搜索框点选开始（retrieve 尚未启动）的同步通知：
  // 立即取消在途定位，使旧定位回调绝不可能覆盖用户后来点选的搜索建议；
  // 反向地， getCurrentLocation 也会通过 cardSearchCancelRef 取消在途 retrieve，
  // 两个方向的旧 Promise 均无法提交，最终只保留最后一次用户操作。
  const handleSearchIntentStart = useCallback(() => {
    cancelLocate()
    setLocateError(null)
  }, [cancelLocate])

  // 打开地图弹窗：先使卡片在途定位与在途搜索失效，
  // 避免弹窗打开期间卡片旧回调回填父级状态
  const openMapDialog = useCallback(() => {
    cancelLocate()
    setLocateError(null)
    cardSearchCancelRef.current?.()
    setIsMapDialogOpen(true)
  }, [cancelLocate])

  const getCurrentLocation = useCallback(() => {
    if (!isMapboxConfigured()) {
      return
    }
    if (!navigator.geolocation) {
      setLocateError(tRef.current('map.geolocationNotSupported'))
      return
    }

    cancelLocate()
    // 定位是新的选点意图：立即取消卡片搜索框在途的 suggest/retrieve，
    // 使旧 retrieve 后返回时无法提交或取消这次定位
    cardSearchCancelRef.current?.()
    const operationId = ++locateOperationRef.current
    const controller = new AbortController()
    locateAbortRef.current = controller
    const isCurrent = () => mountedRef.current && locateOperationRef.current === operationId

    setIsLocating(true)
    setLocateError(null)

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        if (!isCurrent()) {
          return
        }
        const { latitude, longitude } = position.coords
        try {
          const candidates = await reverseGeocodeCandidates(longitude, latitude, {
            language: languageRef.current,
            signal: controller.signal,
          })
          if (!isCurrent()) {
            return
          }
          if (candidates[0]) {
            commitLocationInternal(candidates[0])
          }
        } catch (error) {
          if (!isCurrent() || isAbortError(error)) {
            return
          }
          setLocateError(tRef.current('map.locationUnavailable'))
        } finally {
          if (isCurrent()) {
            setIsLocating(false)
          }
        }
      },
      (error) => {
        if (!isCurrent()) {
          return
        }
        setIsLocating(false)
        setLocateError(
          error.code === error.PERMISSION_DENIED
            ? tRef.current('map.locationPermissionDenied')
            : tRef.current('map.locationUnavailable')
        )
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 300000 }
    )
  }, [cancelLocate, commitLocationInternal])

  const selected = selectedLocation && isValidLocation(selectedLocation) ? selectedLocation : undefined

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <label className="text-sm font-medium text-foreground">{t('map.selectLocation')}</label>
        <p className="text-xs text-muted-foreground">{t('map.selectLocationDesc')}</p>
      </div>

      {!mapboxAvailable ? (
        <div
          role="status"
          className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-border p-8 text-center"
        >
          <MapPin className="mb-3 h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">{t('map.serviceUnavailable')}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t('map.serviceUnavailableDesc')}</p>
        </div>
      ) : selected ? (
        <div className="space-y-3">
          <div className="rounded-lg border-2 border-green-200 bg-accent p-4">
            <div className="mb-2 flex items-center gap-2 text-xs text-green-700">
              <MapPin className="h-4 w-4" />
              <span>{t('map.locationSelected')}</span>
            </div>
            <div className="font-medium text-green-900">{selected.name || selected.address}</div>
            {selected.name && (
              <div className="mt-1 text-sm text-green-700">{selected.address}</div>
            )}
            <div className="mt-2 text-xs text-green-700">
              {t('map.coordinates')}: {formatCoordinates(selected.lat, selected.lng)}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openMapDialog}
            >
              <MapIcon className="mr-2 h-4 w-4" />
              {t('map.adjustOnMap')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={clearLocation}
            >
              {t('map.changeLocation')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <LocationSearch
            language={language}
            onSelect={commitLocation}
            onSelectStart={handleSearchIntentStart}
            cancelRef={cardSearchCancelRef}
          />

          <section aria-label={t('map.popularLocations')} className="space-y-2">
            <div className="text-xs text-muted-foreground">{t('map.popularLocations')}</div>
            <div className="flex flex-wrap gap-2">
              {FEATURED_POPULAR_LOCATIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => commitLocation(popularLocationToLocation(item, language))}
                  className="rounded-full border px-3 py-1 text-xs text-foreground hover:bg-accent"
                >
                  {item.name[language]}
                </button>
              ))}
            </div>
          </section>

          {recentLocations.length > 0 && (
            <section aria-label={t('map.recentLocations')} className="space-y-2">
              <div className="text-xs text-muted-foreground">{t('map.recentLocations')}</div>
              <div className="space-y-1">
                {recentLocations.map((location, index) => (
                  <button
                    key={`${location.lat},${location.lng},${index}`}
                    type="button"
                    onClick={() => commitLocation(location)}
                    className="flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-sm hover:bg-accent"
                  >
                    <MapPin className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">
                        {location.name || location.address}
                      </span>
                      {location.name && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {location.address}
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={openMapDialog}>
              <MapIcon className="mr-2 h-4 w-4" />
              {t('map.openMapPicker')}
            </Button>
            <Button type="button" variant="outline" onClick={getCurrentLocation} disabled={isLocating}>
              {isLocating ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Navigation className="mr-2 h-4 w-4" />
              )}
              {isLocating ? t('map.locating') : t('map.getCurrentLocation')}
            </Button>
          </div>

          {locateError && (
            <p role="alert" className="text-xs text-destructive">
              {locateError}
            </p>
          )}
        </div>
      )}

      {mapboxAvailable && (
        <MapPickerDialog
          open={isMapDialogOpen}
          onOpenChange={setIsMapDialogOpen}
          language={language}
          selectedLocation={selected}
          onConfirm={(location) => {
            commitLocation(location)
            setIsMapDialogOpen(false)
          }}
        />
      )}
    </div>
  )
}
