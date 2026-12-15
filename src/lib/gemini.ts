import {
  GoogleGenAI,
  Modality,
  type GenerateContentConfig,
  type Part,
  type ThinkingLevel,
} from '@google/genai';
import {
  ALLOWED_ASPECT_RATIOS,
  GALLERY_CONFIG,
  isImageAspectRatio,
  type ImageAspectRatio,
} from '@/lib/constants';
import { sanitizeLogMessage } from '@/lib/utils';

export { ALLOWED_ASPECT_RATIOS, type ImageAspectRatio };

// 默认生图模型（GA，Nano Banana 3，2026-12-08 发布）。相比 Nano Banana 2.1，
// 人物一致性显著提升，是本产品「自拍 → 实景旅拍」的核心指标；1K 输出单价持平。
// 模型退役或账号不可用时，通过 GEMINI_IMAGE_MODEL 切换，不要改代码、
// 不要回退到已退役的 *-preview 模型（推荐回滚备选：gemini-nano-banana-2.1）。
const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-3';
const MODEL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const DEFAULT_IMAGE_MIME_TYPE = 'image/png';
// 成图必须能被 /api/gallery/[id]/image 读取并转码：复用图库流接口的光栅图白名单，
// 显式拒绝 image/svg+xml 等可携带脚本的非光栅类型。
const ALLOWED_OUTPUT_MIME_TYPES: readonly string[] =
  GALLERY_CONFIG.IMAGE_STREAM.ALLOWED_MIME_TYPES;
// Nano Banana 3 的可控思考等级。LOW 不是该模型的合法取值。
const ALLOWED_THINKING_LEVELS = ['MINIMAL', 'MEDIUM', 'HIGH'] as const;
type AllowedThinkingLevel = (typeof ALLOWED_THINKING_LEVELS)[number];
const DEFAULT_NANO_BANANA_3_THINKING_LEVEL: AllowedThinkingLevel = 'MEDIUM';
// 当前成图以 Base64 直存数据库并经 JSON 同步返回，超过 1K 会击穿
// Vercel Serverless 4.5 MB 响应体上限；高清档位需先接入对象存储。
const ALLOWED_IMAGE_SIZE = '1K';
// 单次生成必须小于 vercel.json 的 maxDuration（30s），为路由后续入库留出余量。
const GENERATION_TIMEOUT_MS = 25_000;

// 在开发环境中设置代理（仅当显式配置了 DEV_PROXY_URL 或标准代理环境变量时）。
// 没有配置任何代理时直连，避免硬编码回退到不存在的本地代理端口导致
// Gemini 调用必然失败（表现为「AI 服务暂时不可用」）。
if (process.env.NODE_ENV === 'development' && typeof window === 'undefined') {
  // 只在服务器端（Node.js）环境中设置代理
  const proxyUrl =
    process.env.DEV_PROXY_URL?.trim() ||
    process.env.HTTPS_PROXY ||
    process.env.https_proxy ||
    process.env.HTTP_PROXY ||
    process.env.http_proxy ||
    '';

  if (proxyUrl) {
    try {
      const { HttpsProxyAgent } = require('https-proxy-agent');
      const originalFetch = global.fetch;

      // 重写全局 fetch 以使用代理
      global.fetch = async (url: string | URL | Request, options: any = {}) => {
        if (typeof url === 'string' && url.includes('generativelanguage.googleapis.com')) {
          const { default: fetch } = await import('node-fetch');
          const agent = new HttpsProxyAgent(proxyUrl);
          return fetch(url, { ...options, agent }) as any;
        }
        return originalFetch(url, options);
      };

      console.log(`[Gemini] Development proxy configured: ${proxyUrl}`);
    } catch (error) {
      console.warn('[Gemini] Failed to configure proxy:', error);
    }
  } else {
    console.log('[Gemini] No development proxy configured; using direct connection');
  }
}

export type ImageGenerationErrorKind = 'configuration' | 'upstream';

// 上游失败的安全原因码（不含任何敏感信息），用于前端展示可操作的提示，
// 并写入结构化日志便于排查「AI 服务暂时不可用」的真实根因。
export type ImageGenerationErrorReason =
  | 'quota_exceeded'
  | 'timeout'
  | 'network'
  | 'permission_denied'
  | 'model_not_found'
  | 'safety_blocked'
  | 'no_image'
  | 'overloaded'
  | 'unknown';

