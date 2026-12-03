import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { GALLERY_CONFIG } from "@/lib/constants"
import { AppError, ErrorCode, createErrorResponse, logError } from "@/lib/error-handler"
import {
  buildImageEtag,
  classifyExternalImageRedirect,
  matchesIfNoneMatch,
  parseBase64ImageDataUrl,
  parseThumbnailWidth,
  sanitizeLogMessage,
} from "@/lib/utils"

export const runtime = "nodejs"

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  let rawImageId = ""

  try {
    // 1. 登录态校验
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, "Unauthorized access", 401)
      return NextResponse.json(createErrorResponse(error, "zh"), { status: 401 })
    }

    // 2. 解析路由参数与受控缩略图宽度白名单
    const resolvedParams = await context.params
    const id = typeof resolvedParams?.id === "string" ? resolvedParams.id.trim() : ""
    rawImageId = id

    if (!id) {
      const error = new AppError(ErrorCode.FORBIDDEN, "Image not found", 404)
      return NextResponse.json(createErrorResponse(error, "zh"), { status: 404 })
    }

    const searchParams =
      request.nextUrl?.searchParams ??
      new URL(request.url, "http://localhost").searchParams
    const width = parseThumbnailWidth(searchParams.get("w"))
    const variant = width !== null ? `w${width}` : "orig"
    const etag = buildImageEtag(id, width)

    // 3. 轻量存在性与归属校验（不读取 imageUrl 大字段）
    const owned = await prisma.generatedImage.findFirst({
      where: { id, userId },
      select: { id: true },
    })

    if (!owned) {
      const error = new AppError(
        ErrorCode.FORBIDDEN,
        "Image not found or permission denied",
        404
      )
      return NextResponse.json(createErrorResponse(error, "zh"), { status: 404 })
    }

    // 4. 条件请求 If-None-Match 短路（304 免查 Base64 大字段与免转码）
    const immutableCacheControl = `private, max-age=${GALLERY_CONFIG.IMAGE_STREAM.CACHE_MAX_AGE_SECONDS}, immutable`

    if (matchesIfNoneMatch(request.headers.get("if-none-match"), etag)) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          "Cache-Control": immutableCacheControl,
          ETag: etag,
          "X-Content-Type-Options": "nosniff",
        },
      })
    }

    // 5. 读取图片源字段
    const record = await prisma.generatedImage.findFirst({
      where: { id, userId },
      select: { imageUrl: true },
    })

    if (!record?.imageUrl) {
      const error = new AppError(ErrorCode.FORBIDDEN, "Image not found", 404)
      return NextResponse.json(createErrorResponse(error, "zh"), { status: 404 })
    }

    const isDataUrl = record.imageUrl
      .slice(0, 16)
      .trimStart()
      .toLowerCase()
      .startsWith("data:")

    if (isDataUrl) {
      const parsed = parseBase64ImageDataUrl(record.imageUrl)
      if (!parsed) {
        const error = new AppError(
          ErrorCode.INVALID_IMAGE_FORMAT,
          "Invalid stored image data",
          422
        )
        return NextResponse.json(createErrorResponse(error, "zh"), { status: 422 })
      }

      const rawBuffer = Buffer.from(parsed.base64Data, "base64")
      if (rawBuffer.byteLength === 0) {
        const error = new AppError(
          ErrorCode.INVALID_IMAGE_FORMAT,
          "Empty stored image data",
          422
        )
        return NextResponse.json(createErrorResponse(error, "zh"), { status: 422 })
      }

      if (width !== null) {
        try {
          const sharpModule = await import("sharp")
          const sharpFn = (sharpModule.default ??
            sharpModule) as unknown as typeof import("sharp")["default"]

          const webpBuffer = await sharpFn(rawBuffer)
            .resize({ width, withoutEnlargement: true })
            .webp({ quality: GALLERY_CONFIG.IMAGE_STREAM.WEBP_QUALITY })
            .toBuffer()

          return new NextResponse(new Uint8Array(webpBuffer), {
            status: 200,
            headers: {
              "Content-Type": "image/webp",
              "Content-Length": String(webpBuffer.byteLength),
              "Cache-Control": immutableCacheControl,
              ETag: etag,
              "X-Content-Type-Options": "nosniff",
            },
          })
        } catch (sharpError: unknown) {
          const safeReason = sanitizeLogMessage(sharpError)
          console.warn("[GalleryImage] Thumbnail generation degraded to original:", {
            imageId: id,
            userId,
            variant,
            reason: safeReason,
          })

          return new NextResponse(new Uint8Array(rawBuffer), {
            status: 200,
            headers: {
              "Content-Type": parsed.mimeType,
              "Content-Length": String(rawBuffer.byteLength),
              "Cache-Control": `private, max-age=${GALLERY_CONFIG.IMAGE_STREAM.FALLBACK_CACHE_MAX_AGE_SECONDS}`,
              "X-Content-Type-Options": "nosniff",
            },
          })
        }
      }

      return new NextResponse(new Uint8Array(rawBuffer), {
        status: 200,
        headers: {
          "Content-Type": parsed.mimeType,
          "Content-Length": String(rawBuffer.byteLength),
          "Cache-Control": immutableCacheControl,
          ETag: etag,
          "X-Content-Type-Options": "nosniff",
        },
      })
    }

    // 6. 外链 https:// 或站内路径 302 重定向（向前兼容对象存储）
    const redirectTarget = classifyExternalImageRedirect(record.imageUrl)
    if (!redirectTarget) {
      const error = new AppError(
        ErrorCode.INVALID_IMAGE_FORMAT,
        "Unsupported image URL protocol",
        400
      )
      return NextResponse.json(createErrorResponse(error, "zh"), { status: 400 })
    }

    const redirectUrl = new URL(redirectTarget, request.url)
    return NextResponse.redirect(redirectUrl, {
      status: 302,
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    })
  } catch (error: unknown) {
    const safeMessage = sanitizeLogMessage(error)
    console.error("[GalleryImage] Unexpected error:", {
      imageId: rawImageId,
      message: safeMessage,
    })
    logError(new Error(safeMessage), {
      endpoint: "/api/gallery/[id]/image",
      imageId: rawImageId,
    })

    const serverError = new AppError(
      ErrorCode.INTERNAL_SERVER_ERROR,
      "Failed to load image",
      500
    )
    return NextResponse.json(createErrorResponse(serverError, "zh"), { status: 500 })
  }
}
