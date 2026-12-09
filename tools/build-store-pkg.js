'use strict';

/**
 * Assemble goi submission cho Microsoft Store tu cac file da co san.
 *
 * Gom: .appx + store-site/privacy.html + store-site/index.html vao
 * 1 thu muc de nho khi upload len Partner Center.
 *
 * Chay: npm run store:pkg
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist');
const outDir = path.join(root, 'store-pkg');

const problems = [];
const notes = [];

function findLatestAppx() {
  const msix = fs.existsSync(dist) ? fs.readdirSync(dist).filter((f) => f.endsWith('.appx') || f.endsWith('.msix')) : [];
  if (!msix.length) return null;
  msix.sort((a, b) => fs.statSync(path.join(dist, a)).mtimeMs - fs.statSync(path.join(dist, b)).mtimeMs);
  return msix[0];
}

const appxName = findLatestAppx();
if (!appxName) {
  problems.push('Khong tim thay file .appx/.msix trong dist/. Chay: npm run dist:appx truoc.');
}

const siteFiles = ['privacy.html', 'index.html'];
const missingSite = siteFiles.filter((f) => !fs.existsSync(path.join(root, 'store-site', f)));
if (missingSite.length) problems.push('Thieu trong store-site/: ' + missingSite.join(', '));

fs.mkdirSync(outDir, { recursive: true });

const outFiles = [];
if (appxName) {
  const dst = path.join(outDir, appxName);
  fs.copyFileSync(path.join(dist, appxName), dst);
  outFiles.push(path.relative(root, dst));
}
for (const f of siteFiles) {
  if (missingSite.includes(f)) continue;
  const dst = path.join(outDir, f);
  fs.copyFileSync(path.join(root, 'store-site', f), dst);
  outFiles.push(path.relative(root, dst));
}

const manifest = {
  name: pkg.productName,
  version: pkg.version,
  appx: path.join('dist', appxName || ''),
  privacy: path.join('store-site', 'privacy.html'),
  generatedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(outDir, 'submission.json'), JSON.stringify(manifest, null, 2));

if (!problems.length) {
  console.log('GOI SUBMISSION DA NAO: ' + outDir);
  for (const f of outFiles) console.log('  - ' + f);
  console.log('  - submission.json');
  console.log('Upload file .appx len Partner Center, suy ra privacy policy URL cua ban.');
}

if (problems.length) {
  console.log('THIEU:'); for (const p of problems) console.log('  ! ' + p);
  process.exit(1);
}
