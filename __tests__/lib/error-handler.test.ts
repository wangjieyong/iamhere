import { FILE_LIMITS } from '@/lib/constants'
import {
  logError,
  withErrorHandler,
  ErrorCode,
  AppError,
  getErrorMessage,
  validators,
} from '@/lib/error-handler'

// Mock console methods
const mockConsoleError = jest.spyOn(console, 'error').mockImplementation()

describe('Error Handler', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterAll(() => {
    mockConsoleError.mockRestore()
  })

  describe('logError', () => {
    it('should log error with context', () => {
      const error = new Error('Test error')
      const context = { userId: '123', action: 'test' }

      logError(error, context)

      expect(mockConsoleError).toHaveBeenCalled()
    })

    it('should log error without context', () => {
      const error = new Error('Test error')

      logError(error)

      expect(mockConsoleError).toHaveBeenCalled()
    })
  })

  describe('withErrorHandler', () => {
    it('should execute function successfully and return result', async () => {
      const mockFn = jest.fn().mockResolvedValue('success')
      const wrappedFn = withErrorHandler(mockFn)
      const result = await wrappedFn()

      expect(result).toBe('success')
      expect(mockFn).toHaveBeenCalledTimes(1)
      expect(mockConsoleError).not.toHaveBeenCalled()
    })

    it('should catch and log errors, then rethrow', async () => {
      const error = new Error('Test error')
      const mockFn = jest.fn().mockRejectedValue(error)
      const wrappedFn = withErrorHandler(mockFn)

      await expect(wrappedFn()).rejects.toThrow('Test error')
      
      expect(mockFn).toHaveBeenCalledTimes(1)
      expect(mockConsoleError).toHaveBeenCalled()
    })

    it('should pass arguments to the wrapped function', async () => {
      const mockFn = jest.fn().mockResolvedValue('success')
      const wrappedFn = withErrorHandler(mockFn)
      
      await wrappedFn('arg1', 'arg2', 'arg3')

      expect(mockFn).toHaveBeenCalledWith('arg1', 'arg2', 'arg3')
    })
  })

  describe('AppError', () => {
    it('should create AppError with correct properties', () => {
      const error = new AppError(
        ErrorCode.UNAUTHORIZED,
        'Test error message',
        401,
        true
      )

      expect(error.code).toBe(ErrorCode.UNAUTHORIZED)
      expect(error.message).toBe('Test error message')
      expect(error.statusCode).toBe(401)
      expect(error.isOperational).toBe(true)
    })

    it('should use default values', () => {
      const error = new AppError(ErrorCode.INTERNAL_SERVER_ERROR, 'Test error')

      expect(error.statusCode).toBe(500)
      expect(error.isOperational).toBe(true)
    })
  })
})
describe('validators.validateLocation', () => {
  it.each([
    { lat: 0, lng: 0, address: 'Null Island' },
    { lat: -0, lng: -0, address: 'Null Island' },
    { lat: 90, lng: 180, address: 'North East corner' },
    { lat: -90, lng: -180, address: 'South West corner' },
    { lat: 48.8566, lng: 2.3522, address: 'Paris', name: 'Eiffel Tower' },
  ])('accepts valid coordinates %p', (location) => {
    expect(() => validators.validateLocation(location)).not.toThrow()
  })

  it.each([
    null,
    undefined,
    {},
    [],
    { lat: 0 },
    { lng: 0 },
    { lat: '0', lng: 0, address: 'Null Island' },
    { lat: Number.NaN, lng: 0, address: 'Null Island' },
    { lat: Infinity, lng: 0, address: 'Null Island' },
    { lat: 91, lng: 0, address: 'Null Island' },
    { lat: 0, lng: 181, address: 'Null Island' },
    { lat: 0, lng: 0, address: '   ' },
    { lat: 0, lng: 0, address: 'Null Island', name: 123 },
  ])('rejects invalid location %p with a 400 LOCATION_REQUIRED AppError', (location) => {
    try {
      validators.validateLocation(location)
      throw new Error('validateLocation should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe(ErrorCode.LOCATION_REQUIRED)
      expect((error as AppError).statusCode).toBe(400)
    }
  })
})

describe('validators.validateImageFile', () => {
  function fileWithSize(type: string, size: number) {
    const file = new File([new Uint8Array([1])], 'photo.jpg', { type })
    Object.defineProperty(file, 'size', { value: size, configurable: true })
    return file
  }

  it.each(['image/jpeg', 'image/jpg', 'image/png', 'image/webp'])(
    'accepts whitelisted MIME type %s',
    (type) => {
      expect(() => validators.validateImageFile(fileWithSize(type, 1))).not.toThrow()
    }
  )

  it('accepts a file exactly at the 4MiB boundary', () => {
    expect(() =>
      validators.validateImageFile(
        fileWithSize('image/jpeg', FILE_LIMITS.MAX_IMAGE_SIZE_BYTES)
      )
    ).not.toThrow()
  })

  it('rejects unsupported MIME types with a 400 AppError', () => {
    try {
      validators.validateImageFile(fileWithSize('text/plain', 1))
      throw new Error('validateImageFile should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe(ErrorCode.INVALID_IMAGE_FORMAT)
      expect((error as AppError).statusCode).toBe(400)
    }
  })

  it('rejects files larger than 4MiB with a 400 AppError', () => {
    try {
      validators.validateImageFile(
        fileWithSize('image/jpeg', FILE_LIMITS.MAX_IMAGE_SIZE_BYTES + 1)
      )
      throw new Error('validateImageFile should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe(ErrorCode.IMAGE_TOO_LARGE)
      expect((error as AppError).statusCode).toBe(400)
    }
  })
})

describe('getErrorMessage', () => {
  it('uses the shared 4MB limit for IMAGE_TOO_LARGE', () => {
    expect(FILE_LIMITS.MAX_IMAGE_SIZE_MB).toBe(4)
    expect(getErrorMessage(ErrorCode.IMAGE_TOO_LARGE, 'zh')).toContain('4MB')
    expect(getErrorMessage(ErrorCode.IMAGE_TOO_LARGE, 'en')).toContain('4MB')
  })
})
