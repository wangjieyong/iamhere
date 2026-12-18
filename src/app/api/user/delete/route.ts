import { activeImageUser, imageError, imageJson, isSameOrigin } from '@/lib/gallery'
import { imageCleanupStatus, lockImageOwner, revokeImageFiles } from '@/lib/image-file-tasks'
import { prisma } from '@/lib/prisma'

export async function DELETE(request: Request) {
  try {
    if (!isSameOrigin(request)) return imageError(403, 'FORBIDDEN')
    const userId = await activeImageUser()
    if (!userId) return imageError(401, 'UNAUTHORIZED')
    const taskIds = await prisma.$transaction(async tx => {
      if (!await lockImageOwner(tx, userId)) return null
      const ids = await revokeImageFiles(tx, userId)
      // Existing foreign keys cascade to images, usage, sessions and accounts.
      await tx.user.delete({ where: { id: userId } })
      return ids
    })
    if (!taskIds) return imageError(401, 'UNAUTHORIZED')
    const cleanupStatus = await imageCleanupStatus(taskIds)
    const response = imageJson({ message: '账户删除成功', cleanupStatus }, cleanupStatus === 'complete' ? 200 : 202)
    response.headers.set('Clear-Site-Data', '"cache"')
    return response
  } catch {
    return imageError(503, 'DELETE_UNCONFIRMED')
  }
}
