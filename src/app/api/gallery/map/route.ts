import { activeImageUser, imageError, imageJson } from '@/lib/gallery'
import { isHistoricalPlaceholder } from '@/lib/historical-placeholder'
import { isValidLatitude, isValidLongitude } from '@/lib/mapbox'
import { prisma } from '@/lib/prisma'
import { resolveGalleryImageUrls } from '@/lib/utils'

type GalleryMapRow = {
  id: string
  location: string
  locationLat: number | null
  locationLng: number | null
  createdAt: Date | string
  historicalPlaceholder: boolean
}

export interface GalleryMapResponseItem {
  id: string
  location: string
  locationLat: number
  locationLng: number
  thumbnailUrl: string
  createdAt: string
}

export async function GET() {
  try {
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')

    const rows = await prisma.$queryRaw<GalleryMapRow[]>`
      SELECT id, location, "locationLat", "locationLng", "createdAt",
        ${isHistoricalPlaceholder} AS "historicalPlaceholder"
      FROM "GeneratedImage"
      WHERE "userId" = ${userId}
      ORDER BY "createdAt" DESC, id DESC
    `

    if (!await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })) {
      return imageError(401, 'UNAUTHORIZED')
    }

    const total = rows.length
    const images: GalleryMapResponseItem[] = []

    for (const row of rows) {
      if (row.historicalPlaceholder) continue
      if (!isValidLatitude(row.locationLat) || !isValidLongitude(row.locationLng)) continue

      const locationLat = row.locationLat === 0 ? 0 : row.locationLat
      const locationLng = row.locationLng === 0 ? 0 : row.locationLng
      const createdAt = row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt)

      images.push({
        id: row.id,
        location: row.location,
        locationLat,
        locationLng,
        thumbnailUrl: resolveGalleryImageUrls(row.id).thumbnailUrl,
        createdAt,
      })
    }

    const mappedCount = images.length
    const unmappedCount = total - mappedCount

    return imageJson({
      images,
      total,
      mappedCount,
      unmappedCount,
    })
  } catch {
    return imageError(503, 'GALLERY_UNAVAILABLE')
  }
}
