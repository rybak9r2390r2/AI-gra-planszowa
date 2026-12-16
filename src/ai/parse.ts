// Parsowanie odpowiedzi AI: wycinanie JSON z Markdownu i tekstu, naprawa drobnych usterek,
// rozpakowanie { manifest | patch, ai_audit } i sanityzacja przez silnik.
import { num, sanitizeManifest, sanitizePatch } from "../engine/index.ts";
import type { GameManifest, RulePatch } from "../engine/index.ts";
import type { AiAudit, Citation } from "./contract.ts";

export class AiParseError extends Error {
  override name = "AiParseError";
}

/** Usuwa komentarze // i /* *\/ oraz przecinki przed } lub ], pomijając zawartość napisów. */
export function relaxJson(text: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === "\\") {
        out += text[i + 1] ?? "";
        i++;
      } else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && text[i + 1] === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 1;
    } else if (c === ",") {
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] !== "}" && text[j] !== "]") out += c;
    } else out += c;
  }
  return out;
}

/** Wycina pierwszy zbalansowany obiekt {...} lub tablicę [...] (uwzględnia napisy). */
export function balancedSlice(text: string, from = 0): string | null {
  const start = text.slice(from).search(/[{[]/);
  if (start < 0) return null;
  const s = from + start;
  const stack: string[] = [];
  let inStr = false;
  for (let i = s; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "{" || c === "[") stack.push(c === "{" ? "}" : "]");
    else if (c === "}" || c === "]") {
      if (stack.pop() !== c) return null;
      if (stack.length === 0) return text.slice(s, i + 1);
    }
  }
  return null;
}

function tryParse(candidate: string): unknown {
  try {
    return JSON.parse(candidate);
  } catch {
    try {
      return JSON.parse(relaxJson(candidate));
    } catch {
      return undefined;
    }
  }
}

/**
 * Zwraca pierwszy obiekt JSON z odpowiedzi AI. Obsługuje: czysty JSON, bloki ```json / ```,
 * tekst przed i po JSON-ie, komentarze, przecinki na końcu list, tablicę z jednym obiektem.
 */
export function extractJson(text: string): Record<string, unknown> {
  const clean = text.replace(/^\uFEFF/, "").trim();
  if (!clean) throw new AiParseError("Odpowiedź jest pusta.");
  const candidates: string[] = [];
  const fence = /```[ \t]*([a-zA-Z0-9_-]*)[^\n]*\n([\s\S]*?)```/g;
  const fenced: { lang: string; body: string }[] = [];
  for (let m; (m = fence.exec(clean)); ) fenced.push({ lang: m[1].toLowerCase(), body: m[2] });
  // Najpierw bloki oznaczone jako json, potem pozostałe bloki, potem cały tekst.
  for (const f of [...fenced.filter((f) => f.lang === "json"), ...fenced.filter((f) => f.lang !== "json")]) candidates.push(f.body.trim());
  // Niedomknięty blok (odpowiedź ucięta po ```json).
  const open = /```[ \t]*json[^\n]*\n([\s\S]*)$/i.exec(clean);
  if (open && !fenced.length) candidates.push(open[1].trim());
  candidates.push(clean);

  for (const c of candidates) {
    let value = tryParse(c);
    if (value === undefined) {
      const slice = balancedSlice(c);
      if (slice) value = tryParse(slice);
    }
    if (Array.isArray(value)) value = value.find((v) => v && typeof v === "object" && !Array.isArray(v));
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  }
  if (/```[ \t]*json/i.test(clean) && !balancedSlice(clean)) {
    throw new AiParseError("Odpowiedź wygląda na uciętą (niedomknięty JSON). Poproś AI o dokończenie albo skróć instrukcję.");
  }
  throw new AiParseError("Nie znaleziono poprawnego obiektu JSON w odpowiedzi.");
}

// ---------- ai_audit ----------

function strings(x: unknown): string[] {
  if (typeof x === "string") return x.trim() ? [x.trim()] : [];
  if (!Array.isArray(x)) return [];
  return x
    .map((v) => (typeof v === "string" ? v : v && typeof v === "object" ? String((v as any).rule ?? (v as any).text ?? (v as any).message ?? JSON.stringify(v)) : String(v)))
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);
}

