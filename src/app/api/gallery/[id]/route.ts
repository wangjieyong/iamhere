import { activeImageUser, imageError, imageJson, isSameOrigin } from '@/lib/gallery'
import { isHistoricalPlaceholder } from '@/lib/historical-placeholder'
import { imageCleanupStatus, lockImageOwner, revokeImageFiles } from '@/lib/image-file-tasks'
import { prisma } from '@/lib/prisma'
import { resolveGalleryImageUrls } from '@/lib/utils'

type Context = { params: Promise<{ id: string }> }

export async function GET(_request: Request, { params }: Context) {
  try {
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')
    const { id } = await params
    const [image] = await prisma.$queryRaw<{
      id: string; location: string; prompt: string; createdAt: Date; historicalPlaceholder: boolean
    }[]>`
      SELECT id, location, prompt, "createdAt", ${isHistoricalPlaceholder} AS "historicalPlaceholder"
      FROM "GeneratedImage" WHERE id = ${id} AND "userId" = ${userId}
    `
    if (!image) return imageError(404, 'NOT_FOUND')
    if (image.historicalPlaceholder) {
      return imageJson({ id: image.id, createdAt: image.createdAt, status: 'historical-placeholder' })
    }
    return imageJson({
      id: image.id,
      location: image.location,
      prompt: image.prompt,
      createdAt: image.createdAt,
      imageUrl: resolveGalleryImageUrls(id).imageUrl,
    })
  } catch {
    return imageError(503, 'IMAGE_UNAVAILABLE')
  }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    if (!isSameOrigin(request)) return imageError(403, 'FORBIDDEN')
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')
    const { id } = await params
    const where = { id, userId }
    const taskIds = await prisma.$transaction(async tx => {
      if (!await lockImageOwner(tx, userId)) return null
      if (!await tx.generatedImage.findFirst({ where, select: { id: true } })) return null
      const ids = await revokeImageFiles(tx, userId, id)
      await tx.generatedImage.delete({ where })
      return ids
    })
    if (!taskIds) return imageError(404, 'NOT_FOUND')
    const cleanupStatus = await imageCleanupStatus(taskIds)
    return imageJson({ success: true, message: '图片删除成功', cleanupStatus }, cleanupStatus === 'complete' ? 200 : 202)
  } catch {
    return imageError(503, 'DELETE_UNCONFIRMED')
  }
}
