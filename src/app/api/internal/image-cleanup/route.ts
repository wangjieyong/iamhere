import { timingSafeEqual } from 'node:crypto'
import { imageError, imageJson } from '@/lib/gallery'
import { processImageCleanup, reconcileImageObjects } from '@/lib/image-file-tasks'

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  const supplied = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret ?? ''}`)
  if (!secret || supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return imageError(401, 'UNAUTHORIZED')
  }
  try {
    const result = await processImageCleanup()
    const checked = await reconcileImageObjects().catch(() => null)
    return imageJson({ ...result, checked }, checked === null ? 503 : 200)
  } catch {
    return imageError(503, 'CLEANUP_UNAVAILABLE')
  }
}
