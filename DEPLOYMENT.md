# SnapThere 部署指南

## 概述
SnapThere（生产主域：`https://snapthere.app`）是一个基于 Next.js 的全栈 AI 实景旅拍应用，支持 Google 和可选 Twitter OAuth 登录，以及邮箱魔法链接登录。

## 部署平台
推荐使用Vercel进行部署，详细步骤请参考 `docs/deployment/DEPLOY_TO_VERCEL.md`。

## 环境变量
部署前请确保配置以下环境变量：

### 必需变量
- `DATABASE_URL` - 数据库连接字符串
- `NEXTAUTH_URL` - 应用的完整URL（生产为 `https://snapthere.app`，无尾斜杠）
- `NEXT_PUBLIC_BASE_URL` - 对外访问地址（生产为 `https://snapthere.app`，构建期内联，修改后需重新构建）
- `NEXTAUTH_SECRET` - NextAuth.js密钥
- `GOOGLE_CLIENT_ID` - Google OAuth客户端ID
- `GOOGLE_CLIENT_SECRET` - Google OAuth客户端密钥
- `TWITTER_CLIENT_ID` - Twitter OAuth客户端ID
- `TWITTER_CLIENT_SECRET` - Twitter OAuth客户端密钥
- `GOOGLE_AI_API_KEY` - Google AI API密钥
- `NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN` - Mapbox访问令牌

> 运行环境要求 Node.js >= 22（`@google/genai@^3.8.0` 的运行时要求，与 `package.json` 的 `engines.node` 一致）。
> 部署前请在 Vercel Project Settings → General → Node.js Version 确认已选择 `22.x`。
> 生图模型可通过 `GEMINI_IMAGE_MODEL` 配置（默认 `gemini-nano-banana-3`，推荐一键回滚备选 `gemini-nano-banana-2.1`）；模型退役或账号不可用时，只修改该环境变量并重新部署，不要改代码，也不得回退到已退役的 `*-preview` 模型。
> 可选变量：`GEMINI_IMAGE_THINKING_LEVEL`（仅 `MINIMAL` / `MEDIUM` / `HIGH`，默认 `MEDIUM`，不支持 `LOW`）与 `GEMINI_IMAGE_SIZE`（当前仅支持 `1K`）。若曾显式配置这两个变量，回滚模型前请一并清除，避免上游参数不兼容。

### 可选变量（邮箱魔法链接登录）
- `RESEND_API_KEY` - Resend邮件服务API密钥
- `EMAIL_FROM` - 发件人邮箱地址（支持裸邮箱如 `noreply@snapthere.app`，运行时自动补齐 `SnapThere` 发件人显示名；也支持显式格式 `SnapThere <noreply@snapthere.app>`）

> 未配置邮件服务时，应用仍可正常构建和启动，邮箱魔法链接登录不可用，Google/Twitter 登录不受影响。

## 部署前检查
运行以下命令进行部署前检查：
```bash
node scripts/pre-deploy-check.js
```

## OAuth配置
- Google OAuth: 参考 `docs/oauth/GOOGLE_OAUTH_SETUP.md`
- Twitter OAuth: 参考 `docs/oauth/TWITTER_OAUTH_SETUP.md`

## 邮件服务配置
项目使用Resend作为邮件服务提供商，用于发送魔法链接登录邮件。

### 配置步骤
1. 访问 [Resend官网](https://resend.com/) 注册账户
2. 在控制台中创建API密钥
3. 配置发件人域名（可选，用于自定义发件人地址）
4. 将API密钥设置为环境变量 `RESEND_API_KEY`
5. 设置发件人邮箱地址 `EMAIL_FROM`

### 注意事项
- 如果不配置邮件服务，魔法链接登录功能将不可用
- 建议在生产环境中使用已验证的域名作为发件人地址
- 详细配置指南请参考 `docs/services/EMAIL_SERVICE_GUIDE.md`

## 部署状态

### ✅ 已完成配置
- [x] GitHub 仓库连接
- [x] Vercel 项目设置
- [x] 所有必需环境变量配置
- [x] 邮件服务配置 (RESEND_API_KEY, EMAIL_FROM)
- [x] OAuth 回调 URL 配置
- [x] 构建配置优化 (移除 Turbopack)
- [x] NextAuth 导入问题修复

### 🚀 最新部署
- **时间**: 2024年1月24日
- **状态**: 准备就绪
- **环境变量**: 已完整配置
- **构建**: 本地测试通过

## 数据库
使用Prisma进行数据库管理，部署前确保运行迁移：
```bash
npx prisma migrate deploy
```

## 域名运维与外部平台品牌收敛
当前对外唯一生产域名为 `https://snapthere.app`。DNS、HTTPS、环境变量、OAuth、验证、回滚以及 GitHub / Vercel / 研发平台外部资产收敛清单请参考
`docs/deployment/DOMAIN_MIGRATION_GUIDE.md`（域名运维与品牌收敛指南）。

## 相关文档
- [Vercel部署详细步骤](docs/deployment/DEPLOY_TO_VERCEL.md)
- [域名运维与迁移指南](docs/deployment/DOMAIN_MIGRATION_GUIDE.md)
- [Google OAuth配置](docs/oauth/GOOGLE_OAUTH_SETUP.md)
- [Twitter OAuth配置](docs/oauth/TWITTER_OAUTH_SETUP.md)
- [邮件服务配置](docs/services/EMAIL_SERVICE_GUIDE.md)