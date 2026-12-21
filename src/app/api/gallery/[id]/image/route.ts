import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { GALLERY_CONFIG } from '@/lib/constants'
import { activeImageUser, imageError, privateImageHeaders } from '@/lib/gallery'
import { isHistoricalPlaceholder } from '@/lib/historical-placeholder'
import { readLegacyImage } from '@/lib/legacy-images'
import { prisma } from '@/lib/prisma'
import { privateImageStore, type ImageBytes } from '@/lib/private-image-storage'
import { privateThumbnail } from '@/lib/private-thumbnail'
import { getExtensionFromContentType, parseThumbnailWidth } from '@/lib/utils'

export const runtime = 'nodejs'

type Context = { params: Promise<{ id: string }> }

function streamImage(bytes: Buffer) {
  let offset = 0
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const end = Math.min(bytes.length, offset + 64 * 1024)
      controller.enqueue(bytes.subarray(offset, end))
      offset = end
      if (offset === bytes.length) controller.close()
    },
  })
}

export async function GET(request: Request, { params }: Context) {
  let preview = false
  try {
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')
    const { id } = await params
    const where = { id, userId }
    const image = await prisma.generatedImage.findFirst({
      where, select: { id: true, originalKey: true, thumbnailKey: true, mimeType: true },
    })
    if (!image) return imageError(404, 'NOT_FOUND')

    const search = new URL(request.url).searchParams
    const width = parseThumbnailWidth(search.get('w'))
    const download = search.get('download') === '1'
    if ((download && search.has('w')) ||
        (image.originalKey && search.has('w') && width !== GALLERY_CONFIG.IMAGE_STREAM.DEFAULT_THUMBNAIL_WIDTH)) {
      return imageError(400, 'INVALID_IMAGE_VARIANT')
    }

    preview = width !== null
    let result: ImageBytes
    let thumbnailKey: string | undefined
    if (image.originalKey) {
      const store = privateImageStore()
      if (preview) {
        const thumbnail = await privateThumbnail(store, userId, { ...image, originalKey: image.originalKey })
        result = thumbnail
        thumbnailKey = thumbnail.key
      } else {
        result = await store.get(image.originalKey)
        if (result.mime !== image.mimeType) return imageError(503, 'IMAGE_UNAVAILABLE')
      }
    } else {
      const [legacy] = await prisma.$queryRaw<{ imageUrl: string | null }[]>`
        SELECT CASE WHEN ${isHistoricalPlaceholder} THEN NULL ELSE "imageUrl" END AS "imageUrl"
        FROM "GeneratedImage" WHERE id = ${id} AND "userId" = ${userId} AND "originalKey" IS NULL
      `
      if (!legacy?.imageUrl) return imageError(404, 'NOT_FOUND')
      result = await readLegacyImage(legacy.imageUrl)
      if (width !== null) {
        const bytes = await sharp(result.bytes).resize({ width, withoutEnlargement: true })
          .webp({ quality: GALLERY_CONFIG.IMAGE_STREAM.WEBP_QUALITY }).toBuffer().catch(() => null)
        if (!bytes) return imageError(503, 'PREVIEW_UNAVAILABLE')
        result = { bytes, mime: 'image/webp' }
      }
    }

    if (!await prisma.generatedImage.findFirst({
      where: { ...where, originalKey: image.originalKey, ...(thumbnailKey ? { thumbnailKey } : {}) },
      select: { id: true },
    })) return imageError(404, 'NOT_FOUND')

    return new NextResponse(request.method === 'HEAD' ? null : streamImage(result.bytes), {
      headers: {
        ...privateImageHeaders, 'Content-Type': result.mime, 'Content-Length': String(result.bytes.length),
        ...(download ? { 'Content-Disposition': `attachment; filename="snapthere.${getExtensionFromContentType(result.mime)}"` } : {}),
      },
    })
  } catch {
    return imageError(503, preview ? 'PREVIEW_UNAVAILABLE' : 'IMAGE_UNAVAILABLE')
  }
}

export async function HEAD(request: Request, context: Context) {
  const result = await GET(request, context)
  return new NextResponse(null, { status: result.status, headers: result.headers })
}