// 根据上游错误消息分类。匹配顺序有优先级：配额/超时优先于过载，过载优先于通用的网络/未知错误。
export function classifyGenerationError(message: string): ImageGenerationErrorReason {
  const normalized = message.toLowerCase();

  if (/resource_exhausted|quota|rate limit|429/.test(normalized)) {
    return 'quota_exceeded';
  }
  if (/deadline|timed? ?out|etimedout|aborted/.test(normalized)) {
    return 'timeout';
  }
  if (/\b529\b|\b503\b|overloaded|service unavailable|temporarily unavailable/.test(normalized)) {
    return 'overloaded';
  }
  if (/econnrefused|enotfound|econnreset|fetch failed|network|socket hang up|dns/.test(normalized)) {
    return 'network';
  }
  if (/permission|403|forbidden/.test(normalized)) {
    return 'permission_denied';
  }
  if (/not found|404|unsupported|invalid model|does not exist|is not available/.test(normalized)) {
    return 'model_not_found';
  }
  if (/safety|blocked|prohibited content/.test(normalized)) {
    return 'safety_blocked';
  }
  return 'unknown';
}

// 图像生成接口
export interface ImageGenerationRequest {
  prompt: string;
  location?: string;
  style?: string;
  inputImage?: string; // base64 encoded input image
  inputImageMimeType?: string; // MIME type of input image
  aspectRatio?: ImageAspectRatio;
}

export interface ImageGenerationResponse {
  success: boolean;
  imageData?: string; // base64 encoded image data
  mimeType?: string; // MIME type reported by the model
  error?: string;
  errorKind?: ImageGenerationErrorKind;
  errorReason?: ImageGenerationErrorReason;
  metadata?: {
    prompt: string;
    model: string;
    generatedAt: string;
  };
}

// 每次调用时读取，避免模块加载时快照导致环境变量修改不生效。
export function getImageModelName(): string {
  return process.env.GEMINI_IMAGE_MODEL?.trim() || DEFAULT_IMAGE_MODEL;
}

// 规范化模型返回的成图 MIME：缺失/空值回退 PNG，image/jpg 归一化为 image/jpeg，
// 其余非白名单类型返回 null（调用方必须跳过该 part，不得改成 PNG 入库）。
function normalizeOutputMimeType(value?: string | null): string | null {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return DEFAULT_IMAGE_MIME_TYPE;
  }

  const canonical = normalized === 'image/jpg' ? 'image/jpeg' : normalized;
  return ALLOWED_OUTPUT_MIME_TYPES.includes(canonical) ? canonical : null;
}

// 解析 GEMINI_IMAGE_THINKING_LEVEL：显式配置时原样（归一化大写）透传；未配置时仅
// Nano Banana 3 默认使用 MEDIUM，回切其他模型不附加 thinkingConfig，避免上游 400。
function resolveThinkingLevel(
  model: string
): { thinkingLevel?: AllowedThinkingLevel; error?: string } {
  const configured = process.env.GEMINI_IMAGE_THINKING_LEVEL?.trim().toUpperCase();
  if (configured) {
    if ((ALLOWED_THINKING_LEVELS as readonly string[]).includes(configured)) {
      return { thinkingLevel: configured as AllowedThinkingLevel };
    }
    return {
      error: `Invalid GEMINI_IMAGE_THINKING_LEVEL value "${configured}"; expected one of ${ALLOWED_THINKING_LEVELS.join(', ')} (LOW is not supported)`,
    };
  }

  if (model === DEFAULT_IMAGE_MODEL) {
    return { thinkingLevel: DEFAULT_NANO_BANANA_3_THINKING_LEVEL };
  }
  return {};
}

// 解析 GEMINI_IMAGE_SIZE：当前仅允许未设置或 1K。
function resolveImageSize(): { imageSize?: string; error?: string } {
  const configured = process.env.GEMINI_IMAGE_SIZE?.trim().toUpperCase();
  if (!configured) {
    return {};
  }
  if (configured === ALLOWED_IMAGE_SIZE) {
    return { imageSize: ALLOWED_IMAGE_SIZE };
  }
  return {
    error: `Invalid GEMINI_IMAGE_SIZE value "${configured}"; only ${ALLOWED_IMAGE_SIZE} is supported`,
  };
}

