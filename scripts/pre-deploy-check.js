#!/usr/bin/env node

/**
 * 部署前检查脚本
 * 验证所有必要的配置、依赖、旧域名零引用与旧品牌零残留守卫是否就绪
 */

/* eslint-disable @typescript-eslint/no-require-imports -- This CLI is shared with CommonJS tests. */
const fs = require('fs');
const path = require('path');
/* eslint-enable @typescript-eslint/no-require-imports */

const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', 'coverage', '.vercel']);
const BINARY_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.woff',
  '.woff2',
  '.ico',
  '.gif',
  '.avif',
  '.pdf',
  '.zip',
]);
const MAX_BYTES = 2 * 1024 * 1024;

// 注意：旧品牌与旧域名常量故意由片段动态拼接，避免守卫脚本自身触发静态扫描。
const LEGACY_BRAND = ['snap', 'here'].join('');
const FORBIDDEN_DOMAIN = [LEGACY_BRAND, 'app'].join('.');
const LEGACY_REPO_TOKEN = ['iam', 'here'].join('');
const ALLOWED_PERSISTENCE_KEY = [LEGACY_REPO_TOKEN, 'recentLocations.v1'].join('.');
const ALLOWED_PERSISTENCE_FILE = 'src/components/ui/map-selector.tsx';
// This project name is part of the fixed server-side Vercel request contract.
const ANALYTICS_QUERY_FILE = 'src/lib/vercel-website-visits.ts';
const ANALYTICS_PROJECT_DECLARATION = `const PROJECT_ID = '${LEGACY_REPO_TOKEN}'`;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const FORBIDDEN_RE = new RegExp(escapeRegex(FORBIDDEN_DOMAIN), 'i');
const LEGACY_BRAND_RE = new RegExp(escapeRegex(LEGACY_BRAND), 'i');
const LEGACY_REPO_RE = new RegExp(escapeRegex(LEGACY_REPO_TOKEN), 'i');

const BARE_PROD_EMAIL_RE = /^[^@\s<>]+@snapthere\.app$/i;
const DISPLAY_PROD_EMAIL_RE = /^[^<>\r\n]+\s*<[^@\s<>]+@snapthere\.app>$/i;

const LEGACY_BRAND_TARGETS = [
  'src',
  'public',
  'scripts',
  'docs',
  'README.md',
  'DEPLOYMENT.md',
  '.env.example',
  'package.json',
];

const RUNTIME_LEGACY_REPO_TARGETS = ['src', 'public', 'package.json'];

function toPosixRelative(root, fullPath) {
  return path.relative(root, fullPath).split(path.sep).join('/');
}

function isValidProdEmailFrom(raw) {
  const trimmed = String(raw || '').trim();
  return BARE_PROD_EMAIL_RE.test(trimmed) || DISPLAY_PROD_EMAIL_RE.test(trimmed);
}

function readTextFileIfEligible(fullPath) {
  const ext = path.extname(fullPath).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) return null;

  let stat;
  try {
    stat = fs.statSync(fullPath);
  } catch {
    return null;
  }
  if (!stat.isFile() || stat.size > MAX_BYTES) return null;

  let content;
  try {
    content = fs.readFileSync(fullPath);
  } catch {
    return null;
  }
  // 跳过二进制文件
  if (content.includes(0)) return null;

  return content.toString('utf8');
}

function walkFiles(root, targets, onFile) {
  const visit = (fullPath) => {
    let lstat;
    try {
      lstat = fs.lstatSync(fullPath);
    } catch {
      return;
    }

    // 不跟随符号链接，避免扫描到工作树之外
    if (lstat.isSymbolicLink()) return;

    if (lstat.isDirectory()) {
      const baseName = path.basename(fullPath);
      if (fullPath !== root && SKIP_DIRS.has(baseName)) return;

      let entries;
      try {
        entries = fs.readdirSync(fullPath, { withFileTypes: true });
      } catch {
        return;
      }

      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const childPath = path.join(fullPath, entry.name);
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name)) continue;
          visit(childPath);
        } else if (entry.isFile()) {
          onFile(childPath);
        }
      }
      return;
    }

    if (lstat.isFile()) {
      onFile(fullPath);
    }
  };

  for (const target of targets) {
    visit(path.join(root, target));
  }
}

