// Generuje ikony PNG (iOS apple-touch-icon, manifest PWA) bez zależności: rysuje kostkę z public/icon.svg
// w wersji „pełnej” (kwadratowe tło, bez przezroczystych rogów), z wygładzaniem przez nadpróbkowanie,
// i zapisuje PNG przez zlib. Użycie: node scripts/icons.mjs
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const out = join(new URL("..", import.meta.url).pathname, "public");

// Projekt w siatce 512×512. Kostka mieści się w strefie bezpiecznej ikon „maskable” (koło r = 40% boku).
const BG = [0x14, 0x16, 0x1c];
const DIE = [0xf2, 0xb8, 0x4b];
const DIE_BOX = { x: 112, y: 112, w: 288, h: 288, r: 56 };
const PIPS = [[184, 184], [328, 184], [256, 256], [184, 328], [328, 328]];
const PIP_R = 26;

function insideRoundRect(x, y, b) {
  if (x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h) return false;
  const cx = Math.min(Math.max(x, b.x + b.r), b.x + b.w - b.r);
  const cy = Math.min(Math.max(y, b.y + b.r), b.y + b.h - b.r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= b.r * b.r;
}

function color(x, y) {
  if (!insideRoundRect(x, y, DIE_BOX)) return BG;
  for (const [px, py] of PIPS) if ((x - px) ** 2 + (y - py) ** 2 <= PIP_R * PIP_R) return BG;
  return DIE;
}

function render(size, ss = 4) {
  const rgb = Buffer.alloc(size * size * 3);
  const k = 512 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = color((x + (sx + 0.5) / ss) * k, (y + (sy + 0.5) / ss) * k);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const n = ss * ss;
      const o = (y * size + x) * 3;
      rgb[o] = Math.round(r / n); rgb[o + 1] = Math.round(g / n); rgb[o + 2] = Math.round(b / n);
    }
  }
  return rgb;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** PNG RGB 8-bit, nieprzezroczysty (iOS wypełnia przezroczystość na czarno). */
export function png(size) {
  const rgb = render(size);
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) rgb.copy(raw, y * (size * 3 + 1) + 1, y * size * 3, (y + 1) * size * 3);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // głębia
  ihdr[9] = 2; // RGB
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

export const ICONS = [
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
];

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const [name, size] of ICONS) {
    const data = png(size);
    writeFileSync(join(out, name), data);
    console.log(`${name}: ${size}×${size}, ${(data.length / 1024).toFixed(1)} KB`);
  }
}
