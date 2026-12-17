// Tryb BYOK: Google Gemini REST API przez natywne fetch. Bez SDK i bez zależności od DOM
// (fetch jest wstrzykiwany, więc klient działa i w przeglądarce, i w testach Node).

export interface Attachment {
  mimeType: string;
  /** Dane w Base64 (bez prefiksu data:). */
  data: string;
  name?: string;
}

/** Zgodne z AbortSignal, bez zależności od lib DOM. */
export interface SignalLike {
  readonly aborted: boolean;
}

export interface GenerateRequest {
  prompt: string;
  attachments?: Attachment[];
  signal?: SignalLike;
  /** "json" (domyślnie: konfiguratory gier) albo "text" (krótka odpowiedź na pytanie o zasadę). */
  responseFormat?: "json" | "text";
}

/** Wspólny interfejs dostawców AI (BYOK teraz, cienkie proxy w przyszłości). */
export interface AIProvider {
  readonly id: string;
  readonly label: string;
  /** Zwraca surowy tekst odpowiedzi (oczekiwany JSON). Parsowanie robi parse.ts. */
  generate(req: GenerateRequest): Promise<string>;
}

// Minimalne typy fetch, żeby nie zależeć od lib DOM.
export interface FetchResponseLike {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: SignalLike },
) => Promise<FetchResponseLike>;

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
/** Alias zawsze wskazujący najnowszy model Flash; gracz może wpisać konkretny model w ustawieniach. */
export const DEFAULT_GEMINI_MODEL = "gemini-flash-latest";

/** Bezpieczne limity załączników inline (Base64 powiększa dane o ~33%). */
export const LIMITS = {
  pdfBytes: 20 * 1024 * 1024,
  imageBytes: 8 * 1024 * 1024,
  totalBytes: 30 * 1024 * 1024,
  maxFiles: 8,
};

export type GeminiErrorKind = "auth" | "quota" | "blocked" | "truncated" | "empty" | "network" | "bad_request" | "server" | "aborted";

