# 域名运维与迁移指南（当前域名：`snapthere.app`）

> 本文是 SnapThere（`https://snapthere.app`）访问域名切换、外部平台品牌收敛与日常运维的唯一权威手册。
> 适用范围：生产域名 `snapthere.app`（apex）与 `www.snapthere.app` 的 DNS、HTTPS、
> 部署平台绑定、环境变量、OAuth/邮件等外部控制台配置，以及验证与回滚。
>
> 历史背景：项目原访问域名（以下简称“旧域名”）已过期且不再续费，按产品决策**不做 301
> 跳转、不做兼容、不把旧域名作为回滚目标**。本文所有回滚路径只依赖当前域名或备用
> `*.vercel.app` 域名。

## 1. 适用范围与前置条件

| 项 | 要求 | 负责人 |
|---|---|---|
| 域名所有权 | `snapthere.app` 已在注册商购买并开启自动续费、注册商锁、2FA | 项目所有者 |
| DNS 管理权限 | 可修改 apex `A`/`ALIAS`、`www` `CNAME`、TTL | 运维 |
| Vercel 权限 | 可管理 Domains、Production/Preview 环境变量、Promotion | 运维 |
| OAuth 权限 | Google Cloud Console、Twitter Developer Portal 管理权限 | 账号持有人 |
| 邮件权限 | Resend 账号与发件域 DNS 记录管理权限（P1，可延后） | 邮件管理员 |
| 回滚窗口 | 明确起止时间与 Vercel 权限待命人 | 研发 + 运维 |

研发不代替注册商/DNS/Vercel/OAuth/Resend 控制台操作；控制台证据（截图/导出）由对应负责人提供。

## 2. DNS 与 TLS

1. 在 Vercel 项目 Settings → Domains 添加 `snapthere.app`（apex）与 `www.snapthere.app`。
2. **以 Vercel 控制台当前显示的记录值为准**配置 DNS，不要在文档或工单里写死 IP/CNAME：
   - apex 使用控制台给出的 `A` 记录（或 `ALIAS`/`ANAME`，取决于 DNS 服务商能力）；
   - `www` 使用控制台给出的 `CNAME` 目标。
3. DNS 服务商代理状态：按 Vercel 要求选择（通常为“仅 DNS / DNS Only”），避免代理层拦截证书签发。
4. 切流前把 TTL 降到 ≤300s，便于快速回退。
5. 在 Vercel 等待两个域名都显示 **Valid Configuration**，证书状态为有效。
6. `www` 通过 Vercel 域名设置 308 跳转到 apex；HTTP 自动跳 HTTPS；HSTS 由平台默认提供。

> 证书未 Valid 之前不要切换生产环境变量，也不要宣布切流完成。

## 3. 环境变量

| 变量 | Production | Preview | 说明 |
|---|---|---|---|
| `NEXTAUTH_URL` | `https://snapthere.app` | 该 Preview 的独立 URL | 无尾斜杠、无 `www`、必须 `https` |
| `NEXT_PUBLIC_BASE_URL` | `https://snapthere.app` | 该 Preview 的独立 URL | **构建期内联**；`metadataBase` 与 OG 绝对 URL 使用 |
| `EMAIL_FROM` | `noreply@snapthere.app` 或 `SnapThere <noreply@snapthere.app>` | 可空或测试地址 | 必须与 Resend 已验证发件域一致（P1）；裸邮箱发送时会自动补齐 `SnapThere` 显示名 |
| `NEXTAUTH_SECRET` | 保持现有强随机值 | 独立值 | 只记录“已设置”，不写入文档/工单 |
| `DATABASE_URL`、OAuth、Mapbox、Gemini 等 | 保持现有值 | 独立/测试值 | 本次不更换账号主体 |

要点：

- `NEXT_PUBLIC_*` 在 `next build` 时被内联，**只改运行时变量不生效**，必须重新构建/部署。
- Preview 不得复用 Production 的 `NEXTAUTH_URL` / `NEXT_PUBLIC_BASE_URL`。
- 本地继续使用 `http://localhost:3000`。
- 生产值缺失或仍为 localhost/`http://`/`www`/旧域名时，`npm run build` 的 `prebuild`
  守卫（`scripts/pre-deploy-check.js`）会失败，阻止静默上线。
