import { cache } from 'react';
import { prisma } from './prisma';

/**
 * 公开分享页允许读取的最小字段白名单。
 * 不包含 userId / prompt / locationLat / locationLng 等私有字段。
 */
export const PUBLIC_IMAGE_SELECT = {
  id: true,
  imageUrl: true,
  location: true,
  createdAt: true,
} as const;

export type PublicImage = {
  id: string;
  imageUrl: string;
  location: string;
  createdAt: Date;
};

/**
 * 按主键读取一张可供公开分享的图片（使用 React cache() 实现单次请求级去重）。
 * 未找到返回 null（页面据此渲染 404），数据库异常向上抛出，不伪装成 404。
 */
export const getPublicImage = cache(async (id: string): Promise<PublicImage | null> => {
  if (!id) return null;

  return prisma.generatedImage.findUnique({
    where: { id },
    select: PUBLIC_IMAGE_SELECT,
  });
});