export function sanitizeAudit(raw: unknown, rowIds: Set<string>, idMap: Record<string, string> = {}): AiAudit {
  const a = raw && typeof raw === "object" ? (raw as Record<string, any>) : {};
  let confidence = num(a.confidence);
  // 85 lub 85.5 to procenty; 1.2 to drobne przekroczenie skali 0..1 (przycinamy).
  if (confidence !== undefined && confidence > 1 && confidence <= 100 && (Number.isInteger(confidence) || confidence >= 2)) confidence /= 100;
  if (confidence !== undefined) confidence = Math.max(0, Math.min(1, confidence));
  const citations: Citation[] = [];
  for (const c of Array.isArray(a.source_citations) ? a.source_citations : Array.isArray(a.citations) ? a.citations : []) {
    if (!c || typeof c !== "object") continue;
    const rowId = typeof c.row_id === "string" ? (idMap[c.row_id] ?? c.row_id) : "";
    const quote = typeof c.quote === "string" ? c.quote.trim() : typeof c.text === "string" ? c.text.trim() : "";
    if (!rowId || !quote || !rowIds.has(rowId)) continue;
    const page = num(c.page);
    citations.push({ row_id: rowId, ...(page !== undefined && page > 0 ? { page: Math.floor(page) } : {}), quote: quote.length > 300 ? quote.slice(0, 297) + "…" : quote });
  }
  return {
    confidence: confidence ?? null,
    source_citations: citations,
    warnings: strings(a.warnings),
    unmapped_rules: strings(a.unmapped_rules),
  };
}

// ---------- odpowiedzi ----------

export interface ParsedGame {
  manifest: GameManifest;
  audit: AiAudit;
  /** Ostrzeżenia z sanityzacji (naprawy wykonane deterministycznie). */
  warnings: string[];
}

export interface ParsedPatch {
  patch: RulePatch;
  audit: AiAudit;
  warnings: string[];
  composed?: GameManifest;
}

function looksLikePatch(o: Record<string, any>): boolean {
  return "patch" in o || "operations" in o || "target_game_id" in o;
}

export function parseGameResponse(text: string): ParsedGame {
  const obj = extractJson(text) as Record<string, any>;
  let raw: any;
  if (obj.manifest && typeof obj.manifest === "object") raw = obj.manifest;
  else if (obj.game_manifest && typeof obj.game_manifest === "object") raw = obj.game_manifest;
  else if (looksLikePatch(obj)) throw new AiParseError("To wygląda na nakładkę (RulePatch), a nie na nową grę. Użyj „Dodaj dodatek / wariant” przy grze bazowej.");
  else if (obj.meta || obj.rows) raw = obj;
  else throw new AiParseError("W odpowiedzi brakuje manifestu gry (pól meta i rows).");
  const auditRaw = obj.ai_audit ?? raw.ai_audit;
  const { manifest, warnings, id_map } = sanitizeManifest(raw);
  if (!manifest.rows.length) warnings.push("AI nie zwróciło żadnego wiersza punktacji. Dodaj wiersze ręcznie.");
  const audit = sanitizeAudit(auditRaw, new Set(manifest.rows.map((r) => r.id)), id_map);
  return { manifest, audit, warnings };
}

export function parsePatchResponse(text: string, base: GameManifest): ParsedPatch {
  const obj = extractJson(text) as Record<string, any>;
  let raw: any;
  if (obj.patch && typeof obj.patch === "object") raw = obj.patch;
  else if (obj.rule_patch && typeof obj.rule_patch === "object") raw = obj.rule_patch;
  else if (looksLikePatch(obj)) raw = obj;
  else if (obj.manifest || (obj.meta && obj.rows)) throw new AiParseError("AI zwróciło cały manifest gry zamiast nakładki. Poproś o samą nakładkę RulePatch.");
  else throw new AiParseError("W odpowiedzi brakuje nakładki (pola operations).");
  const auditRaw = obj.ai_audit ?? raw.ai_audit;
  const { patch, warnings, composed } = sanitizePatch(raw, base);
  const ids = new Set([
    ...base.rows.map((r) => r.id),
    ...(patch.operations.add_rows ?? []).map((a) => a.row.id),
  ]);
  return { patch, audit: sanitizeAudit(auditRaw, ids), warnings, ...(composed ? { composed } : {}) };
}
