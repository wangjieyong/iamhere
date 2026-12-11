#!/usr/bin/env node
/**
 * 确定性生成 SnapThere 社交分享封面图（public/og-image.jpg，1200x630 JPEG）。
 * 依赖仓库内置的 sharp 与宿主机标准无衬线字体（Ubuntu Sans / DejaVu Sans）。
 */

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const OUTPUT_PATH = path.resolve(__dirname, '..', 'public', 'og-image.jpg');
const WIDTH = 1200;
const HEIGHT = 630;

const OG_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#07090f"/>
      <stop offset="55%" stop-color="#0d111a"/>
      <stop offset="100%" stop-color="#111726"/>
    </linearGradient>
    <radialGradient id="amberGlow" cx="82%" cy="20%" r="55%">
      <stop offset="0%" stop-color="#f5a524" stop-opacity="0.34"/>
      <stop offset="50%" stop-color="#f5a524" stop-opacity="0.09"/>
      <stop offset="100%" stop-color="#f5a524" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="skyGlow" cx="15%" cy="88%" r="50%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
      <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="accentLine" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#f5a524"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
  </defs>

  <!-- Background -->
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#bg)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#amberGlow)"/>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#skyGlow)"/>

  <!-- Subtle coordinate grid lines -->
  <g stroke="#ffffff" stroke-opacity="0.05" stroke-width="1">
    <line x1="0" y1="126" x2="${WIDTH}" y2="126"/>
    <line x1="0" y1="252" x2="${WIDTH}" y2="252"/>
    <line x1="0" y1="378" x2="${WIDTH}" y2="378"/>
    <line x1="0" y1="504" x2="${WIDTH}" y2="504"/>
    <line x1="200" y1="0" x2="200" y2="${HEIGHT}"/>
    <line x1="400" y1="0" x2="400" y2="${HEIGHT}"/>
    <line x1="600" y1="0" x2="600" y2="${HEIGHT}"/>
    <line x1="800" y1="0" x2="800" y2="${HEIGHT}"/>
    <line x1="1000" y1="0" x2="1000" y2="${HEIGHT}"/>
  </g>

  <!-- Right-side stylized latitude/longitude rings & location pin motif -->
  <g transform="translate(955, 315)">
    <circle cx="0" cy="0" r="185" fill="none" stroke="#f5a524" stroke-opacity="0.18" stroke-width="1.5"/>
    <circle cx="0" cy="0" r="132" fill="none" stroke="#38bdf8" stroke-opacity="0.22" stroke-width="1.2" stroke-dasharray="6 8"/>
    <circle cx="0" cy="0" r="78" fill="#0f1524" fill-opacity="0.85" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.5"/>
    <!-- Stylized camera viewfinder corners -->
    <path d="M-32 -20 L-32 -32 L-20 -32 M20 -32 L32 -32 L32 -20 M32 20 L32 32 L20 32 M-20 32 L-32 32 L-32 20"
          fill="none" stroke="#f5a524" stroke-width="3" stroke-linecap="round"/>
    <circle cx="0" cy="0" r="14" fill="none" stroke="#ffffff" stroke-width="3"/>
    <circle cx="0" cy="0" r="5" fill="#f5a524"/>
    <!-- Coordinate callouts -->
    <text x="0" y="114" text-anchor="middle" fill="#cbd5e1" fill-opacity="0.72"
          font-family="Ubuntu Mono, DejaVu Sans Mono, monospace" font-size="14" letter-spacing="1.5">
      35.6595° N · 139.7004° E
    </text>
  </g>

  <!-- Outer subtle frame -->
  <rect x="36" y="36" width="1128" height="558" rx="20" fill="none" stroke="#ffffff" stroke-opacity="0.09" stroke-width="1.5"/>

  <!-- Top eyebrow pill -->
  <g transform="translate(88, 92)">
    <rect x="0" y="0" width="430" height="40" rx="20" fill="#ffffff" fill-opacity="0.06" stroke="#f5a524" stroke-opacity="0.4" stroke-width="1"/>
    <circle cx="24" cy="20" r="5" fill="#f5a524"/>
    <text x="42" y="26" fill="#f8fafc" fill-opacity="0.92"
          font-family="Ubuntu Sans, Ubuntu, DejaVu Sans, sans-serif" font-size="16" font-weight="600" letter-spacing="1.4">
      AI REAL-LOCATION TRAVEL PHOTOGRAPHY
    </text>
  </g>

  <!-- Main brand wordmark -->
  <text x="88" y="252" fill="#ffffff"
        font-family="Ubuntu Sans, Ubuntu, DejaVu Sans, sans-serif" font-size="108" font-weight="700" letter-spacing="-2.5">
    SnapThere
  </text>

  <!-- Accent divider -->
  <rect x="88" y="286" width="132" height="5" rx="2.5" fill="url(#accentLine)"/>

  <!-- Core value proposition -->
  <text x="88" y="362" fill="#f1f5f9"
        font-family="Ubuntu Sans, Ubuntu, DejaVu Sans, sans-serif" font-size="34" font-weight="600">
    One Selfie. Photographed Anywhere on Earth.
  </text>

  <!-- Secondary descriptor -->
  <text x="88" y="414" fill="#94a3b8"
        font-family="Ubuntu Sans, Ubuntu, DejaVu Sans, sans-serif" font-size="22" font-weight="400">
    Pick any coordinate on the globe · Natural lighting · Studio realism
  </text>

  <!-- Bottom canonical domain bar -->
  <g transform="translate(88, 502)">
    <rect x="0" y="0" width="246" height="46" rx="12" fill="#f5a524" fill-opacity="0.14" stroke="#f5a524" stroke-opacity="0.55" stroke-width="1.2"/>
    <text x="123" y="30" text-anchor="middle" fill="#fde68a"
          font-family="Ubuntu Mono, DejaVu Sans Mono, monospace" font-size="22" font-weight="700" letter-spacing="0.5">
      snapthere.app
    </text>
  </g>
</svg>
`.trim();

async function generateOgImage() {
  const buffer = await sharp(Buffer.from(OG_SVG))
    .resize(WIDTH, HEIGHT)
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();

  fs.writeFileSync(OUTPUT_PATH, buffer);
  const metadata = await sharp(OUTPUT_PATH).metadata();
  console.log(
    `Generated ${path.relative(process.cwd(), OUTPUT_PATH)} (${metadata.width}x${metadata.height}, ${metadata.format}, ${buffer.length} bytes)`
  );
}

if (require.main === module) {
  generateOgImage().catch((err) => {
    console.error('Failed to generate OG image:', err);
    process.exit(1);
  });
}

module.exports = { generateOgImage, OG_SVG, OUTPUT_PATH };
