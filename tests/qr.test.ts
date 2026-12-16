import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  alignmentPositions,
  blockLayout,
  byteCapacity,
  encodeQr,
  formatBits,
  gfMul,
  maskBit,
  QrTooLongError,
  qrToSvg,
  rsDivisor,
  rsRemainder,
  versionBits,
} from "../src/share/qr.ts";
import type { Ecc, QrCode } from "../src/share/qr.ts";

// ---------- wartości z normy / znanych tabel ----------

describe("QR: zgodność z normą", () => {
  it("Reed–Solomon: przykład „HELLO WORLD” 1-M (10 bajtów korekcji)", () => {
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    assert.deepEqual(rsRemainder(data, rsDivisor(10)), [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
  });
  it("GF(256): 2^8 = 0x1D (wielomian 0x11D) i mnożenie przez 1", () => {
    let x = 1;
    for (let i = 0; i < 8; i++) x = gfMul(x, 2);
    assert.equal(x, 0x1d);
    assert.equal(gfMul(0x53, 1), 0x53);
  });
  it("bity formatu z tabeli normy", () => {
    assert.equal(formatBits("L", 0).toString(2).padStart(15, "0"), "111011111000100");
    assert.equal(formatBits("M", 0).toString(2).padStart(15, "0"), "101010000010010");
    assert.equal(formatBits("Q", 6).toString(2).padStart(15, "0"), "010111011011010");
    assert.equal(formatBits("Q", 7).toString(2).padStart(15, "0"), "010101111101101");
    assert.equal(formatBits("L", 4).toString(2).padStart(15, "0"), "110011000101111");
    assert.equal(formatBits("H", 7).toString(2).padStart(15, "0"), "000100000111011");
  });
  it("bity wersji z tabeli normy", () => {
    assert.equal(versionBits(7).toString(2).padStart(18, "0"), "000111110010010100");
    assert.equal(versionBits(40).toString(2).padStart(18, "0"), "101000110001101001");
  });
  it("pojemność w trybie bajtowym z tabeli normy", () => {
    const table: [number, Ecc, number][] = [
      [1, "L", 17], [1, "M", 14], [1, "Q", 11], [1, "H", 7],
      [5, "M", 84], [10, "L", 271], [10, "M", 213], [10, "Q", 151], [10, "H", 119],
      [20, "M", 666], [27, "L", 1465], [40, "L", 2953], [40, "M", 2331], [40, "Q", 1663], [40, "H", 1273],
    ];
    for (const [v, e, cap] of table) assert.equal(byteCapacity(v, e), cap, `${v}-${e}`);
  });
  it("pozycje wzorców wyrównania z tabeli normy", () => {
    assert.deepEqual(alignmentPositions(1), []);
    assert.deepEqual(alignmentPositions(2), [6, 18]);
    assert.deepEqual(alignmentPositions(7), [6, 22, 38]);
    assert.deepEqual(alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
    assert.deepEqual(alignmentPositions(40), [6, 30, 58, 86, 114, 142, 170]);
  });
});

// ---------- niezależny dekoder (odczyt macierzy z powrotem do danych) ----------

const ECC_BY_BITS: Record<number, Ecc> = { 1: "L", 0: "M", 3: "Q", 2: "H" };

function functionMask(size: number, ver: number): boolean[][] {
  const f = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const mark = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) f[y][x] = true;
  };
  mark(0, 0, 9, 9); // znacznik + separator + format (lewy górny)
  mark(size - 8, 0, 8, 9);
  mark(0, size - 8, 9, 8);
  mark(6, 0, 1, size);
  mark(0, 6, size, 1);
  const pos = alignmentPositions(ver);
  const last = pos.length - 1;
  pos.forEach((cx, i) =>
    pos.forEach((cy, j) => {
      // Trzy narożniki zajmują znaczniki pozycji; pozostałe wzorce mogą leżeć na liniach synchronizacji.
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      mark(cx - 2, cy - 2, 5, 5);
    }),
  );
  if (ver >= 7) {
    mark(size - 11, 0, 3, 6);
    mark(0, size - 11, 6, 3);
  }
  return f;
}

function readFormat(m: boolean[][]): { ecc: Ecc; mask: number } {
  let bits = 0;
  const b = (x: number, y: number, i: number) => (bits |= (m[y][x] ? 1 : 0) << i);
  for (let i = 0; i <= 5; i++) b(8, i, i);
  b(8, 7, 6);
  b(8, 8, 7);
  b(7, 8, 8);
  for (let i = 9; i < 15; i++) b(14 - i, 8, i);
  for (const e of ["L", "M", "Q", "H"] as Ecc[]) for (let mask = 0; mask < 8; mask++) if (formatBits(e, mask) === bits) return { ecc: e, mask };
  throw new Error("Nieprawidłowe bity formatu");
}

function decode(qr: QrCode): string {
  const m = qr.modules;
  const size = m.length;
  const ver = (size - 17) / 4;
  const { ecc, mask } = readFormat(m);
  assert.equal(ecc, qr.ecc);
  const fn = functionMask(size, ver);
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x]) bits.push((m[y][x] !== maskBit(mask, x, y)) ? 1 : 0);
      }
    }
  }
  const raw: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) raw.push(bits.slice(i, i + 8).reduce((a, c) => (a << 1) | c, 0));
  return deinterleaveAndParse(raw, ver, ecc);
}

