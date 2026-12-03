import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth/next"
import { authOptions } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { AppError, ErrorCode, createErrorResponse, logError } from "@/lib/error-handler"
import {
  parseGalleryPagination,
  resolveGalleryImageUrls,
  sanitizeLogMessage,
} from "@/lib/utils"

type GalleryListRow = {
  id: string
  prompt: string
  externalImageUrl: string | null
  location: string
  locationLat: number | null
  locationLng: number | null
  createdAt: Date | string
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id
    if (!userId) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, "Unauthorized access", 401)
      const errorResponse = createErrorResponse(error, "zh")
      return NextResponse.json(errorResponse, { status: 401 })
    }

    const searchParams =
      request?.nextUrl?.searchParams ??
      (request?.url ? new URL(request.url, "http://localhost").searchParams : new URLSearchParams())

    const { page, limit, offset } = parseGalleryPagination(searchParams)

    const [rows, total] = await Promise.all([
      prisma.$queryRaw<GalleryListRow[]>`
        SELECT
          "id",
          "prompt",
          CASE
            WHEN LOWER(LEFT("imageUrl", 5)) = 'data:' THEN NULL
            ELSE "imageUrl"
          END AS "externalImageUrl",
          "location",
          "locationLat",
          "locationLng",
          "createdAt"
        FROM "GeneratedImage"
        WHERE "userId" = ${userId}
        ORDER BY "createdAt" DESC, "id" DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `,
      prisma.generatedImage.count({
        where: { userId },
      }),
    ])

    const images = rows.map((row) => {
      const { imageUrl, thumbnailUrl } = resolveGalleryImageUrls(row.id, row.externalImageUrl)
      return {
        id: row.id,
        prompt: row.prompt,
        imageUrl,
        thumbnailUrl,
        createdAt: row.createdAt,
        location: row.location,
        locationLat: row.locationLat,
        locationLng: row.locationLng,
      }
    })

    const totalCount = Number(total)
    const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / limit)
    const hasMore = page < totalPages

    return NextResponse.json(
      {
        images,
        total: totalCount,
        page,
        limit,
        totalPages,
        hasMore,
      },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      }
    )
  } catch (error: unknown) {
    const safeMessage = sanitizeLogMessage(error)
    console.error("Gallery API error:", safeMessage)
    logError(new Error(safeMessage), { endpoint: "/api/gallery" })

    const serverError = new AppError(ErrorCode.INTERNAL_SERVER_ERROR, "Server error", 500)
    const errorResponse = createErrorResponse(serverError, "zh")
    return NextResponse.json(errorResponse, { status: 500 })
  }
}
