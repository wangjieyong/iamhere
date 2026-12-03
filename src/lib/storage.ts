import { v4 as uuidv4 } from 'uuid'
import { promises as fs } from 'fs'
import path from 'path'
import { AppError, ErrorCode } from './error-handler'

// 存储配置接口
export interface StorageConfig {
  provider: 'local' | 'cloudinary' | 's3'
  cloudinary?: {
    cloudName: string
    apiKey: string
    apiSecret: string
  }
  s3?: {
    accessKeyId: string
    secretAccessKey: string
    region: string
    bucket: string
  }
}

// 获取存储配置
export function getStorageConfig(): StorageConfig {
  const provider = process.env.STORAGE_PROVIDER as 'local' | 'cloudinary' | 's3' || 'local'
  
  const config: StorageConfig = { provider }
  
  if (provider === 'cloudinary') {
    config.cloudinary = {
      cloudName: process.env.CLOUDINARY_CLOUD_NAME!,
      apiKey: process.env.CLOUDINARY_API_KEY!,
      apiSecret: process.env.CLOUDINARY_API_SECRET!
    }
  } else if (provider === 's3') {
    config.s3 = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
      region: process.env.AWS_REGION!,
      bucket: process.env.AWS_S3_BUCKET!
    }
  }
  
  return config
}

/**
 * 对象存储适配器契约，供 Cloudinary / S3 / R2 / Vercel Blob 等实现接入。
 * - upload：上传二进制并返回可持久化的图片 URL，命名与去重由实现负责。
 * - delete：仅删除该适配器自己管理的对象，不得误删其他适配器或本地文件。
 * 未实现外部适配器时必须显式 fail fast，禁止静默降级或写入本地只读磁盘。
 */
export interface StorageAdapter {
  upload(imageBuffer: Buffer, fileName: string, mimeType: string): Promise<string>
  delete(imageUrl: string): Promise<void>
}

// 云存储上传函数（占位符）：未接入真实适配器前必须显式失败。
async function uploadToCloudinary(
  _imageBuffer: Buffer,
  _fileName: string,
  _config: NonNullable<StorageConfig['cloudinary']>
): Promise<string> {
  throw new AppError(
    ErrorCode.STORAGE_ERROR,
    'Cloudinary storage adapter is not implemented',
    503
  )
}

async function uploadToS3(
  _imageBuffer: Buffer,
  _fileName: string,
  _mimeType: string,
  _config: NonNullable<StorageConfig['s3']>
): Promise<string> {
  throw new AppError(
    ErrorCode.STORAGE_ERROR,
    'S3 storage adapter is not implemented',
    503
  )
}

// 上传图片
export async function uploadImage(
  imageBuffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<string> {
  const config = getStorageConfig()
  const uniqueFileName = `${uuidv4()}-${fileName}`
  
  switch (config.provider) {
    case 'cloudinary':
      if (!config.cloudinary) {
        throw new AppError(ErrorCode.STORAGE_ERROR, 'Cloudinary configuration missing', 503)
      }
      return uploadToCloudinary(imageBuffer, uniqueFileName, config.cloudinary)
    
    case 's3':
      if (!config.s3) {
        throw new AppError(ErrorCode.STORAGE_ERROR, 'S3 configuration missing', 503)
      }
      return uploadToS3(imageBuffer, uniqueFileName, mimeType, config.s3)
    
    case 'local':
    default:
      return uploadToLocal(imageBuffer, uniqueFileName)
  }
}

// 本地存储
async function uploadToLocal(
  imageBuffer: Buffer,
  fileName: string
): Promise<string> {
  const uploadDir = path.join(process.cwd(), 'public', 'uploads')
  
  // 确保上传目录存在
  try {
    await fs.access(uploadDir)
  } catch {
    await fs.mkdir(uploadDir, { recursive: true })
  }
  
  const filePath = path.join(uploadDir, fileName)
  await fs.writeFile(filePath, imageBuffer)
  
  return `/uploads/${fileName}`
}

// 删除图片
export async function deleteImage(imageUrl: string): Promise<void> {
  await deleteFromLocal(imageUrl)
}

// 从本地删除
async function deleteFromLocal(imageUrl: string): Promise<void> {
  const fileName = imageUrl.split('/').pop()
  if (fileName) {
    const filePath = path.join(process.cwd(), 'public', 'uploads', fileName)
    try {
      await fs.unlink(filePath)
    } catch (error) {
      // 文件可能已经不存在，忽略错误
      console.warn('Failed to delete local file:', error)
    }
  }
}