import { GoogleGenAI, Modality, type Part } from '@google/genai';

// 默认生图模型（GA，Nano Banana 2.1）。人物一致性是本产品图融合场景的核心指标，
// 且单价低于前代。gemini-2.5-flash-image 将于 2027-03-15 退役，不要回退。
// 模型退役或账号不可用时，通过 GEMINI_IMAGE_MODEL 切换，不要改代码、
// 不要回退到已退役的 *-preview 模型。
const DEFAULT_IMAGE_MODEL = 'gemini-nano-banana-2.1';
const MODEL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const IMAGE_MIME_PATTERN = /^image\/[a-z0-9.+-]+$/i;
const DEFAULT_IMAGE_MIME_TYPE = 'image/png';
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
  | 'unknown';

// 根据上游错误消息分类。匹配顺序有优先级：配额/超时优先于通用的网络错误。
export function classifyGenerationError(message: string): ImageGenerationErrorReason {
  const normalized = message.toLowerCase();

  if (/resource_exhausted|quota|rate limit|429/.test(normalized)) {
    return 'quota_exceeded';
  }
  if (/deadline|timed? ?out|etimedout|aborted/.test(normalized)) {
    return 'timeout';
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

function normalizeMimeType(value?: string): string {
  const normalized = value?.trim().toLowerCase();
  return normalized && IMAGE_MIME_PATTERN.test(normalized) ? normalized : DEFAULT_IMAGE_MIME_TYPE;
}

// 构建优化的提示词。
//
// 设计目标：逼真的旅行照片。指令按优先级分层且保持简短：
// - 人物保真（脸部/身材/服装）是 SnapHere 的核心指标，放在最高优先级；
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

  const optimizedPrompt = buildOptimizedPrompt(request);
  const startedAt = Date.now();

  try {
    const ai = new GoogleGenAI({
      apiKey,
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

    const response = await ai.models.generateContent({
      model,
      contents: contentParts,
      config: {
        responseModalities: [Modality.IMAGE, Modality.TEXT],
      },
    });

    const responseParts = response.candidates?.[0]?.content?.parts ?? [];
    let imageData: string | undefined;
    let mimeType: string | undefined;

    for (const part of responseParts) {
      if (part.inlineData?.data) {
        imageData = part.inlineData.data;
        mimeType = normalizeMimeType(part.inlineData.mimeType);
      }
    }

    if (!imageData) {
      const finishReason = response.candidates?.[0]?.finishReason;
      const isSafetyBlock =
        typeof finishReason === 'string' && finishReason.toUpperCase().includes('SAFETY');

      console.error('[Gemini] No image data in response', {
        model,
        durationMs: Date.now() - startedAt,
        hasInputImage: !!request.inputImage,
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
      mimeType,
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
      errorReason,
      error: message,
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
    ],
    pricing: {
      perImage: 0.0336, // USD（1K 输出）
      perMillionTokens: 30.0, // USD
      tokensPerImage: 1290,
    },
  };
}
