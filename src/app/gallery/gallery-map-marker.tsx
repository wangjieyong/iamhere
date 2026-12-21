"use client"

import { useEffect, useState } from "react"
import { ImageOff } from "lucide-react"
import { useTranslation } from "@/hooks/use-translation"
import type { MapCluster } from "@/lib/gallery-map"
import { cn } from "@/lib/utils"

interface GalleryMapMarkerProps {
  cluster: MapCluster
  isSelected: boolean
  onClick: (cluster: MapCluster, element: HTMLButtonElement) => void
}

export function GalleryMapMarker({
  cluster,
  isSelected,
  onClick,
}: GalleryMapMarkerProps) {
  const { t } = useTranslation()
  const [thumbFailed, setThumbFailed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)

  useEffect(() => {
    setThumbFailed(false)
  }, [cluster.cover.id, cluster.cover.thumbnailUrl])

  const label = cluster.isMultiLocation
    ? t("gallery.map.clusterLabel").replace("{count}", String(cluster.count))
    : cluster.count === 1
      ? t("gallery.map.markerLabelSingular").replace("{location}", cluster.anchor.location)
      : t("gallery.map.markerLabel")
          .replace("{location}", cluster.anchor.location)
          .replace("{count}", String(cluster.count))

  const tooltipText = cluster.isMultiLocation
    ? t("gallery.map.clusterTitle")
        .replace("{count}", String(cluster.count))
        .replace("{locations}", String(cluster.groups.length))
    : cluster.anchor.location

  return (
    <div
      data-testid={`map-marker-wrapper-${cluster.id}`}
      style={{
        transform: `translate3d(${cluster.x}px, ${cluster.y}px, 0) translate(-50%, -50%)`,
      }}
      className={cn(
        "absolute top-0 left-0 pointer-events-auto will-change-transform",
        isSelected ? "z-30" : isHovered ? "z-20" : "z-10"
      )}
    >
      <div className="relative flex items-center justify-center">
        {/* Hover / focus location tooltip */}
        {isHovered && (
          <div
            role="tooltip"
            className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap max-w-[200px] truncate rounded-full bg-slate-900/90 px-2.5 py-1 text-xs font-medium text-white shadow-md"
          >
            {tooltipText}
          </div>
        )}

        <button
          type="button"
          data-testid={`map-marker-${cluster.id}`}
          aria-label={label}
          aria-pressed={isSelected}
          onClick={(event) => {
            event.stopPropagation()
            onClick(cluster, event.currentTarget)
          }}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onFocus={() => setIsHovered(true)}
          onBlur={() => setIsHovered(false)}
          className={cn(
            "relative w-[52px] h-[52px] rounded-full border-[3px] border-white bg-muted shadow-[0_4px_14px_rgba(15,23,42,0.22)] transition-transform duration-150 ease-out hover:scale-110 focus-visible:scale-110 focus-visible:outline-none cursor-pointer flex items-center justify-center",
            isSelected && "ring-[3px] ring-[#2B85FF] ring-offset-2 ring-offset-white scale-105"
          )}
        >
          <span className="w-full h-full rounded-full overflow-hidden flex items-center justify-center bg-slate-100">
            {thumbFailed ? (
              <span
                data-testid={`map-marker-placeholder-${cluster.cover.id}`}
                aria-label={t("gallery.map.thumbnailPlaceholder")}
                className="flex items-center justify-center w-full h-full text-slate-400 bg-slate-100"
              >
                <ImageOff className="h-5 w-5" aria-hidden="true" />
              </span>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element -- protected thumbnail carries session cookie */
              <img
                src={cluster.cover.thumbnailUrl}
                alt={`${t("gallery.aiGeneratedImage")} - ${cluster.cover.location}`}
                loading="lazy"
                decoding="async"
                onError={() => setThumbFailed(true)}
                className="w-full h-full object-cover select-none"
                draggable={false}
              />
            )}
          </span>

          {cluster.count > 1 && (
            <span
              data-testid={`map-marker-badge-${cluster.id}`}
              className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#2B85FF] text-white text-[11px] font-semibold leading-none border-2 border-white flex items-center justify-center shadow-sm"
            >
              {cluster.count}
            </span>
          )}
        </button>
      </div>
    </div>
  )
}
