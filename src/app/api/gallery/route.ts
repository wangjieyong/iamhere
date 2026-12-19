import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { activeImageUser, imageError, imageJson, privateImageHeaders } from '@/lib/gallery'
import { isHistoricalPlaceholder } from '@/lib/historical-placeholder'
import { parseGalleryPagination, resolveGalleryImageUrls } from '@/lib/utils'

type GalleryRow = {
  id: string
  createdAt: Date
  prompt: string
  location: string
  locationLat: number | null
  locationLng: number | null
  historicalPlaceholder: boolean
}

export async function GET(request: NextRequest) {
  try {
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')

    const { page, limit, offset } = parseGalleryPagination(request.nextUrl.searchParams)
    const where = { userId }
    const [rows, total] = await Promise.all([
      prisma.$queryRaw<GalleryRow[]>`
        SELECT id, prompt, location, "locationLat", "locationLng", "createdAt",
          ${isHistoricalPlaceholder} AS "historicalPlaceholder"
        FROM "GeneratedImage"
        WHERE "userId" = ${userId}
        ORDER BY "createdAt" DESC, id DESC
        LIMIT ${limit} OFFSET ${offset}
      `,
      prisma.generatedImage.count({ where }),
    ])
    if (!await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })) {
      return imageError(401, 'UNAUTHORIZED')
    }
    const totalPages = Math.ceil(total / limit)

    return imageJson({
      images: rows.map(({ historicalPlaceholder, ...row }) => historicalPlaceholder
        ? { id: row.id, createdAt: row.createdAt, status: 'historical-placeholder' }
        : { ...row, ...resolveGalleryImageUrls(row.id) }),
      total, page, limit, totalPages, hasMore: page < totalPages,
    })
  } catch {
    return imageError(503, 'GALLERY_UNAVAILABLE')
  }
}


export async function HEAD() {
  try {
    const userId = await activeImageUser()
    return new NextResponse(null, { status: userId ? 200 : 401, headers: privateImageHeaders })
  } catch {
    return new NextResponse(null, { status: 503, headers: privateImageHeaders })
  }
}
