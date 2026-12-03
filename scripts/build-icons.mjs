// Renders the app icons from SVG: favicon (ICO + PNG), apple-touch-icon, PWA icons.
// Knight drawing: cburnett piece set (Colin M.L. Burnett, GPLv2+), as used by Lichess/chessground.
import { writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const KNIGHT = `<g fill="none" fill-rule="evenodd" stroke="#000" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
  <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" fill="#fff"/>
  <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" fill="#fff"/>
  <path d="M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z" fill="#000"/>
</g>`;

/** Knight bounding box in the 45x45 piece grid is roughly x 5..39, y 8..39. */
function icon({ rounded, knightSize }) {
  const s = knightSize / 34; // scale so the knight is `knightSize` px wide on a 512 canvas
  const tx = 256 - 22.3 * s;
  const ty = 256 - 24 * s;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#7bb83a"/>
      <stop offset="1" stop-color="#4f8a1c"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#bg)"/>
  <g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)}) scale(${s.toFixed(3)})">${KNIGHT}</g>
</svg>`;
}

const png = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

/** ICO file that embeds PNG images (supported by all current browsers). */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, e);
    header.writeUInt8(size >= 256 ? 0 : size, e + 1);
    header.writeUInt16LE(1, e + 4); // planes
    header.writeUInt16LE(32, e + 6); // bpp
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map(i => i.data)]);
}

const rounded = icon({ rounded: true, knightSize: 360 });
const square = icon({ rounded: false, knightSize: 360 });
const maskable = icon({ rounded: false, knightSize: 280 }); // keeps the knight inside the 80% safe zone

const out = p => new URL(`../public/${p}`, import.meta.url);
writeFileSync(out('icon.svg'), rounded);
writeFileSync(out('favicon.ico'), ico([16, 32, 48].map(size => ({ size, data: png(rounded, size) }))));
writeFileSync(out('favicon-32.png'), png(rounded, 32));
writeFileSync(out('apple-touch-icon.png'), png(square, 180)); // iOS rounds the corners itself
writeFileSync(out('icon-192.png'), png(rounded, 192));
writeFileSync(out('icon-512.png'), png(rounded, 512));
writeFileSync(out('icon-maskable-512.png'), png(maskable, 512));
console.log('icons written to public/');
