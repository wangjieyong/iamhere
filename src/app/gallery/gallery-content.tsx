"use client"

import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Download,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Loading } from "@/components/ui/loading"
import { UserAvatar } from "@/components/ui/user-avatar"
import { useConfirmDialog } from "@/components/ui/confirm-dialog"
import { useTranslation } from "@/hooks/use-translation"
import {
  PrivateImageSession,
  broadcastPrivateImageRefresh,
  imageSessionMatches,
  invalidatePrivateImages,
} from "@/hooks/private-image-session"
import { GALLERY_CONFIG } from "@/lib/constants"
import {
  removeImageFromMapSnapshot,
  type GalleryMapItem,
  type GalleryMapResponse,
} from "@/lib/gallery-map"
import {
  cn,
  getExtensionFromContentType,
  mergeUniqueById,
} from "@/lib/utils"
import {
  GalleryImageDialog,
  type GalleryDetailPhoto,
  type GalleryDetailState,
} from "./gallery-image-dialog"

const LazyGalleryMap = lazy(() => import("./gallery-map"))

interface GalleryPhoto {
  id: string
  status?: never
  imageUrl: string
  thumbnailUrl?: string
  prompt: string
  location: string
  locationLat: number | null
  locationLng: number | null
  createdAt: string
}

type GeneratedImage =
  | GalleryPhoto
  | {
      id: string
      createdAt: string
      status: "historical-placeholder"
    }

interface GalleryApiResponse {
  images?: GeneratedImage[]
  total?: number
  page?: number
  limit?: number
  totalPages?: number
  hasMore?: boolean
}

type DetailApiResponse =
  | {
      id: string
      createdAt: string
      status: "historical-placeholder"
    }
  | {
      id: string
      location: string
      prompt: string
      createdAt: string
      imageUrl: string
      status?: never
    }

type GalleryView = "grid" | "map"

interface GridState {
  images: GeneratedImage[]
  total: number
  currentPage: number
  hasMore: boolean
}

const PAGE_LIMIT = GALLERY_CONFIG.PAGINATION.DEFAULT_LIMIT
const SKELETON_CARD_COUNT = 8

function applyConfirmedGridDelete(
  state: GridState,
  deletedId: string,
  decrementTotal: boolean
): GridState {
  const hadTarget = state.images.some((item) => item.id === deletedId)
  if (!hadTarget) return state
  const nextImages = state.images.filter((item) => item.id !== deletedId)
  const nextTotal = decrementTotal
    ? Math.max(nextImages.length, state.total - 1)
    : state.total
  const nextHasMore = decrementTotal
    ? nextImages.length < nextTotal
    : state.hasMore
  return {
    ...state,
    images: nextImages,
    total: nextTotal,
    hasMore: nextHasMore,
  }
}

function combineAbortSignals(
  localSignal: AbortSignal,
  scopeSignal: AbortSignal
): AbortSignal {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.any === "function") {
    return AbortSignal.any([localSignal, scopeSignal])
  }
  const fallback = new AbortController()
  const onAbort = () => fallback.abort()
  if (localSignal.aborted || scopeSignal.aborted) {
    fallback.abort()
  } else {
    localSignal.addEventListener("abort", onAbort, { once: true })
    scopeSignal.addEventListener("abort", onAbort, { once: true })
  }
  return fallback.signal
}

function MapSkeleton() {
  return (
    <div
      data-testid="gallery-map-skeleton"
      aria-busy="true"
      className="w-full h-[calc(100dvh-230px)] min-h-[420px] md:h-[72vh] md:min-h-[480px] rounded-2xl border border-border bg-muted/70 animate-pulse"
    />
  )
}

interface GalleryImageCardProps {
  image: GeneratedImage
  isDeleting: boolean
  altPrefix: string
  downloadTitle: string
  deleteTitle: string
  onSelect: (image: GeneratedImage, triggerEl: HTMLElement | null) => void
  onDownload: (image: GalleryPhoto) => void
  onDelete: (image: GeneratedImage) => void
}

