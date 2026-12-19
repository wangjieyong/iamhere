"use client"

import { useState, useEffect, useRef, Suspense, type RefObject } from "react"
import { useSession } from "next-auth/react"
import { useRouter, useSearchParams } from "next/navigation"
import { Camera, Sparkles, Download, ArrowLeft, Check } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Loading, LoadingOverlay } from "@/components/ui/loading"
import { ImageUpload } from "@/components/ui/image-upload"
import { MapSelector } from "@/components/ui/map-selector"
import { UserAvatar } from "@/components/ui/user-avatar"
import { PrivateImageSession, imageSessionMatches } from "@/hooks/private-image-session"
import { useTranslation } from "@/hooks/use-translation"
import { ASPECT_RATIO_OPTIONS, type AspectRatioOption } from "@/lib/constants"
import { ErrorCode } from "@/lib/error-handler"
import { buildDownloadFilename, cn, resolveGeneratedImageId } from "@/lib/utils"
import { isMapboxConfigured } from "@/lib/mapbox"
import { resolveShowcaseDestination } from "@/lib/showcase-data"

interface Location {
  lat: number
  lng: number
  address: string
  name?: string
}

interface GeneratedImage {
  id: string | null
  url: string
  prompt: string
  location: Location
  originalImage?: string
  createdAt: Date
}

const ASPECT_RATIO_PREVIEW_CLASS: Record<AspectRatioOption, string> = {
  auto: "w-4 h-4 border-2 border-dashed rounded-sm",
  "3:4": "w-3 h-4 border-2 rounded-sm",
  "1:1": "w-[14px] h-[14px] border-2 rounded-sm",
  "16:9": "w-4 h-[9px] border-2 rounded-sm",
}

async function readErrorMessage(
  response: Response,
  fallback: string,
  translate?: (key: string) => string
): Promise<string> {
  try {
    const data = await response.json()
    if (translate && data?.error?.code === ErrorCode.INVALID_ASPECT_RATIO) {
      return translate("error.invalidAspectRatio")
    }
    const message = data?.error?.message
    if (typeof message === "string" && message.length > 0) {
      return message
    }
  } catch {
    // 响应不是 JSON 时使用本地化兜底文案
  }
  return fallback
}

// AI 服务失败原因码到本地化文案 key 的映射。
// 后端 /api/generate 在 502/503 时附带安全的原因码（error.reason），
// 据此给出可操作的提示，而不是只有一句通用兜底文案。
const AI_SERVICE_REASON_MESSAGE_KEYS: Record<string, string> = {
  quota_exceeded: "error.aiQuotaExceeded",
  timeout: "error.aiTimeout",
  network: "error.aiNetworkError",
  permission_denied: "error.aiConfigError",
  model_not_found: "error.aiConfigError",
  safety_blocked: "error.aiSafetyBlocked",
  no_image: "error.aiRetryWithNewPhoto",
  overloaded: "error.aiOverloaded",
}

async function readAiServiceErrorMessage(
  response: Response,
  translate: (key: string) => string
): Promise<string> {
  try {
    const data = await response.json()
    const code = data?.error?.code
    if (code === "SAVE_FAILED") return translate("create.saveFailed")
    if (code === "SAVE_UNKNOWN") return translate("create.saveUnknown")
    const reason = data?.error?.reason
    if (typeof reason === "string") {
      const messageKey = AI_SERVICE_REASON_MESSAGE_KEYS[reason]
      if (messageKey) {
        return translate(messageKey)
      }
    }
  } catch {
    // 响应不是 JSON 时走通用兜底文案
  }
  return await readErrorMessage(response, translate("error.serverError"))
}

export default function CreatePage() {
  // Next.js 15 要求读取 useSearchParams() 的内容位于 Suspense 边界内
  return (
    <Suspense fallback={<CreatePageFallback />}>
      <CreatePageContent />
    </Suspense>
  )
}

function CreatePageFallback() {
  const { t } = useTranslation()
  return <Loading text={t('create.loading')} />
}

