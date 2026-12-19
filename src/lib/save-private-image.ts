import { randomUUID } from 'node:crypto'
import { prisma } from './prisma'
import { USER_LIMITS } from './constants'
import { abandonImageWrite, beginImageWrite, finishImageWrite, lockImageOwner } from './image-file-tasks'
import { imageHash, writeVerifiedObject, type ImageBytes, type PrivateImageStore } from './private-image-storage'

const select = {
  id: true, userId: true, prompt: true, location: true, locationLat: true, locationLng: true, createdAt: true,
} as const

class SaveRejected extends Error {
  constructor(readonly reason: 'SAVE_FAILED' | 'DAILY_LIMIT_EXCEEDED') { super(reason) }
}

export async function savePrivateImage(
  store: PrivateImageStore, image: ImageBytes,
  data: { userId: string; prompt: string; location: string; locationLat: number; locationLng: number },
  date: Date,
) {
  const id = randomUUID()
  const { userId } = data
  const usageKey = { userId_date: { userId, date } }
  const task = await prisma.$transaction(async tx => {
    if (!await lockImageOwner(tx, userId)) return null
    return beginImageWrite(tx, userId, id, 'ORIGINAL')
  }).catch(() => null)
  if (!task) return { error: 'SAVE_FAILED' } as const

  let putFinished = false
  try {
    await writeVerifiedObject(store, task.locator, image, () => { putFinished = true })
  } catch {
    await abandonImageWrite(task, putFinished)
    return { error: 'SAVE_FAILED' } as const
  }

  try {
    return await prisma.$transaction(async tx => {
      if (!await lockImageOwner(tx, userId)) throw new SaveRejected('SAVE_FAILED')
      const current = await tx.dailyUsage.findUnique({ where: usageKey, select: { count: true } })
      if ((current?.count ?? 0) >= USER_LIMITS.DAILY_GENERATION_LIMIT) {
        throw new SaveRejected('DAILY_LIMIT_EXCEEDED')
      }
      if (!await finishImageWrite(tx, task)) throw new SaveRejected('SAVE_FAILED')
      const generatedImage = await tx.generatedImage.create({
        data: {
          ...data, id, originalKey: task.locator, mimeType: image.mime,
          byteLength: image.bytes.length, sha256: imageHash(image.bytes),
        },
        select,
      })
      const usage = await tx.dailyUsage.upsert({
        where: usageKey, create: { userId, date, count: 1 }, update: { count: { increment: 1 } },
        select: { count: true },
      })
      return { generatedImage, count: usage.count }
    })
  } catch (error) {
    if (error instanceof SaveRejected) {
      await abandonImageWrite(task, true)
      return { error: error.reason }
    }

    // Take the same lock on a fresh transaction before interpreting an ambiguous commit.
    try {
      const outcome = await prisma.$transaction(async tx => {
        if (!await lockImageOwner(tx, userId)) return null
        const generatedImage = await tx.generatedImage.findFirst({
          where: { id, userId, originalKey: task.locator }, select,
        })
        if (generatedImage) {
          const usage = await tx.dailyUsage.findUniqueOrThrow({ where: usageKey, select: { count: true } })
          return { generatedImage, count: usage.count }
        }
        const released = await tx.imageFileTask.updateMany({
          where: { id: task.id, state: 'WRITING', writeToken: task.writeToken },
          data: { state: 'CLEANUP', writeToken: null, leaseUntil: null, nextAttemptAt: new Date() },
        })
        return released.count ? { error: 'SAVE_FAILED' } as const : null
      })
      if (outcome) return outcome
    } catch {
      // A still-registered write expires into cleanup. Published objects have no write task.
    }
    return { error: 'SAVE_UNKNOWN' } as const
  }
}
