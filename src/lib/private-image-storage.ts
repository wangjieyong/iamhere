import {
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command,
  PutObjectCommand, S3Client,
} from '@aws-sdk/client-s3'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

export const IMAGE_KEY_PREFIX = 'private/v1/'
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const keyPattern = new RegExp(`^${IMAGE_KEY_PREFIX}${UUID}/(original|thumb480)/${UUID}$`)
const maxBytes = 12 * 1024 * 1024
const mimeByFormat: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }

export type ImageBytes = { bytes: Buffer; mime: string }

export class MissingImageObject extends Error {}

export function isImageObjectKey(key: string) {
  return keyPattern.test(key)
}

function requireImageKey(key: string) {
  if (!isImageObjectKey(key)) throw new Error('Invalid image object key')
}

function missing(error: unknown) {
  // A missing bucket signals configuration failure, including when it returns 404.
  const response = error as { name?: string; $metadata?: { httpStatusCode?: number } }
  return response?.name === 'NoSuchKey' || response?.name === 'NotFound'
}

export function imageHash(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

export async function identifyImage(bytes: Buffer, mime?: string): Promise<ImageBytes> {
  if (!bytes.length || bytes.length > maxBytes) throw new Error('Invalid image size')
  const { format, width, height } = await sharp(bytes, { limitInputPixels: 8_000_000 }).metadata()
  const detected = format && mimeByFormat[format]
  if (!detected || !width || !height || (mime && mime.toLowerCase().replace('image/jpg', 'image/jpeg') !== detected)) {
    throw new Error('Invalid image format')
  }
  return { bytes, mime: detected }
}

export function createPrivateImageStore(client: S3Client, bucket: string) {
  const options = () => ({ abortSignal: AbortSignal.timeout(3500) })

  return {
    async put(key: string, image: ImageBytes) {
      requireImageKey(key)
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: image.bytes, ContentType: image.mime,
        ContentLength: image.bytes.length, StorageClass: 'STANDARD',
        CacheControl: 'private, no-store',
      }), options())
    },

    async get(key: string): Promise<ImageBytes> {
      requireImageKey(key)
      try {
        const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }), options())
        if (!result.Body) throw new Error('Missing object body')
        const chunks: Buffer[] = []
        let size = 0
        for await (const chunk of result.Body as AsyncIterable<Uint8Array>) {
          size += chunk.length
          if (size > maxBytes) throw new Error('Invalid object size')
          chunks.push(Buffer.from(chunk))
        }
        if (!size || result.ContentLength !== size || !Object.values(mimeByFormat).includes(result.ContentType ?? '')) {
          throw new Error('Invalid object response')
        }
        return { bytes: Buffer.concat(chunks, size), mime: result.ContentType! }
      } catch (error) {
        if (missing(error)) throw new MissingImageObject()
        throw error
      }
    },

    async remove(key: string) {
      requireImageKey(key)
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }), options())
    },

    async exists(key: string) {
      requireImageKey(key)
      try {
        await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }), options())
        return true
      } catch (error) {
        if (missing(error)) return false
        throw error
      }
    },

    async list(after: string | null) {
      const result = await client.send(new ListObjectsV2Command({
        Bucket: bucket, Prefix: IMAGE_KEY_PREFIX, ContinuationToken: after ?? undefined, MaxKeys: 1000,
      }), options())
      return {
        objects: result.Contents ?? [],
        after: result.NextContinuationToken ?? null,
      }
    },
  }
}

export type PrivateImageStore = ReturnType<typeof createPrivateImageStore>
let store: PrivateImageStore | undefined

export function privateImageStore(): PrivateImageStore {
  if (store) return store
  const { R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env
  if (!R2_ACCOUNT_ID || !/^[0-9a-f]{32}$/i.test(R2_ACCOUNT_ID) ||
    !R2_BUCKET || !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(R2_BUCKET) ||
    !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error('Private image storage is unavailable')
  }
  store = createPrivateImageStore(new S3Client({
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    region: 'auto',
    forcePathStyle: true,
    maxAttempts: 1,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  }), R2_BUCKET)
  return store
}

export async function writeVerifiedObject(
  store: PrivateImageStore, key: string, image: ImageBytes, putFinished: () => void,
) {
  await store.put(key, image)
  putFinished()
  const stored = await store.get(key)
  if (stored.mime !== image.mime || stored.bytes.length !== image.bytes.length ||
    imageHash(stored.bytes) !== imageHash(image.bytes)) {
    throw new Error('Image verification failed')
  }
}
