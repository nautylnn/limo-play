const { mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createRequire } = require('node:module');

const mobileRequire = createRequire(join(__dirname, '../mobile/package.json'));
const { toQR } = mobileRequire('toqr');
const address = process.argv[2];
const pairUrl = new URL('/pair', address);
const matrix = toQR(pairUrl.href);
const size = Math.sqrt(matrix.length);
if (!Number.isInteger(size)) throw new Error('Could not generate the pairing QR.');

const cells = Array.from(matrix, (dark, index) => dark
  ? '<rect width="1" height="1" x="' + (index % size + 4) + '" y="' + (Math.floor(index / size) + 4) + '"/>'
  : '').join('');
const canvas = size + 8;
const safeUrl = pairUrl.href.replace(/[&<>"']/g, character => '&#' + character.charCodeAt(0) + ';');
const markup = '<!doctype html><html lang="en"><meta charset="utf-8"><title>Limo Play pairing</title>'
  + '<body style="font:20px system-ui;text-align:center"><h1>Connect Limo Play</h1>'
  + '<p>Scan with the Android camera, open the page and tap Open Limo Play.</p>'
  + '<svg width="360" height="360" viewBox="0 0 ' + canvas + ' ' + canvas + '" shape-rendering="crispEdges">'
  + '<rect width="100%" height="100%" fill="white" />' + cells + '</svg><p>' + safeUrl + '</p></body></html>';
const file = join(mkdtempSync(join(tmpdir(), 'limoplay-')), 'pair.html');
writeFileSync(file, markup, 'utf8');
console.log(file);
