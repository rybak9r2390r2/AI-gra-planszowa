// Kompresja paczek do linku: JSON → UTF-8 → deflate-raw (CompressionStream) → Base64URL.
// Działa w przeglądarce i w Node ≥ 18 (globalne CompressionStream). Bez zależności.

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(s: string): Uint8Array {
  const clean = s.trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]*$/.test(clean)) throw new Error("Link zawiera niedozwolone znaki.");
  const bin = atob(clean + "=".repeat((4 - (clean.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: { readable: ReadableStream<Uint8Array>; writable: WritableStream<BufferSource> }, limit: number): Promise<Uint8Array> {
  const writer = stream.writable.getWriter();
  writer.write(bytes as Uint8Array<ArrayBuffer>).catch(() => {});
  writer.close().catch(() => {});
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = stream.readable.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel();
      throw new Error("Rozpakowane dane są zbyt duże.");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** Limit rozpakowanych danych z linku (ochrona przed „bombą” kompresyjną). */
export const MAX_INFLATED_BYTES = 2 * 1024 * 1024;

export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  return pipe(bytes, new CompressionStream("deflate-raw"), Number.MAX_SAFE_INTEGER);
}

export async function inflateRaw(bytes: Uint8Array, limit = MAX_INFLATED_BYTES): Promise<Uint8Array> {
  try {
    return await pipe(bytes, new DecompressionStream("deflate-raw"), limit);
  } catch (e) {
    if ((e as Error).message.includes("zbyt duże")) throw e;
    throw new Error("Link jest uszkodzony albo niekompletny.");
  }
}

/** Prefiks wersji formatu linku: pozwoli kiedyś zmienić kodowanie bez psucia starych linków. */
export const LINK_VERSION = "1";

export async function packJson(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  return LINK_VERSION + toBase64Url(await deflateRaw(bytes));
}

export async function unpackJson(packed: string): Promise<unknown> {
  const s = packed.trim();
  if (!s.startsWith(LINK_VERSION)) throw new Error("Nieznana wersja linku. Zaktualizuj aplikację.");
  const bytes = await inflateRaw(fromBase64Url(s.slice(LINK_VERSION.length)));
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("Link nie zawiera poprawnych danych.");
  }
}

/** Wyciąga ładunek z pełnego linku, samego fragmentu „#import=…” albo samego ładunku. */
export function extractImportPayload(input: string): string | null {
  const s = input.trim();
  const m = /[#&?]import=([A-Za-z0-9_-]+)/.exec(s);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{8,}$/.test(s)) return s;
  return null;
}
