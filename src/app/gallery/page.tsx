"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { useSession } from "next-auth/react"
import { useRouter } from "next/navigation"
import {
  Camera,
  Download,
  Share2,
  Trash2,
  ArrowLeft,
  Plus,
  MapPin,
  AlertCircle,
  RefreshCw,
} from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Loading } from "@/components/ui/loading"
import { UserAvatar } from "@/components/ui/user-avatar"
import { useConfirmDialog } from "@/components/ui/confirm-dialog"
import { useTranslation } from "@/hooks/use-translation"
import { GALLERY_CONFIG } from "@/lib/constants"
import {
  cn,
  extractApiErrorMessage,
  getExtensionFromContentType,
  mergeUniqueById,
} from "@/lib/utils"

export interface GeneratedImage {
  id: string
  imageUrl: string
  thumbnailUrl?: string
  prompt: string
  location: string
  locationLat: number | null
  locationLng: number | null
  createdAt: string
}

interface GalleryApiResponse {
  images?: GeneratedImage[]
  total?: number
  page?: number
  limit?: number
  totalPages?: number
  hasMore?: boolean
}

const PAGE_LIMIT = GALLERY_CONFIG.PAGINATION.DEFAULT_LIMIT
const SKELETON_CARD_COUNT = 8

interface GalleryImageCardProps {
  image: GeneratedImage
  isDeleting: boolean
  altPrefix: string
  downloadTitle: string
  shareTitle: string
  deleteTitle: string
  onSelect: (image: GeneratedImage) => void
  onDownload: (image: GeneratedImage) => void
  onShare: (image: GeneratedImage) => void
  onDelete: (image: GeneratedImage) => void
}

