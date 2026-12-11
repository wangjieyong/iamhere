import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { FILE_LIMITS, GALLERY_CONFIG } from "./constants"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes'
  const k = 1024
  const sizes = ['Bytes', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
}

export function validateImageFile(file: File): { isValid: boolean; error?: string } {
  if (!(FILE_LIMITS.ALLOWED_IMAGE_FORMATS as readonly string[]).includes(file.type)) {
    return {
      isValid: false,
      error: 'Only JPG, PNG, and WebP files are supported'
    }
  }
  
  if (file.size > FILE_LIMITS.MAX_IMAGE_SIZE_BYTES) {
    return {
      isValid: false,
      error: `File size must be less than ${formatFileSize(FILE_LIMITS.MAX_IMAGE_SIZE_BYTES)}`
    }
  }
  
  return { isValid: true }
}

const RESERVED_FILENAME_CHARS = /[\\/:*?"<>|\u0000-\u001f\u007f]/g

/**
 * 生成下载文件名：优先地点 name，其次 address，最后回退 travel；
 * 清理文件系统保留字符，避免出现 "undefined"。
 * 扩展名跟随成图真实 MIME（mimeType），避免 PNG 被存成 .jpg；
 * 未传 mimeType 时保持历史行为，默认 .jpg。
 */
export function buildDownloadFilename(
  location?: { name?: string | null; address?: string | null } | null,
  timestamp: number = Date.now(),
  mimeType?: string
): string {
  const name = typeof location?.name === 'string' ? location.name.trim() : ''
  const address = typeof location?.address === 'string' ? location.address.trim() : ''
  const raw = name || address || 'travel'

  const safeBase = raw
    .replace(RESERVED_FILENAME_CHARS, ' ')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 60)
    .replace(/[-.]+$/g, '')

  const extension =
    mimeType === undefined ? 'jpg' : getExtensionFromContentType(mimeType)

  return `snapthere-${safeBase || 'travel'}-${timestamp}.${extension}`
}

/**
 * 解析生成图片 ID：优先顶层 id，兼容旧的 generatedImage.id；缺失时返回 null。
 */
export function resolveGeneratedImageId(payload: {
  id?: unknown
  generatedImage?: { id?: unknown } | null
} | null | undefined): string | null {
  const topLevel = payload?.id
  if (typeof topLevel === 'string' && topLevel.trim()) return topLevel.trim()

  const nested = payload?.generatedImage?.id
  if (typeof nested === 'string' && nested.trim()) return nested.trim()

  return null
}

const POSITIVE_INT_RE = /^[1-9]\d*$/
const MAX_PG_INT4 = 2_147_483_647

function parsePositiveInt(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string' || !POSITIVE_INT_RE.test(raw)) {
    return null
  }
  const num = Number(raw)
  return Number.isSafeInteger(num) && num >= 1 ? num : null
}

/**
 * 解析画廊分页参数：
 * - page 默认 1，非法值安全回退为 1
 * - limit 默认 12，上限 24，非法值安全回退为 12，超上限钳制为 24
 */
export function parseGalleryPagination(
  searchParams?: { get(name: string): string | null } | null
): { page: number; limit: number; offset: number } {
  const parsedLimit = parsePositiveInt(searchParams?.get('limit'))
  const limit =
    parsedLimit !== null
      ? Math.min(parsedLimit, GALLERY_CONFIG.PAGINATION.MAX_LIMIT)
      : GALLERY_CONFIG.PAGINATION.DEFAULT_LIMIT

  const parsedPage = parsePositiveInt(searchParams?.get('page'))
  if (parsedPage === null) {
    return {
      page: GALLERY_CONFIG.PAGINATION.DEFAULT_PAGE,
      limit,
      offset: 0,
    }
  }

  const rawOffset = (parsedPage - 1) * limit
  if (!Number.isSafeInteger(rawOffset) || rawOffset > MAX_PG_INT4) {
    return {
      page: GALLERY_CONFIG.PAGINATION.DEFAULT_PAGE,
      limit,
      offset: 0,
    }
  }

  return {
    page: parsedPage,
    limit,
    offset: rawOffset,
  }
}

/**
 * 将数据库存储结果映射为前端可访问的 imageUrl 与 thumbnailUrl：
 * - nonDataImageUrl 为 null（或意外以 data: 开头）时指向二进制流与缩略图接口
 * - 外链或站内路径原样透传（向前兼容对象存储）
 */
export function resolveGalleryImageUrls(
  id: string,
  nonDataImageUrl: string | null | undefined
): { imageUrl: string; thumbnailUrl: string } {
  if (
    typeof nonDataImageUrl === 'string' &&
    nonDataImageUrl.trim().length > 0 &&
    !nonDataImageUrl.trimStart().toLowerCase().startsWith('data:')
  ) {
    return {
      imageUrl: nonDataImageUrl,
      thumbnailUrl: nonDataImageUrl,
    }
  }

  const encodedId = encodeURIComponent(id)
  const basePath = `/api/gallery/${encodedId}/image`
  return {
    imageUrl: basePath,
    thumbnailUrl: `${basePath}?w=${GALLERY_CONFIG.IMAGE_STREAM.DEFAULT_THUMBNAIL_WIDTH}`,
  }
}

/**
 * 校验并解析缩略图宽度白名单参数 ?w=<width>：
 * 仅允许白名单正整数（如 480、800），其余非法值一律返回 null 回退原图。
 */
export function parseThumbnailWidth(rawWidth: string | null | undefined): number | null {
  const width = parsePositiveInt(rawWidth)
  if (width === null) return null

  const allowedWidths: readonly number[] = GALLERY_CONFIG.IMAGE_STREAM.ALLOWED_WIDTHS
  return allowedWidths.includes(width) ? width : null
}

