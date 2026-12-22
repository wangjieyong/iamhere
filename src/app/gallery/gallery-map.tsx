"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import "mapbox-gl/dist/mapbox-gl.css"
import { AlertCircle, Maximize2, Minus, Plus, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useTranslation } from "@/hooks/use-translation"
import {
  CLUSTER_RADIUS_PX,
  VIEWPORT_BUFFER_PX,
  clampMercatorLat,
  clusterVisibleGroups,
  computeNextZoomForCluster,
  computeViewportFit,
  groupMapItemsByCoordinate,
  type GalleryMapItem,
  type LocationGroup,
  type MapCluster,
} from "@/lib/gallery-map"
import {
  MAPBOX_CONFIG,
  getMapboxAccessToken,
  isMapboxConfigured,
} from "@/lib/mapbox"
import { GalleryMapMarker } from "./gallery-map-marker"
import { GalleryMapPopover, type MapPopoverData } from "./gallery-map-popover"

type MapboxGlModule = typeof import("mapbox-gl").default

function getElementSize(element: HTMLElement | null): { width: number; height: number } {
  if (!element) return { width: 0, height: 0 }
  const width = element.clientWidth || element.getBoundingClientRect().width
  const height = element.clientHeight || element.getBoundingClientRect().height
  return { width, height }
}

function computeSafeFitPadding(width: number, height: number): number {
  const basePadding = width < 640 ? 36 : 64
  const maxSafePadding = Math.max(0, Math.floor(Math.min(width, height) / 4))
  return Math.min(basePadding, maxSafePadding)
}

export interface GalleryMapProps {
  items: GalleryMapItem[]
  isVisible: boolean
  activeDetailId: string | null
  onOpenPhotoDetail: (item: GalleryMapItem, triggerEl: HTMLElement | null) => void
  onBackToGrid: () => void
}

