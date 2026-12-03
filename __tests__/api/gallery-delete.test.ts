/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth/next'
import { prisma } from '@/lib/prisma'
import { deleteImage } from '@/lib/storage'
import { logError } from '@/lib/error-handler'
import { DELETE } from '@/app/api/gallery/[id]/route'

jest.mock('@/lib/auth', () => ({ authOptions: {} }))
jest.mock('next-auth/next', () => ({ getServerSession: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: jest.fn() },
    generatedImage: { findFirst: jest.fn() },
    $transaction: jest.fn(),
  },
}))
jest.mock('@/lib/storage', () => ({ deleteImage: jest.fn() }))
jest.mock('@/lib/error-handler', () => {
  const actual = jest.requireActual('@/lib/error-handler')
  return { ...actual, logError: jest.fn() }
})

const mockGetServerSession = getServerSession as jest.MockedFunction<typeof getServerSession>
const mockUserFindUnique = prisma.user.findUnique as jest.Mock
const mockFindFirst = prisma.generatedImage.findFirst as jest.Mock
const mockTransaction = prisma.$transaction as jest.Mock
const mockDeleteImage = deleteImage as jest.Mock
const mockLogError = logError as jest.MockedFunction<typeof logError>
const mockDeleteRecord = jest.fn()

function buildRequest() {
  return new NextRequest('http://localhost/api/gallery/img-1', { method: 'DELETE' })
}

function buildContext(id = 'img-1') {
  return { params: Promise.resolve({ id }) }
}

describe('DELETE /api/gallery/[id]', () => {
  let logSpies: Array<jest.SpyInstance>

  beforeEach(() => {
    jest.clearAllMocks()
    logSpies = [
      jest.spyOn(console, 'log').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'error').mockImplementation(() => {}),
    ]

    mockGetServerSession.mockResolvedValue({
      user: { id: 'user-1', email: 'owner@example.com' },
      expires: '2099-01-01',
    } as never)
    mockUserFindUnique.mockResolvedValue({ id: 'user-1' })
    mockTransaction.mockImplementation(
      async (callback: (tx: unknown) => Promise<unknown>) =>
        callback({ generatedImage: { delete: mockDeleteRecord } })
    )
    mockDeleteRecord.mockResolvedValue({})
  })

  afterEach(() => {
    logSpies.forEach((spy) => spy.mockRestore())
  })

  function loggedText() {
    return JSON.stringify(logSpies.map((spy) => spy.mock.calls))
  }

  it('awaits Promise params and deletes the image without logging Base64 payloads', async () => {
    const marker = 'UNIQUE_BASE64_MARKER_9f3a7c'
    const imageUrl = `data:image/png;base64,${marker}`
    mockFindFirst.mockResolvedValue({ id: 'img-1', userId: 'user-1', imageUrl })

    const response = await DELETE(buildRequest(), buildContext())
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body).toEqual({ success: true, message: '图片删除成功' })
    expect(mockFindFirst).toHaveBeenCalledWith({
      where: { id: 'img-1', userId: 'user-1' },
    })
    expect(mockDeleteRecord).toHaveBeenCalledWith({ where: { id: 'img-1' } })
    expect(mockDeleteImage).not.toHaveBeenCalled()
    expect(mockLogError).not.toHaveBeenCalled()

    const logs = loggedText()
    expect(logs).not.toContain(marker)
    expect(logs).not.toContain(';base64,')
  })

  it('still returns 401 for unauthenticated requests with Promise params', async () => {
    mockGetServerSession.mockResolvedValue(null)

    const response = await DELETE(buildRequest(), buildContext())

    expect(response.status).toBe(401)
    expect(mockUserFindUnique).not.toHaveBeenCalled()
    expect(mockFindFirst).not.toHaveBeenCalled()
    expect(mockLogError).not.toHaveBeenCalled()
  })

  it('still returns 404 when the image is absent or belongs to another user', async () => {
    mockFindFirst.mockResolvedValue(null)

    const response = await DELETE(buildRequest(), buildContext())

    expect(response.status).toBe(404)
    expect(mockTransaction).not.toHaveBeenCalled()
  })

  it('redacts Base64 in unexpected-error logs and forwards only the safe message to logError', async () => {
    const marker = 'FAILURE_DATA_URL_MARKER_1b2c3d'
    mockFindFirst.mockResolvedValue({
      id: 'img-1',
      userId: 'user-1',
      imageUrl: `data:image/png;base64,${marker}`,
    })
    mockTransaction.mockRejectedValue(
      new Error(`transaction failed near data:image/png;base64,${marker}`)
    )

    const response = await DELETE(buildRequest(), buildContext())

    expect(response.status).toBe(500)
    expect(mockLogError).toHaveBeenCalledTimes(1)
    const loggedError = mockLogError.mock.calls[0][0]
    expect(loggedError.message).not.toContain(marker)
    expect(loggedError.message).not.toContain(';base64,')

    const logs = loggedText()
    expect(logs).not.toContain(marker)
    expect(logs).not.toContain(';base64,')
  })
})