function findForbiddenReferences(root) {
  const hits = [];
  walkFiles(root, ['.'], (fullPath) => {
    const text = readTextFileIfEligible(fullPath);
    if (text === null) return;
    if (FORBIDDEN_RE.test(text)) {
      hits.push(toPosixRelative(root, fullPath));
    }
  });
  return hits.sort();
}

function findLegacyBrandViolations(root) {
  const hits = [];
  walkFiles(root, LEGACY_BRAND_TARGETS, (fullPath) => {
    const text = readTextFileIfEligible(fullPath);
    if (text === null) return;
    if (LEGACY_BRAND_RE.test(text)) {
      hits.push(toPosixRelative(root, fullPath));
    }
  });
  return hits.sort();
}

function hasRuntimeLegacyRepoLeak(relPath, text) {
  const normalizedPath = String(relPath || '').split(path.sep).join('/');
  let inspectedText = text;
  if (normalizedPath === ALLOWED_PERSISTENCE_FILE) {
    inspectedText = text.split(ALLOWED_PERSISTENCE_KEY).join('');
  }
  if (normalizedPath === ANALYTICS_QUERY_FILE) {
    const declaration = new RegExp(`^${escapeRegex(ANALYTICS_PROJECT_DECLARATION)}$`, 'm');
    inspectedText = text.replace(declaration, '');
  }
  return LEGACY_REPO_RE.test(inspectedText);
}

function findRuntimeLegacyRepoViolations(root) {
  const hits = [];
  walkFiles(root, RUNTIME_LEGACY_REPO_TARGETS, (fullPath) => {
    const text = readTextFileIfEligible(fullPath);
    if (text === null) return;
    const relPath = toPosixRelative(root, fullPath);
    if (hasRuntimeLegacyRepoLeak(relPath, text)) {
      hits.push(relPath);
    }
  });
  return hits.sort();
}