export default function GalleryMap({
  items,
  isVisible,
  activeDetailId,
  onOpenPhotoDetail,
  onBackToGrid,
}: GalleryMapProps) {
  const { t } = useTranslation()

  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<import("mapbox-gl").Map | null>(null)
  const rafIdRef = useRef<number | null>(null)
  const isVisibleRef = useRef(isVisible)
  const hasFittedInitialRef = useRef(false)
  const hasStyleLoadedRef = useRef(false)
  const groupsRef = useRef<LocationGroup[]>([])

  const [isMapReady, setIsMapReady] = useState(false)
  const [mapInitError, setMapInitError] = useState(false)
  const [retryNonce, setRetryNonce] = useState(0)
  const [clusters, setClusters] = useState<MapCluster[]>([])
  const [selectedAnchorKey, setSelectedAnchorKey] = useState<string | null>(null)
  const [expandedLocationKeys, setExpandedLocationKeys] = useState<string[] | null>(null)

  const groups = useMemo(() => groupMapItemsByCoordinate(items), [items])

  useEffect(() => {
    groupsRef.current = groups
  }, [groups])

  useEffect(() => {
    isVisibleRef.current = isVisible
  }, [isVisible])

  const projectClustersNow = useCallback(() => {
    const map = mapRef.current
    const container = containerRef.current
    if (!map || !container || !isVisibleRef.current) return

    const { width, height } = getElementSize(container)
    if (width <= 0 || height <= 0) return

    const center = map.getCenter()
    const centerLng = Number.isFinite(center?.lng) ? center.lng : 0

    const next = clusterVisibleGroups(
      groupsRef.current,
      (lngLat) => map.project(lngLat),
      { width, height },
      centerLng,
      CLUSTER_RADIUS_PX,
      VIEWPORT_BUFFER_PX
    )
    setClusters(next)
  }, [])

  const scheduleProject = useCallback(() => {
    if (!isVisibleRef.current) return
    if (rafIdRef.current !== null) return
    rafIdRef.current = window.requestAnimationFrame(() => {
      rafIdRef.current = null
      projectClustersNow()
    })
  }, [projectClustersNow])

  const applyFitAll = useCallback(
    (
      map: import("mapbox-gl").Map,
      currentGroups: readonly LocationGroup[],
      animate: boolean
    ): boolean => {
      const fit = computeViewportFit(currentGroups)
      if (!fit) return false

      const { width, height } = getElementSize(containerRef.current)
      if (width <= 0 || height <= 0) return false

      const padding = computeSafeFitPadding(width, height)

      if (fit.kind === "single") {
        if (animate) {
          map.easeTo({ center: fit.center, zoom: fit.zoom, duration: 350 })
        } else {
          map.jumpTo({ center: fit.center, zoom: fit.zoom })
        }
      } else {
        map.fitBounds(fit.bounds, {
          padding,
          maxZoom: fit.maxZoom,
          duration: animate ? 350 : 0,
        })
      }
      return true
    },
    []
  )

  const tryInitialFit = useCallback(
    (map: import("mapbox-gl").Map): boolean => {
      if (hasFittedInitialRef.current) return false
      if (!isVisibleRef.current || groupsRef.current.length === 0) return false
      const fitted = applyFitAll(map, groupsRef.current, false)
      if (fitted) {
        hasFittedInitialRef.current = true
      }
      return fitted
    },
    [applyFitAll]
  )

  // Initialize a single Mapbox instance once when data & container are available
  useEffect(() => {
    if (items.length === 0) return

    if (!isMapboxConfigured()) {
      setMapInitError(true)
      setIsMapReady(false)
      return
    }

    let cancelled = false
    let resizeObserver: ResizeObserver | null = null
    let localMap: import("mapbox-gl").Map | null = null

    setMapInitError(false)
    setIsMapReady(false)
    hasStyleLoadedRef.current = false
    hasFittedInitialRef.current = false

    const handleMoveOrZoom = () => {
      scheduleProject()
    }

    const handleMapClick = () => {
      setSelectedAnchorKey(null)
      setExpandedLocationKeys(null)
    }

    const handleLoad = () => {
      if (cancelled || !localMap) return
      hasStyleLoadedRef.current = true
      setIsMapReady(true)
      if (!hasFittedInitialRef.current && isVisibleRef.current) {
        const { width, height } = getElementSize(containerRef.current)
        if (width > 0 && height > 0) {
          localMap.resize()
          tryInitialFit(localMap)
        }
      }
      projectClustersNow()
    }

    const handleError = () => {
      // Only treat errors before style load as fatal map init failures;
      // single tile network hiccups after load should not destroy a working map.
      if (cancelled || hasStyleLoadedRef.current) return
      setMapInitError(true)
      setIsMapReady(false)
      if (localMap) {
        localMap.remove()
        localMap = null
        mapRef.current = null
      }
    }

    const initMap = async () => {
      try {
        const mapboxModule = await import("mapbox-gl")
        const mapboxgl = (mapboxModule.default ?? mapboxModule) as MapboxGlModule
        if (cancelled || !containerRef.current) return

        containerRef.current.innerHTML = ""
        const initialFit = computeViewportFit(groupsRef.current)
        const initialCenter: [number, number] =
          initialFit?.kind === "single"
            ? initialFit.center
            : [MAPBOX_CONFIG.defaultCenter.lng, MAPBOX_CONFIG.defaultCenter.lat]
        const initialZoom =
          initialFit?.kind === "single"
            ? initialFit.zoom
            : MAPBOX_CONFIG.defaultZoom

        const mapInstance = new mapboxgl.Map({
          container: containerRef.current,
          style: MAPBOX_CONFIG.galleryLightStyle,
          projection: "mercator",
          renderWorldCopies: true,
          center: initialCenter,
          zoom: initialZoom,
          accessToken: getMapboxAccessToken(),
          attributionControl: true,
        })

        localMap = mapInstance
        mapRef.current = mapInstance

        mapInstance.on("load", handleLoad)
        mapInstance.on("move", handleMoveOrZoom)
        mapInstance.on("zoom", handleMoveOrZoom)
        mapInstance.on("resize", handleMoveOrZoom)
        mapInstance.on("click", handleMapClick)
        mapInstance.on("error", handleError)

        // Apply initial bounds immediately when visible and measured; otherwise defer until ready
        if (tryInitialFit(mapInstance)) {
          projectClustersNow()
        }

        if (typeof ResizeObserver !== "undefined" && containerRef.current) {
          resizeObserver = new ResizeObserver(() => {
            if (!cancelled && isVisibleRef.current && mapRef.current) {
              const map = mapRef.current
              map.resize()
              if (tryInitialFit(map)) {
                projectClustersNow()
              } else {
                scheduleProject()
              }
            }
          })
          resizeObserver.observe(containerRef.current)
        }
      } catch {
        if (!cancelled) {
          setMapInitError(true)
          setIsMapReady(false)
        }
      }
    }

    void initMap()

    return () => {
      cancelled = true
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      if (resizeObserver) {
        resizeObserver.disconnect()
        resizeObserver = null
      }
      if (localMap) {
        localMap.off("load", handleLoad)
        localMap.off("move", handleMoveOrZoom)
        localMap.off("zoom", handleMoveOrZoom)
        localMap.off("resize", handleMoveOrZoom)
        localMap.off("click", handleMapClick)
        localMap.off("error", handleError)
        localMap.remove()
        localMap = null
      }
      mapRef.current = null
    }
    // Re-init only when retryNonce changes or when transitioning from 0 -> >0 items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryNonce, items.length > 0])

  // Pause updates while hidden; resize & re-project without refitting when restored
  useEffect(() => {
    if (!isVisible) {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = null
      }
      return
    }
    const map = mapRef.current
    if (!map) return
    map.resize()
    tryInitialFit(map)
    projectClustersNow()
  }, [isVisible, tryInitialFit, projectClustersNow])

  // Re-project markers and reconcile selection when items change (e.g. after delete)
  useEffect(() => {
    const validGroupKeys = new Set(groups.map((g) => g.key))

    setSelectedAnchorKey((prev) => (prev && validGroupKeys.has(prev) ? prev : null))
    setExpandedLocationKeys((prev) => {
      if (!prev) return null
      const remaining = prev.filter((key) => validGroupKeys.has(key))
      return remaining.length > 0 ? remaining : null
    })

    if (mapRef.current && isVisibleRef.current) {
      projectClustersNow()
    }
  }, [groups, projectClustersNow])

  // Compute popover data live from current groups so cover/count/items sync automatically on delete
  const popoverData = useMemo<MapPopoverData | null>(() => {
    if (!expandedLocationKeys || expandedLocationKeys.length === 0) return null
    const groupByKey = new Map(groups.map((g) => [g.key, g]))
    const matchedGroups = expandedLocationKeys
      .map((key) => groupByKey.get(key))
      .filter((g): g is LocationGroup => Boolean(g))

    if (matchedGroups.length === 0) return null

    if (matchedGroups.length === 1) {
      const only = matchedGroups[0]
      return {
        title: only.location,
        items: only.items,
        isMultiLocation: false,
        locationCount: 1,
      }
    }

    const merged: Array<{ item: GalleryMapItem; order: number }> = []
    for (const group of matchedGroups) {
      for (let i = 0; i < group.items.length; i += 1) {
        merged.push({ item: group.items[i], order: group.itemOrders[i] })
      }
    }
    merged.sort((a, b) => a.order - b.order)

    return {
      title: matchedGroups[0].location,
      items: merged.map((entry) => entry.item),
      isMultiLocation: true,
      locationCount: matchedGroups.length,
    }
  }, [expandedLocationKeys, groups])

  const handleMarkerClick = useCallback(
    (cluster: MapCluster, element: HTMLButtonElement) => {
      const map = mapRef.current

      if (cluster.isMultiLocation) {
        const currentZoom = map ? map.getZoom() : 0
        const mapMaxZoom = map && typeof map.getMaxZoom === "function" ? map.getMaxZoom() : 22
        const nextZoom = computeNextZoomForCluster(currentZoom, mapMaxZoom)

        if (nextZoom !== null && map) {
          setSelectedAnchorKey(null)
          setExpandedLocationKeys(null)
          map.easeTo({
            center: [cluster.displayLng, clampMercatorLat(cluster.lat)],
            zoom: nextZoom,
            duration: 300,
          })
          return
        }

        // At max split zoom and still overlapping -> open list with all cluster items
        setSelectedAnchorKey(cluster.anchor.key)
        setExpandedLocationKeys(cluster.groups.map((g) => g.key))
        return
      }

      if (cluster.count === 1) {
        setSelectedAnchorKey(cluster.anchor.key)
        setExpandedLocationKeys(null)
        onOpenPhotoDetail(cluster.cover, element)
        return
      }

      // Single location with multiple photos -> expand list
      setSelectedAnchorKey(cluster.anchor.key)
      setExpandedLocationKeys([cluster.anchor.key])
    },
    [onOpenPhotoDetail]
  )

  const handleFitAll = useCallback(() => {
    const map = mapRef.current
    if (!map || groupsRef.current.length === 0) return
    applyFitAll(map, groupsRef.current, true)
  }, [applyFitAll])

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn({ duration: 200 })
  }, [])

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut({ duration: 200 })
  }, [])

  const handleRetryMap = useCallback(() => {
    setMapInitError(false)
    setRetryNonce((value) => value + 1)
  }, [])

  const handleClosePopover = useCallback(() => {
    setExpandedLocationKeys(null)
    setSelectedAnchorKey(null)
  }, [])

  if (mapInitError) {
    return (
      <div
        role="alert"
        data-testid="gallery-map-error"
        className="w-full h-[calc(100dvh-230px)] min-h-[420px] md:h-[72vh] md:min-h-[480px] rounded-2xl border border-border bg-card flex flex-col items-center justify-center p-6 text-center"
      >
        <div className="p-4 bg-destructive/10 rounded-full mb-4">
          <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        </div>
        <p className="text-base font-medium mb-6 max-w-md">
          {t("gallery.map.loadFailed")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button variant="outline" onClick={handleRetryMap}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {t("gallery.retry")}
          </Button>
          <Button onClick={onBackToGrid}>
            {t("gallery.map.backToGrid")}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="gallery-map-container"
      role="region"
      aria-label={t("gallery.map.regionLabel")}
      className="relative w-full h-[calc(100dvh-230px)] min-h-[420px] md:h-[72vh] md:min-h-[480px] rounded-2xl border border-border/80 bg-[#F7F7F5] overflow-hidden shadow-xs"
    >
      {/* Mapbox canvas host */}
      <div
        ref={containerRef}
        data-testid="gallery-map-canvas"
        className="w-full h-full"
      />

      {/* Initial style loading skeleton overlay */}
      {!isMapReady && (
        <div
          data-testid="gallery-map-canvas-skeleton"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-muted/60 animate-pulse z-10"
        />
      )}

      {/* Photo markers overlay synced with map projection */}
      <div
        data-testid="gallery-map-markers"
        className="pointer-events-none absolute inset-0 overflow-hidden z-20"
      >
        {clusters.map((cluster) => {
          const isSelected =
            selectedAnchorKey === cluster.anchor.key ||
            (activeDetailId !== null &&
              cluster.items.some((item) => item.id === activeDetailId))

          return (
            <GalleryMapMarker
              key={cluster.id}
              cluster={cluster}
              isSelected={isSelected}
              onClick={handleMarkerClick}
            />
          )
        })}
      </div>

      {/* Zoom controls (top-right, >= 44x44 touch targets) */}
      <div className="absolute top-4 right-4 z-30 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label={t("gallery.map.zoomIn")}
          title={t("gallery.map.zoomIn")}
          className="w-11 h-11 rounded-xl border border-border/80 bg-white/95 text-slate-700 shadow-sm hover:bg-slate-50 active:scale-95 transition flex items-center justify-center cursor-pointer"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label={t("gallery.map.zoomOut")}
          title={t("gallery.map.zoomOut")}
          className="w-11 h-11 rounded-xl border border-border/80 bg-white/95 text-slate-700 shadow-sm hover:bg-slate-50 active:scale-95 transition flex items-center justify-center cursor-pointer"
        >
          <Minus className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Fit All control (bottom-left, >= 44px height) */}
      <div className="absolute bottom-8 left-4 z-30">
        <button
          type="button"
          data-testid="gallery-map-fit-all"
          onClick={handleFitAll}
          className="min-h-[44px] px-3.5 rounded-xl border border-border/80 bg-white/95 text-slate-800 text-sm font-medium shadow-sm hover:bg-slate-50 active:scale-95 transition inline-flex items-center gap-2 cursor-pointer"
        >
          <Maximize2 className="h-4 w-4 text-[#2B85FF]" aria-hidden="true" />
          <span>{t("gallery.map.fitAll")}</span>
        </button>
      </div>

      {/* Same-location / max-zoom cluster photo list */}
      <GalleryMapPopover
        data={popoverData}
        onClose={handleClosePopover}
        onSelectPhoto={(item, triggerEl) => onOpenPhotoDetail(item, triggerEl)}
      />
    </div>
  )
}
