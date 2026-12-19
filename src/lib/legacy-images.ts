import { constants } from 'node:fs'
import { lstat, open, realpath, unlink } from 'node:fs/promises'
import path from 'node:path'
import { parseBase64ImageDataUrl } from './utils'
import { identifyImage } from './private-image-storage'

export function isLegacyUpload(locator: string) {
  return /^\/uploads\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,239}$/.test(locator)
}

function fileMissing(error: unknown) {
  return (error as NodeJS.ErrnoException)?.code === 'ENOENT'
}

async function legacyPath(locator: string) {
  if (!isLegacyUpload(locator)) throw new Error('Unsupported legacy file')
  const root = path.join(await realpath(process.cwd()), 'public', 'uploads')
  if (await realpath(root) !== root) throw new Error('Invalid legacy directory')
  return path.join(root, path.basename(locator))
}

export async function readLegacyImage(locator: string) {
  const parsed = parseBase64ImageDataUrl(locator)
  if (parsed) return { bytes: Buffer.from(parsed.base64Data, 'base64'), mime: parsed.mimeType }
  const file = await open(await legacyPath(locator), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw new Error('Invalid legacy file')
    return await identifyImage(await file.readFile())
  } finally {
    await file.close()
  }
}

export async function removeLegacyUpload(locator: string) {
  try {
    const filename = await legacyPath(locator)
    if (!(await lstat(filename)).isFile()) throw new Error('Invalid legacy file')
    await unlink(filename)
    await lstat(filename)
    return false
  } catch (error) {
    if (fileMissing(error)) return true
    throw error
  }
}
