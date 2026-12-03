/**
 * @jest-environment node
 */
import { promises as fs } from 'fs'
import { AppError, ErrorCode } from '@/lib/error-handler'
import { uploadImage } from '@/lib/storage'
import type { StorageAdapter } from '@/lib/storage'

jest.mock('uuid', () => ({ v4: jest.fn(() => 'fixed-uuid') }))

jest.mock('fs', () => {
  const actual = jest.requireActual('fs')
  return {
    ...actual,
    promises: {
      ...actual.promises,
      access: jest.fn().mockResolvedValue(undefined),
      mkdir: jest.fn().mockResolvedValue(undefined),
      writeFile: jest.fn().mockResolvedValue(undefined),
      unlink: jest.fn().mockResolvedValue(undefined),
    },
  }
})

const mockWriteFile = fs.writeFile as unknown as jest.Mock

// Type-level check that the adapter contract is publicly exported.
type AdapterContract = Pick<StorageAdapter, 'upload' | 'delete'>
const adapterContract: AdapterContract | null = null

describe('uploadImage storage provider behavior', () => {
  const originalProvider = process.env.STORAGE_PROVIDER

  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    if (originalProvider === undefined) {
      delete process.env.STORAGE_PROVIDER
    } else {
      process.env.STORAGE_PROVIDER = originalProvider
    }
  })

  it.each([
    ['cloudinary', 'Cloudinary storage adapter is not implemented'],
    ['s3', 'S3 storage adapter is not implemented'],
  ])('fails fast for %s without writing to the local disk', async (provider, message) => {
    process.env.STORAGE_PROVIDER = provider

    await expect(
      uploadImage(Buffer.from('image-bytes'), 'photo.jpg', 'image/jpeg')
    ).rejects.toMatchObject({
      code: ErrorCode.STORAGE_ERROR,
      statusCode: 503,
      message,
    })

    expect(mockWriteFile).not.toHaveBeenCalled()
  })

  it('exposes recognizable AppError failures', async () => {
    process.env.STORAGE_PROVIDER = 'cloudinary'

    await expect(
      uploadImage(Buffer.from('image-bytes'), 'photo.jpg', 'image/jpeg')
    ).rejects.toBeInstanceOf(AppError)
  })

  it('keeps local storage writes working', async () => {
    process.env.STORAGE_PROVIDER = 'local'

    const url = await uploadImage(Buffer.from('image-bytes'), 'photo.jpg', 'image/jpeg')

    expect(url).toMatch(/^\/uploads\//)
    expect(mockWriteFile).toHaveBeenCalledTimes(1)
  })

  it('exports the StorageAdapter contract with upload and delete methods', () => {
    expect(adapterContract).toBeNull()
  })
})