- 确认 Vercel 项目 Settings → Build & Development Settings 的 Build Command 未被覆盖为
  `next build`；仓库 `vercel.json` 已设为 `npm run build`，以触发 `prebuild` 守卫。

## 4. OAuth 回调

切流前**先添加新域**，并保留 `http://localhost:3000` 供本地开发；观察窗口结束后再移除旧域名条目。

### Google Cloud Console

- Authorized redirect URI：`https://snapthere.app/api/auth/callback/google`
- Authorized JavaScript origin：`https://snapthere.app`
- 保留：`http://localhost:3000/api/auth/callback/google`、`http://localhost:3000`

### Twitter Developer Portal

- Callback URL：`https://snapthere.app/api/auth/callback/twitter`
- Website URL：`https://snapthere.app`
- Terms of Service / Privacy Policy：指向新域对应页面（若已配置）

不重建 OAuth 应用、不更换 Client ID/Secret。

## 5. Resend 发件域（P1）

1. 在 Resend 添加并验证 `snapthere.app`，按控制台给出的值配置 SPF、DKIM、DMARC。
2. 发件地址必须与 `EMAIL_FROM`（`noreply@snapthere.app`）一致。
3. 发送测试邮件并确认 delivered，再放开邮箱登录验证。
4. 未完成验证时允许发布，但必须在发布说明中标注邮箱登录为 P1/未验证；Google/Twitter 登录不受影响。

## 6. 其他第三方

| 服务 | 检查项 |
|---|---|
| Mapbox | token 的 URL 限制包含 `https://snapthere.app`；配额正常；`/create` 地图可用 |
| GA4 / 分析 | 若启用，数据流 URL/域名白名单含新域；未启用标 N/A |
| Vercel Analytics | 无需额外域名配置，确认无旧域过滤规则 |
| Vercel Domains | 只保留新域与必要的 `*.vercel.app`；旧域绑定已移除 |

## 7. 切流步骤

| # | 步骤 | 检查点 | 回退点 |
|---:|---|---|---|
| 1 | 降低 DNS TTL（≤300s） | 查询结果 TTL 已生效 | 恢复原 TTL |
| 2 | Vercel 添加新域并配置 DNS | 两个域名 Valid Configuration | 删除新域绑定 |
| 3 | 等待证书 Valid | 证书主机名/链有效 | 排查 DNS，不继续 |
| 4 | 配置 Production/Preview 环境变量 | 变量值精确匹配第 3 节 | 恢复旧变量值（只能是新域/备用域） |
| 5 | Google/Twitter 添加新回调并保留 localhost | 保存成功 | 移除新增条目 |
| 6 | 部署新版本（`npm run build`） | 构建日志显示 pre-deploy 通过 | Promote 上一可用 deployment（或按第 9 节 L1 重建） |
| 7 | Resend 验证新发件域、发送测试邮件 | Verified + delivered（P1） | 暂时停用邮箱登录，保留 OAuth 登录 |
| 8 | 冒烟：`/api/health`、首页、登录、地图、生成、分享页 | 全部 P0 通过 | 触发第 9 节回滚 |
| 9 | 观察窗口后再移除旧域 OAuth/Vercel 残留条目与旧 DNS 记录 | 旧域不再解析到应用 | 旧域名本身不可恢复（已过期） |

## 8. 验证命令

```bash
# DNS 解析（以实际配置为准）
dig +short snapthere.app
dig +short www.snapthere.app

# HTTPS 状态与证书
curl -sS -o /dev/null -w 'code=%{http_code} tls=%{ssl_verify_result} time=%{time_total}\n' \
  https://snapthere.app
curl -sSI https://snapthere.app | grep -iE '^(HTTP/|strict-transport-security|location)'
openssl s_client -servername snapthere.app -connect snapthere.app:443 </dev/null 2>/dev/null \
  | grep -E 'Verify return code|subject=|issuer='

# HTTP → HTTPS、www → apex
curl -sSI http://snapthere.app | grep -iE '^(HTTP/|location)'
curl -sSI https://www.snapthere.app | grep -iE '^(HTTP/|location)'

# 健康检查
curl -sS -o /dev/null -w 'health=%{http_code}\n' https://snapthere.app/api/health

# metadata：应出现新域，不应出现 localhost
curl -sS https://snapthere.app | grep -oE 'https://snapthere\.app[^"<> ]*' | sort -u

# 分享页：存在 id 返回 200，不存在返回 404，且含 noindex
curl -sS -o /dev/null -w 'share=%{http_code}\n' https://snapthere.app/gallery/<id>
curl -sS -o /dev/null -w 'unknown=%{http_code}\n' https://snapthere.app/gallery/does-not-exist
curl -sS https://snapthere.app/gallery/<id> | grep -iE 'noindex|nofollow'

# CORS 预检（默认 `*`，至少不能包含旧域名）
curl -sSI -X OPTIONS 'https://snapthere.app/api/health' \
  -H 'Origin: https://snapthere.app' -H 'Access-Control-Request-Method: GET' \
  | grep -iE '^(HTTP/|access-control-allow-origin)'
```

