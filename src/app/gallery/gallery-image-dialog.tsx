"use client"

import { useEffect } from "react"
import { AlertCircle, Download, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useTranslation } from "@/hooks/use-translation"

export interface GalleryDetailPhoto {
  id: string
  location: string
  createdAt: string
  prompt: string
  imageUrl: string
}

export type GalleryDetailState =
  | {
      kind: "photo"
      photo: GalleryDetailPhoto
    }
  | {
      kind: "placeholder"
      id: string
      createdAt: string
    }
  | {
      kind: "loading"
      id: string
      location: string
      createdAt: string
    }
  | {
      kind: "error"
      id: string
      location: string
      createdAt: string
    }

interface GalleryImageDialogProps {
  detail: GalleryDetailState | null
  onClose: () => void
  onDownload: (photo: GalleryDetailPhoto) => void
  onRetry?: () => void
  onImageError?: (photo: GalleryDetailPhoto) => void
}

export function GalleryImageDialog({
  detail,
  onClose,
  onDownload,
  onRetry,
  onImageError,
}: GalleryImageDialogProps) {
  const { t } = useTranslation()

  useEffect(() => {
    if (!detail) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [detail, onClose])

  if (!detail) return null

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
      onClick={onClose}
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
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center hover:bg-accent rounded text-lg leading-none"
          >
            ×
          </button>
        </div>

        {detail.kind === "placeholder" ? (
          <div className="space-y-3 p-6">
            <p>{t("gallery.historicalPlaceholder")}</p>
            <p className="text-sm text-muted-foreground">
              {new Date(detail.createdAt).toLocaleString()}
            </p>
          </div>
        ) : detail.kind === "loading" ? (
          <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
            <div className="lg:w-2/3 lg:h-full shrink-0 lg:shrink flex flex-col items-center justify-center bg-muted/30 p-6 min-h-[260px]">
              <div
                className="w-10 h-10 border-4 border-primary/30 border-t-primary rounded-full animate-spin mb-3"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                {t("gallery.map.loadingDetail")}
              </p>
            </div>
            <div className="lg:w-1/3 lg:h-full shrink-0 lg:shrink p-4 sm:p-6 flex flex-col min-w-0 lg:min-h-0">
              <div className="space-y-4 flex-1 min-w-0">
                <div>
                  <label className="text-sm font-medium text-muted-foreground">
                    {t("gallery.location")}
                  </label>
                  <p className="text-sm break-words">{detail.location}</p>
                </div>
                <div>
                  <label className="text-sm font-medium text-muted-foreground">
                    {t("gallery.creationTime")}
                  </label>
                  <p className="text-sm">
                    {new Date(detail.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="space-y-2 pt-2">
                  <div className="h-4 w-24 rounded bg-muted animate-pulse" />
                  <div className="h-4 w-full rounded bg-muted animate-pulse" />
                  <div className="h-4 w-3/4 rounded bg-muted animate-pulse" />
                </div>
              </div>
            </div>
          </div>
        ) : detail.kind === "error" ? (
          <div className="flex flex-col items-center justify-center flex-1 p-8 text-center">
            <div className="p-4 bg-destructive/10 rounded-full mb-4">
              <AlertCircle className="h-8 w-8 text-destructive" />
            </div>
            <p className="text-sm font-medium mb-4">
              {t("gallery.map.detailLoadFailed")}
            </p>
            {onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw className="h-4 w-4 mr-2" />
                {t("gallery.retry")}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row flex-1 min-h-0 overflow-y-auto lg:overflow-hidden">
            {/* 原图展示 */}
            <div className="lg:w-2/3 lg:h-full shrink-0 lg:shrink flex items-center justify-center bg-muted/30 p-2 sm:p-4 lg:min-h-0 lg:overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element -- 详情弹窗通过当前会话取原图 */}
              <img
                src={detail.photo.imageUrl}
                alt={`${t("gallery.aiGeneratedImage")} - ${detail.photo.location}`}
                onError={() => onImageError?.(detail.photo)}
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
                  <p className="text-sm break-words">{detail.photo.location}</p>
                </div>

                <div>
                  <label className="text-sm font-medium text-muted-foreground">
                    {t("gallery.creationTime")}
                  </label>
                  <p className="text-sm">
                    {new Date(detail.photo.createdAt).toLocaleString()}
                  </p>
                </div>

                <div>
                  <label className="text-sm font-medium text-muted-foreground">
                    {t("gallery.aiPrompt")}
                  </label>
                  <p className="text-sm text-muted-foreground break-words whitespace-pre-wrap">
                    {detail.photo.prompt}
                  </p>
                </div>
              </div>

              <div className="flex space-x-2 pt-4 mt-4 border-t border-border shrink-0">
                <Button
                  onClick={() => onDownload(detail.photo)}
                  variant="outline"
                  size="sm"
                  className="flex-1"
                >
                  <Download className="h-4 w-4 mr-2" />
                  {t("gallery.download")}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
