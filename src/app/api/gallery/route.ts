import { NextResponse, type NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { activeImageUser, imageError, imageJson, privateImageHeaders } from '@/lib/gallery'
import { parseGalleryPagination, resolveGalleryImageUrls } from '@/lib/utils'

export async function GET(request: NextRequest) {
  try {
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')

    const { page, limit, offset } = parseGalleryPagination(request.nextUrl.searchParams)
    const where = { userId }
    const [rows, total] = await Promise.all([
      prisma.generatedImage.findMany({
        where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: offset, take: limit,
        select: { id: true, prompt: true, location: true, locationLat: true, locationLng: true, createdAt: true },
      }),
      prisma.generatedImage.count({ where }),
    ])
    if (!await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })) {
      return imageError(401, 'UNAUTHORIZED')
    }
    const totalPages = Math.ceil(total / limit)

    return imageJson({
      images: rows.map(row => ({ ...row, ...resolveGalleryImageUrls(row.id) })),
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