手工验收：

| 场景 | 步骤 | 期望 |
|---|---|---|
| Google 登录 | 无痕打开新域 → 登录 → Google | 回调 200，无 `redirect_uri_mismatch` |
| Twitter 登录 | 同上选 Twitter | 回调成功 |
| 邮箱（P1） | 输入邮箱 → 收信 → 点击 | 邮件链接 host 为新域；未验证时标注 blocked |
| 地图 | `/create` 搜索地点、选点 | 地图与 Mapbox 请求正常 |
| 生成 | 上传照片 + 选点 → 生成 | `POST /api/generate` 200，返回受控图片 URL |
| 分享 | 图库分享/复制 → 无痕打开 | URL host 为新域、200、未知 id 404、无 PII |

## 9. 回滚

**边界**：旧域名已过期且不续费，任何“恢复旧域名”的方案都无效。回滚目标只有：
上一可用代码/部署 + 当前新域，或备用 `*.vercel.app`。

触发条件（任一满足）：

- 新域 `/api/health` 连续 10 分钟非 200，或首页 5xx >5%；
- TLS 证书无效，或证书签发等待超过 2 小时；
- Google/Twitter 登录大面积失败（>20% 或全部用户）；
- 图片生成/分享页 P0 功能不可用，且 15 分钟内无法修复；
- DNS 解析错误或解析到非预期目标。

### L1 代码/部署回滚（RTO ≤15 min）

1. 宣布事件，冻结合并/部署。
2. 选择上一可用 deployment：
   - 若该 deployment **构建时**已使用 `NEXT_PUBLIC_BASE_URL=https://snapthere.app`，直接
     Promote to Production；
   - 否则用上一提交 + 当前新域环境变量重新构建部署，不能只 Promote。
3. 保持域名 `snapthere.app` 不变。
4. 验证 `/api/health` 200、首页 200、登录可用。
5. 观察 30 分钟并记录时间线与根因。

### L2 配置回滚（环境变量导致，RTO ≤15 min）

1. 恢复切流前的非域名变量（`DATABASE_URL`、`NEXTAUTH_SECRET`、第三方 key 等），secret 不写入工单。
2. `NEXTAUTH_URL` / `NEXT_PUBLIC_BASE_URL` 必须指向当前可用域名（新域或备用 `*.vercel.app`），
   **不得恢复旧域名值**。
3. 重新构建/部署（`NEXT_PUBLIC_BASE_URL` 构建期内联）。
4. 验证 health、首页、登录。

### L3 域名/DNS/TLS 兜底（新域本身不可用，RTO ≤60 min）

1. **前置解除重定向（关键）**：若此前已在 Vercel Domains 将 `iamhere.vercel.app`（或改名后的 `snapthere.vercel.app`）配置为 308/301 重定向至 `https://snapthere.app`，必须先在 Vercel `Project Settings → Domains` 中临时取消该重定向，否则回滚流量会再次跳回故障主域形成死循环。
2. 确认 Vercel 默认域名（如 `<project>.vercel.app`）仍可访问；否则绑定临时 `*.vercel.app` 域名。
3. 将 `NEXTAUTH_URL` / `NEXT_PUBLIC_BASE_URL` 临时指向该域名并重新构建部署。
4. 同步更新 Google/Twitter 回调；邮件可暂缓。
5. 公告临时地址；主域修复后切回并恢复 `*.vercel.app` 重定向策略。

### L4 放弃新域（极端，需产品/运维负责人决策）

重新选域并重走本需求流程；旧域名仍不可恢复。

回滚演练：切流前至少完成一次 L1 演练（预发或低峰窗口），记录从决策到 `/api/health`
恢复的时间，确认他人在只读本文时也能执行。

