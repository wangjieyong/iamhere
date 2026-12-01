import { GoogleGenAI, Modality, type Part } from '@google/genai';

// 默认生图模型（GA）。模型退役或账号不可用时，通过 GEMINI_IMAGE_MODEL 切换，
// 不要回退到已退役的 *-preview 模型。
const DEFAULT_IMAGE_MODEL = 'gemini-2.5-flash-image';
const MODEL_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const IMAGE_MIME_PATTERN = /^image\/[a-z0-9.+-]+$/i;
const DEFAULT_IMAGE_MIME_TYPE = 'image/png';
// 单次生成必须小于 vercel.json 的 maxDuration（30s），为路由后续入库留出余量。
const GENERATION_TIMEOUT_MS = 25_000;

// 在开发环境中设置代理
if (process.env.NODE_ENV === 'development' && typeof window === 'undefined') {
  // 只在服务器端（Node.js）环境中设置代理
  const proxyUrl = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy || process.env.HTTP_PROXY || 'http://127.0.0.1:1087';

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
}

export type ImageGenerationErrorKind = 'configuration' | 'upstream';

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

// 构建优化的提示词
function buildOptimizedPrompt(request: ImageGenerationRequest): string {
  let prompt = request.prompt;

  // 如果有输入图片，优化为图片融合提示词
  if (request.inputImage) {
    prompt = `Based on the uploaded image, create a new travel photograph that seamlessly integrates the person/subject from the uploaded image into a beautiful scene at ${request.location || 'the specified location'}. 
    
    Instructions:
    - Keep the person's appearance, clothing, and pose from the original image
    - Place them naturally in the new location environment
    - Ensure realistic lighting and shadows that match the new environment
    - Maintain photorealistic quality and natural composition
    - Make it look like an authentic travel photo taken at the destination
    - Preserve the person's facial features and characteristics exactly
    
    ${request.prompt}`;
  } else {
    // 如果没有输入图片，使用原来的逻辑
    if (request.location) {
      prompt = `Create a beautiful, photorealistic travel image at ${request.location}. ${prompt}`;
    }
  }

  // 如果指定了风格，添加风格描述
  if (request.style) {
    prompt += ` Style: ${request.style}.`;
  }

  // 添加质量和细节要求
  prompt += ' High quality, detailed, professional travel photography, vibrant colors, excellent composition, natural lighting.';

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
      console.error('[Gemini] No image data in response', {
        model,
        durationMs: Date.now() - startedAt,
        hasInputImage: !!request.inputImage,
      });
      return {
        success: false,
        errorKind: 'upstream',
        error: 'No image data found in Gemini response',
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
    // 只记录必要的诊断信息，禁止记录 apiKey / 完整 base64 / 用户照片。
    console.error('[Gemini] Image generation failed', {
      model,
      durationMs: Date.now() - startedAt,
      hasInputImage: !!request.inputImage,
      error: message,
    });

    return {
      success: false,
      errorKind: 'upstream',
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
      perImage: 0.039, // USD
      perMillionTokens: 30.0, // USD
      tokensPerImage: 1290,
    },
  };
}