function runPreDeployCheck(root = process.cwd()) {
  console.log('🚀 开始部署前检查...\n');

  // 检查必要的文件
  const requiredFiles = [
    'package.json',
    'next.config.ts',
    'prisma/schema.prisma',
    'src/app/layout.tsx',
    'src/lib/auth.ts',
    'src/lib/prisma.ts',
    'DEPLOYMENT.md',
    '.env.example',
  ];

  console.log('📁 检查必要文件...');
  const missingFiles = [];
  requiredFiles.forEach((file) => {
    if (fs.existsSync(path.join(root, file))) {
      console.log(`✅ ${file}`);
    } else {
      console.log(`❌ ${file} - 缺失`);
      missingFiles.push(file);
    }
  });

  // 检查 package.json 中的必要依赖
  console.log('\n📦 检查关键依赖...');
  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const requiredDeps = [
    'next',
    'react',
    'next-auth',
    '@prisma/client',
    'prisma',
    '@google/genai',
  ];

  const missingDeps = [];
  requiredDeps.forEach((dep) => {
    if (
      (packageJson.dependencies && packageJson.dependencies[dep]) ||
      (packageJson.devDependencies && packageJson.devDependencies[dep])
    ) {
      console.log(`✅ ${dep}`);
    } else {
      console.log(`❌ ${dep} - 缺失`);
      missingDeps.push(dep);
    }
  });

  // 检查环境变量示例文件
  console.log('\n🔧 检查环境变量配置...');
  const envExample = fs.readFileSync(path.join(root, '.env.example'), 'utf8');
  const requiredEnvVars = [
    'DATABASE_URL',
    'NEXTAUTH_URL',
    'NEXT_PUBLIC_BASE_URL',
    'NEXTAUTH_SECRET',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'GOOGLE_AI_API_KEY',
    'NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN',
  ];

  const missingEnvVars = [];
  requiredEnvVars.forEach((envVar) => {
    if (envExample.includes(envVar)) {
      console.log(`✅ ${envVar}`);
    } else {
      console.log(`❌ ${envVar} - 缺失`);
      missingEnvVars.push(envVar);
    }
  });

  // 检查数据库迁移文件
  console.log('\n🗄️ 检查数据库迁移...');
  const migrationsDir = path.join(root, 'prisma/migrations');
  if (fs.existsSync(migrationsDir)) {
    const migrations = fs
      .readdirSync(migrationsDir)
      .filter((f) => f !== 'migration_lock.toml');
    if (migrations.length > 0) {
      console.log(`✅ 找到 ${migrations.length} 个迁移文件`);
      migrations.forEach((migration) => {
        console.log(`   - ${migration}`);
      });
    } else {
      console.log('❌ 未找到迁移文件');
    }
  } else {
    console.log('❌ 迁移目录不存在');
  }

  // 检查构建配置
  console.log('\n🔨 检查构建配置...');
  const scripts = packageJson.scripts || {};
  const requiredScripts = ['build', 'start', 'dev'];
  const missingScripts = [];

  requiredScripts.forEach((script) => {
    if (scripts[script]) {
      console.log(`✅ npm run ${script}`);
    } else {
      console.log(`❌ npm run ${script} - 缺失`);
      missingScripts.push(script);
    }
  });

  // 检查工作树中的旧域名残留
  console.log('\n🔎 检查旧域名残留...');
  const staleDomainHits = findForbiddenReferences(root);
  if (staleDomainHits.length === 0) {
    console.log('✅ 工作树中旧域名引用: 0');
  } else {
    console.log(`❌ 工作树中发现 ${staleDomainHits.length} 个文件仍引用旧域名:`);
    staleDomainHits.forEach((file) => {
      console.log(`   - ${file}`);
    });
  }

  // 检查规则 A：全仓旧品牌名零残留
  console.log('\n🏷️ 检查旧品牌名残留（规则 A）...');
  const legacyBrandHits = findLegacyBrandViolations(root);
  if (legacyBrandHits.length === 0) {
    console.log('✅ 旧品牌名残留文件: 0');
  } else {
    console.log(`❌ 发现 ${legacyBrandHits.length} 个文件存在旧品牌名残留:`);
    legacyBrandHits.forEach((file) => {
      console.log(`   - ${file}`);
    });
  }

  // 检查规则 B：运行态与工程清单历史仓库标识零泄漏（精确白名单放行历史持久化键）
  console.log('\n🛡️ 检查运行态历史标识残留（规则 B）...');
  const legacyRepoHits = findRuntimeLegacyRepoViolations(root);
  if (legacyRepoHits.length === 0) {
    console.log('✅ 运行态历史标识泄漏文件: 0');
  } else {
    console.log(`❌ 发现 ${legacyRepoHits.length} 个文件存在未加白的历史标识残留:`);
    legacyRepoHits.forEach((file) => {
      console.log(`   - ${file}`);
    });
  }

  // 生产部署域名断言
  // 仅在 Vercel Production 构建或显式 REQUIRE_PROD_DOMAIN=true 时校验，
  // 避免本地/预览环境未设置生产域名时误报。
  console.log('\n🌐 检查生产域名配置...');
  const isProdDeploy =
    process.env.VERCEL_ENV === 'production' ||
    process.env.REQUIRE_PROD_DOMAIN === 'true';
  const EXPECTED_BASE_URL = 'https://snapthere.app';

  const domainErrors = [];
  if (isProdDeploy) {
    console.log(`   生产域名期望值: ${EXPECTED_BASE_URL}`);

    [
      ['NEXTAUTH_URL', process.env.NEXTAUTH_URL],
      ['NEXT_PUBLIC_BASE_URL', process.env.NEXT_PUBLIC_BASE_URL],
    ].forEach(([name, actual]) => {
      if (actual === EXPECTED_BASE_URL) {
        console.log(`✅ ${name}=${actual}`);
      } else {
        console.log(`❌ ${name} 必须精确等于 ${EXPECTED_BASE_URL}（当前: ${actual || '未设置'}）`);
        domainErrors.push(name);
      }
    });

    const emailFrom = process.env.EMAIL_FROM;
    if (!emailFrom) {
      console.log('⚠️  EMAIL_FROM 未设置（邮箱登录为 P1，允许通过）');
    } else if (isValidProdEmailFrom(emailFrom)) {
      console.log(`✅ EMAIL_FROM=${emailFrom}`);
    } else {
      console.log(
        `❌ EMAIL_FROM 若设置必须使用 @snapthere.app（裸邮箱或 "Display Name <user@snapthere.app>"，当前: ${emailFrom}）`
      );
      domainErrors.push('EMAIL_FROM');
    }
  } else {
    console.log('ℹ️  非生产部署，跳过生产域名断言');
  }

  // 总结检查结果
  console.log('\n📊 检查结果总结:');
  console.log('==================');

  const hasErrors =
    missingFiles.length > 0 ||
    missingDeps.length > 0 ||
    missingEnvVars.length > 0 ||
    missingScripts.length > 0 ||
    staleDomainHits.length > 0 ||
    legacyBrandHits.length > 0 ||
    legacyRepoHits.length > 0 ||
    domainErrors.length > 0;

  if (hasErrors) {
    console.log('❌ 发现问题，需要修复:');

    if (missingFiles.length > 0) {
      console.log(`\n缺失文件: ${missingFiles.join(', ')}`);
    }

    if (missingDeps.length > 0) {
      console.log(`\n缺失依赖: ${missingDeps.join(', ')}`);
      console.log('运行: npm install ' + missingDeps.join(' '));
    }

    if (missingEnvVars.length > 0) {
      console.log(`\n缺失环境变量: ${missingEnvVars.join(', ')}`);
      console.log('请更新 .env.example 文件');
    }

    if (missingScripts.length > 0) {
      console.log(`\n缺失脚本: ${missingScripts.join(', ')}`);
      console.log('请更新 package.json 文件');
    }

    if (staleDomainHits.length > 0) {
      console.log(`\n旧域名残留文件: ${staleDomainHits.join(', ')}`);
      console.log('请清理旧域名引用后重新运行检查');
    }

    if (legacyBrandHits.length > 0) {
      console.log(`\n旧品牌名残留文件: ${legacyBrandHits.join(', ')}`);
      console.log('请将产品品牌统一为 SnapThere 后重新运行检查');
    }

    if (legacyRepoHits.length > 0) {
      console.log(`\n运行态历史标识残留文件: ${legacyRepoHits.join(', ')}`);
      console.log('请清理未加白的历史标识后重新运行检查');
    }

    if (domainErrors.length > 0) {
      console.log(`\n生产域名配置错误: ${domainErrors.join(', ')}`);
      console.log(`请将 NEXTAUTH_URL / NEXT_PUBLIC_BASE_URL 设置为 ${EXPECTED_BASE_URL}`);
    }

    console.log('\n请修复上述问题后重新运行检查。');
    process.exit(1);
  } else {
    console.log('✅ 所有检查通过！');
    console.log('\n🎉 项目已准备好部署到生产环境！');
    console.log('\n下一步:');
    console.log('1. 确保所有环境变量在部署平台中正确配置');
    console.log('2. 运行数据库迁移: npx prisma migrate deploy');
    console.log('3. 测试生产构建: npm run build');
    console.log('4. 部署到Vercel或其他平台');

    process.exit(0);
  }
}

if (require.main === module) {
  runPreDeployCheck();
}

module.exports = {
  isValidProdEmailFrom,
  findForbiddenReferences,
  findLegacyBrandViolations,
  findRuntimeLegacyRepoViolations,
  hasRuntimeLegacyRepoLeak,
  runPreDeployCheck,
};
