/**
 * 登录回跳地址白名单校验
 *
 * 只允许「以单个 / 开头的站内相对路径」，阻断开放重定向：
 * 绝对地址（https://evil.com）、协议相对地址（//evil.com）、反斜杠变体（/\evil.com）、
 * javascript: 等伪协议，以及上述形式的 URL 编码绕过。
 *
 * 纯函数：不依赖浏览器对象，缺失或非法时统一回退到 /create。
 */

export const DEFAULT_AUTH_CALLBACK_URL = '/create'

/** 解码层数上限，超过仍未稳定的输入视为可疑并回退 */
const MAX_DECODE_PASSES = 5

function hasControlChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) {
      return true
    }
  }
  return false
}

function isUnsafeSitePath(value: string): boolean {
  if (value.length === 0) return true
  if (!value.startsWith('/')) return true
  if (value.startsWith('//')) return true
  if (value.includes('\\')) return true
  if (hasControlChars(value)) return true
  // 路径段中的双斜杠或 . / .. 段可能在规范化后逃逸到协议相对地址
  const path = value.split(/[?#]/)[0]
  if (path.includes('//')) return true
  if (path.split('/').some((segment) => segment === '.' || segment === '..')) return true
  return false
}

export function resolveSafeCallbackUrl(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return DEFAULT_AUTH_CALLBACK_URL
  const trimmed = raw.trim()
  if (!trimmed) return DEFAULT_AUTH_CALLBACK_URL

  // 校验副本：逐层解码后再检查，识别 %2F%2F、%5C 等编码绕过
  let probe = trimmed
  for (let pass = 0; pass <= MAX_DECODE_PASSES; pass += 1) {
    if (isUnsafeSitePath(probe)) return DEFAULT_AUTH_CALLBACK_URL

    let decoded: string
    try {
      decoded = decodeURIComponent(probe)
    } catch {
      return DEFAULT_AUTH_CALLBACK_URL
    }
    if (decoded === probe) break
    probe = decoded
  }
  if (isUnsafeSitePath(probe)) return DEFAULT_AUTH_CALLBACK_URL

  // 返回原始（仅 trim）字符串，不解码不重组，原样保留 query 与 hash
  return trimmed
}
