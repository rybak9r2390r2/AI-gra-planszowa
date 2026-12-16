import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { ICONS, png } from "../scripts/icons.mjs";
import { fieldKey } from "../src/app/main.ts";

const pub = (f: string) => new URL(`../public/${f}`, import.meta.url);

function pngInfo(buf: Buffer) {
  assert.deepEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], "sygnatura PNG");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), colorType: buf[25] };
}

describe("ikony i manifest PWA", () => {
  it("ikony PNG mają właściwe wymiary, są nieprzezroczyste i zgodne z generatorem", () => {
    for (const [name, size] of ICONS as [string, number][]) {
      const buf = readFileSync(pub(name));
      const info = pngInfo(buf);
      assert.deepEqual([info.width, info.height], [size, size], name);
      assert.equal(info.colorType, 2, `${name}: RGB bez kanału alfa (iOS wypełnia przezroczystość na czarno)`);
      assert.deepEqual(buf, png(size), `${name}: plik w public/ odpowiada scripts/icons.mjs`);
    }
  });
  it("index.html: apple-touch-icon to PNG 180×180, jest kontener na komunikaty poza #app", () => {
    const html = readFileSync(pub("index.html"), "utf8");
    assert.match(html, /<link rel="apple-touch-icon" href="\.\/apple-touch-icon\.png" sizes="180x180"/);
    assert.doesNotMatch(html, /apple-touch-icon"[^>]*\.svg/);
    assert.match(html, /<div id="toast-root"[^>]*><\/div>/);
    assert.ok(html.indexOf('id="toast-root"') > html.indexOf('id="app"'));
  });
  it("manifest: ikony PNG 192 i 512 (w tym maskable), wszystkie pliki istnieją, ścieżki względne", () => {
    const m = JSON.parse(readFileSync(pub("manifest.webmanifest"), "utf8"));
    const pngs = m.icons.filter((i: any) => i.type === "image/png");
    assert.ok(pngs.some((i: any) => i.sizes === "192x192"));
    assert.ok(pngs.some((i: any) => i.sizes === "512x512" && i.purpose.includes("any")));
    assert.ok(pngs.some((i: any) => i.sizes === "512x512" && i.purpose.includes("maskable")));
    for (const i of m.icons) {
      assert.ok(i.src.startsWith("./"), i.src);
      assert.ok(existsSync(pub(i.src.slice(2))), i.src);
    }
  });
});

describe("rozpoznawanie pola po przerysowaniu", () => {
  const el = (tag: string, attrs: Record<string, string>) => ({ tagName: tag, getAttribute: (n: string) => attrs[n] ?? null });
  it("rozróżnia pola po rodzaju, testid, parametrze, etykiecie i podpowiedzi", () => {
    const a = fieldKey(el("INPUT", { type: "text", placeholder: "Gracz 1", "aria-label": "Imię gracza 1" }));
    const b = fieldKey(el("INPUT", { type: "text", placeholder: "Gracz 2", "aria-label": "Imię gracza 2" }));
    const c = fieldKey(el("INPUT", { type: "text", "data-param": "per" }));
    assert.notEqual(a, b);
    assert.notEqual(a, c);
    assert.equal(a, fieldKey(el("INPUT", { type: "text", placeholder: "Gracz 1", "aria-label": "Imię gracza 1" })));
    assert.notEqual(fieldKey(el("TEXTAREA", {})), fieldKey(el("INPUT", {})));
  });
});
