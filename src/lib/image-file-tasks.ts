import { randomUUID } from 'node:crypto'
import type { ImageFileKind, ImageFileTask, Prisma } from '@prisma/client'
import { isHistoricalPlaceholder } from './historical-placeholder'
import { isLegacyUpload, removeLegacyUpload } from './legacy-images'
import { prisma } from './prisma'
import { IMAGE_KEY_PREFIX, isImageObjectKey, privateImageStore } from './private-image-storage'

export const WRITE_LEASE_MS = 60_000
const WRITE_SETTLE_MS = 15 * 60_000
const CLEANUP_LEASE_MS = 60_000
const addMs = (ms: number) => new Date(Date.now() + ms)

export async function lockImageOwner(tx: Prisma.TransactionClient, ownerId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE id = ${ownerId} FOR UPDATE`
  return rows.length > 0
}

export async function beginImageWrite(
  tx: Prisma.TransactionClient, ownerId: string, imageId: string, kind: 'ORIGINAL' | 'THUMBNAIL',
) {
  const writeToken = randomUUID()
  const locator = `${IMAGE_KEY_PREFIX}${imageId}/${kind === 'ORIGINAL' ? 'original' : 'thumb480'}/${writeToken}`
  const leaseUntil = addMs(WRITE_LEASE_MS)
  return tx.imageFileTask.create({
    data: {
      imageId, ownerId, kind, locator, writeToken, leaseUntil, state: 'WRITING',
      nextAttemptAt: new Date(leaseUntil.getTime() + WRITE_SETTLE_MS),
    },
  })
}

export async function finishImageWrite(tx: Prisma.TransactionClient, task: ImageFileTask) {
  // A successful delete reserves publication inside the same transaction as the image update.
  const result = await tx.imageFileTask.deleteMany({
    where: { id: task.id, writeToken: task.writeToken, state: 'WRITING', leaseUntil: { gt: new Date() } },
  })
  return result.count === 1
}

export async function abandonImageWrite(task: ImageFileTask, putFinished: boolean) {
  try {
    await prisma.imageFileTask.updateMany({
      where: { id: task.id, writeToken: task.writeToken, state: { in: ['WRITING', 'CLEANUP'] } },
      data: {
        state: 'CLEANUP',
        ...(putFinished ? { writeToken: null, leaseUntil: null, nextAttemptAt: new Date() } : {}),
      },
    })
  } catch {
    // The original durable task remains eligible after its write protection expires.
    console.warn('[ImageFiles] Could not release write task')
  }
}

async function imageFiles(
  tx: Prisma.TransactionClient, ownerId: string, imageId?: string,
): Promise<{ id: string; kind: ImageFileKind; locator: string }[]> {
  // Classify inline images in SQL so account deletion never loads their bytes.
  const images = await tx.$queryRaw<{
    id: string; locator: string | null; originalKey: string | null; thumbnailKey: string | null
  }[]>`
    SELECT id, "originalKey", "thumbnailKey",
      CASE WHEN ${isHistoricalPlaceholder} OR ltrim("imageUrl", E' \t\n\r\f') ~* '^data:'
        THEN NULL ELSE "imageUrl" END AS locator
    FROM "GeneratedImage"
    WHERE "userId" = ${ownerId} AND (${imageId ?? null}::text IS NULL OR id = ${imageId ?? null})
  `
  return images.flatMap(({ id, locator, originalKey, thumbnailKey }) => {
    const files: { id: string; kind: ImageFileKind; locator: string }[] = []
    if (locator !== null) {
      if (!isLegacyUpload(locator)) throw new Error('Unmanaged legacy location')
      files.push({ id, kind: 'LEGACY_UPLOAD', locator })
    }
    if (originalKey) files.push({ id, kind: 'ORIGINAL', locator: originalKey })
    if (thumbnailKey) files.push({ id, kind: 'THUMBNAIL', locator: thumbnailKey })
    return files
  })
}

export async function revokeImageFiles(
  tx: Prisma.TransactionClient, ownerId: string, imageId?: string,
) {
  const files = await imageFiles(tx, ownerId, imageId)
  const taskIds: string[] = []
  for (const file of files) {
    const task = await tx.imageFileTask.upsert({
      where: { locator: file.locator },
      create: {
        ownerId, locator: file.locator, imageId: file.id, kind: file.kind, state: 'CLEANUP', nextAttemptAt: new Date(),
      },
      update: {},
      select: { id: true },
    })
    taskIds.push(task.id)
  }
  const scope = { ownerId, ...(imageId === undefined ? {} : { imageId }) }
  // Keep the write token and its protection deadline for a writer still outside the transaction.
  await tx.imageFileTask.updateMany({
    where: { ...scope, state: 'WRITING' },
    data: { state: 'CLEANUP' },
  })
  const existing = await tx.imageFileTask.findMany({ where: scope, select: { id: true } })
  // Keep pending single-image deletions discoverable until account deletion collects them.
  if (imageId === undefined) {
    await tx.imageFileTask.updateMany({ where: scope, data: { ownerId: null } })
  }
  return [...new Set([...taskIds, ...existing.map(({ id }) => id)])]
}

function fileReference(locator: string, kind: ImageFileKind) {
  if (kind === 'LEGACY_UPLOAD') return { imageUrl: locator }
  return kind === 'ORIGINAL' ? { originalKey: locator } : { thumbnailKey: locator }
}

async function claimCleanup(taskIds?: string[]) {
  const token = randomUUID()
  const now = new Date()
  const lease = addMs(CLEANUP_LEASE_MS)
  // Prisma timestamps are stored as UTC without a zone. Normalize raw parameters
  // before comparing them in sessions that use another time zone.
  return prisma.$queryRaw<ImageFileTask[]>`
    UPDATE "ImageFileTask" SET state = 'DELETING', "claimToken" = ${token},
      "leaseUntil" = (${lease}::timestamptz AT TIME ZONE 'UTC'), "writeToken" = NULL, attempts = attempts + 1
    WHERE id IN (
      SELECT id FROM "ImageFileTask"
      WHERE (${taskIds ?? null}::text[] IS NULL OR id = ANY(${taskIds ?? null}::text[]))
        AND ((state IN ('WRITING', 'CLEANUP') AND "nextAttemptAt" <= (${now}::timestamptz AT TIME ZONE 'UTC'))
          OR (state = 'DELETING' AND "leaseUntil" <= (${now}::timestamptz AT TIME ZONE 'UTC')))
      ORDER BY "nextAttemptAt", id
      LIMIT ${taskIds ? 2 : 16} FOR UPDATE SKIP LOCKED
    )
    RETURNING *
  `
}

async function cleanFile(task: ImageFileTask) {
  const where = { id: task.id, claimToken: task.claimToken, state: 'DELETING' as const }
  let failure = 'FILE_UNCONFIRMED'
  try {
    const referenced = await prisma.generatedImage.findFirst({
      where: fileReference(task.locator, task.kind), select: { id: true },
    })
    if (referenced) {
      failure = 'FILE_REFERENCED'
    } else {
      let removed: boolean
      if (task.kind === 'LEGACY_UPLOAD') {
        removed = await removeLegacyUpload(task.locator)
      } else {
        const store = privateImageStore()
        await store.remove(task.locator)
        removed = !(await store.exists(task.locator))
      }
      if (removed) return (await prisma.imageFileTask.deleteMany({ where })).count === 1
    }
  } catch {
    // The locator and raw storage or database errors are never included in responses or logs.
  }

  const backoff = Math.min(86_400_000, 60_000 * Math.pow(5, Math.min(task.attempts - 1, 5)))
  await prisma.imageFileTask.updateMany({
    where,
    data: {
      state: 'CLEANUP', claimToken: null, leaseUntil: null,
      nextAttemptAt: addMs(backoff), lastErrorCode: failure,
    },
  })
  return false
}

export async function processImageCleanup(taskIds?: string[]) {
  if (taskIds?.length === 0) return { complete: 0, pending: 0 }
  const tasks = await claimCleanup(taskIds)
  const results = await Promise.all(tasks.map(cleanFile))
  const complete = results.filter(Boolean).length
  const pending = taskIds
    ? await prisma.imageFileTask.count({ where: { id: { in: taskIds } } })
    : tasks.length - complete
  return { complete, pending }
}

export async function imageCleanupStatus(taskIds: string[]) {
  try {
    return (await processImageCleanup(taskIds)).pending ? 'pending' : 'complete'
  } catch {
    return 'pending'
  }
}

export async function reconcileImageObjects() {
  const store = privateImageStore()
  const cursor = await prisma.imageCleanupCursor.findUniqueOrThrow({ where: { id: 1 } })
  const page = await store.list(cursor.after)
  const cutoff = Date.now() - WRITE_LEASE_MS - WRITE_SETTLE_MS
  const candidates = page.objects.filter(({ Key, LastModified }) =>
    Key && LastModified && LastModified.getTime() < cutoff && isImageObjectKey(Key))
  const keys = candidates.flatMap(({ Key }) => Key ? [Key] : [])
  if (keys.length) {
    const kinds = keys.map(key => key.includes('/thumb480/') ? 'THUMBNAIL' : 'ORIGINAL')
    const ids = keys.map(() => randomUUID())
    // Observe tasks and published references in the same snapshot while admitting candidates.
    await prisma.$executeRaw`
      INSERT INTO "ImageFileTask" (id, kind, locator, state, "nextAttemptAt")
      SELECT candidate.id, candidate.kind::"ImageFileKind", candidate.locator, 'CLEANUP',
        (${new Date()}::timestamptz AT TIME ZONE 'UTC')
      FROM unnest(${ids}::text[], ${kinds}::text[], ${keys}::text[]) AS candidate(id, kind, locator)
      WHERE NOT EXISTS (SELECT 1 FROM "ImageFileTask" WHERE locator = candidate.locator)
        AND NOT EXISTS (
          SELECT 1 FROM "GeneratedImage" WHERE
            "originalKey" = candidate.locator OR "thumbnailKey" = candidate.locator
        )
      ON CONFLICT (locator) DO NOTHING
    `
  }
  await prisma.imageCleanupCursor.updateMany({
    where: { id: 1, after: cursor.after }, data: { after: page.after },
  })
  return keys.length
}