function GalleryImageCard({
  image,
  isDeleting,
  altPrefix,
  downloadTitle,
  shareTitle,
  deleteTitle,
  onSelect,
  onDownload,
  onShare,
  onDelete,
}: GalleryImageCardProps) {
  const displaySrc = image.thumbnailUrl || image.imageUrl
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
        onClick={() => onSelect(image)}
      >
        {!isImageLoaded && (
          <div
            data-testid={`image-placeholder-${image.id}`}
            aria-hidden="true"
            className="absolute inset-0 bg-muted animate-pulse"
          />
        )}
        {/* eslint-disable-next-line @next/next/no-img-element -- 图库缩略图支持受保护流接口与任意外链 */}
        <img
          ref={imgRef}
          src={displaySrc}
          alt={`${altPrefix} - ${image.location}`}
          loading="lazy"
          decoding="async"
          onLoad={() => setIsImageLoaded(true)}
          onError={() => setIsImageLoaded(true)}
          className={cn(
            "w-full h-full object-contain transition-opacity duration-300",
            isImageLoaded ? "opacity-100" : "opacity-0"
          )}
        />
      </div>

      {/* 卡片元信息与常显操作区（避开图片，不依赖 hover） */}
      <div className="p-4">
        <div className="flex items-start space-x-2 mb-3">
          <MapPin className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
          <p className="text-sm font-medium truncate">{image.location}</p>
        </div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {new Date(image.createdAt).toLocaleDateString()}
          </p>
          <div className="flex items-center space-x-1 shrink-0">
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
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onShare(image)
              }}
              className="p-2 hover:bg-accent rounded-full transition-colors"
              title={shareTitle}
              aria-label={shareTitle}
            >
              <Share2 className="h-4 w-4" />
            </button>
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
  const { data: session, status } = useSession()
  const router = useRouter()
  const { t } = useTranslation()

  const [images, setImages] = useState<GeneratedImage[]>([])
  const [total, setTotal] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const [hasMore, setHasMore] = useState(false)
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [hasInitialError, setHasInitialError] = useState(false)
  const [hasLoadMoreError, setHasLoadMoreError] = useState(false)
  const [selectedImage, setSelectedImage] = useState<GeneratedImage | null>(null)
  const [isDeleting, setIsDeleting] = useState<string | null>(null)
  const { showConfirm, ConfirmDialog } = useConfirmDialog()

  const activeRequestIdRef = useRef(0)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // 处理未登录跳转
  useEffect(() => {
    if (status === "unauthenticated") {
      router.push("/auth/signin")
    }
  }, [status, router])

  const fetchGalleryPage = useCallback(async (targetPage: number, append: boolean) => {
    const requestId = ++activeRequestIdRef.current

    if (append) {
      setIsLoadingMore(true)
      setHasLoadMoreError(false)
    } else {
      setIsInitialLoading(true)
      setHasInitialError(false)
      setHasLoadMoreError(false)
    }

    try {
      const response = await fetch(
        `/api/gallery?page=${targetPage}&limit=${PAGE_LIMIT}`
      )

      if (!response.ok) {
        throw new Error(`Gallery fetch failed with status ${response.status}`)
      }

      const data: GalleryApiResponse = await response.json()
      if (!isMountedRef.current || requestId !== activeRequestIdRef.current) {
        return
      }

      const incomingImages = Array.isArray(data.images) ? data.images : []
      const resolvedTotal =
        typeof data.total === "number" ? data.total : incomingImages.length
      const resolvedPage =
        typeof data.page === "number" ? data.page : targetPage
      const resolvedHasMore =
        typeof data.hasMore === "boolean"
          ? data.hasMore
          : resolvedPage * PAGE_LIMIT < resolvedTotal

      setImages((prev) =>
        append ? mergeUniqueById(prev, incomingImages) : mergeUniqueById([], incomingImages)
      )
      setTotal(resolvedTotal)
      setCurrentPage(resolvedPage)
      setHasMore(resolvedHasMore)
    } catch (error) {
      console.error("Failed to fetch images:", error)
      if (!isMountedRef.current || requestId !== activeRequestIdRef.current) {
        return
      }

      if (append) {
        setHasLoadMoreError(true)
      } else {
        setHasInitialError(true)
      }
    } finally {
      if (isMountedRef.current && requestId === activeRequestIdRef.current) {
        if (append) {
          setIsLoadingMore(false)
        } else {
          setIsInitialLoading(false)
        }
      }
    }
  }, [])

  const isAuthenticated = status === "authenticated" || Boolean(session)

  // 登录就绪后拉取首屏数据（依赖布尔态避免 session 引用刷新导致重复重置）
  useEffect(() => {
    if (isAuthenticated) {
      fetchGalleryPage(1, false)
    }
  }, [isAuthenticated, fetchGalleryPage])

  if (status === "loading") {
    return <Loading text={t("gallery.loading")} />
  }

  if (status === "unauthenticated") {
    return <Loading text={t("gallery.redirecting")} />
  }

  const handleLoadMore = () => {
    if (isLoadingMore) return
    fetchGalleryPage(currentPage + 1, true)
  }

  const handleRetryInitial = () => {
    fetchGalleryPage(1, false)
  }

  const handleDownload = async (image: GeneratedImage) => {
    try {
      const response = await fetch(image.imageUrl)
      if (!response.ok) {
        throw new Error(`Download failed with status ${response.status}`)
      }
      const blob = await response.blob()
      const contentType = response.headers?.get?.("content-type") || blob.type
      const ext = getExtensionFromContentType(contentType)
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `snapthere-${image.id}.${ext}`
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (error) {
      console.error("Download error:", error)
      alert(t("gallery.downloadFailed"))
    }
  }

  const handleShare = async (image: GeneratedImage) => {
    const shareUrl = `${window.location.origin}/gallery/${image.id}`

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: t("gallery.shareTitle"),
          text: `${t("gallery.shareText")} ${image.location}`,
          url: shareUrl,
        })
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return
        }
        console.error("Share error:", error)
      }
      return
    }

    try {
      if (!navigator?.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable")
      }
      await navigator.clipboard.writeText(shareUrl)
      alert(t("gallery.linkCopied"))
    } catch (error) {
      console.error("Clipboard error:", error)
      alert(t("gallery.copyLinkFailed"))
    }
  }

  const handleDelete = async (image: GeneratedImage) => {
    showConfirm({
      title: t("gallery.deleteTitle"),
      message: t("gallery.deleteMessage"),
      confirmText: t("gallery.deleteConfirm"),
      cancelText: t("gallery.deleteCancel"),
      variant: "destructive",
      onConfirm: async () => {
        setIsDeleting(image.id)
        try {
          const response = await fetch(`/api/gallery/${image.id}`, {
            method: "DELETE",
          })

          let data: unknown = null
          try {
            data = await response.json()
          } catch {
            data = null
          }

          if (response.ok) {
            setImages((prev) => prev.filter((img) => img.id !== image.id))
            setTotal((prev) => Math.max(0, prev - 1))
            setSelectedImage((prev) => (prev?.id === image.id ? null : prev))
          } else {
            const extractedError = extractApiErrorMessage(data)
            let errorMessage = t("gallery.deleteFailed")

            if (response.status === 401) {
              errorMessage = extractedError || t("gallery.deleteLoginRequired")
            } else if (response.status === 404) {
              errorMessage = extractedError || t("gallery.imageNotFound")
            } else if (response.status === 500) {
              errorMessage = extractedError || t("error.serverError")
            } else if (extractedError) {
              errorMessage = extractedError
            }

            console.error(
              `[FRONTEND] Delete failed with status ${response.status}:`,
              data
            )
            alert(errorMessage)
          }
        } catch (error) {
          console.error(`[FRONTEND] Delete error for image ${image.id}:`, error)

          let errorMessage = t("gallery.deleteNetworkError")
          if (error instanceof Error && error.message) {
            errorMessage = `${t("gallery.deleteFailed")}: ${error.message}`
          }

          alert(errorMessage)
        } finally {
          setIsDeleting(null)
        }
      },
    })
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link href="/" className="flex items-center space-x-2">
              <ArrowLeft className="h-5 w-5" />
              <span className="text-sm">{t("gallery.backToHome")}</span>
            </Link>
            <div className="flex items-center space-x-2">
              <Link
                href="/"
                className="flex items-center space-x-2 hover:opacity-80 transition-opacity"
              >
                <Camera className="h-6 w-6 text-primary" aria-hidden="true" />
                <span className="font-semibold text-lg">SnapThere</span>
              </Link>
              <span className="text-muted-foreground" aria-hidden="true">·</span>
              <span className="font-semibold text-lg">{t("gallery.myGallery")}</span>
            </div>
          </div>
          <div className="flex items-center space-x-4">
            <UserAvatar />
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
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
              <p className="text-base font-medium mb-6">{t("gallery.loadFailed")}</p>
              <Button onClick={handleRetryInitial} variant="outline">
                <RefreshCw className="h-4 w-4 mr-2" />
                {t("gallery.retry")}
              </Button>
            </div>
          </div>
        ) : images.length === 0 ? (
          /* 空状态 */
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
        ) : (
          /* 图片网格与加载更多 */
          <div>
            <div className="flex items-center justify-between mb-8">
              <div>
                <h1 className="text-3xl font-bold">{t("gallery.myAIWorks")}</h1>
                <p className="text-muted-foreground mt-2">
                  {t("gallery.totalWorks")} {total} {t("gallery.worksUnit")}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {images.map((image) => (
                <GalleryImageCard
                  key={image.id}
                  image={image}
                  isDeleting={isDeleting === image.id}
                  altPrefix={t("gallery.aiGeneratedImage")}
                  downloadTitle={t("gallery.download")}
                  shareTitle={t("gallery.share")}
                  deleteTitle={t("gallery.delete")}
                  onSelect={setSelectedImage}
                  onDownload={handleDownload}
                  onShare={handleShare}
                  onDelete={handleDelete}
                />
              ))}
            </div>

            {/* 底部加载更多或翻页错误重试 */}
            <div className="mt-10 flex flex-col items-center justify-center">
              {hasLoadMoreError ? (
                <div
                  role="alert"
                  data-testid="gallery-load-more-error"
                  className="flex flex-col items-center space-y-3"
                >
                  <p className="text-sm text-destructive">
                    {t("gallery.loadMoreFailed")}
                  </p>
                  <Button
                    onClick={handleLoadMore}
                    variant="outline"
                    disabled={isLoadingMore}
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
                  disabled={isLoadingMore}
                >
                  {isLoadingMore ? t("gallery.loadingMore") : t("gallery.loadMore")}
                </Button>
              ) : null}
            </div>
          </div>
        )}
      </div>

      {/* 图片详情模态框（使用原图 imageUrl） */}
      {selectedImage && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
          role="dialog"
          aria-modal="true"
          aria-label={t("gallery.workDetails")}
        >
          <div
            data-testid="gallery-detail-modal"
            className="max-w-4xl w-full max-h-[90vh] supports-[max-height:90dvh]:max-h-[90dvh] lg:h-[90vh] lg:supports-[height:90dvh]:h-[90dvh] bg-background rounded-lg overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 固定可见的面板头部，确保关闭控件始终可达 */}
            <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-border shrink-0">
              <h3 className="text-lg font-semibold">
                {t("gallery.workDetails")}
              </h3>
              <button
                type="button"
                aria-label={t("ui.close")}
                onClick={() => setSelectedImage(null)}
                className="p-1.5 hover:bg-accent rounded text-lg leading-none"
              >
                ×
              </button>
            </div>

            <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
              {/* 原图展示 */}
              <div className="lg:w-2/3 lg:h-full shrink-0 lg:shrink flex items-center justify-center bg-muted/30 p-2 sm:p-4 lg:min-h-0 lg:overflow-hidden">
                {/* eslint-disable-next-line @next/next/no-img-element -- 详情弹窗展示原图流或外链 */}
                <img
                  src={selectedImage.imageUrl}
                  alt={`${t("gallery.aiGeneratedImage")} - ${selectedImage.location}`}
                  className="w-auto h-auto max-w-full max-h-[65vh] lg:max-h-full min-w-0 min-h-0 object-contain"
                />
              </div>

              {/* 详情与操作 */}
              <div className="lg:w-1/3 lg:h-full shrink-0 lg:shrink p-4 sm:p-6 flex flex-col min-w-0 lg:min-h-0">
                <div className="space-y-4 flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto">
                  <div>
                    <label className="text-sm font-medium text-muted-foreground">
                      {t("gallery.location")}
                    </label>
                    <p className="text-sm break-words">{selectedImage.location}</p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-muted-foreground">
                      {t("gallery.creationTime")}
                    </label>
                    <p className="text-sm">
                      {new Date(selectedImage.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div>
                    <label className="text-sm font-medium text-muted-foreground">
                      {t("gallery.aiPrompt")}
                    </label>
                    <p className="text-sm text-muted-foreground break-words whitespace-pre-wrap">
                      {selectedImage.prompt}
                    </p>
                  </div>
                </div>

                <div className="flex space-x-2 pt-4 mt-4 border-t border-border shrink-0">
                  <Button
                    onClick={() => handleDownload(selectedImage)}
                    variant="outline"
                    size="sm"
                    className="flex-1"
                  >
                    <Download className="h-4 w-4 mr-2" />
                    {t("gallery.download")}
                  </Button>
                  <Button
                    onClick={() => handleShare(selectedImage)}
                    variant="outline"
                    size="sm"
                    className="flex-1"
                  >
                    <Share2 className="h-4 w-4 mr-2" />
                    {t("gallery.share")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 确认对话框 */}
      <ConfirmDialog />
    </div>
  )
}