/**
 * 构造图片变体强缓存 ETag。
 */
export function buildImageEtag(id: string, width: number | null): string {
  const variant = width !== null ? `w${width}` : 'orig'
  return `"img-${id}-${variant}"`
}

function normalizeEntityTag(tag: string): string {
  const trimmed = tag.trim()
  return trimmed.startsWith('W/') ? trimmed.slice(2).trim() : trimmed
}

/**
 * 按 RFC 9110 进行 If-None-Match 条件请求匹配（支持单值、逗号列表、W/ 弱前缀与 *）。
 */
export function matchesIfNoneMatch(
  headerValue: string | null | undefined,
  etag: string
): boolean {
  if (typeof headerValue !== 'string' || headerValue.trim().length === 0) {
    return false
  }

  const expected = normalizeEntityTag(etag)
  const tokens = headerValue.split(',')

  for (const rawToken of tokens) {
    const token = rawToken.trim()
    if (!token) continue
    if (token === '*') return true
    if (normalizeEntityTag(token) === expected) return true
  }

  return false
}

/**
 * 线性解析 Base64 图片 Data URL（避免对 MB 级字符串执行回溯正则），
 * 仅放行安全图片 MIME 白名单（拒绝 image/svg+xml 等潜在 XSS 类型）。
 */
export function parseBase64ImageDataUrl(
  dataUrl: string
): { mimeType: string; base64Data: string } | null {
  if (typeof dataUrl !== 'string' || dataUrl.length <= 12) {
    return null
  }

  const trimmedStart = dataUrl.trimStart()
  if (trimmedStart.slice(0, 5).toLowerCase() !== 'data:') {
    return null
  }

  const commaIdx = trimmedStart.indexOf(',')
  if (commaIdx <= 5 || commaIdx > 128) {
    return null
  }

  const meta = trimmedStart.slice(5, commaIdx).trim()
  const parts = meta
    .split(';')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean)

  if (parts.length < 2 || !parts.slice(1).includes('base64')) {
    return null
  }

  const rawMime = parts[0]
  const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime
  const allowedMimes: readonly string[] = GALLERY_CONFIG.IMAGE_STREAM.ALLOWED_MIME_TYPES
  if (!allowedMimes.includes(normalizedMime)) {
    return null
  }

  const rawPayload = trimmedStart.slice(commaIdx + 1).trim()
  if (!rawPayload) {
    return null
  }

  const base64Data = /\s/.test(rawPayload) ? rawPayload.replace(/\s+/g, '') : rawPayload
  if (
    base64Data.length === 0 ||
    base64Data.length % 4 === 1 ||
    (base64Data.includes('=') && base64Data.length % 4 !== 0) ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Data)
  ) {
    return null
  }

  return {
    mimeType: normalizedMime,
    base64Data,
  }
}

/**
 * 校验非 Data URL 图片重定向目标：
 * 仅允许合法 https:// 外链或以单斜杠开头的安全站内路径，拒绝 http://、//、javascript: 等。
 */
export function classifyExternalImageRedirect(imageUrl: string): string | null {
  if (typeof imageUrl !== 'string') return null
  const trimmed = imageUrl.trim()
  if (!trimmed || /[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return null
  }

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) return null
    return trimmed
  }

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:') {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}

/**
 * 根据响应 Content-Type 匹配图片下载扩展名。
 */
export function getExtensionFromContentType(
  contentType: string | null | undefined
): string {
  const mime = (contentType || '').split(';')[0].trim().toLowerCase()
  switch (mime) {
    case 'image/png':
      return 'png'
    case 'image/webp':
      return 'webp'
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg'
    case 'image/gif':
      return 'gif'
    case 'image/avif':
      return 'avif'
    default:
      return 'png'
  }
}

/**
 * 从后端错误响应体中提取可读字符串，防止将 { code, message } 对象直接转为 "[object Object]"。
 */
export function extractApiErrorMessage(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null

  const record = data as Record<string, unknown>
  if (typeof record.error === 'string' && record.error.trim()) {
    return record.error.trim()
  }

  if (record.error && typeof record.error === 'object') {
    const errorObj = record.error as Record<string, unknown>
    if (typeof errorObj.message === 'string' && errorObj.message.trim()) {
      return errorObj.message.trim()
    }
  }

  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim()
  }

  return null
}

/**
 * 按 id 保序去重合并数组（用于图库「加载更多」追加）。
 */
export function mergeUniqueById<T extends { id: string }>(
  existing: readonly T[],
  incoming: readonly T[]
): T[] {
  const seen = new Set<string>()
  const merged: T[] = []

  for (const item of existing) {
    if (!seen.has(item.id)) {
      seen.add(item.id)
      merged.push(item)
    }
  }

  for (const item of incoming) {
    if (!seen.has(item.id)) {
      seen.add(item.id)
      merged.push(item)
    }
  }

  return merged
}

/**
 * 日志消息脱敏：剥离任何潜在 data: 载荷并截断超长文本，严防 Base64 内容写入日志。
 */
export function sanitizeLogMessage(input: unknown): string {
  const raw =
    input instanceof Error
      ? input.message
      : typeof input === 'string'
        ? input
        : String(input ?? 'Unknown error')

  const lower = raw.toLowerCase()
  const dataIdx = lower.indexOf('data:')
  if (dataIdx !== -1) {
    const safePrefix = raw.slice(0, Math.min(dataIdx, 200))
    return `${safePrefix}[REDACTED_DATA_URL]`
  }

  return raw.length > 300 ? `${raw.slice(0, 300)}...[truncated]` : raw
}
