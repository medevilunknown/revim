// Regenerates every vector asset and the asset manifest from assets/source and the icon registry.
// Run `npm run build` first; add `--png` to re-render raster files with a local Chrome.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listIcons } from '../packages/editor/out/icons.js';
import { glyphSvg, glyphBody, GLYPH, GLYPH_VARIANTS } from '../assets/source/glyph.mjs';
import { MASCOT_STATES, PALETTE, mascotSvg } from '../assets/source/mascot.mjs';
import { lettering } from '../assets/source/lettering.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const media = 'apps/vscode-extension/media';
const wordmark = JSON.parse(fs.readFileSync(path.join(root, 'assets/source/wordmark.json'), 'utf8'));
const manifest = [];
const ORIGINAL = 'Original Revim artwork, Apache-2.0 with the repository';
const DERIVED = 'Redrawn by hand-written geometry from reference artwork generated with ChatGPT (stated by the maintainer, 2026-12-26); see docs/LICENSING.md';

function emit(file, content, info) {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content);
  if (info) manifest.push({ path: file, format: path.extname(file).slice(1), ...info });
}
const svg = (width, height, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img"><title>${title}</title>${body}</svg>\n`;

// Glyph
for (const [name, { color, use }] of Object.entries(GLYPH_VARIANTS)) {
  const info = { purpose: use, dimensions: '24x24, inspected at 16/20/24/32', source: 'assets/source/glyph.mjs after glyph-grey.png', license: DERIVED, status: 'integrated' };
  emit(`${media}/icons/revim-${name}.svg`, glyphSvg(color), info);
}

// Icon registry
for (const [id, icon] of listIcons()) {
  const folder = icon.category === 'control' ? 'controls' : 'nodes';
  emit(`assets/icons/${folder}/${id.replace(':', '-')}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" role="img"><title>${icon.label}</title><path d="${icon.path}"/></svg>\n`,
    { purpose: `${icon.label} (${icon.category})`, dimensions: '24x24', source: 'packages/editor/src/icons.ts', license: ORIGINAL, status: 'integrated' });
}

// Mascot
for (const [state, info] of Object.entries(MASCOT_STATES)) {
  const [, , width, height] = info.viewBox.split(' ');
  const entry = { purpose: `Mascot: ${info.use}`, dimensions: `${width}x${height}`, source: `assets/source/mascot.mjs; reference: ${info.reference}`, license: DERIVED, status: state === 'success' ? 'available; not used in the app yet' : 'integrated' };
  emit(`assets/mascot/${state}.svg`, mascotSvg(state), entry);
  emit(`${media}/mascot/${state}.svg`, mascotSvg(state));
}

// Brand lockups
const INK = PALETTE.ink; const CREAM = PALETTE.cream; const ORANGE = '#F97316';
const word = (x, y, scale, color) => `<g transform="translate(${x} ${y}) scale(${scale})"><path fill="${color}" fill-rule="evenodd" d="${wordmark.letters}"/><path fill="${ORANGE}" d="${wordmark.star}"/></g>`;
const underline = (x, y, scale) => `<path transform="translate(${x} ${y}) scale(${scale})" fill="${ORANGE}" d="${wordmark.underline.path}"/>`;
const cat = (x, y, scale) => `<g transform="translate(${x} ${y}) scale(${scale})">${MASCOT_STATES.welcome.art}</g>`;
const brand = (file, content, purpose, dimensions, status = 'integrated') => emit(file, content, { purpose, dimensions, source: 'scripts/build-assets.mjs', license: DERIVED, status });
const text = (value, x, y, size, color, tracking, weight) => lettering(value, { x, y, size, color, tracking, weight });
const centred = (value, cx, y, size, color, tracking, weight) => text(value, cx - text(value, 0, 0, size, color, tracking, weight).width / 2, y, size, color, tracking, weight).svg;

for (const [theme, ink, sub] of [['dark', CREAM, '#A1A1AA'], ['light', INK, '#5B5D66']]) {
  brand(`assets/brand/wordmark-${theme}.svg`, svg(460, 177, word(0, 0, 1, ink), 'Revim'), `Wordmark for ${theme} surfaces`, '460x177', 'available');
  const lockup = cat(-20, -52, 0.62) + word(400, 40, 1.08, ink) + text('CODE VISUALISATION', 452, 244, 20, sub, 8, 2.6).svg + text('REIMAGINED', 452, 282, 20, sub, 8, 2.6).svg + underline(664, 270, 0.86);
  brand(`assets/brand/logo-${theme}.svg`, svg(920, 370, lockup, 'Revim — Code Visualisation Reimagined'), `Primary logo for ${theme} surfaces`, '920x370', 'available');
}
brand('assets/brand/symbol-mono.svg', glyphSvg('currentColor'), 'Single-colour symbol', '24x24', 'available');
const marketplace = svg(256, 256, `<rect width="256" height="256" rx="56" fill="#23252D"/><rect x="5" y="5" width="246" height="246" rx="51" fill="none" stroke="#3A3D48" stroke-width="6"/><g transform="translate(-14 -14) scale(0.4)">${MASCOT_STATES.welcome.art}</g>`, 'Revim');
brand('assets/brand/marketplace-icon.svg', marketplace, 'Marketplace icon master', '256x256');
const badge = svg(710, 870, `<path d="M110 26H500L682 200V750A106 106 0 0 1 576 846H124A106 106 0 0 1 18 740V118A92 92 0 0 1 110 26Z" fill="#F8F6F4"/><path d="M30 700Q34 628 96 628H604Q666 628 670 700V740A94 94 0 0 1 576 834H124A94 94 0 0 1 30 740Z" fill="${ORANGE}"/><path d="M500 26V152Q500 200 548 200H682Z" fill="#CDCED6"/><path d="M110 26H500L682 200V750A106 106 0 0 1 576 846H124A106 106 0 0 1 18 740V118A92 92 0 0 1 110 26ZM500 26V152Q500 200 548 200H682" fill="none" stroke="${INK}" stroke-width="26" stroke-linejoin="round"/>${MASCOT_STATES.welcome.art}${centred('.REVIM', 350, 690, 92, '#FFFFFF', 7, 5.6)}`, '.revim document');
brand('assets/brand/file-badge.svg', badge, 'Large .revim document illustration (not the 16px file icon)', '710x870', 'available');
const banner = svg(1280, 420, `<rect width="1280" height="420" rx="28" fill="${CREAM}"/>${cat(24, -30, 0.66)}${word(452, 104, 0.98, INK)}<path d="M930 110V310" stroke="#3D3F47" stroke-width="3"/>${text('See what', 972, 156, 32, INK, 3, 2.7).svg}${text('your AI builds.', 972, 212, 32, INK, 3, 2.7).svg}${underline(980, 262, 0.95)}`, 'Revim. See what your AI builds.');
brand('assets/brand/readme-banner.svg', banner, 'README banner', '1280x420');
const social = svg(1280, 640, `<rect width="1280" height="640" fill="#181A1F"/>${cat(36, 34, 0.86)}${word(620, 110, 1.32, CREAM)}${text('CODE VISUALISATION', 686, 358, 24, '#A1A1AA', 8, 2.6).svg}${text('REIMAGINED', 686, 404, 24, '#A1A1AA', 8, 2.6).svg}${text('See what your AI builds.', 686, 486, 34, CREAM, 3.4, 2.7).svg}${underline(676, 530, 1.5)}`, 'Revim social preview');
brand('assets/brand/social-preview.svg', social, 'Repository social preview master', '1280x640', 'available');

const rasters = [
  ['assets/brand/marketplace-icon.svg', `${media}/marketplace-icon.png`, 256, 256, 'Marketplace icon used by the extension manifest', 'integrated'],
  ['assets/brand/readme-banner.svg', 'assets/brand/readme-banner.png', 1280, 420, 'README banner (Marketplace READMEs reject SVG)', 'integrated'],
  ['assets/brand/social-preview.svg', 'assets/brand/social-preview.png', 1280, 640, 'Upload in GitHub repository settings', 'available; needs a manual upload']
];
for (const [from, to, width, height, purpose, status] of rasters) manifest.push({ path: to, format: 'png', purpose, dimensions: `${width}x${height}`, source: from, license: DERIVED, status });
for (const name of ['brand-sheet', 'file-badge', 'glyph-grey', 'glyph-orange', 'mascot-monochrome']) manifest.push({ path: `assets/references/${name}.png`, format: 'png', purpose: 'Reference artwork', dimensions: 'as supplied', source: 'Generated with ChatGPT, supplied by the maintainer', license: 'OpenAI Terms of Use; see docs/LICENSING.md', status: 'reference only; not shipped' });
emit('assets/manifest.json', `${JSON.stringify({ generatedBy: 'scripts/build-assets.mjs', assets: manifest }, null, 2)}\n`);

// Catalog: a self-contained page for inspecting every asset on both surfaces.
const inline = file => fs.readFileSync(path.join(root, file), 'utf8');
const card = (body, name, note = '') => `<figure>${body}<figcaption><b>${name}</b><span>${note}</span></figcaption></figure>`;
const glyphRow = color => [16, 20, 24, 32, 64].map(size => `<svg width="${size}" height="${size}" viewBox="${GLYPH.viewBox}" fill="none" stroke="${color}" stroke-width="${GLYPH.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-label="${size}px">${glyphBody()}</svg>`).join('');
const iconCards = control => listIcons().filter(([, icon]) => (icon.category === 'control') === control).map(([id, icon]) => card(`<div class="sizes tone-${icon.tone}">${[16, 24, 40].map(size => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${icon.label} ${size}px"><path d="${icon.path}"/></svg>`).join('')}</div>`, icon.label, id)).join('');
emit('assets/catalog/index.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Revim asset catalog</title><style>
:root{color-scheme:dark;--bg:#181a1f;--fg:#edeef1;--mute:#a1a1aa;--line:#353841}body.light{color-scheme:light;--bg:#fff;--fg:#1d1f24;--mute:#5b5d66;--line:#d6d7dc}
body{margin:0;padding:32px;background:var(--bg);color:var(--fg);font:14px/1.5 system-ui,sans-serif}h1{font-size:22px;margin:0}h2{font-size:15px;margin:40px 0 12px}p{color:var(--mute);max-width:70ch}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:1px;background:var(--line);border:1px solid var(--line)}.wide{grid-template-columns:repeat(auto-fill,minmax(260px,1fr))}
figure{margin:0;padding:16px;background:var(--bg);display:flex;flex-direction:column;gap:12px;justify-content:space-between}figcaption span{display:block;color:var(--mute);font-size:12px}.sizes{display:flex;gap:14px;align-items:center}.wide svg{max-width:100%;height:auto;max-height:200px}.sizes svg{flex:none}
.surface{padding:18px;display:flex;gap:18px;align-items:center;border:1px solid var(--line)}button{font:inherit;padding:6px 12px}
.tone-violet{color:#b18cf5}.tone-blue{color:#5b9bf8}.tone-green{color:#62c462}.tone-teal{color:#4fd1b0}.tone-cyan{color:#5cc8d7}.tone-amber{color:#e8b84a}.tone-orange{color:#f98a3c}.tone-pink{color:#ee82d0}
.light .tone-violet{color:#6d43c0}.light .tone-blue{color:#1d5fc4}.light .tone-green{color:#287a2c}.light .tone-teal{color:#0f6e5c}.light .tone-cyan{color:#0f6877}.light .tone-amber{color:#835c00}.light .tone-orange{color:#b45309}.light .tone-pink{color:#a32680}
</style><body><h1>Revim asset catalog</h1><p>Every generated asset at working size. Regenerate with <code>npm run assets</code>. Details, sources and status are in <code>assets/manifest.json</code>.</p><button onclick="document.body.classList.toggle('light')">Switch surface</button>
<h2>File and Activity Bar glyph — 16, 20, 24, 32, 64px</h2><div class="surface" style="background:#181a1f">${glyphRow('#F97316')}${glyphRow('#A1A1AA')}</div><div class="surface" style="background:#fff">${glyphRow('#B45309')}${glyphRow('#6B6D76')}</div>
<h2>Semantic icons</h2><div class="grid">${iconCards(false)}</div><h2>Editor controls</h2><div class="grid">${iconCards(true)}</div>
<h2>Mascot states</h2><div class="grid wide">${Object.entries(MASCOT_STATES).map(([state, info]) => card(mascotSvg(state), state, `${info.use}. ${info.reference}.`)).join('')}</div>
<h2>Brand</h2><div class="grid wide">${['logo-dark', 'wordmark-dark', 'marketplace-icon', 'file-badge', 'readme-banner', 'social-preview'].map(name => card(inline(`assets/brand/${name}.svg`), name)).join('')}</div><div class="grid wide" style="--bg:#fff;--fg:#1d1f24;--mute:#5b5d66">${['logo-light', 'wordmark-light'].map(name => card(inline(`assets/brand/${name}.svg`), name)).join('')}</div></body></html>\n`);
console.log(`Wrote ${manifest.length} manifest entries.`);

if (process.argv.includes('--png')) {
  const chrome = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  await Promise.all(rasters.map(([from, to, width, height]) => new Promise((resolve, reject) => {
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'revim-png-'));
    const page = path.join(work, 'page.html');
    fs.writeFileSync(page, `<style>*{margin:0}svg{display:block;width:${width}px;height:${height}px}</style>${inline(from)}`);
    const child = spawn(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--default-background-color=00000000', `--user-data-dir=${path.join(work, 'profile')}`, `--window-size=${width},${height}`, `--screenshot=${path.join(root, to)}`, `file://${page}`], { stdio: 'ignore' });
    const timer = setTimeout(() => child.kill(), 30000);
    child.on('error', reject);
    child.on('exit', () => { clearTimeout(timer); fs.rmSync(work, { recursive: true, force: true }); fs.existsSync(path.join(root, to)) ? resolve() : reject(new Error(`Could not render ${to}`)); });
  })));
  console.log(`Rendered ${rasters.length} PNG files.`);
}