// 构建优化的提示词。
//
// 设计目标：逼真的旅行照片。指令按优先级分层且保持简短：
// - 人物保真（脸部/身材/服装）是 SnapThere 的核心指标，放在最高优先级；
// - 场景真实（透视/比例/物理一致的光影）次之；
// - 相机语言（机身/焦段/光圈/调色）给照片质感；
// - 刻意避免 "vibrant colors"、"high quality" 等泛化形容词——它们会推高
//   饱和度、加重塑料感，且稀释关键指令的权重（本次逼真度投诉的根因之一）。
function buildOptimizedPrompt(request: ImageGenerationRequest): string {
  const location = request.location || 'the specified location';
  let prompt: string;

  if (request.inputImage) {
    prompt = `Photorealistic travel photograph: take the person from the reference image and place them naturally in a real scene at ${location}.

Subject fidelity (highest priority):
- Preserve the subject's face, hairstyle, body proportions, and outfit from the reference image exactly
- Natural skin texture and true-to-life skin tone; no beautification or retouching artifacts

Scene realism:
- Match the subject's scale, perspective, and depth of field to the environment
- Physically correct shadows and ambient light consistent with the time of day
- Include the recognizable landmark or environment details of ${location}

Camera style:
- Shot on a full-frame camera, 35mm lens, f/2.8
- Natural color grading and balanced exposure, no oversaturation
- Candid documentary style, as if photographed by a travel companion

${request.prompt}`;
  } else if (request.location) {
    prompt = `Photorealistic travel photograph at ${location}. ${request.prompt}`;
  } else {
    prompt = request.prompt;
  }

  // 如果指定了风格，添加风格描述
  if (request.style) {
    prompt += ` Style: ${request.style}.`;
  }

  return prompt;
}

