import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { USER_LIMITS } from '@/lib/constants';
import { AppError, ErrorCode, createErrorResponse, logError } from '@/lib/error-handler';

export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    
    if (!session?.user?.id) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, 'Unauthorized access', 401)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 401 })
    }

    // 校验用户存在：只取最小投影，避免把历史图片与用量载入内存。
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { id: true },
    });

    if (!user) {
      const error = new AppError(ErrorCode.UNAUTHORIZED, 'User not found', 404)
      const errorResponse = createErrorResponse(error, 'zh')
      return NextResponse.json(errorResponse, { status: 404 })
    }

    // 当日区间采用与 /api/generate 写入时一致的本地零点，并使用半开区间。
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart);
    tomorrowStart.setDate(tomorrowStart.getDate() + 1);

    const [totalImages, todayUsage] = await Promise.all([
      prisma.generatedImage.count({
        where: { userId: session.user.id },
      }),
      prisma.dailyUsage.findFirst({
        where: {
          userId: session.user.id,
          date: { gte: todayStart, lt: tomorrowStart },
        },
        select: { count: true },
      }),
    ]);

    const dailyUsage = todayUsage?.count ?? 0;

    return NextResponse.json({
      totalImages,
      dailyUsage,
      dailyLimit: USER_LIMITS.DAILY_GENERATION_LIMIT,
    });

  } catch (error: unknown) {
    console.error('获取用户统计失败:', error);
    logError(error as Error, { endpoint: '/api/user/stats' })
    
    const serverError = new AppError(ErrorCode.INTERNAL_SERVER_ERROR, 'Server error', 500)
    const errorResponse = createErrorResponse(serverError, 'zh')
    return NextResponse.json(errorResponse, { status: 500 })
  }
}