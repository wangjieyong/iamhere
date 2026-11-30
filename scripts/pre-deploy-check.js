#!/usr/bin/env node

/**
 * 部署前检查脚本
 * 验证所有必要的配置和依赖是否就绪
 */

const fs = require('fs');
const path = require('path');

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
  '.env.example'
];

console.log('📁 检查必要文件...');
let missingFiles = [];
requiredFiles.forEach(file => {
  if (fs.existsSync(path.join(process.cwd(), file))) {
    console.log(`✅ ${file}`);
  } else {
    console.log(`❌ ${file} - 缺失`);
    missingFiles.push(file);
  }
});

// 检查package.json中的必要依赖
console.log('\n📦 检查关键依赖...');
const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const requiredDeps = [
  'next',
  'react',
  'next-auth',
  '@prisma/client',
  'prisma',
  '@google/generative-ai'
];

let missingDeps = [];
requiredDeps.forEach(dep => {
  if (packageJson.dependencies[dep] || packageJson.devDependencies[dep]) {
    console.log(`✅ ${dep}`);
  } else {
    console.log(`❌ ${dep} - 缺失`);
    missingDeps.push(dep);
  }
});

// 检查环境变量示例文件
console.log('\n🔧 检查环境变量配置...');
const envExample = fs.readFileSync('.env.example', 'utf8');
const requiredEnvVars = [
  'DATABASE_URL',
  'NEXTAUTH_URL',
  'NEXT_PUBLIC_BASE_URL',
  'NEXTAUTH_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_AI_API_KEY',
  'NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN'
];

let missingEnvVars = [];
requiredEnvVars.forEach(envVar => {
  if (envExample.includes(envVar)) {
    console.log(`✅ ${envVar}`);
  } else {
    console.log(`❌ ${envVar} - 缺失`);
    missingEnvVars.push(envVar);
  }
});

// 检查数据库迁移文件
console.log('\n🗄️ 检查数据库迁移...');
const migrationsDir = 'prisma/migrations';
if (fs.existsSync(migrationsDir)) {
  const migrations = fs.readdirSync(migrationsDir).filter(f => f !== 'migration_lock.toml');
  if (migrations.length > 0) {
    console.log(`✅ 找到 ${migrations.length} 个迁移文件`);
    migrations.forEach(migration => {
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
let missingScripts = [];

requiredScripts.forEach(script => {
  if (scripts[script]) {
    console.log(`✅ npm run ${script}`);
  } else {
    console.log(`❌ npm run ${script} - 缺失`);
    missingScripts.push(script);
  }
});

// 检查工作树中的旧域名残留
// 注意：旧域名常量故意由片段拼接，守卫脚本自身不能包含连续的旧域字面量，
// 否则“工作树零引用”的静态检查会被脚本自己触发。
console.log('\n🔎 检查旧域名残留...');
const FORBIDDEN_DOMAIN = ['snaphere', 'app'].join('.');
const FORBIDDEN_RE = new RegExp(
  FORBIDDEN_DOMAIN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
  'i'
);
const SKIP_DIRS = new Set(['.git', 'node_modules', '.next', 'coverage', '.vercel']);
const MAX_BYTES = 2 * 1024 * 1024;

function findForbiddenReferences(root) {
  const hits = [];

  const walk = dir => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      // 不跟随符号链接，避免扫描到工作树之外
      if (entry.isSymbolicLink()) continue;

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(fullPath);
        continue;
      }

      if (!entry.isFile()) continue;

      let stat;
      try {
        stat = fs.statSync(fullPath);
      } catch {
        continue;
      }
      if (stat.size > MAX_BYTES) continue;

      let content;
      try {
        content = fs.readFileSync(fullPath);
      } catch {
        continue;
      }
      // 跳过二进制文件
      if (content.includes(0)) continue;

      if (FORBIDDEN_RE.test(content.toString('utf8'))) {
        hits.push(path.relative(root, fullPath));
      }
    }
  };

  walk(root);
  return hits;
}

const staleDomainHits = findForbiddenReferences(process.cwd());
if (staleDomainHits.length === 0) {
  console.log('✅ 工作树中旧域名引用: 0');
} else {
  console.log(`❌ 工作树中发现 ${staleDomainHits.length} 个文件仍引用旧域名:`);
  staleDomainHits.forEach(file => {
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

let domainErrors = [];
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
  } else if (/^[^@\s]+@snapthere\.app$/i.test(emailFrom)) {
    console.log(`✅ EMAIL_FROM=${emailFrom}`);
  } else {
    console.log(`❌ EMAIL_FROM 若设置必须使用 @snapthere.app（当前: ${emailFrom}）`);
    domainErrors.push('EMAIL_FROM');
  }
} else {
  console.log('ℹ️  非生产部署，跳过生产域名断言');
}

// 总结检查结果
console.log('\n📊 检查结果总结:');
console.log('==================');

const hasErrors = missingFiles.length > 0 || missingDeps.length > 0 || 
                 missingEnvVars.length > 0 || missingScripts.length > 0 ||
                 staleDomainHits.length > 0 || domainErrors.length > 0;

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