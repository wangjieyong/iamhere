import type { ImageFileTask } from '@prisma/client'
import sharp from 'sharp'
import { GALLERY_CONFIG } from './constants'
import { abandonImageWrite, beginImageWrite, finishImageWrite, lockImageOwner } from './image-file-tasks'
import { prisma } from './prisma'
import { MissingImageObject, writeVerifiedObject, type PrivateImageStore } from './private-image-storage'

export async function privateThumbnail(
  store: PrivateImageStore, userId: string,
  image: { id: string; originalKey: string; thumbnailKey: string | null },
) {
  if (image.thumbnailKey) {
    try {
      const file = await store.get(image.thumbnailKey)
      if (file.mime !== 'image/webp') throw new Error('Invalid preview MIME')
      return { ...file, key: image.thumbnailKey }
    } catch (error) {
      if (!(error instanceof MissingImageObject)) throw error
    }
  }

  const task = await prisma.$transaction(async tx => {
    if (!await lockImageOwner(tx, userId)) return null
    const current = await tx.generatedImage.findFirst({
      where: { id: image.id, userId, originalKey: image.originalKey },
      select: { thumbnailKey: true },
    })
    if (!current) return null
    if (current.thumbnailKey && current.thumbnailKey !== image.thumbnailKey) return current.thumbnailKey

    // An expired candidate keeps its own cleanup record and cannot block a replacement.
    await tx.imageFileTask.updateMany({
      where: { imageId: image.id, kind: 'THUMBNAIL', state: 'WRITING', leaseUntil: { lte: new Date() } },
      data: { state: 'CLEANUP' },
    })
    const active = await tx.imageFileTask.findFirst({
      where: { imageId: image.id, kind: 'THUMBNAIL', state: 'WRITING' },
      select: { id: true },
    })
    if (active) return null
    if (current.thumbnailKey) {
      await tx.generatedImage.update({ where: { id: image.id }, data: { thumbnailKey: null } })
    }
    return beginImageWrite(tx, userId, image.id, 'THUMBNAIL')
  })
  if (typeof task === 'string') {
    const file = await store.get(task)
    if (file.mime !== 'image/webp') throw new Error('Invalid preview MIME')
    return { ...file, key: task }
  }
  if (!task) throw new Error('Preview unavailable')

  return writeThumbnail(store, userId, image, task)
}

async function writeThumbnail(
  store: PrivateImageStore, userId: string, image: { id: string; originalKey: string }, task: ImageFileTask,
) {
  let putMayBeInFlight = false
  try {
    const original = await store.get(image.originalKey)
    const bytes = await sharp(original.bytes, { limitInputPixels: 8_000_000 })
      .rotate().resize({ width: GALLERY_CONFIG.IMAGE_STREAM.DEFAULT_THUMBNAIL_WIDTH })
      .webp({ quality: GALLERY_CONFIG.IMAGE_STREAM.WEBP_QUALITY }).toBuffer()
    const file = { bytes, mime: 'image/webp' }
    putMayBeInFlight = true
    await writeVerifiedObject(store, task.locator, file, () => { putMayBeInFlight = false })

    const published = await prisma.$transaction(async tx => {
      if (!await lockImageOwner(tx, userId)) return false
      const current = await tx.generatedImage.findFirst({
        where: { id: image.id, userId, originalKey: image.originalKey, thumbnailKey: null }, select: { id: true },
      })
      if (!current || !await finishImageWrite(tx, task)) return false
      await tx.generatedImage.update({ where: { id: image.id }, data: { thumbnailKey: task.locator } })
      return true
    })
    if (published) return { ...file, key: task.locator }
    throw new Error('Preview was revoked')
  } catch (error) {
    // The task only exists if publication did not commit, even if its acknowledgement was lost.
    await abandonImageWrite(task, !putMayBeInFlight)
    throw error
  }
}