## 10. 观察与复盘

- 每日：`/api/health`、5xx、OAuth callback 4xx、邮件送达率、生成失败率、证书剩余天数。
- 建议告警：证书 <14 天、DNS 解析失败、首页 5xx、OAuth callback 4xx 比例、分享页 404 异常升高。
- 第 7 天复盘：工作树与外部控制台是否仍有旧域名引用；是否达到退出观察条件。
- 发布说明必须包含：新地址、旧域名状态（已过期/不续费/不 301）、登录影响（host-only
  Cookie 导致需重新登录）、未完成项（如 Resend P1）、回滚窗口与联系人、观察期。

## 11. 外部平台品牌收敛操作清单（GitHub / Vercel / LoopForge）

> 以下操作涉及外部 SaaS 控制台权限，需由仓库管理员与运维人员按以下 4 个阶段人工执行，严禁跳过时序红线。

### 阶段一：GitHub About 信息更新（低风险，可随时执行）

在 GitHub 仓库主页右侧 `About` 设置中更新：
- **Website / Homepage**：由 `https://iamhere.vercel.app` 更新为 `https://snapthere.app`
- **Description**：`SnapThere — AI real-location travel photography. One selfie, photographed anywhere on Earth.`

### 阶段二：Vercel 域名收敛与项目重命名（建议在品牌统一代码上线后执行）

1. **`iamhere.vercel.app` 入口收敛**：
   - 应用代码已在 `next.config.ts` 中为所有 `*.vercel.app` 主机返回 `X-Robots-Tag: noindex, nofollow`，并在首页输出 `canonical: https://snapthere.app`，彻底阻断搜索引擎重复收录；
   - 在 Vercel `Project Settings → Domains` 中，将 `iamhere.vercel.app` 配置为 **308/301 重定向至 `https://snapthere.app`**；
   - 若未来触发第 9 节 L3 应急回滚，务必先解除此重定向再切回 `*.vercel.app`。
2. **Vercel 项目重命名（`iamhere` → `snapthere`，可选）**：
   - 重命名仅改变控制台显示名与默认子域（变为 `snapthere.vercel.app`），不影响已绑定的自定义主域 `snapthere.app`、生产环境变量与历史 Deployment；
   - 若执行重命名，需将新默认子域 `snapthere.vercel.app` 同步按相同规则设为 308/301 重定向至 `https://snapthere.app`。

### 阶段三：GitHub 仓库重命名（`wangjieyong/iamhere` → `wangjieyong/snapthere`）

> **时序红线**：必须在所有在途 PR 与自动化流水线任务合入并结束后再执行改名，避免冻结了 `cloneUrl` 的任务推送或合并失败。

改名前后五项必查清单：
1. **Vercel Git 绑定**：进入 Vercel `Settings → Git` 确认 Connected Git Repository 已跟随至 `wangjieyong/snapthere`，并触发一次 Preview 构建验证 Webhook 正常。
2. **LoopForge 仓库配置**：同步更新平台 `repositories` 中的 `cloneUrl`（`https://github.com/wangjieyong/snapthere.git`）与 `webUrl`（`https://github.com/wangjieyong/snapthere`）。
3. **GitHub 分支保护与 CI 检查**：确认 `main` 分支保护规则、Required Status Checks（`Type, Test, Deploy-Guard & Build`）及 Actions 权限未丢失。
4. **第三方 OAuth / 发件域 / Mapbox 核验**：Google Cloud Console、Twitter Developer Portal、Mapbox URL 限制与 Resend 发件域均绑定 `https://snapthere.app`，与 GitHub 仓库名解耦，无需重置密钥。
5. **本地开发机远端更新**：执行 `git remote set-url origin https://github.com/wangjieyong/snapthere.git`。

### 阶段四：内部研发平台（LoopForge）显示名对齐（可选，低风险）

- 仅将项目**显示名称（Display Name）**从历史旧称调整为 `SnapThere`；
- **严禁修改内部 `projectId`**，确保历史需求单据、流水线记录与审计日志关联不断裂。

### 生产不可变红线提醒

- 严禁重命名生产数据库实例、数据库名（`DATABASE_URL`）或变更既有表结构；
- 严禁修改客户端既有 `localStorage` 持久化键（最近使用地点），避免老用户丢失本地偏好。
