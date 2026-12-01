import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { FILE_LIMITS } from "./constants"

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
  if (!FILE_LIMITS.ALLOWED_IMAGE_FORMATS.includes(file.type as any)) {
    return {
      isValid: false,
      error: 'Only JPG, PNG, WebP, and HEIC files are supported'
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
 */
export function buildDownloadFilename(
  location?: { name?: string | null; address?: string | null } | null,
  timestamp: number = Date.now()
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

  return `snaphere-${safeBase || 'travel'}-${timestamp}.jpg`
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
