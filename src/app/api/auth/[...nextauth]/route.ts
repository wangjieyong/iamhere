import NextAuth from "next-auth/next"
import type { NextRequest } from "next/server"
import { authOptions } from "@/lib/auth"

export const runtime = "nodejs"

const handler = NextAuth(authOptions)

export { handler as GET }

export async function POST(request: NextRequest, context: { params: Promise<{ nextauth: string[] }> }) {
  const response: Response = await handler(request, context)
  const { nextauth } = await context.params
  if (nextauth[0] === "signout" && response.status < 400) {
    response.headers.set("Clear-Site-Data", '"cache"')
  }
  return response
}
