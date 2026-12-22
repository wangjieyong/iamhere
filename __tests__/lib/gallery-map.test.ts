import {
  CLUSTER_SPLIT_MAX_ZOOM,
  MAX_MERCATOR_LAT,
  SINGLE_LOCATION_ZOOM,
  alignLongitudeToCenter,
  clampMercatorLat,
  clusterVisibleGroups,
  computeNextZoomForCluster,
  computeViewportFit,
  groupMapItemsByCoordinate,
  removeImageFromMapSnapshot,
  type GalleryMapItem,
  type GalleryMapResponse,
} from '@/lib/gallery-map'

function makeItem(
  id: string,
  lat: number,
  lng: number,
  location = `Location ${id}`,
  createdAt = '2026-02-01T00:00:00.000Z'
): GalleryMapItem {
  return {
    id,
    location,
    locationLat: lat,
    locationLng: lng,
    thumbnailUrl: `/api/gallery/${id}/image?v=2&w=480`,
    createdAt,
  }
}

describe('gallery-map pure helpers', () => {
  it('groups strictly by normalized exact coordinates, preserves newest cover and API order, and keeps same-name different-coordinate points separate', () => {
    const items = [
      makeItem('p3', 48.8584, 2.2945, 'Paris · Eiffel Tower', '2026-02-03T10:00:00.000Z'),
      makeItem('p2', 48.8584, 2.2945, 'Paris · Eiffel Tower', '2026-02-02T10:00:00.000Z'),
      makeItem('p1', 48.8584, 2.2945, 'Paris · Eiffel Tower', '2026-02-02T10:00:00.000Z'),
      makeItem('other-paris', 48.8606, 2.3376, 'Paris · Eiffel Tower', '2026-02-01T10:00:00.000Z'),
      makeItem('zero-neg', -0, -0, 'Origin', '2026-02-01T09:00:00.000Z'),
      makeItem('zero-pos', 0, 0, 'Origin', '2026-02-01T08:00:00.000Z'),
    ]

    const groups = groupMapItemsByCoordinate(items)
    expect(groups).toHaveLength(3)

    expect(groups[0].key).toBe('48.8584,2.2945')
    expect(groups[0].cover.id).toBe('p3')
    expect(groups[0].items.map((i) => i.id)).toEqual(['p3', 'p2', 'p1'])

    // Same name, different coordinates -> separate group
    expect(groups[1].key).toBe('48.8606,2.3376')
    expect(groups[1].items.map((i) => i.id)).toEqual(['other-paris'])

    // -0 and +0 normalize into the same group
    expect(groups[2].key).toBe('0,0')
    expect(Object.is(groups[2].lat, 0)).toBe(true)
    expect(Object.is(groups[2].lng, 0)).toBe(true)
    expect(groups[2].items.map((i) => i.id)).toEqual(['zero-neg', 'zero-pos'])
  })

  it('computes viewport fit for empty, single point, cross-continent, cross-dateline, and polar points', () => {
    expect(computeViewportFit([])).toBeNull()

    const single = groupMapItemsByCoordinate([makeItem('solo', 35.6762, 139.6503, 'Tokyo')])
    expect(computeViewportFit(single)).toEqual({
      kind: 'single',
      center: [139.6503, 35.6762],
      zoom: SINGLE_LOCATION_ZOOM,
    })

    // Cross-dateline: Tokyo (139.7), Fiji (178), Honolulu (-157.8)
    const pacific = groupMapItemsByCoordinate([
      makeItem('tokyo', 35.7, 139.7),
      makeItem('fiji', -18.1, 178),
      makeItem('hnl', 21.3, -157.8),
    ])
    const pacificFit = computeViewportFit(pacific)
    expect(pacificFit).toEqual({
      kind: 'bounds',
      bounds: [
        [139.7, -18.1],
        [202.2, 35.7],
      ],
      maxZoom: 12,
    })

    // Polar coordinates clamped in display bounds while preserving exact lat on groups
    const polar = groupMapItemsByCoordinate([
      makeItem('north', 90, 0),
      makeItem('south', -90, 10),
    ])
    expect(polar[0].lat).toBe(90)
    expect(polar[1].lat).toBe(-90)
    expect(clampMercatorLat(90)).toBe(MAX_MERCATOR_LAT)
    expect(computeViewportFit(polar)).toEqual({
      kind: 'bounds',
      bounds: [
        [0, -MAX_MERCATOR_LAT],
        [10, MAX_MERCATOR_LAT],
      ],
      maxZoom: 12,
    })
  })

  it('clusters visible groups with 60px boundary, fixed anchors (no chaining), total photo counts, and API ordering', () => {
    // Use linear projection: lng -> x, lat -> y
    const items = [
      makeItem('a1', 10, 0, 'A'),
      makeItem('b1', 10, 60, 'B'), // exactly 60px from A -> merges into A
      makeItem('b2', 10, 60, 'B'),
      makeItem('c1', 10, 100, 'C'), // 100px from A (40px from B, but A anchor is fixed!) -> stays separate
      makeItem('d1', 10, 161, 'D'), // 61px from C -> stays separate
      makeItem('offscreen', 10, 2000, 'Far'), // outside viewport + buffer -> filtered out
    ]
    const groups = groupMapItemsByCoordinate(items)

    const clusters = clusterVisibleGroups(
      groups,
      ([lng, lat]) => ({ x: lng, y: lat }),
      { width: 800, height: 600 },
      0,
      60,
      80
    )

    expect(clusters).toHaveLength(3)

    // Cluster 0: A + B (1 + 2 = 3 total photos), cover is newest (a1)
    expect(clusters[0].isMultiLocation).toBe(true)
    expect(clusters[0].count).toBe(3)
    expect(clusters[0].cover.id).toBe('a1')
    expect(clusters[0].items.map((i) => i.id)).toEqual(['a1', 'b1', 'b2'])

    // Cluster 1: C alone (proves no chain merging via B)
    expect(clusters[1].isMultiLocation).toBe(false)
    expect(clusters[1].count).toBe(1)
    expect(clusters[1].cover.id).toBe('c1')

    // Cluster 2: D alone (61px > 60px)
    expect(clusters[2].isMultiLocation).toBe(false)
    expect(clusters[2].cover.id).toBe('d1')
  })

  it('aligns antimeridian longitudes to the active viewport world copy', () => {
    expect(alignLongitudeToCenter(-175, 178)).toBe(185)
    expect(alignLongitudeToCenter(175, -178)).toBe(-185)
  })

  it('computes next cluster zoom strictly increasing up to threshold 16 and returns null at cap', () => {
    expect(computeNextZoomForCluster(4)).toBe(6)
    expect(computeNextZoomForCluster(14.5)).toBe(CLUSTER_SPLIT_MAX_ZOOM)
    expect(computeNextZoomForCluster(CLUSTER_SPLIT_MAX_ZOOM)).toBeNull()
    expect(computeNextZoomForCluster(12, 12)).toBeNull()
  })

  it('synchronizes map snapshot on delete for both mapped and unmapped items', () => {
    const snapshot: GalleryMapResponse = {
      images: [
        makeItem('p3', 48.8584, 2.2945, 'Paris'),
        makeItem('p2', 48.8584, 2.2945, 'Paris'),
      ],
      total: 4,
      mappedCount: 2,
      unmappedCount: 2,
    }

    // Delete mapped cover -> count 2->1, cover becomes p2, unmappedCount unchanged
    const afterMappedDelete = removeImageFromMapSnapshot(snapshot, 'p3')
    expect(afterMappedDelete).toEqual({
      images: [snapshot.images[1]],
      total: 3,
      mappedCount: 1,
      unmappedCount: 2,
    })

    // Delete unmapped/placeholder item -> total 3->2, unmappedCount 2->1, mappedCount unchanged
    const afterUnmappedDelete = removeImageFromMapSnapshot(afterMappedDelete, 'placeholder-1')
    expect(afterUnmappedDelete).toEqual({
      images: [snapshot.images[1]],
      total: 2,
      mappedCount: 1,
      unmappedCount: 1,
    })
  })

  it('keeps five-continent antipodal locations aligned in 2D Web Mercator bounds without cross-hemisphere false clustering', () => {
    const items = [
      makeItem('paris', 48.8584, 2.2945, 'Paris'),
      makeItem('nyc', 40.7128, -74.006, 'New York'),
      makeItem('tokyo', 35.6762, 139.6503, 'Tokyo'),
      makeItem('sydney', -33.8688, 151.2093, 'Sydney'),
      makeItem('honolulu', 21.3069, -157.8583, 'Honolulu'),
    ]
    const groups = groupMapItemsByCoordinate(items)
    const fit = computeViewportFit(groups)
    expect(fit?.kind).toBe('bounds')
    if (!fit || fit.kind !== 'bounds') return

    const [[west, south], [east, north]] = fit.bounds
    const centerLng = (west + east) / 2
    const centerLat = (south + north) / 2

    const mercatorX = (lng: number) => (lng + 180) / 360
    const mercatorY = (lat: number) => {
      const clamped = clampMercatorLat(lat)
      const sin = Math.sin((clamped * Math.PI) / 180)
      return 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)
    }

    for (const group of groups) {
      const alignedLng = alignLongitudeToCenter(group.lng, centerLng)
      expect(alignedLng).toBeGreaterThanOrEqual(west - 1e-6)
      expect(alignedLng).toBeLessThanOrEqual(east + 1e-6)
      expect(Math.abs(alignedLng - centerLng)).toBeLessThanOrEqual(180 + 1e-6)
    }

    const viewport = { width: 800, height: 600 }
    const padding = 64
    const availW = viewport.width - padding * 2
    const availH = viewport.height - padding * 2
    const zoom = Math.min(
      fit.maxZoom,
      Math.log2(availW / (512 * Math.abs(mercatorX(east) - mercatorX(west)))),
      Math.log2(availH / (512 * Math.abs(mercatorY(south) - mercatorY(north))))
    )
    const worldSize = 512 * Math.pow(2, zoom)

    const clusters = clusterVisibleGroups(
      groups,
      ([lng, lat]) => ({
        x: viewport.width / 2 + (mercatorX(lng) - mercatorX(centerLng)) * worldSize,
        y: viewport.height / 2 + (mercatorY(lat) - mercatorY(centerLat)) * worldSize,
      }),
      viewport,
      centerLng
    )

    expect(clusters).toHaveLength(5)
    expect(clusters.every((cluster) => !cluster.isMultiLocation && cluster.count === 1)).toBe(true)
    for (const cluster of clusters) {
      expect(cluster.x).toBeGreaterThanOrEqual(0)
      expect(cluster.x).toBeLessThanOrEqual(viewport.width)
      expect(cluster.y).toBeGreaterThanOrEqual(0)
      expect(cluster.y).toBeLessThanOrEqual(viewport.height)
    }
  })
})