// 主要的图像生成函数。一次调用只发起一次模型请求，失败不回退、不重试。
export async function generateImage(request: ImageGenerationRequest): Promise<ImageGenerationResponse> {
  const model = getImageModelName();
  const apiKey = process.env.GOOGLE_AI_API_KEY?.trim();

  if (!apiKey) {
    console.error('[Gemini] GOOGLE_AI_API_KEY is not configured');
    return {
      success: false,
      errorKind: 'configuration',
      error: 'GOOGLE_AI_API_KEY environment variable is not set',
    };
  }

  if (!MODEL_NAME_PATTERN.test(model)) {
    console.error('[Gemini] Invalid GEMINI_IMAGE_MODEL value:', model);
    return {
      success: false,
      errorKind: 'configuration',
      error: `Invalid image model name: ${model}`,
    };
  }

  if (request.inputImage && !request.inputImageMimeType?.trim()) {
    return {
      success: false,
      errorKind: 'upstream',
      errorReason: 'no_image',
      error: 'Input image mime type is missing',
    };
  }

  const thinking = resolveThinkingLevel(model);
  if (thinking.error) {
    console.error('[Gemini] Invalid GEMINI_IMAGE_THINKING_LEVEL configuration', {
      model,
      error: thinking.error,
    });
    return {
      success: false,
      errorKind: 'configuration',
      error: thinking.error,
    };
  }

  const imageSize = resolveImageSize();
  if (imageSize.error) {
    console.error('[Gemini] Invalid GEMINI_IMAGE_SIZE configuration', {
      model,
      error: imageSize.error,
    });
    return {
      success: false,
      errorKind: 'configuration',
      error: imageSize.error,
    };
  }

  if (request.aspectRatio !== undefined && !isImageAspectRatio(request.aspectRatio)) {
    console.error('[Gemini] Invalid aspectRatio parameter', {
      model,
    });
    return {
      success: false,
      errorKind: 'configuration',
      error: `Invalid aspectRatio; expected one of ${ALLOWED_ASPECT_RATIOS.join(', ')}`,
    };
  }

  const aspectRatio = request.aspectRatio;

  const optimizedPrompt = buildOptimizedPrompt(request);
  const startedAt = Date.now();

  try {
    const ai = new GoogleGenAI({
      apiKey,
      // @google/genai 3.x 默认切到 v1；生图链路依赖 v1beta 的参数与响应，显式锁定。
      apiVersion: 'v1beta',
      httpOptions: {
        timeout: GENERATION_TIMEOUT_MS,
        // 显式固定为单次调用：429/5xx/超时都不允许 SDK 自动重试计费生图。
        retryOptions: { attempts: 1 },
      },
    });

    const contentParts: Part[] = [{ text: optimizedPrompt }];

    if (request.inputImage) {
      contentParts.push({
        inlineData: {
          data: request.inputImage,
          mimeType: request.inputImageMimeType,
        },
      });
    }

    const config: GenerateContentConfig = {
      responseModalities: [Modality.IMAGE, Modality.TEXT],
    };
    if (thinking.thinkingLevel) {
      config.thinkingConfig = {
        // SDK 的 ThinkingLevel 是字符串枚举，这里以等价字面量传入，避免引入运行时枚举依赖。
        thinkingLevel: thinking.thinkingLevel as ThinkingLevel,
        includeThoughts: false,
      };
    }
    if (imageSize.imageSize || aspectRatio) {
      const imageConfig: NonNullable<GenerateContentConfig['imageConfig']> = {};
      if (imageSize.imageSize) {
        imageConfig.imageSize = imageSize.imageSize;
      }
      if (aspectRatio) {
        imageConfig.aspectRatio = aspectRatio;
      }
      config.imageConfig = imageConfig;
    }

    const response = await ai.models.generateContent({
      model,
      contents: contentParts,
      config,
    });

    const responseParts = response.candidates?.[0]?.content?.parts ?? [];
    let imageData: string | undefined;
    let mimeType: string | undefined;

    // Nano Banana 3 可能返回 part.thought === true 的中间思考图，以及 SVG 等非光栅图；
    // 两者都不得入库。只有「最后一个合法正式图」生效，被跳过的 part 不覆盖已选结果。
    let filteredImageParts = 0;
    for (const part of responseParts) {
      if (part.thought === true) {
        if (part.inlineData?.data) {
          filteredImageParts += 1;
        }
        continue;
      }
      if (!part.inlineData?.data) {
        continue;
      }
      const normalizedMimeType = normalizeOutputMimeType(part.inlineData.mimeType);
      if (!normalizedMimeType) {
        filteredImageParts += 1;
        continue;
      }
      imageData = part.inlineData.data;
      mimeType = normalizedMimeType;
    }

    if (!imageData) {
      const finishReason = response.candidates?.[0]?.finishReason;
      // 仅当响应本身没有任何图片 part 且因安全策略结束时才归为 safety_blocked；
      // 思考图 / 非白名单 MIME 被全部过滤时统一按 no_image 处理。
      const isSafetyBlock =
        filteredImageParts === 0 &&
        typeof finishReason === 'string' &&
        finishReason.toUpperCase().includes('SAFETY');

      console.error('[Gemini] No image data in response', {
        model,
        durationMs: Date.now() - startedAt,
        hasInputImage: !!request.inputImage,
        thinkingLevel: thinking.thinkingLevel ?? null,
        aspectRatio: aspectRatio ?? null,
        filteredImageParts,
        finishReason: finishReason ?? null,
      });
      return {
        success: false,
        errorKind: 'upstream',
        errorReason: isSafetyBlock ? 'safety_blocked' : 'no_image',
        error: isSafetyBlock
          ? 'Image generation blocked by safety filters'
          : 'No image data found in Gemini response',
      };
    }

    console.log('[Gemini] Image generated', {
      model,
      durationMs: Date.now() - startedAt,
      hasInputImage: !!request.inputImage,
      thinkingLevel: thinking.thinkingLevel ?? null,
      aspectRatio: aspectRatio ?? null,
      mimeType,
      // 解码后图片字节数（估算），用于观察 4.5 MB 响应体水位；不记录 Base64 本身。
      imageBytes: Buffer.byteLength(imageData, 'base64'),
    });

    return {
      success: true,
      imageData,
      mimeType,
      metadata: {
        prompt: optimizedPrompt,
        model,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const errorReason = classifyGenerationError(message);
    // 只记录必要的诊断信息，禁止记录 apiKey / 完整 base64 / 用户照片。
    console.error('[Gemini] Image generation failed', {
      model,
      durationMs: Date.now() - startedAt,
      hasInputImage: !!request.inputImage,
      thinkingLevel: thinking.thinkingLevel ?? null,
      aspectRatio: aspectRatio ?? null,
      errorReason,
      error: sanitizeLogMessage(error),
    });

    return {
      success: false,
      errorKind: 'upstream',
      errorReason,
      error: message,
    };
  }
}

// 获取模型信息
export function getModelInfo() {
  return {
    name: getImageModelName(),
    provider: 'Google Gemini',
    version: 'GA',
    capabilities: [
      'Text-to-Image Generation',
      'Image Editing',
      'Multi-image Fusion',
      'Character Consistency',
      'Natural Language Editing',
      'Controllable Thinking Level',
      'Enhanced Character Consistency',
    ],
    pricing: {
      perImage: 0.0336, // USD（1K 输出）
      perMillionTokens: 30.0, // USD
      tokensPerImage: 1120, // 1K 输出：0.0336 = 1120 / 1_000_000 * 30
    },
  };
}
