// Czytnik naklejek NFC: cienka nakładka na Web NFC (Chrome na Androidzie) i dziennik testu.
// Kartę rozpoznaje numer nadany naklejce fabrycznie, więc niczego na niej nie zapisujemy.
// Bez DOM, testowane w Node. TypeScript nie zna typów Web NFC, stąd własne minimum.

interface ReadingEvent {
  serialNumber: string;
  message?: { records?: { length: number } };
}
interface Reader {
  onreading: ((e: ReadingEvent) => void) | null;
  onreadingerror: (() => void) | null;
  scan(options: { signal: AbortSignal }): Promise<void>;
}
type ReaderCtor = new () => Reader;

function ctor(): ReaderCtor | null {
  return (globalThis as unknown as { NDEFReader?: ReaderCtor }).NDEFReader ?? null;
}

/** Czy przeglądarka zna Web NFC. O tym, czy telefon ma czytnik, mówi dopiero scanNfc(). */
export function nfcSupported(): boolean {
  return ctor() !== null;
}

/** Co zrobić, gdy przeglądarka nie zna Web NFC. */
export function unsupportedHint(userAgent: string): string {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "iPhone i iPad nie pozwalają stronom czytać naklejek NFC. Do testu potrzebny jest telefon z Androidem i przeglądarka Chrome.";
  if (/Android/.test(userAgent)) return "Ta przeglądarka nie czyta naklejek NFC. Otwórz tę stronę w Chrome na tym samym telefonie.";
  return "Otwórz tę stronę na telefonie z Androidem, w przeglądarce Chrome.";
}

// ---------- czytanie ----------

export interface NfcRead {
  /** Numer naklejki; pusty, gdy telefon go nie podał. */
  serial: string;
  /** Brak zapisanych danych, czyli naklejka prosto z paczki. */
  empty: boolean;
}

export interface NfcProblem {
  title: string;
  hint: string;
  /** Nazwa błędu przeglądarki: przydaje się przy szukaniu przyczyny na cudzym telefonie. */
  code: string;
}

export interface NfcHandlers {
  /** Zgoda jest, telefon czeka na naklejkę. */
  ready(): void;
  read(r: NfcRead): void;
  /** Telefon coś wyczuł, ale tego nie odczytał. */
  failed(): void;
  /** Czytnik się nie włączył. */
  error(p: NfcProblem): void;
}

const PROBLEMS: Record<string, [title: string, hint: string]> = {
  NotAllowedError: ["Nie ma zgody na NFC", "Spróbuj ponownie i zezwól na NFC w okienku przeglądarki. Jeśli okienko się nie pokazuje, otwórz stronę w Chrome i odblokuj NFC: ⋮ → Ustawienia → Ustawienia witryn."],
  NotReadableError: ["NFC jest wyłączone", "Włącz NFC w ustawieniach telefonu i spróbuj ponownie."],
  NotSupportedError: ["Nie widzę czytnika NFC", "Sprawdź w ustawieniach telefonu, czy ma NFC i czy jest włączone. Jeśli nie ma takiej opcji, ten telefon nie odczyta naklejek."],
};

export function nfcProblem(code: string): NfcProblem {
  const [title, hint] = PROBLEMS[code] ?? ["Nie udało się włączyć czytnika", "Odśwież stronę i spróbuj ponownie."];
  return { title, hint, code };
}

/** Naklejka na skraju zasięgu może znikać i wracać kilka razy na sekundę: to nadal jedno przyłożenie. */
const SAME_TOUCH_MS = 1000;

/** Włącza czytnik (wymaga kliknięcia, bo przeglądarka pyta o zgodę). Zwraca funkcję wyłączającą. */
export function scanNfc(h: NfcHandlers): () => void {
  const C = ctor();
  if (!C) {
    h.error(nfcProblem("NotSupportedError"));
    return () => {};
  }
  const reader = new C();
  const abort = new AbortController();
  let lastKey = "";
  let lastAt = 0;
  const once = (key: string, run: () => void) => {
    const now = Date.now();
    const sameTouch = key === lastKey && now - lastAt < SAME_TOUCH_MS;
    lastKey = key;
    lastAt = now;
    if (!sameTouch) run();
  };
  reader.onreading = (e) => {
    const serial = e.serialNumber ?? "";
    once(`tag ${serial}`, () => h.read({ serial, empty: !e.message?.records?.length }));
  };
  reader.onreadingerror = () => once("error", () => h.failed());
  reader.scan({ signal: abort.signal }).then(
    () => {
      if (!abort.signal.aborted) h.ready();
    },
    (e: { name?: string }) => {
      if (!abort.signal.aborted) h.error(nfcProblem(e?.name ?? "Error"));
    },
  );
  return () => {
    reader.onreading = null;
    reader.onreadingerror = null;
    abort.abort();
  };
}

// ---------- dziennik testu ----------

export interface NfcTag extends NfcRead {
  reads: number;
}

export interface NfcLog {
  /** Różne naklejki w kolejności pierwszego odczytu („Naklejka 1” = tags[0]). */
  tags: NfcTag[];
  failed: number;
  /** Odczyty bez numeru: takich naklejek nie da się od siebie odróżnić. */
  unnumbered: number;
  last: { kind: "new" | "known"; index: number } | { kind: "failed" } | { kind: "unnumbered" } | null;
}

export const emptyLog = (): NfcLog => ({ tags: [], failed: 0, unnumbered: 0, last: null });

export function logRead(log: NfcLog, r: NfcRead): NfcLog {
  if (!r.serial) return { ...log, unnumbered: log.unnumbered + 1, last: { kind: "unnumbered" } };
  const index = log.tags.findIndex((t) => t.serial === r.serial);
  if (index < 0) return { ...log, tags: [...log.tags, { ...r, reads: 1 }], last: { kind: "new", index: log.tags.length } };
  return { ...log, tags: log.tags.map((t, i) => (i === index ? { ...t, reads: t.reads + 1 } : t)), last: { kind: "known", index } };
}

export function logFailure(log: NfcLog): NfcLog {
  return { ...log, failed: log.failed + 1, last: { kind: "failed" } };
}

export const totalReads = (log: NfcLog): number => log.tags.reduce((n, t) => n + t.reads, 0);

/** Wynik do wklejenia w rozmowie. Z nazwą przeglądarki, bo od niej zależy działanie NFC. */
export function nfcReport(log: NfcLog, userAgent: string, now = new Date()): string {
  return [
    `Test NFC, ${now.toLocaleString("pl-PL")}`,
    `Różne naklejki: ${log.tags.length} (puste: ${log.tags.filter((t) => t.empty).length})`,
    `Odczyty: ${totalReads(log)}, nieudane: ${log.failed}, bez numeru: ${log.unnumbered}`,
    ...log.tags.map((t, i) => `${i + 1}. ${t.serial} ×${t.reads}`),
    `Przeglądarka: ${userAgent}`,
  ].join("\n");
}
