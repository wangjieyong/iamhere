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
const LEGACY_DOMAIN = [LEGACY_BRAND, 'app'].join('.');
const LEGACY_REPO = ['iam', 'here'].join('');
const PERSISTENCE_KEY = `${LEGACY_REPO}.recentLocations.v1`;

const PUBLIC_PAGE_URLS = [
  'https://snapthere.app/',
  'https://snapthere.app/terms',
  'https://snapthere.app/privacy',
  'https://snapthere.app/contact',
] as const;

function parseLlmsSections(content: string): {
  lines: string[];
  headings: Array<{ level: number; title: string; lineIndex: number }>;
  sections: Map<string, string[]>;
} {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const headings: Array<{ level: number; title: string; lineIndex: number }> = [];
  const sections = new Map<string, string[]>();

  let currentKey: string | null = null;
  for (let i = 0; i < lines.length; i += 1) {
    const match = /^(#{1,6})\s+(.+)$/.exec(lines[i]);
    if (match) {
      const level = match[1].length;
      const title = match[2].trim();
      headings.push({ level, title, lineIndex: i });
      currentKey = `${match[1]} ${title}`;
      sections.set(currentKey, []);
    } else if (currentKey) {
      sections.get(currentKey)!.push(lines[i]);
    }
  }

  return { lines, headings, sections };
}

function readLlmsTxt(): { raw: Buffer; content: string } {
  const llmsPath = path.join(REPO_ROOT, 'public/llms.txt');
  const raw = fs.readFileSync(llmsPath);
  const content = new TextDecoder('utf-8', { fatal: true }).decode(raw);
  return { raw, content };
}

function isValidComplianceEligibilityLine(line: string): boolean {
  return (
    /^- Compliance and eligibility:/i.test(line) &&
    /Users must be at least 13 years old to use SnapThere\./.test(line) &&
    /Users below the age of digital consent in their jurisdiction also need the involvement and consent of a parent or legal guardian\./.test(
      line
    ) &&
    !/\(\s*or\s+have\b/i.test(line) &&
    !/at least 13 years old\s*(?:,?\s*or\b|\(\s*or\b)/i.test(line)
  );
}

describe('SnapThere brand consistency & static regression guards', () => {
  it('Rule A: reports zero legacy brand violations across code, public text, scripts, docs, and package metadata', () => {
    expect(preDeployCheck.findLegacyBrandViolations(REPO_ROOT)).toEqual([]);
  });

  it('Rule B: reports zero runtime legacy repository identifier leaks outside the exact persistence and analytics declarations', () => {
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

  it('allows one fixed Vercel project declaration in the analytics server adapter only', () => {
    const adapter = 'src/lib/vercel-website-visits.ts';
    const declaration = `const PROJECT_ID = '${LEGACY_REPO}'`;
    expect(preDeployCheck.hasRuntimeLegacyRepoLeak(adapter, declaration)).toBe(false);
    expect(preDeployCheck.hasRuntimeLegacyRepoLeak(adapter, declaration + '\n' + declaration)).toBe(true);
    expect(preDeployCheck.hasRuntimeLegacyRepoLeak('src/app/page.tsx', declaration)).toBe(true);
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

  it('provides public/llms.txt with valid UTF-8, llmstxt.org heading hierarchy, and zero legacy tokens', () => {
    const { raw, content } = readLlmsTxt();
    expect(raw.length).toBeGreaterThan(0);

    const lower = content.toLowerCase();
    expect(lower).not.toContain(LEGACY_BRAND);
    expect(lower).not.toContain(LEGACY_DOMAIN);
    expect(lower).not.toContain(LEGACY_REPO);

    const { lines, headings } = parseLlmsSections(content);
    const nonEmptyLines = lines.map((line) => line.trim()).filter(Boolean);
    expect(nonEmptyLines[0]).toBe('# SnapThere');
    expect(lines[0]).toBe('# SnapThere');

    const h1Headings = headings.filter((h) => h.level === 1);
    const h2Headings = headings.filter((h) => h.level === 2);
    const h3Headings = headings.filter((h) => h.level === 3);

    expect(h1Headings.map((h) => h.title)).toEqual(['SnapThere']);
    expect(nonEmptyLines[1]).toMatch(/^>\s+/);
    expect(nonEmptyLines[1]).toContain('https://snapthere.app');
    expect(nonEmptyLines[1]).toMatch(/selfie/i);
    expect(nonEmptyLines[1]).toMatch(/coordinates|global map/i);
    expect(nonEmptyLines[1]).toMatch(/AI travel portrait/i);

    expect(h3Headings.map((h) => h.title)).toEqual([
      'Core Capabilities',
      'How It Works',
      'Web Application & Access Boundaries',
      'Privacy & Data Handling',
    ]);
    expect(h2Headings.map((h) => h.title)).toEqual([
      'Public Pages',
      'Agent & MCP Integration',
    ]);

    const firstH2Index = h2Headings[0].lineIndex;
    for (const h3 of h3Headings) {
      expect(h3.lineIndex).toBeLessThan(firstH2Index);
    }
  });

  it('lists exactly the four public indexable pages in public/llms.txt and restricts all document links to them', () => {
    const { content } = readLlmsTxt();
    const { sections } = parseLlmsSections(content);

    const publicPagesLines = (sections.get('## Public Pages') ?? [])
      .map((line) => line.trim())
      .filter(Boolean);

    const extractedUrls: string[] = [];
    for (const line of publicPagesLines) {
      const match = /^- \[([^\]]+)\]\((https:\/\/[^)\s]+)\): (.+)$/.exec(line);
      expect(match).not.toBeNull();
      expect(match![1].trim().length).toBeGreaterThan(0);
      expect(match![3].trim().length).toBeGreaterThan(0);
      extractedUrls.push(match![2]);
    }
    expect(extractedUrls).toEqual([...PUBLIC_PAGE_URLS]);

    const allMarkdownLinks = Array.from(content.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)).map(
      (match) => match[1]
    );
    expect(allMarkdownLinks.length).toBeGreaterThanOrEqual(PUBLIC_PAGE_URLS.length);
    for (const url of allMarkdownLinks) {
      expect(PUBLIC_PAGE_URLS).toContain(url);
    }

    const boundariesText = (sections.get('### Web Application & Access Boundaries') ?? []).join('\n');
    expect(boundariesText).not.toMatch(/\[[^\]]+\]\([^)]+\)/);

    const agentText = (sections.get('## Agent & MCP Integration') ?? []).join('\n');
    const agentLinks = Array.from(agentText.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)).map(
      (match) => match[1]
    );
    expect(agentLinks).toEqual(['https://snapthere.app/contact']);
  });

  it('documents capabilities, three-step workflow, and authentication/crawler boundaries accurately in public/llms.txt', () => {
    const { content } = readLlmsTxt();
    const { sections } = parseLlmsSections(content);

    const capabilities = (sections.get('### Core Capabilities') ?? []).join('\n');
    expect(capabilities).toMatch(/Google Gemini/i);
    expect(capabilities).toMatch(/Mapbox/i);
    expect(capabilities).toMatch(/English and Simplified Chinese/i);
    expect(capabilities).toMatch(/gallery/i);
    expect(capabilities).toMatch(/single-image/i);

    const workflowSteps = (sections.get('### How It Works') ?? [])
      .map((line) => line.trim())
      .filter((line) => /^\d+\.\s+/.test(line));
    expect(workflowSteps).toHaveLength(3);
    expect(workflowSteps[0]).toMatch(/^1\.\s+.*OAuth.*selfie.*JPEG.*PNG.*WebP.*4 MB/i);
    expect(workflowSteps[1]).toMatch(/^2\.\s+.*map.*latitude and longitude coordinates/i);
    expect(workflowSteps[2]).toMatch(/^3\.\s+.*generate.*gallery.*download.*share/i);

    const boundaryLines = (sections.get('### Web Application & Access Boundaries') ?? [])
      .map((line) => line.trim())
      .filter(Boolean);

    const createLine = boundaryLines.find((line) => line.includes('`/create`'));
    expect(createLine).toBeDefined();
    expect(createLine).toMatch(/Authentication Required/i);
    expect(createLine).toMatch(/robots\.txt/i);
    expect(createLine).toMatch(/Disallow: \/create/i);

    const galleryLine = boundaryLines.find((line) => line.includes('`/gallery`'));
    expect(galleryLine).toBeDefined();
    expect(galleryLine).toMatch(/Authentication Required/i);
    expect(galleryLine).toMatch(/sitemap\.xml/i);
    expect(galleryLine).not.toMatch(/robots\.txt/i);

    const shareLine = boundaryLines.find((line) => line.includes('`/gallery/{id}`'));
    expect(shareLine).toBeDefined();
    expect(shareLine).toMatch(/anyone with the link/i);
    expect(shareLine).toMatch(/location text/i);
    expect(shareLine).toMatch(/noindex, nofollow/i);
    expect(shareLine).toMatch(/forwarded|not private/i);

    const internalLine = boundaryLines.find(
      (line) =>
        line.includes('`/settings`') &&
        line.includes('`/auth/`') &&
        line.includes('`/api/`')
    );
    expect(internalLine).toBeDefined();
    expect(internalLine).toMatch(/disallowed.*robots\.txt/i);
    expect(internalLine).toMatch(/not intended.*external agents/i);
  });

  it('documents privacy commitments, planned MCP/API status, and avoids fabricated endpoints or pricing in public/llms.txt', () => {
    const { content } = readLlmsTxt();
    const { sections } = parseLlmsSections(content);

    const privacyLines = (sections.get('### Privacy & Data Handling') ?? [])
      .map((line) => line.trim())
      .filter(Boolean);
    const privacy = privacyLines.join('\n');
    expect(privacy).toMatch(/in request memory/i);
    expect(privacy).toMatch(/Google Gemini/i);
    expect(privacy).toMatch(/does not persistently store original uploaded selfie files/i);
    expect(privacy).toMatch(/delete an individual image/i);
    expect(privacy).toMatch(/delete your account in `\/settings`/i);
    expect(privacy).toMatch(/single database transaction/i);

    const complianceLine = privacyLines.find((line) => /^- Compliance and eligibility:/i.test(line));
    expect(complianceLine).toBeDefined();
    expect(complianceLine).toMatch(/does not sell personal data\./i);
    expect(complianceLine).toMatch(/Users must be at least 13 years old to use SnapThere\./);
    expect(complianceLine).toMatch(
      /Users below the age of digital consent in their jurisdiction also need the involvement and consent of a parent or legal guardian\./
    );
    expect(complianceLine).not.toMatch(/\(\s*or\s+have\b/i);
    expect(complianceLine).not.toMatch(/at least 13 years old\s*(?:,?\s*or\b|\(\s*or\b)/i);
    expect(complianceLine).toMatch(/right and appropriate consent to upload photos/i);
    expect(complianceLine).toMatch(
      /uploading photos of other people or minors without proper consent is prohibited/i
    );
    expect(isValidComplianceEligibilityLine(complianceLine!)).toBe(true);
    expect(
      isValidComplianceEligibilityLine(
        '- Compliance and eligibility: SnapThere does not sell personal data. Users must be at least 13 years old (or have parental or legal guardian involvement and consent where required by local law) and must have the right and appropriate consent to upload photos.'
      )
    ).toBe(false);

    expect(privacy).toContain('privacy@snapthere.app');
    expect(privacy).toContain('support@snapthere.app');

    const agent = (sections.get('## Agent & MCP Integration') ?? []).join('\n');
    expect(agent).toMatch(/browser-based web application/i);
    expect(agent).toMatch(/no public REST API, self-serve API key, or live Model Context Protocol \(MCP\) server/i);
    expect(agent).toMatch(/same-origin browser sessions/i);
    expect(agent).toMatch(/planned on the roadmap/i);
    expect(agent).toContain('support@snapthere.app');

    expect(content).not.toMatch(/api\.snapthere\.app|mcp\.snapthere\.app/i);
    expect(content).not.toMatch(/\/v1\/|\/api\/mcp|\/api\/generate|\/api\/gallery/i);
    expect(content).not.toMatch(/\$\d+|USD|\/month/i);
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

  it('configures Content-Type: text/plain; charset=utf-8 for /llms.txt in next.config.ts', async () => {
    expect(typeof nextConfig.headers).toBe('function');
    const headerRules = await nextConfig.headers!();
    const llmsRules = headerRules.filter((rule) => rule.source === '/llms.txt');

    expect(llmsRules).toHaveLength(1);
    expect(llmsRules[0].has).toBeUndefined();
    expect(llmsRules[0].missing).toBeUndefined();
    expect(llmsRules[0].headers).toContainEqual({
      key: 'Content-Type',
      value: 'text/plain; charset=utf-8',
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
