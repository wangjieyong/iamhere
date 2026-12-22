# 项目文档

欢迎来到 SnapThere（https://snapthere.app）项目文档中心。这里包含了项目的所有技术文档和配置指南。

## 📋 文档目录

### 项目接手与交付
- [协作约定](../AGENTS.md) · [项目卡](work/project.md) · [接入与换机清单](work/checklist.md)
- [已合并需求与验收对照](work/delivery.md) · [单项任务记录模板](work/record.md)

### 🚀 部署相关
- **[部署指南](../DEPLOYMENT.md)** - 完整的部署配置说明
- **[Vercel部署](deployment/DEPLOY_TO_VERCEL.md)** - Vercel平台部署详细步骤
- **[域名迁移](deployment/DOMAIN_MIGRATION_GUIDE.md)** - 域名迁移操作指南

### 🔐 认证配置
- **[Google OAuth设置](oauth/GOOGLE_OAUTH_SETUP.md)** - Google登录配置
- **[Twitter OAuth设置](oauth/TWITTER_OAUTH_SETUP.md)** - Twitter登录配置

### 🛠️ 服务配置
- **[邮件服务指南](services/EMAIL_SERVICE_GUIDE.md)** - Resend邮件服务配置
- **[GA4集成指南](services/GA4_INTEGRATION_GUIDE.md)** - Google Analytics配置
- **[存储服务指南](services/STORAGE_SERVICES_GUIDE.md)** - 文件存储配置
- **[第三方服务](services/THIRD_PARTY_SERVICES.md)** - 其他第三方服务配置
- **[网络故障排除](services/NETWORK_TROUBLESHOOTING.md)** - 网络问题诊断

## 🔗 快速链接

- [项目主页](../README.md)
- [部署前检查脚本](../scripts/pre-deploy-check.js)
- [环境变量示例](../.env.example)

## 📝 文档维护

如需更新文档，请确保：
1. 保持文档结构的一致性
2. 更新相关的交叉引用链接
3. 验证所有配置步骤的准确性

## 🆘 获取帮助

如果您在配置过程中遇到问题：
1. 首先查看相关的故障排除文档
2. 检查环境变量配置是否正确
3. 运行部署前检查脚本进行诊断
4. 查看项目的 Issues 或联系维护团队