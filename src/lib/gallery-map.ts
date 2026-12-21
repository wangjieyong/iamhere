export interface GalleryMapItem {
  id: string
  location: string
  locationLat: number
  locationLng: number
  thumbnailUrl: string
  createdAt: string
}

export interface GalleryMapResponse {
  images: GalleryMapItem[]
  total: number
  mappedCount: number
  unmappedCount: number
}

export interface LocationGroup {
  key: string
  lat: number
  lng: number
  location: string
  cover: GalleryMapItem
  items: GalleryMapItem[]
  itemOrders: number[]
  minOrder: number
}

export interface MapCluster {
  id: string
  anchor: LocationGroup
  lat: number
  lng: number
  displayLng: number
  x: number
  y: number
  groups: LocationGroup[]
  items: GalleryMapItem[]
  cover: GalleryMapItem
  count: number
  isMultiLocation: boolean
}

export type ViewportFit =
  | {
      kind: 'single'
      center: [number, number]
      zoom: number
    }
  | {
      kind: 'bounds'
      bounds: [[number, number], [number, number]]
      maxZoom: number
    }

export const SINGLE_LOCATION_ZOOM = 11
export const FIT_BOUNDS_MAX_ZOOM = 12
export const CLUSTER_SPLIT_MAX_ZOOM = 16
export const CLUSTER_RADIUS_PX = 60
export const VIEWPORT_BUFFER_PX = 80
export const MAX_MERCATOR_LAT = 85.05112878

export function normalizeZero(value: number): number {
  return value === 0 ? 0 : value
}

export function coordinateGroupKey(lat: number, lng: number): string {
  return `${normalizeZero(lat)},${normalizeZero(lng)}`
}

export function clampMercatorLat(lat: number): number {
  if (!Number.isFinite(lat)) return 0
  return Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat))
}

export function alignLongitudeToCenter(lng: number, centerLng: number): number {
  if (!Number.isFinite(lng) || !Number.isFinite(centerLng)) {
    return normalizeZero(lng)
  }
  const shifted = lng + Math.round((centerLng - lng) / 360) * 360
  return normalizeZero(shifted)
}

/**
 * Group map photos strictly by exact normalized (lat, lng) coordinate pairs.
 * Preserves server order: first item in each group is the newest cover photo.
 */
export function groupMapItemsByCoordinate(
  items: readonly GalleryMapItem[]
): LocationGroup[] {
  const byKey = new Map<string, LocationGroup>()
  const groups: LocationGroup[] = []

  items.forEach((item, index) => {
    const lat = normalizeZero(item.locationLat)
    const lng = normalizeZero(item.locationLng)
    const key = coordinateGroupKey(lat, lng)
    const existing = byKey.get(key)

    if (existing) {
      existing.items.push(item)
      existing.itemOrders.push(index)
      return
    }

    const group: LocationGroup = {
      key,
      lat,
      lng,
      location: item.location,
      cover: item,
      items: [item],
      itemOrders: [index],
      minOrder: index,
    }
    byKey.set(key, group)
    groups.push(group)
  })

  return groups
}

/**
 * Compute initial or "Fit All" viewport parameters.
 * - Single unique location: center with city-level zoom (11).
 * - Multiple locations: shortest continuous longitude interval across dateline
 *   with Mercator-safe clamped latitude bounds.
 */
export function computeViewportFit(
  groups: readonly LocationGroup[]
): ViewportFit | null {
  if (groups.length === 0) return null

  if (groups.length === 1) {
    const only = groups[0]
    return {
      kind: 'single',
      center: [normalizeZero(only.lng), clampMercatorLat(only.lat)],
      zoom: SINGLE_LOCATION_ZOOM,
    }
  }

  let south = Infinity
  let north = -Infinity
  const uniqueLons = new Set<number>()

  for (const group of groups) {
    const projectedLat = clampMercatorLat(group.lat)
    if (projectedLat < south) south = projectedLat
    if (projectedLat > north) north = projectedLat
    const normalizedLng = normalizeZero(group.lng)
    uniqueLons.add(normalizedLng)
  }

  const lons = Array.from(uniqueLons).sort((a, b) => a - b)
  let west = lons[0]
  let east = lons[lons.length - 1]

  if (lons.length > 1) {
    let maxGap = -1
    let maxGapIdx = lons.length - 1

    for (let i = 0; i < lons.length; i += 1) {
      const next = i + 1 < lons.length ? lons[i + 1] : lons[0] + 360
      const gap = next - lons[i]
      if (gap > maxGap) {
        maxGap = gap
        maxGapIdx = i
      }
    }

    if (maxGap <= 1e-6) {
      west = -180
      east = 180
    } else {
      west = lons[(maxGapIdx + 1) % lons.length]
      east = lons[maxGapIdx]
      if (east < west) {
        east += 360
      }
    }
  }

  return {
    kind: 'bounds',
    bounds: [
      [normalizeZero(west), south],
      [normalizeZero(east), north],
    ],
    maxZoom: FIT_BOUNDS_MAX_ZOOM,
  }
}

export interface ScreenPoint {
  x: number
  y: number
}

export interface ViewportSize {
  width: number
  height: number
}

