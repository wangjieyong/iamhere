import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { AppError, ErrorCode, createErrorResponse, logError, validators } from "@/lib/error-handler"
import { generateImage, ImageGenerationRequest } from "@/lib/gemini"
import { Prisma } from "@prisma/client"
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
    // 检查用户认证
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, 'Authentication required', 401)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 401 })
    }

    // 获取用户信息 - 使用用户ID而不是email（支持Twitter用户）
    const user: User | null = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: { dailyUsage: true }
    })

    if (!user) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, 'User not found', 404)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 404 })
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
      return NextResponse.json(errorResponse, { status: 429 })
    }

    // 解析请求数据
    const formData = await request.formData()
    const imageFile = formData.get("image")
    const locationData = formData.get("location")
    const aspectRatioData = formData.get("aspectRatio")

    if (!(imageFile instanceof File) || imageFile.size === 0) {
      const error = new AppError(ErrorCode.INVALID_IMAGE_FORMAT, 'Image file is required', 400)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 400 })
    }

    // 在解析大文件、调用模型或写入数据库前，先拒绝非法 MIME / 超限文件 / 非法画幅。
    let aspectRatio: ImageAspectRatio | undefined
    try {
      validators.validateImageFile(imageFile)
      aspectRatio = validators.validateAspectRatio(aspectRatioData)
    } catch (validationError) {
      if (validationError instanceof AppError) {
        const errorResponse = createErrorResponse(validationError, 'zh')
        return NextResponse.json(errorResponse, { status: validationError.statusCode })
      }
      throw validationError
    }

    if (typeof locationData !== "string" || !locationData.trim()) {
      const error = new AppError(ErrorCode.LOCATION_REQUIRED, 'Location data is required', 400)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 400 })
    }

    let location
    try {
      location = JSON.parse(locationData)
      // 使用验证器验证位置数据（支持 lat=0 / lng=0）
      validators.validateLocation(location)
    } catch (error) {
      if (error instanceof AppError) {
        const errorResponse = createErrorResponse(error, 'zh')
        return NextResponse.json(errorResponse, { status: error.statusCode })
      }

      const locationError = new AppError(ErrorCode.LOCATION_REQUIRED, 'Invalid location data format', 400)
      const errorResponse = createErrorResponse(locationError, 'zh')
      return NextResponse.json(errorResponse, { status: 400 })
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
      return NextResponse.json(errorResponse, { status })
    }

    const mimeType = result.mimeType || 'image/png'
    const imageUrl = `data:${mimeType};base64,${result.imageData}`

    // 保存生成记录到数据库（与每日额度更新同一事务）
    let generatedImage
    try {
      generatedImage = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
        const newImage = await tx.generatedImage.create({
          data: {
            userId: user.id,
            imageUrl,
            prompt: basePrompt,
            location: location.address,
            locationLat: location.lat,
            locationLng: location.lng,
          }
        })

        await tx.dailyUsage.upsert({
          where: {
            userId_date: {
              userId: user.id,
              date: today
            }
          },
          update: {
            count: {
              increment: 1
            }
          },
          create: {
            userId: user.id,
            date: today,
            count: 1
          }
        })

        return newImage
      })
    } catch (dbError) {
      logError(dbError as Error, {
        endpoint: '/api/generate',
        userId: user.id,
        operation: 'database_save'
      })

      const error = new AppError(ErrorCode.DATABASE_ERROR, 'Failed to save generated image', 503)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 503 })
    }

    // 返回成功响应：顶层 id 与 generatedImage.id 一致，兼容旧调用方；
    // 仅在顶层保留唯一一份 imageUrl Base64，避免嵌套 generatedImage 重复传输图片载荷。
    return NextResponse.json({
      success: true,
      id: generatedImage?.id ?? null,
      imageUrl,
      prompt: basePrompt,
      remainingUsage: Math.max(
        0,
        USER_LIMITS.DAILY_GENERATION_LIMIT - (currentUsageCount + 1)
      ),
      generatedImage: generatedImage && {
        id: generatedImage.id,
        userId: generatedImage.userId,
        prompt: generatedImage.prompt,
        location: generatedImage.location,
        locationLat: generatedImage.locationLat,
        locationLng: generatedImage.locationLng,
        createdAt: generatedImage.createdAt,
      },
    })

  } catch (error) {
    console.error("Generation API error:", error)

    // 使用统一错误处理机制
    logError(error as Error, {
      endpoint: '/api/generate'
    })

    if (error instanceof AppError) {
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: error.statusCode })
    }

    // 处理特定类型的错误
    if (error instanceof Error) {
      if (error.message.includes('database') || error.message.includes('Prisma')) {
        const dbError = new AppError(ErrorCode.DATABASE_ERROR, error.message, 503)
        const errorResponse = createErrorResponse(dbError, 'zh')
        return NextResponse.json(errorResponse, { status: 503 })
      }

      if (error.message.includes('FormData') || error.message.includes('File')) {
        const fileError = new AppError(ErrorCode.INVALID_IMAGE_FORMAT, error.message, 400)
        const errorResponse = createErrorResponse(fileError, 'zh')
        return NextResponse.json(errorResponse, { status: 400 })
      }
    }

    // 默认服务器错误
    const defaultError = new AppError(ErrorCode.INTERNAL_SERVER_ERROR, 'Unexpected error', 500)
    const errorResponse = createErrorResponse(defaultError, 'zh')
    return NextResponse.json(errorResponse, { status: 500 })
  }
}
