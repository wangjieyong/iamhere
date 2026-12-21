"use client"

import { useEffect, useState } from "react"
import { ImageOff, MapPin, X } from "lucide-react"
import { useTranslation } from "@/hooks/use-translation"
import type { GalleryMapItem } from "@/lib/gallery-map"

export interface MapPopoverData {
  title: string
  items: GalleryMapItem[]
  isMultiLocation: boolean
  locationCount: number
}

interface GalleryMapPopoverProps {
  data: MapPopoverData | null
  onClose: () => void
  onSelectPhoto: (item: GalleryMapItem, triggerEl: HTMLElement) => void
}

function PopoverThumbnail({
  item,
  onSelect,
}: {
  item: GalleryMapItem
  onSelect: (item: GalleryMapItem, triggerEl: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [item.id, item.thumbnailUrl])

  return (
    <button
      type="button"
      data-testid={`map-popover-item-${item.id}`}
      onClick={(event) => onSelect(item, event.currentTarget)}
      aria-label={`${item.location} - ${new Date(item.createdAt).toLocaleDateString()}`}
      className="group relative aspect-square min-h-[44px] w-full rounded-xl overflow-hidden border border-border/70 bg-muted hover:ring-2 hover:ring-[#2B85FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B85FF] transition-all cursor-pointer"
    >
      {failed ? (
        <span
          data-testid={`map-popover-placeholder-${item.id}`}
          className="flex flex-col items-center justify-center w-full h-full text-muted-foreground p-2"
        >
          <ImageOff className="h-5 w-5" aria-hidden="true" />
        </span>
      ) : (
        /* eslint-disable-next-line @next/next/no-img-element -- protected thumbnail carries session cookie */
        <img
          src={item.thumbnailUrl}
          alt={`${t("gallery.aiGeneratedImage")} - ${item.location}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover transition-transform duration-150 group-hover:scale-105"
        />
      )}
    </button>
  )
}

export function GalleryMapPopover({
  data,
  onClose,
  onSelectPhoto,
}: GalleryMapPopoverProps) {
  const { t } = useTranslation()

  if (!data || data.items.length === 0) return null

  const countLabel =
    data.items.length === 1
      ? t("gallery.map.photoCountSingular").replace("{count}", "1")
      : t("gallery.map.photoCount").replace("{count}", String(data.items.length))

  const headerTitle = data.isMultiLocation
    ? t("gallery.map.clusterTitle")
        .replace("{count}", String(data.items.length))
        .replace("{locations}", String(data.locationCount))
    : data.title

  return (
    <>
      {/* Mobile drawer backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/25 z-30 md:hidden"
      />

      {/* Desktop floating overlay inside map / Mobile bottom drawer */}
      <section
        data-testid="gallery-map-popover"
        role="region"
        aria-label={headerTitle}
        onClick={(event) => event.stopPropagation()}
        className="fixed inset-x-0 bottom-0 z-40 max-h-[65vh] rounded-t-2xl border-t border-border bg-background/98 backdrop-blur-md shadow-2xl flex flex-col md:absolute md:inset-x-auto md:top-4 md:left-4 md:bottom-auto md:w-[340px] md:max-w-[calc(100%-5.5rem)] md:max-h-[calc(100%-5.5rem)] md:rounded-2xl md:border md:shadow-xl"
      >
        {/* Mobile grab indicator */}
        <div className="flex justify-center pt-2.5 pb-1 md:hidden" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-border" />
        </div>

        <div className="flex items-start justify-between gap-2 px-4 pt-2 pb-3 md:pt-3.5 border-b border-border/70 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <MapPin className="h-4 w-4 text-[#2B85FF] shrink-0" aria-hidden="true" />
              <h2 className="text-sm font-semibold truncate">{headerTitle}</h2>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">{countLabel}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("ui.close")}
            className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors shrink-0"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-3.5 overflow-y-auto overscroll-contain">
          <div className="grid grid-cols-3 gap-2.5">
            {data.items.map((item) => (
              <PopoverThumbnail
                key={item.id}
                item={item}
                onSelect={onSelectPhoto}
              />
            ))}
          </div>
        </div>
      </section>
    </>
  )
}