export class GeminiError extends Error {
  override name = "GeminiError";
  readonly kind: GeminiErrorKind;
  readonly status?: number;
  constructor(kind: GeminiErrorKind, message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export function validateModelName(model: string): string {
  const m = model.trim().replace(/^models\//, "");
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(m)) throw new GeminiError("bad_request", `Nieprawidłowa nazwa modelu: „${model}”.`);
  return m;
}

/** Bajty po zdekodowaniu Base64 (bez dekodowania). */
export function base64Bytes(b64: string): number {
  const len = b64.length;
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((len * 3) / 4) - pad;
}

export function validateAttachments(list: Attachment[]): string[] {
  const errors: string[] = [];
  if (list.length > LIMITS.maxFiles) errors.push(`Za dużo plików (${list.length}); limit to ${LIMITS.maxFiles}.`);
  let total = 0;
  for (const a of list) {
    const size = base64Bytes(a.data);
    total += size;
    const name = a.name ?? a.mimeType;
    if (a.mimeType === "application/pdf") {
      if (size > LIMITS.pdfBytes) errors.push(`${name}: PDF ma ${mb(size)}; limit to ${mb(LIMITS.pdfBytes)}. Wytnij strony z punktacją albo zrób zdjęcia.`);
    } else if (/^image\/(png|jpeg|webp|heic|heif)$/.test(a.mimeType)) {
      if (size > LIMITS.imageBytes) errors.push(`${name}: zdjęcie ma ${mb(size)}; limit to ${mb(LIMITS.imageBytes)}.`);
    } else {
      errors.push(`${name}: nieobsługiwany typ pliku ${a.mimeType}. Użyj PDF, JPG, PNG lub WEBP.`);
    }
  }
  if (total > LIMITS.totalBytes) errors.push(`Łączny rozmiar plików ${mb(total)} przekracza ${mb(LIMITS.totalBytes)}.`);
  return errors;
}

function mb(n: number): string {
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---------- oszczędny tryb: ograniczenie „myślenia” modelu ----------

export type ThinkingConfig = { thinkingBudget: number } | { thinkingLevel: "minimal" | "low" };

/**
 * Kolejne konfiguracje do wypróbowania w trybie oszczędnym (null = bez thinkingConfig).
 * Gemini 2.x: thinkingBudget (Flash przyjmuje 0, Pro minimum 128).
 * Gemini 3+ i aliasy *-latest: thinkingLevel (thinkingBudget jest tam przestarzały);
 * część modeli nie zna "minimal", więc następna próba to "low".
 */
export function thinkingLadder(model: string): (ThinkingConfig | null)[] {
  const m = model.toLowerCase();
  if (/gemini-(1|2)(\.|-|$)/.test(m)) {
    if (/pro/.test(m)) return [{ thinkingBudget: 128 }, null];
    return [{ thinkingBudget: 0 }, null];
  }
  if (/pro/.test(m)) return [{ thinkingLevel: "low" }, null];
  return [{ thinkingLevel: "minimal" }, { thinkingLevel: "low" }, null];
}

/** Zapamiętana konfiguracja, która zadziałała dla danego modelu (bez ponownych prób w kolejnych zapytaniach). */
const workingThinking = new Map<string, number>();

export function resetThinkingCache(): void {
  workingThinking.clear();
}

function isThinkingRejection(e: unknown): boolean {
  return e instanceof GeminiError && e.status === 400 && /thinking/i.test(e.message);
}

export function buildGenerateBody(req: GenerateRequest, thinking: ThinkingConfig | null = null): Record<string, unknown> {
  const parts: Record<string, unknown>[] = (req.attachments ?? []).map((a) => ({ inlineData: { mimeType: a.mimeType, data: a.data } }));
  // Według zaleceń Google: przy jednym obrazie/pliku tekst po załączniku.
  parts.push({ text: req.prompt });
  return {
    contents: [{ role: "user", parts }],
    generationConfig: {
      ...(req.responseFormat === "text" ? {} : { responseMimeType: "application/json" }),
      temperature: 0.1,
      ...(thinking ? { thinkingConfig: thinking } : {}),
    },
  };
}

function apiMessage(body: string): string {
  try {
    const j = JSON.parse(body);
    return String(j?.error?.message ?? body).slice(0, 300);
  } catch {
    return body.slice(0, 300);
  }
}

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  fetch?: FetchLike;
  baseUrl?: string;
  /** Oszczędny tryb: ogranicza tokeny „myślenia” (domyślnie włączony). */
  economy?: boolean;
}

export class GeminiProvider implements AIProvider {
  readonly id = "gemini";
  readonly label = "Google Gemini (własny klucz)";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly economy: boolean;
  /** Konfiguracja myślenia użyta w ostatnim udanym zapytaniu (do diagnostyki). */
  lastThinking: ThinkingConfig | null = null;

  constructor(o: GeminiOptions) {
    if (!o.apiKey?.trim()) throw new GeminiError("auth", "Brak klucza API Gemini.");
    this.apiKey = o.apiKey.trim();
    this.model = validateModelName(o.model || DEFAULT_GEMINI_MODEL);
    const f = o.fetch ?? ((globalThis as { fetch?: FetchLike }).fetch?.bind(globalThis) as FetchLike | undefined);
    if (!f) throw new GeminiError("network", "Brak fetch w tym środowisku.");
    this.fetchImpl = f;
    this.baseUrl = o.baseUrl ?? GEMINI_BASE;
    this.economy = o.economy ?? true;
  }

  private async call(path: string, method: string, body?: unknown, signal?: SignalLike): Promise<any> {
    let res: FetchResponseLike;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/${path}`, {
        method,
        // Klucz w nagłówku, a nie w URL: nie trafia do historii, logów serwera ani pamięci SW.
        headers: { "x-goog-api-key": this.apiKey, ...(body ? { "content-type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        ...(signal ? { signal } : {}),
      });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw new GeminiError("aborted", "Przerwano.");
      throw new GeminiError("network", "Brak połączenia z Gemini. Sprawdź internet albo użyj trybu Kopiuj / Wklej.");
    }
    const text = await res.text();
    if (!res.ok) {
      const msg = apiMessage(text);
      if (res.status === 400 && /api key/i.test(msg)) throw new GeminiError("auth", `Klucz API odrzucony: ${msg}`, res.status);
      if (res.status === 401 || res.status === 403) throw new GeminiError("auth", `Brak dostępu (${res.status}): ${msg}`, res.status);
      if (res.status === 429) throw new GeminiError("quota", `Przekroczono limit zapytań (429). Odczekaj chwilę. ${msg}`, res.status);
      if (res.status === 404) throw new GeminiError("bad_request", `Nie znaleziono modelu „${this.model}” (404). Zmień model w ustawieniach.`, res.status);
      if (res.status >= 500) throw new GeminiError("server", `Błąd serwera Gemini (${res.status}). Spróbuj ponownie. ${msg}`, res.status);
      throw new GeminiError("bad_request", `Błędne zapytanie (${res.status}): ${msg}`, res.status);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new GeminiError("server", "Gemini zwróciło odpowiedź, która nie jest JSON-em.");
    }
  }

  async generate(req: GenerateRequest): Promise<string> {
    const errors = validateAttachments(req.attachments ?? []);
    if (errors.length) throw new GeminiError("bad_request", errors.join(" "));
    const path = `models/${encodeURIComponent(this.model)}:generateContent`;
    let j: any;
    if (!this.economy) {
      j = await this.call(path, "POST", buildGenerateBody(req), req.signal);
      this.lastThinking = null;
    } else {
      const ladder = thinkingLadder(this.model);
      for (let i = workingThinking.get(this.model) ?? 0; ; i++) {
        try {
          j = await this.call(path, "POST", buildGenerateBody(req, ladder[i]), req.signal);
          workingThinking.set(this.model, i);
          this.lastThinking = ladder[i];
          break;
        } catch (e) {
          // Model nie zna tego ustawienia: próbujemy łagodniejszego, a na końcu bez thinkingConfig.
          if (!isThinkingRejection(e) || i >= ladder.length - 1) throw e;
        }
      }
    }
    const block = j?.promptFeedback?.blockReason;
    if (block) throw new GeminiError("blocked", `Gemini zablokowało zapytanie (${block}).`);
    const cand = Array.isArray(j?.candidates) ? j.candidates[0] : undefined;
    const text = (Array.isArray(cand?.content?.parts) ? cand.content.parts : [])
      .filter((p: any) => typeof p?.text === "string" && !p.thought)
      .map((p: any) => p.text)
      .join("");
    const reason = cand?.finishReason;
    if (!text.trim()) {
      if (reason === "SAFETY" || reason === "RECITATION" || reason === "PROHIBITED_CONTENT") {
        throw new GeminiError("blocked", `Gemini przerwało odpowiedź (${reason}).`);
      }
      throw new GeminiError("empty", `Gemini zwróciło pustą odpowiedź${reason ? ` (${reason})` : ""}.`);
    }
    // Przy MAX_TOKENS zwracamy tekst: parser zgłosi ucięcie, jeśli JSON nie jest domknięty.
    return text;
  }

  /** Modele obsługujące generateContent (do wyboru w ustawieniach i do sprawdzenia klucza). */
  async listModels(signal?: SignalLike): Promise<string[]> {
    const j = await this.call("models?pageSize=200", "GET", undefined, signal);
    const models = Array.isArray(j?.models) ? j.models : [];
    return models
      .filter((m: any) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
      .map((m: any) => String(m.name).replace(/^models\//, ""))
      .filter((n: string) => /gemini/i.test(n))
      .sort();
  }
}

/** Docelowe wymiary zdjęcia: dłuższy bok najwyżej maxSide, bez powiększania. */
export function scaleToFit(width: number, height: number, maxSide = 1600): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= maxSide || long <= 0) return { width, height };
  const k = maxSide / long;
  return { width: Math.round(width * k), height: Math.round(height * k) };
}
