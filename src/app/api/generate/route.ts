import type { NextRequest } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { AppError, ErrorCode, createErrorResponse, logError, validators } from "@/lib/error-handler"
import { generateImage, ImageGenerationRequest } from "@/lib/gemini"
import { imageError, imageJson, isSameOrigin } from "@/lib/gallery"
import { identifyImage, privateImageStore } from "@/lib/private-image-storage"
import { savePrivateImage } from "@/lib/save-private-image"
import { resolveGalleryImageUrls } from "@/lib/utils"
import { USER_LIMITS, type ImageAspectRatio } from "@/lib/constants"

interface User {
  id: string
  email: string | null
  name?: string | null
  image?: string | null
  language?: string | null
  dailyUsage: Array<{
    date: Date
    count: number
  }>
}

export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request)) return imageError(403, "FORBIDDEN")
    // 检查用户认证
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required', 401)
      const errorResponse = createErrorResponse(error, 'zh')
      return imageJson(errorResponse, 401)
    }

    // 获取用户信息 - 使用用户ID而不是email（支持Twitter用户）
    const user: User | null = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: { dailyUsage: true }
    })

    if (!user) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, 'User not found', 404)
      const errorResponse = createErrorResponse(error, 'zh')
      return imageJson(errorResponse, 404)
    }

    // 检查今日使用次数
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const todayUsage = user.dailyUsage.find(usage => {
      const usageDate = new Date(usage.date)
      usageDate.setHours(0, 0, 0, 0)
      return usageDate.getTime() === today.getTime()
    })

    const currentUsageCount = todayUsage?.count || 0

    if (currentUsageCount >= USER_LIMITS.DAILY_GENERATION_LIMIT) {
      const error = new AppError(ErrorCode.DAILY_LIMIT_EXCEEDED, 'Daily limit exceeded', 429)
      const errorResponse = createErrorResponse(error, 'zh')
      return imageJson(errorResponse, 429)
    }

    // 解析请求数据
    const formData = await request.formData().catch(() => null)
    if (!formData) return imageError(400, "INVALID_IMAGE_FORMAT")
    const imageFile = formData.get("image")
    const locationData = formData.get("location")
    const aspectRatioData = formData.get("aspectRatio")

    if (!(imageFile instanceof File) || imageFile.size === 0) {
      const error = new AppError(ErrorCode.INVALID_IMAGE_FORMAT, 'Image file is required', 400)
      const errorResponse = createErrorResponse(error, 'zh')
      return imageJson(errorResponse, 400)
    }

    // 在解析大文件、调用模型或写入数据库前，先拒绝非法 MIME / 超限文件 / 非法画幅。
    let aspectRatio: ImageAspectRatio | undefined
    try {
      validators.validateImageFile(imageFile)
      aspectRatio = validators.validateAspectRatio(aspectRatioData)
    } catch (validationError) {
      if (validationError instanceof AppError) {
        const errorResponse = createErrorResponse(validationError, 'zh')
        return imageJson(errorResponse, validationError.statusCode)
      }
      throw validationError
    }

    if (typeof locationData !== "string" || !locationData.trim()) {
      const error = new AppError(ErrorCode.LOCATION_REQUIRED, 'Location data is required', 400)
      const errorResponse = createErrorResponse(error, 'zh')
      return imageJson(errorResponse, 400)
    }

    let location
    try {
      location = JSON.parse(locationData)
      // 使用验证器验证位置数据（支持 lat=0 / lng=0）
      validators.validateLocation(location)
    } catch (error) {
      if (error instanceof AppError) {
        const errorResponse = createErrorResponse(error, 'zh')
        return imageJson(errorResponse, error.statusCode)
      }

      const locationError = new AppError(ErrorCode.LOCATION_REQUIRED, 'Invalid location data format', 400)
      const errorResponse = createErrorResponse(locationError, 'zh')
      return imageJson(errorResponse, 400)
    }

    let store
    try {
      store = privateImageStore()
    } catch {
      return imageError(503, "SAVE_FAILED")
    }

    // 将文件转换为base64
    const bytes = await imageFile.arrayBuffer()
    const buffer = Buffer.from(bytes)
    const base64Image = buffer.toString('base64')

    // 构建基础提示词：只描述任务目标，逼真度的摄影细节由 gemini.ts 模板补充。
    // 不再使用「保持原有构图但增强视觉效果」这类相互矛盾的指令。
    const basePrompt = `生成一张逼真的旅行照片：把上传照片中的人物自然地放到 ${location.address} 的真实场景中。`

    // 准备图像生成请求
    const imageRequest: ImageGenerationRequest = {
      inputImage: base64Image,
      inputImageMimeType: imageFile.type || undefined,
      prompt: basePrompt,
      location: location.address,
      ...(aspectRatio ? { aspectRatio } : {}),
    }

    // 全链路唯一一次模型调用；失败关闭，不回退假图、不入库、不扣额。
    const result = await generateImage(imageRequest)

    if (!result.success || !result.imageData) {
      logError(new Error(result.error || 'Image generation failed'), {
        endpoint: '/api/generate',
        userId: user.id,
        operation: 'image_generation',
        errorKind: result.errorKind,
        errorReason: result.errorReason,
      })

      const status = result.errorKind === 'configuration' ? 503 : 502
      const error = new AppError(
        ErrorCode.AI_SERVICE_ERROR,
        result.error || 'AI image generation failed',
        status
      )
      const errorResponse = createErrorResponse(error, 'zh') as {
        error: Record<string, unknown>
      }
      // 附带安全的原因码（不含原始错误细节），前端据此给出可操作的提示。
      if (result.errorReason) {
        errorResponse.error.reason = result.errorReason
      }
      return imageJson(errorResponse, status)
    }

    let image
    try {
      image = await identifyImage(Buffer.from(result.imageData, 'base64'), result.mimeType)
    } catch {
      return imageError(503, "SAVE_FAILED")
    }

    const saved = await savePrivateImage(store, image, {
      userId: user.id,
      prompt: basePrompt,
      location: location.address,
      locationLat: location.lat,
      locationLng: location.lng,
    }, today)
    if ("error" in saved) {
      return imageError(saved.error === 'DAILY_LIMIT_EXCEEDED' ? 429 : 503, saved.error)
    }

    const { generatedImage, count } = saved
    return imageJson({
      success: true,
      id: generatedImage.id,
      imageUrl: resolveGalleryImageUrls(generatedImage.id).imageUrl,
      prompt: basePrompt,
      remainingUsage: Math.max(0, USER_LIMITS.DAILY_GENERATION_LIMIT - count),
      generatedImage,
    })
  } catch {
    return imageError(500, "INTERNAL_SERVER_ERROR")
  }
}