function GalleryImageCard({
  image,
  isDeleting,
  altPrefix,
  downloadTitle,
  deleteTitle,
  onSelect,
  onDownload,
  onDelete,
}: GalleryImageCardProps) {
  const { t } = useTranslation()
  const [retry, setRetry] = useState(0)
  const [previewUnavailable, setPreviewUnavailable] = useState(false)
  const source =
    image.status === "historical-placeholder"
      ? ""
      : image.thumbnailUrl || image.imageUrl
  const displaySrc = retry
    ? `${source}${source.includes("?") ? "&" : "?"}retry=${retry}`
    : source
  const [isImageLoaded, setIsImageLoaded] = useState(false)
  const imgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    const imgEl = imgRef.current
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      setIsImageLoaded(true)
    } else {
      setIsImageLoaded(false)
    }
  }, [displaySrc])

  return (
    <div className="group relative bg-card rounded-lg overflow-hidden border border-border hover:shadow-lg transition-all duration-200">
      {/* 缩略图与单图加载过渡占位（保持方形网格槽位，完整 contain 展示不裁切不放大） */}
      <div
        className="relative aspect-square bg-accent overflow-hidden cursor-pointer flex items-center justify-center"
        onClick={(e) => onSelect(image, e.currentTarget)}
      >
        {image.status !== "historical-placeholder" &&
          !isImageLoaded &&
          !previewUnavailable && (
            <div
              data-testid={`image-placeholder-${image.id}`}
              aria-hidden="true"
              className="absolute inset-0 bg-muted animate-pulse"
            />
          )}
        {image.status === "historical-placeholder" ? (
          <button type="button" className="h-full w-full p-4 text-sm">
            {t("gallery.historicalPlaceholder")}
          </button>
        ) : previewUnavailable ? (
          <div className="flex flex-col gap-2 p-4 text-center text-sm">
            <p>{t("gallery.previewUnavailable")}</p>
            <Button
              size="sm"
              onClick={(event) => {
                event.stopPropagation()
                setPreviewUnavailable(false)
                setIsImageLoaded(false)
                setRetry((value) => value + 1)
              }}
            >
              {t("gallery.retry")}
            </Button>
          </div>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element -- protected image request carries the session */
          <img
            ref={imgRef}
            src={displaySrc}
            alt={`${altPrefix} - ${image.location}`}
            loading="lazy"
            decoding="async"
            onLoad={() => setIsImageLoaded(true)}
            onError={() => setPreviewUnavailable(true)}
            className={cn(
              "w-full h-full object-contain transition-opacity duration-300",
              isImageLoaded ? "opacity-100" : "opacity-0"
            )}
          />
        )}
      </div>

      {/* 卡片元信息与常显操作区（避开图片，不依赖 hover） */}
      <div className="p-4">
        {image.status !== "historical-placeholder" && (
          <div className="flex items-start space-x-2 mb-3">
            <MapPin className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
            <p className="text-sm font-medium truncate">{image.location}</p>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {new Date(image.createdAt).toLocaleDateString()}
          </p>
          <div className="flex items-center space-x-1 shrink-0">
            {image.status !== "historical-placeholder" && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onDownload(image)
                }}
                className="p-2 hover:bg-accent rounded-full transition-colors"
                title={downloadTitle}
                aria-label={downloadTitle}
              >
                <Download className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onDelete(image)
              }}
              disabled={isDeleting}
              className="p-2 hover:bg-accent rounded-full text-destructive transition-colors"
              title={deleteTitle}
              aria-label={deleteTitle}
            >
              {isDeleting ? (
                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function GalleryPage() {
  const { status } = useSession()
  const router = useRouter()
  const { t } = useTranslation()
  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/signin")
  }, [status, router])

  return (
    <PrivateImageSession
      fallback={
        <Loading
          text={t(
            status === "unauthenticated"
              ? "gallery.redirecting"
              : "gallery.loading"
          )}
        />
      }
    >
      {(scope) => <GalleryContent {...scope} />}
    </PrivateImageSession>
  )
}

