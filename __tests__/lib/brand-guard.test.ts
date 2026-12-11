/**
 * @jest-environment node
 */

import fs from 'fs';
import path from 'path';
import sharp from 'sharp';
import nextConfig from '@/../next.config';
import { translations } from '@/lib/i18n';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const preDeployCheck = require('../../scripts/pre-deploy-check');

const REPO_ROOT = process.cwd();
const LEGACY_BRAND = ['snap', 'here'].join('');
const LEGACY_REPO = ['iam', 'here'].join('');
const PERSISTENCE_KEY = `${LEGACY_REPO}.recentLocations.v1`;

describe('SnapThere brand consistency & static regression guards', () => {
  it('Rule A: reports zero legacy brand violations across code, public text, scripts, docs, and package metadata', () => {
    expect(preDeployCheck.findLegacyBrandViolations(REPO_ROOT)).toEqual([]);
  });

  it('Rule B: reports zero runtime legacy repository identifier leaks outside the exact persistence key whitelist', () => {
    expect(preDeployCheck.findRuntimeLegacyRepoViolations(REPO_ROOT)).toEqual([]);
  });

  it('Rule B negative check: detects unwhitelisted legacy repository leaks even inside map-selector.tsx', () => {
    expect(
      preDeployCheck.hasRuntimeLegacyRepoLeak(
        'src/components/ui/map-selector.tsx',
        `const RECENT_LOCATIONS_KEY = '${PERSISTENCE_KEY}';`
      )
    ).toBe(false);

    expect(
      preDeployCheck.hasRuntimeLegacyRepoLeak(
        'src/components/ui/map-selector.tsx',
        `const RECENT_LOCATIONS_KEY = '${PERSISTENCE_KEY}'; const title = '${LEGACY_REPO}';`
      )
    ).toBe(true);

    expect(
      preDeployCheck.hasRuntimeLegacyRepoLeak(
        'src/app/page.tsx',
        `const key = '${PERSISTENCE_KEY}';`
      )
    ).toBe(true);
  });

  it('preserves the localStorage persistence key in map-selector.tsx without renaming', () => {
    const mapSelectorSource = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/ui/map-selector.tsx'),
      'utf8'
    );
    expect(mapSelectorSource).toContain(`'${PERSISTENCE_KEY}'`);
  });

  it('validates production EMAIL_FROM for both bare addresses and RFC 5322 display names', () => {
    expect(preDeployCheck.isValidProdEmailFrom('noreply@snapthere.app')).toBe(true);
    expect(preDeployCheck.isValidProdEmailFrom('SnapThere <noreply@snapthere.app>')).toBe(true);
    expect(preDeployCheck.isValidProdEmailFrom('SnapThere Support <support@snapthere.app>')).toBe(true);

    expect(preDeployCheck.isValidProdEmailFrom('')).toBe(false);
    expect(preDeployCheck.isValidProdEmailFrom('   ')).toBe(false);
    expect(preDeployCheck.isValidProdEmailFrom('<noreply@snapthere.app>')).toBe(false);
    expect(preDeployCheck.isValidProdEmailFrom('noreply@example.com')).toBe(false);
    expect(preDeployCheck.isValidProdEmailFrom('SnapThere <noreply@example.com>')).toBe(false);
    expect(preDeployCheck.isValidProdEmailFrom('SnapThere <no reply@snapthere.app>')).toBe(false);
    expect(preDeployCheck.isValidProdEmailFrom('SnapThere <noreply@snapthere.app> extra')).toBe(false);
  });

  it('ships a valid 1200x630 JPEG OG cover image within the expected byte budget', async () => {
    const ogPath = path.join(REPO_ROOT, 'public/og-image.jpg');
    const stat = fs.statSync(ogPath);
    const meta = await sharp(ogPath).metadata();

    expect(meta.format).toBe('jpeg');
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
    expect(stat.size).toBeGreaterThanOrEqual(20 * 1024);
    expect(stat.size).toBeLessThanOrEqual(200 * 1024);
  });

  it('provides public/llms.txt pointing to SnapThere and https://snapthere.app with zero legacy tokens', () => {
    const llmsPath = path.join(REPO_ROOT, 'public/llms.txt');
    const content = fs.readFileSync(llmsPath, 'utf8');

    expect(content).toContain('# SnapThere');
    expect(content).toContain('https://snapthere.app');
    expect(content.toLowerCase()).not.toContain(LEGACY_BRAND);
    expect(content.toLowerCase()).not.toContain(LEGACY_REPO);
  });

  it('configures X-Robots-Tag: noindex, nofollow for *.vercel.app hosts in next.config.ts', async () => {
    expect(typeof nextConfig.headers).toBe('function');
    const headerRules = await nextConfig.headers!();
    const vercelRule = headerRules.find((rule) =>
      rule.has?.some((cond) => cond.type === 'host' && cond.value === '.+\\.vercel\\.app')
    );

    expect(vercelRule).toBeDefined();
    expect(vercelRule?.source).toBe('/:path*');
    expect(vercelRule?.headers).toContainEqual({
      key: 'X-Robots-Tag',
      value: 'noindex, nofollow',
    });
  });

  it('keeps all zh and en i18n dictionary values free of legacy brand or repository names', () => {
    const legacyBrandRe = new RegExp(LEGACY_BRAND, 'i');
    const legacyRepoRe = new RegExp(LEGACY_REPO, 'i');

    for (const locale of ['zh', 'en'] as const) {
      for (const [key, value] of Object.entries(translations[locale])) {
        expect({ locale, key, hasLegacyBrand: legacyBrandRe.test(value) }).toEqual({
          locale,
          key,
          hasLegacyBrand: false,
        });
        expect({ locale, key, hasLegacyRepo: legacyRepoRe.test(value) }).toEqual({
          locale,
          key,
          hasLegacyRepo: false,
        });
      }
    }
  });
});
