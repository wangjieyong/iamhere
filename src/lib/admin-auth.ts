import { getServerSession } from 'next-auth/next'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export type AdminAuthResult =
  | { status: 'authorized' }
  | { status: 'unauthenticated' }
  | { status: 'forbidden' }
  | { status: 'unavailable' }

export interface ParsedAdminEmails {
  valid: boolean
  emails: Set<string>
}

export const ADMIN_PRIVATE_CACHE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, must-revalidate',
  Pragma: 'no-cache',
  Vary: 'Cookie',
} as const

// Strict allowlist validation for single email addresses:
// - Local part: 1-64 ASCII chars from [A-Za-z0-9._%+-], no leading/trailing/consecutive dots.
// - Domain part: 1-253 chars, at least 2 dot-separated RFC 1123 hostname labels (1-63 chars,
//   ASCII alphanumerics and internal hyphens only), with an alphabetic or punycode TLD.
// Rejects wildcards, ports, paths, underscores in domains, display names, quotes, whitespace,
// control characters, numeric-only TLDs, booleans, and bare words.
const LOCAL_PART_RE = /^[A-Za-z0-9._%+-]+$/
const DOMAIN_LABEL_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/
const TLD_LABEL_RE = /^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9](?:[A-Za-z0-9-]{0,57}[A-Za-z0-9])?)$/i

export function isValidAdminEmail(value: string): boolean {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 254) return false

  const atIndex = trimmed.indexOf('@')
  if (atIndex <= 0 || atIndex !== trimmed.lastIndexOf('@')) return false

  const localPart = trimmed.slice(0, atIndex)
  const domainPart = trimmed.slice(atIndex + 1)

  if (localPart.length > 64 || domainPart.length > 253) return false
  if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    return false
  }
  if (!LOCAL_PART_RE.test(localPart)) {
    return false
  }

  const labels = domainPart.split('.')
  if (labels.length < 2) return false
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) {
      return false
    }
  }

  const tld = labels[labels.length - 1]
  if (!TLD_LABEL_RE.test(tld)) {
    return false
  }

  return true
}

export function parseAdminEmails(raw: string | undefined): ParsedAdminEmails {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { valid: false, emails: new Set<string>() }
  }

  const emails = new Set<string>()
  const segments = raw.split(',')

  for (const segment of segments) {
    const trimmed = segment.trim()
    if (!trimmed) {
      continue
    }
    if (!isValidAdminEmail(trimmed)) {
      return { valid: false, emails: new Set<string>() }
    }
    emails.add(trimmed.toLowerCase())
  }

  if (emails.size === 0) {
    return { valid: false, emails: new Set<string>() }
  }

  return { valid: true, emails }
}

export async function verifyAdminAccess(
  env: Record<string, string | undefined> = process.env
): Promise<AdminAuthResult> {
  let session: { user?: { id?: unknown } } | null
  try {
    session = (await getServerSession(authOptions)) as { user?: { id?: unknown } } | null
  } catch {
    return { status: 'unavailable' }
  }

  const userId = typeof session?.user?.id === 'string' ? session.user.id.trim() : ''
  if (!userId) {
    return { status: 'unauthenticated' }
  }

  const parsedConfig = parseAdminEmails(env.ADMIN_EMAILS)
  if (!parsedConfig.valid) {
    return { status: 'forbidden' }
  }

  let user: { id: string; email: string | null } | null
  try {
    user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    })
  } catch {
    return { status: 'unavailable' }
  }

  if (!user || typeof user.email !== 'string') {
    return { status: 'forbidden' }
  }

  const normalizedEmail = user.email.trim().toLowerCase()
  if (!normalizedEmail || !parsedConfig.emails.has(normalizedEmail)) {
    return { status: 'forbidden' }
  }

  return { status: 'authorized' }
}