function GalleryContent({
  signal,
  userId,
}: {
  signal: AbortSignal
  userId: string
}) {
  const { t } = useTranslation()

  // View state
  const [view, setView] = useState<GalleryView>("grid")
  const [hasOpenedMap, setHasOpenedMap] = useState(false)

  // Grid state
  const [gridState, setGridState] = useState<GridState>({
    images: [],
    total: 0,
    currentPage: 1,
    hasMore: false,
  })
  const { images, total, currentPage, hasMore } = gridState
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [isRefreshingGrid, setIsRefreshingGrid] = useState(false)
  const [hasInitialError, setHasInitialError] = useState(false)
  const [hasLoadMoreError, setHasLoadMoreError] = useState(false)
  const [hasGridRefreshError, setHasGridRefreshError] = useState(false)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(() => new Set())

  // Map state (fetched lazily on first switch to map)
  const [mapSnapshot, setMapSnapshot] = useState<GalleryMapResponse | null>(null)
  const [isMapLoading, setIsMapLoading] = useState(false)
  const [hasMapError, setHasMapError] = useState(false)

  // Shared detail modal state
  const [detailState, setDetailState] = useState<GalleryDetailState | null>(null)

  const { showConfirm, ConfirmDialog } = useConfirmDialog()

  const activeRequestIdRef = useRef(0)
  const gridFetchSeqRef = useRef(0)
  const gridSnapshotVersionRef = useRef(0)
  const gridFetchInFlightRef = useRef(false)
  const gridNeedsRefreshRef = useRef(false)
  const gridLoadedPagesRef = useRef(1)
  const mapRequestIdRef = useRef(0)
  const mapSnapshotVersionRef = useRef(0)
  const detailRequestIdRef = useRef(0)
  const mapAbortRef = useRef<AbortController | null>(null)
  const detailAbortRef = useRef<AbortController | null>(null)
  const activeDetailIdRef = useRef<string | null>(null)
  const mapFetchInFlightRef = useRef(false)
  const mapNeedsRefreshRef = useRef(false)
  const hasDeletionGapRef = useRef(false)
  const gridScrollYRef = useRef(0)
  const lastTriggerElRef = useRef<HTMLElement | null>(null)
  const isMountedRef = useRef(true)
  const viewRef = useRef<GalleryView>("grid")
  const gridStateRef = useRef<GridState>(gridState)
  const hasOpenedMapRef = useRef(false)
  const deletingIdsRef = useRef<Set<string>>(new Set())
  const appliedDeletedIdsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    viewRef.current = view
  }, [view])

  useEffect(() => {
    gridStateRef.current = gridState
  }, [gridState])

  useEffect(() => {
    hasOpenedMapRef.current = hasOpenedMap
  }, [hasOpenedMap])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      mapAbortRef.current?.abort()
      detailAbortRef.current?.abort()
    }
  }, [])

  // Restore scroll position when returning to Grid view
  useLayoutEffect(() => {
    if (view === "grid" && gridScrollYRef.current > 0) {
      window.scrollTo(0, gridScrollYRef.current)
    }
  }, [view])

  const fetchGalleryPage = useCallback(
    async (targetPage: number, append: boolean) => {
      const requestId = ++activeRequestIdRef.current
      gridFetchSeqRef.current += 1
      gridFetchInFlightRef.current = true
      setIsRefreshingGrid(false)
      setHasGridRefreshError(false)

      if (append) {
        setIsLoadingMore(true)
        setHasLoadMoreError(false)
      } else {
        setIsInitialLoading(true)
        setIsLoadingMore(false)
        setHasInitialError(false)
        setHasLoadMoreError(false)
      }

      try {
        const response = await fetch(
          `/api/gallery?page=${targetPage}&limit=${PAGE_LIMIT}`,
          { cache: "no-store", signal }
        )

        if (response.status === 401) {
          invalidatePrivateImages("refresh")
          return
        }

        if (!response.ok) {
          throw new Error(`Gallery fetch failed with status ${response.status}`)
        }

        const data: GalleryApiResponse = await response.json()
        if (
          signal.aborted ||
          !isMountedRef.current ||
          requestId !== activeRequestIdRef.current
        ) {
          return
        }

        const incomingImages = Array.isArray(data.images) ? data.images : []
        const resolvedTotal =
          typeof data.total === "number" ? data.total : incomingImages.length
        const resolvedPage =
          typeof data.page === "number" ? data.page : targetPage
        const hadDeletionGap = hasDeletionGapRef.current
        hasDeletionGapRef.current = false
        gridSnapshotVersionRef.current = requestId
        gridLoadedPagesRef.current = append
          ? Math.max(gridLoadedPagesRef.current, resolvedPage)
          : Math.max(1, resolvedPage)
        if (!append) {
          gridNeedsRefreshRef.current = false
          appliedDeletedIdsRef.current.clear()
        }

        setGridState((prev) => {
          const merged = append
            ? mergeUniqueById(prev.images, incomingImages)
            : mergeUniqueById([], incomingImages)

          const resolvedHasMore = hadDeletionGap
            ? merged.length < resolvedTotal
            : typeof data.hasMore === "boolean"
              ? data.hasMore
              : resolvedPage * PAGE_LIMIT < resolvedTotal

          return {
            images: merged,
            total: resolvedTotal,
            currentPage: resolvedPage,
            hasMore: resolvedHasMore,
          }
        })
      } catch (error) {
        console.error("Failed to fetch images:", error)
        if (
          signal.aborted ||
          !isMountedRef.current ||
          requestId !== activeRequestIdRef.current
        ) {
          return
        }

        if (append) {
          setHasLoadMoreError(true)
        } else {
          setHasInitialError(true)
        }
      } finally {
        if (requestId === activeRequestIdRef.current) {
          gridFetchInFlightRef.current = false
          if (!signal.aborted && isMountedRef.current) {
            if (append) {
              setIsLoadingMore(false)
            } else {
              setIsInitialLoading(false)
            }
          }
        }
      }
    },
    [signal]
  )

  const refreshLoadedGridPages = useCallback(async () => {
    const requestId = ++activeRequestIdRef.current
    gridFetchSeqRef.current += 1
    gridFetchInFlightRef.current = true
    gridNeedsRefreshRef.current = true
    setIsLoadingMore(false)
    setHasLoadMoreError(false)
    setHasGridRefreshError(false)
    setIsRefreshingGrid(true)

    const pagesToLoad = Math.max(
      1,
      gridLoadedPagesRef.current,
      Math.ceil(gridStateRef.current.images.length / PAGE_LIMIT),
      gridStateRef.current.currentPage
    )

    try {
      let accumulated: GeneratedImage[] = []
      let resolvedTotal = 0
      let resolvedHasMore = false
      let lastPage = 1

      for (let page = 1; page <= pagesToLoad; page += 1) {
        const response = await fetch(
          `/api/gallery?page=${page}&limit=${PAGE_LIMIT}`,
          { cache: "no-store", signal }
        )
        if (response.status === 401) {
          invalidatePrivateImages("refresh")
          return
        }
        if (!response.ok) {
          throw new Error(`Gallery refresh failed with status ${response.status}`)
        }
        const data: GalleryApiResponse = await response.json()
        if (
          signal.aborted ||
          !isMountedRef.current ||
          requestId !== activeRequestIdRef.current
        ) {
          return
        }
        const incoming = Array.isArray(data.images) ? data.images : []
        accumulated = mergeUniqueById(accumulated, incoming)
        resolvedTotal =
          typeof data.total === "number" ? data.total : accumulated.length
        resolvedHasMore =
          typeof data.hasMore === "boolean"
            ? data.hasMore
            : accumulated.length < resolvedTotal
        lastPage = page
        if (!resolvedHasMore) break
      }

      hasDeletionGapRef.current = false
      gridNeedsRefreshRef.current = false
      gridSnapshotVersionRef.current = requestId
      gridLoadedPagesRef.current = Math.max(1, lastPage)
      appliedDeletedIdsRef.current.clear()
      setHasInitialError(false)
      const nextGridState: GridState = {
        images: accumulated,
        total: resolvedTotal,
        currentPage: lastPage,
        hasMore: resolvedHasMore,
      }
      gridStateRef.current = nextGridState
      setGridState(nextGridState)
    } catch (error) {
      console.error("Failed to refresh gallery pages:", error)
      if (
        signal.aborted ||
        !isMountedRef.current ||
        requestId !== activeRequestIdRef.current
      ) {
        return
      }
      if (gridStateRef.current.images.length === 0) {
        setHasInitialError(true)
      } else {
        setHasGridRefreshError(true)
      }
    } finally {
      if (requestId === activeRequestIdRef.current) {
        gridFetchInFlightRef.current = false
        if (!signal.aborted && isMountedRef.current) {
          setIsRefreshingGrid(false)
        }
      }
    }
  }, [signal])

  const fetchGalleryMap = useCallback(async () => {
    mapAbortRef.current?.abort()
    const controller = new AbortController()
    mapAbortRef.current = controller
    const combined = combineAbortSignals(controller.signal, signal)
    const requestId = ++mapRequestIdRef.current

    mapFetchInFlightRef.current = true
    mapNeedsRefreshRef.current = false
    setIsMapLoading(true)
    setHasMapError(false)

    try {
      const response = await fetch("/api/gallery/map", {
        cache: "no-store",
        signal: combined,
      })

      if (response.status === 401) {
        invalidatePrivateImages("refresh")
        return
      }

      if (!response.ok) {
        throw new Error(`Gallery map fetch failed with status ${response.status}`)
      }

      const data = (await response.json()) as Partial<GalleryMapResponse>
      if (
        combined.aborted ||
        !isMountedRef.current ||
        requestId !== mapRequestIdRef.current
      ) {
        return
      }

      const mapImages = Array.isArray(data.images) ? data.images : []
      const mappedCount =
        typeof data.mappedCount === "number" ? data.mappedCount : mapImages.length
      const resolvedTotal =
        typeof data.total === "number" ? data.total : mappedCount
      const unmappedCount =
        typeof data.unmappedCount === "number"
          ? data.unmappedCount
          : Math.max(0, resolvedTotal - mappedCount)

      mapSnapshotVersionRef.current = requestId
      setMapSnapshot({
        images: mapImages,
        total: resolvedTotal,
        mappedCount,
        unmappedCount,
      })
    } catch (error) {
      if (
        combined.aborted ||
        !isMountedRef.current ||
        requestId !== mapRequestIdRef.current
      ) {
        return
      }
      console.error("Failed to fetch gallery map:", error)
      mapNeedsRefreshRef.current = true
      setHasMapError(true)
    } finally {
      if (requestId === mapRequestIdRef.current) {
        mapFetchInFlightRef.current = false
        if (!combined.aborted && isMountedRef.current) {
          setIsMapLoading(false)
        }
      }
    }
  }, [signal])

  useEffect(() => {
    void fetchGalleryPage(1, false)
  }, [fetchGalleryPage])

  const handleSwitchView = useCallback(
    (nextView: GalleryView) => {
      if (nextView === view) return

      if (nextView === "map") {
        gridScrollYRef.current = window.scrollY
        viewRef.current = "map"
        setView("map")
        if (!hasOpenedMap) {
          hasOpenedMapRef.current = true
          setHasOpenedMap(true)
          void fetchGalleryMap()
        } else if (mapNeedsRefreshRef.current || (!mapSnapshot && !isMapLoading)) {
          void fetchGalleryMap()
        }
      } else {
        viewRef.current = "grid"
        setView("grid")
      }
    },
    [view, hasOpenedMap, mapSnapshot, isMapLoading, fetchGalleryMap]
  )

  const handleLoadMore = () => {
    if (isLoadingMore || isRefreshingGrid) return
    const targetPage = hasDeletionGapRef.current
      ? Math.floor(images.length / PAGE_LIMIT) + 1
      : currentPage + 1
    void fetchGalleryPage(targetPage, true)
  }

  const handleRetryInitial = () => {
    void fetchGalleryPage(1, false)
  }

  const closeDetail = useCallback(() => {
    detailAbortRef.current?.abort()
    detailAbortRef.current = null
    activeDetailIdRef.current = null
    setDetailState(null)

    const triggerEl = lastTriggerElRef.current
    lastTriggerElRef.current = null
    if (triggerEl && typeof triggerEl.focus === "function" && triggerEl.isConnected) {
      triggerEl.focus()
    }
  }, [])

  const handleMissingImage = useCallback(
    (missingId: string) => {
      alert(t("gallery.imageNotFound"))
      if (activeDetailIdRef.current === missingId) {
        closeDetail()
      }
      const filteredImages = gridStateRef.current.images.filter(
        (item) => item.id !== missingId
      )
      gridStateRef.current = {
        ...gridStateRef.current,
        images: filteredImages,
      }
      hasDeletionGapRef.current = true
      setGridState((prev) => ({
        ...prev,
        images: prev.images.filter((item) => item.id !== missingId),
      }))
      setMapSnapshot((prev) => {
        if (!prev) return prev
        const nextImages = prev.images.filter((item) => item.id !== missingId)
        const removed = nextImages.length !== prev.images.length
        return {
          ...prev,
          images: nextImages,
          mappedCount: nextImages.length,
          total: removed ? Math.max(nextImages.length, prev.total - 1) : prev.total,
          unmappedCount: removed
            ? Math.max(0, Math.max(nextImages.length, prev.total - 1) - nextImages.length)
            : prev.unmappedCount,
        }
      })
      void refreshLoadedGridPages()
      if (hasOpenedMapRef.current) {
        void fetchGalleryMap()
      }
    },
    [t, closeDetail, refreshLoadedGridPages, fetchGalleryMap]
  )

  const fetchAndShowDetail = useCallback(
    async (item: { id: string; location: string; createdAt: string }) => {
      detailAbortRef.current?.abort()
      const controller = new AbortController()
      detailAbortRef.current = controller
      const combined = combineAbortSignals(controller.signal, signal)
      const requestId = ++detailRequestIdRef.current
      activeDetailIdRef.current = item.id

      setDetailState({
        kind: "loading",
        id: item.id,
        location: item.location,
        createdAt: item.createdAt,
      })

      try {
        const response = await fetch(
          `/api/gallery/${encodeURIComponent(item.id)}`,
          { cache: "no-store", signal: combined }
        )

        if (response.status === 401) {
          invalidatePrivateImages("refresh")
          return
        }

        if (
          combined.aborted ||
          !isMountedRef.current ||
          requestId !== detailRequestIdRef.current ||
          activeDetailIdRef.current !== item.id
        ) {
          return
        }

        if (response.status === 404) {
          handleMissingImage(item.id)
          return
        }

        if (!response.ok) {
          setDetailState({
            kind: "error",
            id: item.id,
            location: item.location,
            createdAt: item.createdAt,
          })
          return
        }

        const data = (await response.json()) as DetailApiResponse
        if (
          combined.aborted ||
          !isMountedRef.current ||
          requestId !== detailRequestIdRef.current ||
          activeDetailIdRef.current !== item.id
        ) {
          return
        }

        if (data.status === "historical-placeholder") {
          setDetailState({
            kind: "placeholder",
            id: data.id,
            createdAt: data.createdAt,
          })
          if (hasOpenedMapRef.current) {
            void fetchGalleryMap()
          }
          return
        }

        setDetailState({
          kind: "photo",
          photo: {
            id: data.id,
            location: data.location,
            prompt: data.prompt,
            createdAt: data.createdAt,
            imageUrl: data.imageUrl,
          },
        })
      } catch {
        if (
          combined.aborted ||
          !isMountedRef.current ||
          requestId !== detailRequestIdRef.current ||
          activeDetailIdRef.current !== item.id
        ) {
          return
        }
        setDetailState({
          kind: "error",
          id: item.id,
          location: item.location,
          createdAt: item.createdAt,
        })
      }
    },
    [signal, handleMissingImage, fetchGalleryMap]
  )

  const handleSelectGridImage = useCallback(
    (image: GeneratedImage, triggerEl: HTMLElement | null) => {
      detailAbortRef.current?.abort()
      lastTriggerElRef.current = triggerEl
      activeDetailIdRef.current = image.id

      if (image.status === "historical-placeholder") {
        setDetailState({
          kind: "placeholder",
          id: image.id,
          createdAt: image.createdAt,
        })
        return
      }

      setDetailState({
        kind: "photo",
        photo: {
          id: image.id,
          location: image.location,
          prompt: image.prompt,
          createdAt: image.createdAt,
          imageUrl: image.imageUrl,
        },
      })
    },
    []
  )

  const handleOpenMapPhotoDetail = useCallback(
    (item: GalleryMapItem, triggerEl: HTMLElement | null) => {
      lastTriggerElRef.current = triggerEl

      const cached = gridStateRef.current.images.find(
        (img): img is GalleryPhoto =>
          img.id === item.id && img.status !== "historical-placeholder"
      )
      if (cached) {
        detailAbortRef.current?.abort()
        activeDetailIdRef.current = cached.id
        setDetailState({
          kind: "photo",
          photo: {
            id: cached.id,
            location: cached.location,
            prompt: cached.prompt,
            createdAt: cached.createdAt,
            imageUrl: cached.imageUrl,
          },
        })
        return
      }

      void fetchAndShowDetail(item)
    },
    [fetchAndShowDetail]
  )

  const handleDetailImageError = useCallback(
    async (photo: GalleryDetailPhoto) => {
      try {
        const response = await fetch(
          `/api/gallery/${encodeURIComponent(photo.id)}`,
          { cache: "no-store", signal }
        )
        if (signal.aborted || !isMountedRef.current) return
        if (response.status === 401) {
          invalidatePrivateImages("refresh")
          return
        }
        if (response.status === 404) {
          handleMissingImage(photo.id)
          return
        }
        if (response.ok) {
          const data = (await response.json()) as DetailApiResponse
          if (
            !signal.aborted &&
            isMountedRef.current &&
            data.status === "historical-placeholder"
          ) {
            setDetailState({
              kind: "placeholder",
              id: data.id,
              createdAt: data.createdAt,
            })
            if (hasOpenedMapRef.current) {
              void fetchGalleryMap()
            }
          }
        }
      } catch {
        // Ignore transient network failures on image error check
      }
    },
    [signal, handleMissingImage, fetchGalleryMap]
  )

  const handleDownload = async (image: GalleryDetailPhoto) => {
    try {
      const url = new URL(image.imageUrl, window.location.origin)
      url.searchParams.set("download", "1")
      const response = await fetch(url.pathname + url.search, {
        cache: "no-store",
        signal,
      })
      if (response.status === 401) {
        invalidatePrivateImages("refresh")
        return
      }
      if (response.status === 404) {
        if (!signal.aborted) {
          handleMissingImage(image.id)
        }
        return
      }
      if (!response.ok) {
        throw new Error(`Download failed with status ${response.status}`)
      }
      const blob = await response.blob()
      const contentType = response.headers?.get?.("content-type") || blob.type
      const ext = getExtensionFromContentType(contentType)
      if (!(await imageSessionMatches(userId, signal))) return
      const downloadUrl = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = downloadUrl
      a.download = `snapthere-${image.id}.${ext}`
      document.body.appendChild(a)
      try {
        a.click()
      } finally {
        window.URL.revokeObjectURL(downloadUrl)
        a.remove()
      }
    } catch (error) {
      if (signal.aborted) return
      console.error("Download error:", error)
      alert(t("gallery.downloadFailed"))
    }
  }

  const handleDelete = async (image: GeneratedImage) => {
    if (deletingIdsRef.current.has(image.id)) return
    showConfirm({
      title: t("gallery.deleteTitle"),
      message: t("gallery.deleteMessage"),
      confirmText: t("gallery.deleteConfirm"),
      cancelText: t("gallery.deleteCancel"),
      variant: "destructive",
      onConfirm: async () => {
        if (signal.aborted || deletingIdsRef.current.has(image.id)) return
        deletingIdsRef.current.add(image.id)
        setDeletingIds((prev) => {
          const next = new Set(prev)
          next.add(image.id)
          return next
        })

        const gridSnapshotVersionAtDeleteStart = gridSnapshotVersionRef.current
        const gridFetchSeqAtDeleteStart = gridFetchSeqRef.current
        const gridFetchInFlightAtDeleteStart = gridFetchInFlightRef.current
        const snapshotVersionAtDeleteStart = mapSnapshotVersionRef.current
        const mapRequestIdAtDeleteStart = mapRequestIdRef.current
        const mapFetchInFlightAtDeleteStart = mapFetchInFlightRef.current

        try {
          const response = await fetch(
            `/api/gallery/${encodeURIComponent(image.id)}`,
            {
              method: "DELETE",
              signal,
            }
          )
          if (response.status === 401) {
            invalidatePrivateImages("refresh")
            return
          }
          if (!response.ok) {
            if (!signal.aborted) alert(t("gallery.deleteFailed"))
            return
          }
          if (signal.aborted || !isMountedRef.current) return
          if (appliedDeletedIdsRef.current.has(image.id)) return
          appliedDeletedIdsRef.current.add(image.id)

          const committedGridPredatesDelete =
            gridSnapshotVersionAtDeleteStart > 0 &&
            gridSnapshotVersionRef.current === gridSnapshotVersionAtDeleteStart

          const gridStrictlyPredatesDelete =
            committedGridPredatesDelete &&
            !gridFetchInFlightAtDeleteStart &&
            !gridFetchInFlightRef.current &&
            !gridNeedsRefreshRef.current &&
            gridFetchSeqRef.current === gridFetchSeqAtDeleteStart

          if (gridStrictlyPredatesDelete) {
            // Invalidate any stale request token without advancing gridFetchSeqRef
            activeRequestIdRef.current += 1
            setIsLoadingMore(false)
            setIsRefreshingGrid(false)
            setHasLoadMoreError(false)
            setHasGridRefreshError(false)

            hasDeletionGapRef.current = true
            gridStateRef.current = applyConfirmedGridDelete(
              gridStateRef.current,
              image.id,
              true
            )
            setGridState((prev) => {
              const next = applyConfirmedGridDelete(prev, image.id, true)
              gridStateRef.current = next
              return next
            })
          } else {
            // A grid pagination/refresh GET overlapped with this delete (or a refresh is pending):
            // invalidate older requests, decrement total once only when the committed snapshot
            // strictly predates this delete and still contains the deleted ID, and reload from
            // page 1 across the loaded page range to recover shifted cross-page items.
            activeRequestIdRef.current += 1
            gridFetchInFlightRef.current = false
            gridNeedsRefreshRef.current = true
            setIsLoadingMore(false)
            setHasLoadMoreError(false)

            if (committedGridPredatesDelete) {
              hasDeletionGapRef.current = true
            }
            gridStateRef.current = applyConfirmedGridDelete(
              gridStateRef.current,
              image.id,
              committedGridPredatesDelete
            )
            setGridState((prev) => {
              const next = applyConfirmedGridDelete(
                prev,
                image.id,
                committedGridPredatesDelete
              )
              gridStateRef.current = next
              return next
            })
            void refreshLoadedGridPages()
          }

          if (activeDetailIdRef.current === image.id) {
            closeDetail()
          }

          // Only apply incremental local patch when the snapshot strictly predates this delete;
          // otherwise refresh visited map from server truth so overlapping GETs never double-decrement.
          if (hasOpenedMapRef.current) {
            const snapshotStrictlyPredatesDelete =
              snapshotVersionAtDeleteStart > 0 &&
              !mapFetchInFlightAtDeleteStart &&
              !mapFetchInFlightRef.current &&
              !mapNeedsRefreshRef.current &&
              mapSnapshotVersionRef.current === snapshotVersionAtDeleteStart &&
              mapRequestIdRef.current === mapRequestIdAtDeleteStart

            if (snapshotStrictlyPredatesDelete) {
              setMapSnapshot((prev) =>
                prev ? removeImageFromMapSnapshot(prev, image.id) : prev
              )
            } else if (viewRef.current === "map") {
              void fetchGalleryMap()
            } else {
              if (mapFetchInFlightRef.current) {
                mapRequestIdRef.current += 1
                mapAbortRef.current?.abort()
                mapFetchInFlightRef.current = false
                setIsMapLoading(false)
              }
              mapNeedsRefreshRef.current = true
            }
          }

          // Notify other tabs without remounting the current tab
          broadcastPrivateImageRefresh("refresh")

          if (response.status === 202) alert(t("gallery.cleanupPending"))
        } catch {
          if (!signal.aborted) alert(t("gallery.deleteFailed"))
        } finally {
          deletingIdsRef.current.delete(image.id)
          if (!signal.aborted && isMountedRef.current) {
            setDeletingIds((prev) => {
              if (!prev.has(image.id)) return prev
              const next = new Set(prev)
              next.delete(image.id)
              return next
            })
          }
        }
      },
    })
  }

  const activeDetailId =
    detailState && detailState.kind === "photo"
      ? detailState.photo.id
      : detailState?.id ?? null

  const renderEmptyGallery = () => (
    <div className="text-center py-16">
      <div className="max-w-md mx-auto">
        <div className="p-6 bg-accent/50 rounded-full w-24 h-24 mx-auto mb-6 flex items-center justify-center">
          <Camera className="h-12 w-12 text-muted-foreground" />
        </div>
        <h2 className="text-2xl font-semibold mb-4">{t("gallery.noWorks")}</h2>
        <p className="text-muted-foreground mb-8">
          {t("gallery.startFirstCreation")}
        </p>
        <Link href="/create">
          <Button size="lg">
            <Plus className="h-5 w-5 mr-2" />
            {t("gallery.startCreating")}
          </Button>
        </Link>
      </div>
    </div>
  )

  const formatMapSubtitle = () => {
    if (!mapSnapshot || mapSnapshot.mappedCount === 0) return null
    const marked =
      mapSnapshot.mappedCount === 1
        ? t("gallery.map.markedCountSingular").replace("{count}", "1")
        : t("gallery.map.markedCount").replace(
            "{count}",
            String(mapSnapshot.mappedCount)
          )
    const unmapped =
      mapSnapshot.unmappedCount > 0
        ? mapSnapshot.unmappedCount === 1
          ? t("gallery.map.unmappedCountSingular").replace("{count}", "1")
          : t("gallery.map.unmappedCount").replace(
              "{count}",
              String(mapSnapshot.unmappedCount)
            )
        : null

    return (
      <p
        data-testid="gallery-map-stats"
        className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:text-base"
      >
        <span>{marked}</span>
        {unmapped && (
          <span className="text-muted-foreground/80">· {unmapped}</span>
        )}
      </p>
    )
  }

  const showGalleryEmpty = !isInitialLoading && !hasInitialError && images.length === 0 && total === 0

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-4 min-w-0">
            <Link href="/" className="flex items-center space-x-2 shrink-0">
              <ArrowLeft className="h-5 w-5" />
              <span className="text-sm">{t("gallery.backToHome")}</span>
            </Link>
            <div className="flex items-center space-x-2 min-w-0">
              <Link
                href="/"
                className="flex items-center space-x-2 hover:opacity-80 transition-opacity shrink-0"
              >
                <Camera className="h-6 w-6 text-primary" aria-hidden="true" />
                <span className="font-semibold text-lg">SnapThere</span>
              </Link>
              <span className="text-muted-foreground" aria-hidden="true">
                ·
              </span>
              <span className="font-semibold text-lg truncate">
                {t("gallery.myGallery")}
              </span>
            </div>
          </div>
          <div className="flex items-center space-x-4 shrink-0">
            <UserAvatar />
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-6 sm:py-8">
        {isInitialLoading ? (
          /* 首屏卡片网格骨架屏 */
          <div data-testid="gallery-skeleton" aria-busy="true">
            <div className="mb-8 space-y-3">
              <div className="h-9 w-56 rounded-md bg-muted animate-pulse" />
              <div className="h-5 w-32 rounded-md bg-muted animate-pulse" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {Array.from({ length: SKELETON_CARD_COUNT }).map((_, index) => (
                <div
                  key={index}
                  className="bg-card rounded-lg overflow-hidden border border-border"
                >
                  <div className="aspect-square bg-muted animate-pulse" />
                  <div className="p-4 space-y-2">
                    <div className="h-4 w-3/4 rounded bg-muted animate-pulse" />
                    <div className="h-3 w-1/3 rounded bg-muted animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : hasInitialError ? (
          /* 首屏错误态与重试（不误显为空状态） */
          <div
            role="alert"
            data-testid="gallery-initial-error"
            className="text-center py-16"
          >
            <div className="max-w-md mx-auto">
              <div className="p-6 bg-destructive/10 rounded-full w-20 h-20 mx-auto mb-6 flex items-center justify-center">
                <AlertCircle className="h-10 w-10 text-destructive" />
              </div>
              <p className="text-base font-medium mb-6">
                {t("gallery.loadFailed")}
              </p>
              <Button onClick={handleRetryInitial} variant="outline">
                <RefreshCw className="h-4 w-4 mr-2" />
                {t("gallery.retry")}
              </Button>
            </div>
          </div>
        ) : showGalleryEmpty ? (
          renderEmptyGallery()
        ) : (
          <div>
            {/* 标题区与网格/地图分段切换控件 */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6 sm:mb-8">
              <div className="min-w-0">
                <h1 className="text-2xl sm:text-3xl font-bold">
                  {view === "grid"
                    ? t("gallery.myAIWorks")
                    : t("gallery.map.title")}
                </h1>
                {view === "grid" ? (
                  <p className="text-muted-foreground mt-2">
                    {t("gallery.totalWorks")} {total} {t("gallery.worksUnit")}
                  </p>
                ) : (
                  formatMapSubtitle()
                )}
              </div>

              <div
                role="group"
                aria-label={t("gallery.viewSwitchLabel")}
                className="inline-flex items-center self-start sm:self-auto rounded-xl border border-border bg-white p-1 shadow-xs shrink-0"
              >
                <button
                  type="button"
                  data-testid="gallery-view-grid"
                  aria-pressed={view === "grid"}
                  onClick={() => handleSwitchView("grid")}
                  className={cn(
                    "min-h-[40px] px-3.5 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                    view === "grid"
                      ? "bg-[#2B85FF] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  )}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                  <span>{t("gallery.viewGrid")}</span>
                </button>
                <button
                  type="button"
                  data-testid="gallery-view-map"
                  aria-pressed={view === "map"}
                  onClick={() => handleSwitchView("map")}
                  className={cn(
                    "min-h-[40px] px-3.5 rounded-lg text-sm font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer",
                    view === "map"
                      ? "bg-[#2B85FF] text-white shadow-xs"
                      : "text-muted-foreground hover:text-foreground hover:bg-accent/60"
                  )}
                >
                  <MapIcon className="h-4 w-4" aria-hidden="true" />
                  <span>{t("gallery.viewMap")}</span>
                </button>
              </div>
            </div>

            {/* 网格面板（切换时保持挂载以保留已加载卡片与状态） */}
            <div
              data-testid="gallery-grid-panel"
              hidden={view !== "grid"}
              className={view !== "grid" ? "hidden" : undefined}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {images.map((image) => (
                  <GalleryImageCard
                    key={image.id}
                    image={image}
                    isDeleting={deletingIds.has(image.id)}
                    altPrefix={t("gallery.aiGeneratedImage")}
                    downloadTitle={t("gallery.download")}
                    deleteTitle={t("gallery.delete")}
                    onSelect={handleSelectGridImage}
                    onDownload={handleDownload}
                    onDelete={handleDelete}
                  />
                ))}
              </div>

              {/* 底部加载更多或翻页/刷新错误重试 */}
              <div className="mt-10 flex flex-col items-center justify-center">
                {hasLoadMoreError || hasGridRefreshError ? (
                  <div
                    role="alert"
                    data-testid="gallery-load-more-error"
                    className="flex flex-col items-center space-y-3"
                  >
                    <p className="text-sm text-destructive">
                      {hasGridRefreshError
                        ? t("gallery.loadFailed")
                        : t("gallery.loadMoreFailed")}
                    </p>
                    <Button
                      onClick={
                        hasGridRefreshError
                          ? () => void refreshLoadedGridPages()
                          : handleLoadMore
                      }
                      variant="outline"
                      disabled={isLoadingMore || isRefreshingGrid}
                    >
                      <RefreshCw className="h-4 w-4 mr-2" />
                      {t("gallery.retry")}
                    </Button>
                  </div>
                ) : hasMore ? (
                  <Button
                    onClick={handleLoadMore}
                    variant="outline"
                    size="lg"
                    disabled={isLoadingMore || isRefreshingGrid}
                  >
                    {isLoadingMore
                      ? t("gallery.loadingMore")
                      : t("gallery.loadMore")}
                  </Button>
                ) : null}
              </div>
            </div>

            {/* 地图面板（仅在首次切到地图后按需加载，切换回网格时隐藏并保留地图实例与视野） */}
            {hasOpenedMap && (
              <div
                data-testid="gallery-map-panel"
                hidden={view !== "map"}
                className={view !== "map" ? "hidden" : undefined}
              >
                {isMapLoading && !mapSnapshot ? (
                  <MapSkeleton />
                ) : hasMapError && !mapSnapshot ? (
                  <div
                    role="alert"
                    data-testid="gallery-map-fetch-error"
                    className="w-full h-[calc(100dvh-230px)] min-h-[420px] md:h-[72vh] md:min-h-[480px] rounded-2xl border border-border bg-card flex flex-col items-center justify-center p-6 text-center"
                  >
                    <div className="p-4 bg-destructive/10 rounded-full mb-4">
                      <AlertCircle
                        className="h-8 w-8 text-destructive"
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-base font-medium mb-6 max-w-md">
                      {t("gallery.map.loadFailed")}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <Button
                        variant="outline"
                        onClick={() => void fetchGalleryMap()}
                      >
                        <RefreshCw className="h-4 w-4 mr-2" />
                        {t("gallery.retry")}
                      </Button>
                      <Button onClick={() => handleSwitchView("grid")}>
                        {t("gallery.map.backToGrid")}
                      </Button>
                    </div>
                  </div>
                ) : mapSnapshot && mapSnapshot.total === 0 ? (
                  renderEmptyGallery()
                ) : mapSnapshot && mapSnapshot.mappedCount === 0 ? (
                  <div
                    data-testid="gallery-map-no-location"
                    className="w-full h-[calc(100dvh-230px)] min-h-[420px] md:h-[72vh] md:min-h-[480px] rounded-2xl border border-border bg-card flex flex-col items-center justify-center p-6 text-center"
                  >
                    <div className="p-5 bg-accent/60 rounded-full mb-5">
                      <MapPin
                        className="h-10 w-10 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </div>
                    <h2 className="text-xl font-semibold mb-2">
                      {t("gallery.map.emptyNoLocationTitle")}
                    </h2>
                    <p className="text-sm text-muted-foreground mb-6 max-w-md">
                      {t("gallery.map.emptyNoLocationDesc")}
                    </p>
                    <Button
                      variant="outline"
                      onClick={() => handleSwitchView("grid")}
                    >
                      {t("gallery.map.backToGrid")}
                    </Button>
                  </div>
                ) : mapSnapshot ? (
                  <Suspense fallback={<MapSkeleton />}>
                    <LazyGalleryMap
                      items={mapSnapshot.images}
                      isVisible={view === "map"}
                      activeDetailId={activeDetailId}
                      onOpenPhotoDetail={handleOpenMapPhotoDetail}
                      onBackToGrid={() => handleSwitchView("grid")}
                    />
                  </Suspense>
                ) : null}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 共享作品详情弹窗（网格与地图复用） */}
      <GalleryImageDialog
        detail={detailState}
        onClose={closeDetail}
        onDownload={handleDownload}
        onRetry={
          detailState && detailState.kind === "error"
            ? () =>
                void fetchAndShowDetail({
                  id: detailState.id,
                  location: detailState.location,
                  createdAt: detailState.createdAt,
                })
            : undefined
        }
        onImageError={handleDetailImageError}
      />

      {/* 确认对话框 */}
      <ConfirmDialog />
    </div>
  )
}