function CreatePageContent() {
  const { status } = useSession()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { t } = useTranslation()
  const pendingSaveOwner = useRef<string | null>(null)
  useEffect(() => {
    if (status === "unauthenticated") {
      const query = searchParams.toString()
      const currentPath = `/create${query ? `?${query}` : ""}`
      router.push(`/auth/signin?callbackUrl=${encodeURIComponent(currentPath)}`)
    }
  }, [status, router, searchParams])

  return (
    <PrivateImageSession
      retainWhileHidden
      fallback={<Loading text={t(status === "unauthenticated" ? "create.redirecting" : "create.loading")} />}
    >
      {scope => <CreateForm {...scope} pendingSaveOwner={pendingSaveOwner} />}
    </PrivateImageSession>
  )
}

function CreateForm({ userId, signal, pendingSaveOwner }: {
  userId: string
  signal: AbortSignal
  pendingSaveOwner: RefObject<string | null>
}) {
  const searchParams = useSearchParams()
  const { t, locale, isInitialized } = useTranslation()
  // 未配置 Mapbox Token 时地点服务不可用，禁止生成
  const mapboxAvailable = isMapboxConfigured()
  // 首页带目的地进入（/create?dest=<id>）时仅初始化预填一次
  const hasHandledInitialDestinationRef = useRef(false)
  
  const [selectedImage, setSelectedImage] = useState<File | null>(null)
  const [selectedLocation, setSelectedLocation] = useState<Location | null>(null)
  const [selectedAspectRatio, setSelectedAspectRatio] = useState<AspectRatioOption>("auto")
  const [isGenerating, setIsGenerating] = useState(false)
  const [generatedImage, setGeneratedImage] = useState<GeneratedImage | null>(null)
  const [error, setError] = useState<string>("")
  const [saveUnconfirmed, setSaveUnconfirmed] = useState(() => pendingSaveOwner.current === userId)
  const originalUrlRef = useRef<string | null>(null)

  const revokeOriginalImageUrl = () => {
    if (originalUrlRef.current) {
      URL.revokeObjectURL(originalUrlRef.current)
      originalUrlRef.current = null
    }
  }

  // 组件卸载时释放原图 object URL
  useEffect(() => {
    return () => {
      if (originalUrlRef.current) {
        URL.revokeObjectURL(originalUrlRef.current)
        originalUrlRef.current = null
      }
    }
  }, [])

  // 已登录且 Mapbox 可用时，按 ?dest=<id> 初始化预填地点。
  // 仅执行一次；无 Token 时直接返回，禁止绕过地点服务不可用的拦截。
  useEffect(() => {
    if (!mapboxAvailable || !isInitialized) {
      return
    }
    if (hasHandledInitialDestinationRef.current) {
      return
    }
    hasHandledInitialDestinationRef.current = true
    const location = resolveShowcaseDestination(searchParams.get("dest"), locale)
    if (location) {
      setSelectedLocation(location)
    }
  }, [mapboxAvailable, isInitialized, searchParams, locale])

  const handleImageSelect = (file: File) => {
    setSelectedImage(file)
    setError("")
  }

  const handleImageRemove = () => {
    setSelectedImage(null)
    setError("")
  }

  const handleLocationSelect = (location: Location | null) => {
    // 用户已手动选点：此后不再应用 URL 初始化预填
    hasHandledInitialDestinationRef.current = true
    setSelectedLocation(location)
    setError("")
  }

  const handleGenerate = async () => {
    if (!mapboxAvailable) {
      setError(t('map.serviceUnavailable'))
      return
    }

    if (!selectedImage || !selectedLocation) {
      setError(t('create.uploadAndSelect'))
      return
    }

    setIsGenerating(true)
    setError("")
    setSaveUnconfirmed(false)

    try {
      // 验证selectedImage是否为有效的File对象
      if (!(selectedImage instanceof File)) {
        throw new Error(t('create.invalidFormat'))
      }

      // 创建 FormData 用于文件上传
      const formData = new FormData()
      formData.append("image", selectedImage)
      formData.append("location", JSON.stringify(selectedLocation))
      if (selectedAspectRatio !== "auto") {
        formData.append("aspectRatio", selectedAspectRatio)
      }

      pendingSaveOwner.current = userId
      const response = await fetch("/api/generate", {
        method: "POST",
        body: formData,
        credentials: "include",
        cache: "no-store",
        signal,
      })

      if (signal.aborted) return
      if (!response.ok) {
        pendingSaveOwner.current = null
        if (response.status === 401) {
          throw new Error(t('create.loginRequired'))
        } else if (response.status === 429) {
          throw new Error(t('create.dailyLimitReached'))
        } else if (response.status === 400) {
          throw new Error(await readErrorMessage(response, t('error.invalidImage'), t))
        } else if (response.status === 502 || response.status === 503) {
          throw new Error(await readAiServiceErrorMessage(response, t))
        } else {
          throw new Error(await readErrorMessage(response, t('error.unknownError'), t))
        }
      }

      const result = await response.json()

      if (typeof result?.imageUrl !== "string" || result.imageUrl.length === 0) {
        throw new Error(t('error.unknownError'))
      }

      if (signal.aborted) return
      pendingSaveOwner.current = null
      const id = resolveGeneratedImageId(result)
      if (id === null) {
        console.warn('[create] generated image id missing', result)
      }

      revokeOriginalImageUrl()
      const originalImageUrl = URL.createObjectURL(selectedImage)
      originalUrlRef.current = originalImageUrl

      setGeneratedImage({
        id,
        url: result.imageUrl,
        prompt: typeof result.prompt === "string" ? result.prompt : "",
        location: selectedLocation,
        originalImage: originalImageUrl,
        createdAt: new Date(),
      })

    } catch (error) {
      if (signal.aborted) return
      console.error("Generation error:", error)
      if (pendingSaveOwner.current === userId) {
        setSaveUnconfirmed(true)
      } else {
        setError(error instanceof Error ? error.message : t('error.unknownError'))
      }
    } finally {
      if (!signal.aborted) setIsGenerating(false)
    }
  }

  const handleDownload = async () => {
    if (!generatedImage) return

    let blobUrl: string | null = null
    const anchor = document.createElement("a")

    try {
      const url = new URL(generatedImage.url, window.location.origin)
      url.searchParams.set("download", "1")
      const response = await fetch(url.pathname + url.search, { cache: "no-store", signal })
      if (!response.ok) {
        throw new Error("download failed")
      }
      const blob = await response.blob()
      if (!await imageSessionMatches(userId, signal) || document.visibilityState === "hidden") return
      blobUrl = window.URL.createObjectURL(blob)
      anchor.href = blobUrl
      anchor.download = buildDownloadFilename(
        generatedImage.location,
        undefined,
        blob.type
      )
      anchor.style.display = "none"
      document.body.appendChild(anchor)
      anchor.click()
    } catch (error) {
      if (signal.aborted) return
      console.error("Download error:", error)
      setError(t('create.downloadFailed'))
    } finally {
      if (blobUrl) {
        window.URL.revokeObjectURL(blobUrl)
      }
      if (anchor.parentNode) {
        anchor.parentNode.removeChild(anchor)
      }
    }
  }



  const handleCreateNew = () => {
    hasHandledInitialDestinationRef.current = true
    revokeOriginalImageUrl()
    setSelectedImage(null)
    setSelectedLocation(null)
    setSelectedAspectRatio("auto")
    setGeneratedImage(null)
    setError("")
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-50">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Link href="/" className="flex items-center space-x-2">
              <ArrowLeft className="h-5 w-5" />
              <span className="text-sm">{t('create.backToHome')}</span>
            </Link>
            <div className="flex items-center space-x-2">
              <Link
                href="/"
                className="flex items-center space-x-2 hover:opacity-80 transition-opacity"
              >
                <Camera className="h-6 w-6 text-primary" aria-hidden="true" />
                <span className="font-semibold text-lg">SnapThere</span>
              </Link>
              <span className="text-muted-foreground" aria-hidden="true">·</span>
              <span className="font-semibold text-lg">{t('create.workshop')}</span>
            </div>
          </div>
          <UserAvatar />
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        {/* 主标题 */}
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-900 mb-4">
            {t('create.title')}
          </h1>
          <p className="text-xl text-gray-600">
            {t('create.subtitle')}
          </p>
        </div>

        {!generatedImage ? (
          /* 创作界面 */
          <LoadingOverlay isLoading={isGenerating}>
            <div className="max-w-4xl mx-auto">

              <div className="grid lg:grid-cols-2 gap-8">
                {/* 左侧：图片上传 */}
                <div className="space-y-6">
                  <div>
                    <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                      <Camera className="w-5 h-5" />
                      {t('create.step1')}
                    </h2>
                    <ImageUpload
                      onImageSelect={handleImageSelect}
                      onImageRemove={handleImageRemove}
                      selectedImage={selectedImage || undefined}
                    />
                  </div>
                </div>

                {/* 右侧：地点选择 */}
                <div className="space-y-6">
                  <div>
                    <h2 className="text-xl font-semibold mb-4">
                      {t('create.step2')}
                    </h2>
                    <MapSelector
                      onLocationSelect={handleLocationSelect}
                      selectedLocation={selectedLocation || undefined}
                    />
                  </div>
                </div>
              </div>

              {/* 画幅比例选择 */}
              <fieldset disabled={isGenerating} className="mt-8">
                <legend className="text-lg font-semibold mb-3">
                  {t('create.aspectRatio')}
                </legend>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {ASPECT_RATIO_OPTIONS.map((option) => {
                    const isSelected = selectedAspectRatio === option
                    return (
                      <label
                        key={option}
                        className={cn(
                          "relative flex items-center gap-3 rounded-lg border p-3 transition-colors",
                          isGenerating ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                          isSelected
                            ? "border-primary bg-primary/5 ring-1 ring-primary"
                            : "border-border bg-card hover:border-primary/50",
                          "focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2"
                        )}
                      >
                        <input
                          type="radio"
                          name="aspectRatio"
                          value={option}
                          checked={isSelected}
                          disabled={isGenerating}
                          onChange={() => {
                            setSelectedAspectRatio(option)
                            setError("")
                          }}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className="flex h-6 w-6 shrink-0 items-center justify-center"
                        >
                          <span
                            className={cn(
                              ASPECT_RATIO_PREVIEW_CLASS[option],
                              isSelected ? "border-primary" : "border-muted-foreground/70"
                            )}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium leading-tight">
                            {t(`create.aspectRatio.${option}.label`)}
                          </span>
                          <span className="block text-xs text-muted-foreground mt-0.5 truncate">
                            {t(`create.aspectRatio.${option}.desc`)}
                          </span>
                        </span>
                        {isSelected && (
                          <Check
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 text-primary"
                          />
                        )}
                      </label>
                    )
                  })}
                </div>
              </fieldset>

              {/* 错误信息 */}
              {(error || saveUnconfirmed) && (
                <div className="mt-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
                  {error || t('create.saveUnknown')}
                </div>
              )}

              {/* 生成按钮 */}
              <div className="mt-8 text-center">
                <Button
                  onClick={handleGenerate}
                  disabled={!selectedImage || !selectedLocation || !mapboxAvailable || isGenerating}
                  size="lg"
                  className="px-8 py-3 text-lg"
                >
                  <Sparkles className="mr-2 w-5 h-5" />
                  {isGenerating ? t('create.generating') : t('create.startGenerate')}
                </Button>
              </div>
            </div>
          </LoadingOverlay>
        ) : (
          /* 结果展示界面 */
          <div className="max-w-4xl mx-auto">
            <div className="text-center mb-8">
              <h1 className="text-3xl font-bold mb-4">{t('create.resultTitle')}</h1>
              <p className="text-muted-foreground">
                {t('create.location')}: {generatedImage.location.name || generatedImage.location.address}
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-8 mb-8">
              {/* 原图 */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">{t('create.originalImage')}</h3>
                <div className="relative flex items-center justify-center rounded-lg overflow-hidden bg-gray-100 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 原图预览使用本地对象 URL */}
                  <img
                    src={generatedImage.originalImage}
                    alt={t('create.originalImage')}
                    className="w-full h-auto max-h-[70vh] object-contain"
                  />
                </div>
              </div>

              {/* 生成图 */}
              <div className="space-y-4">
                <h3 className="text-lg font-semibold">{t('create.generatedImage')}</h3>
                <div className="relative flex items-center justify-center rounded-lg overflow-hidden bg-gray-100 p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 生成图支持任意比例完整展示 */}
                  <img
                    src={generatedImage.url}
                    alt={t('create.generatedImage')}
                    className="w-full h-auto max-h-[70vh] object-contain"
                  />
                </div>
              </div>
            </div>

            {/* 操作按钮 */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button
                onClick={handleDownload}
                size="lg"
                className="px-8"
              >
                <Download className="mr-2 w-5 h-5" />
                {t('create.downloadImage')}
              </Button>
              <Button
                onClick={handleCreateNew}
                variant="outline"
                size="lg"
                className="px-8"
              >
                {t('create.createAgain')}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