/**
 * Spatial grid-bucketed clustering (default 60px radius, fixed anchors)
 * over visible location groups in newest-first order.
 */
export function clusterVisibleGroups(
  groups: readonly LocationGroup[],
  project: (lngLat: [number, number]) => ScreenPoint,
  viewport: ViewportSize,
  centerLng = 0,
  radiusPx = CLUSTER_RADIUS_PX,
  bufferPx = VIEWPORT_BUFFER_PX
): MapCluster[] {
  if (groups.length === 0 || viewport.width <= 0 || viewport.height <= 0) {
    return []
  }

  const radiusSq = radiusPx * radiusPx
  const buckets = new Map<string, InternalCluster[]>()
  const clusters: InternalCluster[] = []

  interface InternalCluster {
    anchor: LocationGroup
    displayLng: number
    x: number
    y: number
    groups: LocationGroup[]
  }

  const bucketKey = (cx: number, cy: number) => `${cx}:${cy}`

  for (const group of groups) {
    const displayLng = alignLongitudeToCenter(group.lng, centerLng)
    const pt = project([displayLng, clampMercatorLat(group.lat)])
    if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue

    if (
      pt.x < -bufferPx ||
      pt.x > viewport.width + bufferPx ||
      pt.y < -bufferPx ||
      pt.y > viewport.height + bufferPx
    ) {
      continue
    }

    const cx = Math.floor(pt.x / radiusPx)
    const cy = Math.floor(pt.y / radiusPx)

    let bestCluster: InternalCluster | null = null
    let bestDistSq = Infinity

    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = -1; dy <= 1; dy += 1) {
        const candidates = buckets.get(bucketKey(cx + dx, cy + dy))
        if (!candidates) continue

        for (const candidate of candidates) {
          const ddx = pt.x - candidate.x
          const ddy = pt.y - candidate.y
          const distSq = ddx * ddx + ddy * ddy
          if (distSq > radiusSq) continue

          if (
            distSq < bestDistSq ||
            (distSq === bestDistSq &&
              bestCluster !== null &&
              candidate.anchor.minOrder < bestCluster.anchor.minOrder)
          ) {
            bestDistSq = distSq
            bestCluster = candidate
          }
        }
      }
    }

    if (bestCluster) {
      bestCluster.groups.push(group)
    } else {
      const created: InternalCluster = {
        anchor: group,
        displayLng,
        x: pt.x,
        y: pt.y,
        groups: [group],
      }
      clusters.push(created)
      const key = bucketKey(cx, cy)
      const list = buckets.get(key)
      if (list) {
        list.push(created)
      } else {
        buckets.set(key, [created])
      }
    }
  }

  return clusters.map((cluster) => {
    const isMultiLocation = cluster.groups.length > 1
    let items: GalleryMapItem[]

    if (!isMultiLocation) {
      items = cluster.anchor.items
    } else {
      const merged: Array<{ item: GalleryMapItem; order: number }> = []
      for (const group of cluster.groups) {
        for (let i = 0; i < group.items.length; i += 1) {
          merged.push({ item: group.items[i], order: group.itemOrders[i] })
        }
      }
      merged.sort((a, b) => a.order - b.order)
      items = merged.map((entry) => entry.item)
    }

    return {
      id: isMultiLocation ? `cluster:${cluster.anchor.key}` : `loc:${cluster.anchor.key}`,
      anchor: cluster.anchor,
      lat: cluster.anchor.lat,
      lng: cluster.anchor.lng,
      displayLng: cluster.displayLng,
      x: cluster.x,
      y: cluster.y,
      groups: cluster.groups,
      items,
      cover: items[0],
      count: items.length,
      isMultiLocation,
    }
  })
}

/**
 * Determine the next zoom level when clicking a multi-location cluster.
 * Returns null if already at or above the split threshold (or map maxZoom),
 * signaling that the UI should expand the cluster's full photo list directly.
 */
export function computeNextZoomForCluster(
  currentZoom: number,
  mapMaxZoom = CLUSTER_SPLIT_MAX_ZOOM
): number | null {
  const effectiveMax = Math.min(
    CLUSTER_SPLIT_MAX_ZOOM,
    Number.isFinite(mapMaxZoom) ? mapMaxZoom : CLUSTER_SPLIT_MAX_ZOOM
  )
  if (!Number.isFinite(currentZoom) || currentZoom >= effectiveMax - 0.01) {
    return null
  }
  const target = Math.min(
    effectiveMax,
    Math.max(currentZoom + 2, Math.floor(currentZoom) + 2)
  )
  return target > currentZoom ? target : null
}

/**
 * Synchronously update the cached map snapshot after a confirmed deletion.
 * Preserves the invariant: total === mappedCount + unmappedCount.
 */
export function removeImageFromMapSnapshot(
  snapshot: GalleryMapResponse,
  imageId: string
): GalleryMapResponse {
  const nextImages = snapshot.images.filter((item) => item.id !== imageId)
  const mappedCount = nextImages.length
  const total = Math.max(mappedCount, snapshot.total - 1)
  const unmappedCount = total - mappedCount

  return {
    images: nextImages,
    total,
    mappedCount,
    unmappedCount,
  }
}