function deinterleaveAndParse(raw: number[], ver: number, ecc: Ecc): string {
  // Układ bloków z tabel normy (same tabele sprawdza test pojemności powyżej).
  const rawCodewords = raw.length;
  const { numBlocks, eccLen } = blockLayout(ver, ecc);
  const shortLen = Math.floor(rawCodewords / numBlocks);
  const numShort = numBlocks - (rawCodewords % numBlocks);
  const blocks: number[][] = Array.from({ length: numBlocks }, () => []);
  let k = 0;
  for (let i = 0; i < shortLen + 1; i++) {
    for (let j = 0; j < numBlocks; j++) {
      if (i === shortLen - eccLen && j < numShort) continue;
      blocks[j].push(raw[k++]);
    }
  }
  const data: number[] = [];
  const div = rsDivisor(eccLen);
  for (const b of blocks) {
    const dat = b.slice(0, b.length - eccLen);
    assert.deepEqual(rsRemainder(dat, div), b.slice(b.length - eccLen), "korekcja RS bloku się zgadza");
    data.push(...dat);
  }
  let bitPos = 0;
  const read = (n: number) => {
    let v = 0;
    for (let i = 0; i < n; i++, bitPos++) v = (v << 1) | ((data[bitPos >>> 3] >>> (7 - (bitPos & 7))) & 1);
    return v;
  };
  assert.equal(read(4), 0b0100, "tryb bajtowy");
  const len = read(ver <= 9 ? 8 : 16);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = read(8);
  return new TextDecoder().decode(bytes);
}

describe("QR: kodowanie i odczyt", () => {
  const samples: [string, Ecc][] = [
    ["HELLO WORLD", "M"],
    ["https://x.pl/#import=abc", "L"],
    ["Zażółć gęślą jaźń 🎲", "Q"],
    ["A".repeat(150), "H"],
    ["x".repeat(200), "M"],
    ["#import=" + "Ab0_-".repeat(140), "M"],
    ["L".repeat(2000), "L"],
  ];
  for (const [text, ecc] of samples) {
    it(`${text.slice(0, 24)}… (${text.length} zn., ${ecc})`, () => {
      const qr = encodeQr(text, { ecc });
      assert.equal(qr.size, qr.version * 4 + 17);
      assert.equal(decode(qr), text);
    });
  }
  it("dobiera najmniejszą wersję", () => {
    assert.equal(encodeQr("a".repeat(14), { ecc: "M" }).version, 1);
    assert.equal(encodeQr("a".repeat(15), { ecc: "M" }).version, 2);
  });
  it("znaczniki pozycji, linie synchronizacji i ciemny moduł są na miejscu", () => {
    const qr = encodeQr("test", { ecc: "M" });
    const m = qr.modules;
    for (const [x0, y0] of [[0, 0], [qr.size - 7, 0], [0, qr.size - 7]]) {
      for (let i = 0; i < 7; i++) {
        assert.equal(m[y0][x0 + i], true);
        assert.equal(m[y0 + 6][x0 + i], true);
      }
      assert.equal(m[y0 + 1][x0 + 1], false);
      assert.equal(m[y0 + 3][x0 + 3], true);
    }
    for (let i = 8; i < qr.size - 8; i++) assert.equal(m[6][i], i % 2 === 0);
    assert.equal(m[qr.size - 8][8], true);
  });
  it("każda maska daje poprawny kod", () => {
    for (let mask = 0; mask < 8; mask++) assert.equal(decode(encodeQr("maska " + mask, { ecc: "M", mask })), "maska " + mask);
  });
  it("za długie dane: czytelny błąd", () => {
    assert.throws(() => encodeQr("x".repeat(3000), { ecc: "L" }), QrTooLongError);
    assert.throws(() => encodeQr("x".repeat(300), { ecc: "M", maxVersion: 10 }), /nie mieszczą się/);
  });
  it("SVG: ramka ciszy, jedna ścieżka, escapowany tytuł", () => {
    const qr = encodeQr("svg", { ecc: "M" });
    const svg = qrToSvg(qr, { title: 'Gra "<X>"' });
    assert.match(svg, new RegExp(`viewBox="0 0 ${qr.size + 8} ${qr.size + 8}"`));
    assert.equal((svg.match(/<path/g) ?? []).length, 1);
    assert.ok(svg.includes("&quot;&lt;X&gt;&quot;"));
    const dark = qr.modules.flat().filter(Boolean).length;
    assert.equal((svg.match(/h1v1h-1z/g) ?? []).length, dark);
  });
});
