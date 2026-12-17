// Dyktowanie: cienka nakładka na Web Speech API (progressive enhancement). Rozpoznawanie
// działa w przeglądarce (część przeglądarek wysyła dźwięk do własnej usługi rozpoznawania mowy);
// parsowanie fraz jest w pełni lokalne (voice.ts). Brak wsparcia = brak przycisku mikrofonu.

interface RecognitionAlt {
  transcript: string;
}
interface RecognitionResult {
  isFinal: boolean;
  length: number;
  [i: number]: RecognitionAlt;
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  const w = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechSupported(): boolean {
  return ctor() !== null;
}

export interface ListenHandlers {
  /** Tekst częściowy (na żywo). */
  interim(text: string): void;
  /** Ostateczne warianty rozpoznania (najlepszy pierwszy). */
  final(alternatives: string[]): void;
  error(message: string): void;
  end(): void;
}

const ERRORS: Record<string, string> = {
  "not-allowed": "Brak zgody na mikrofon. Zezwól na dostęp w ustawieniach przeglądarki.",
  "service-not-allowed": "Przeglądarka nie pozwala na rozpoznawanie mowy na tej stronie.",
  "no-speech": "Nic nie usłyszałem. Spróbuj jeszcze raz.",
  "audio-capture": "Nie znaleziono mikrofonu.",
  network: "Rozpoznawanie mowy wymaga internetu w tej przeglądarce.",
  aborted: "",
};

/** Uruchamia jedno nasłuchiwanie (jedna fraza). Zwraca funkcję przerywającą. */
export function listenOnce(h: ListenHandlers, lang = "pl-PL"): () => void {
  const C = ctor();
  if (!C) {
    h.error("Ta przeglądarka nie obsługuje dyktowania.");
    h.end();
    return () => {};
  }
  const rec = new C();
  rec.lang = lang;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  rec.continuous = false;
  let delivered = false;
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal && !delivered) {
        delivered = true;
        const alts: string[] = [];
        for (let k = 0; k < r.length; k++) alts.push(r[k].transcript.trim());
        h.final(alts.filter(Boolean));
      } else interim += r[0].transcript;
    }
    if (interim && !delivered) h.interim(interim.trim());
  };
  rec.onerror = (e) => {
    const msg = ERRORS[e.error] ?? `Błąd rozpoznawania mowy (${e.error}).`;
    if (msg) h.error(msg);
  };
  rec.onend = () => h.end();
  try {
    rec.start();
  } catch {
    h.error("Nie udało się uruchomić mikrofonu.");
    h.end();
  }
  return () => rec.abort();
}

/** Lektor Asystenta (speechSynthesis). Brak wsparcia albo błąd = cisza, gra działa dalej. */
export function speechOutSupported(): boolean {
  return typeof globalThis.speechSynthesis !== "undefined" && typeof globalThis.SpeechSynthesisUtterance !== "undefined";
}

export function speak(text: string, onEnd?: () => void): void {
  if (!speechOutSupported()) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "pl-PL";
    if (onEnd) {
      u.onend = () => onEnd();
      u.onerror = () => onEnd();
    }
    speechSynthesis.speak(u);
  } catch {
    // Lektor jest dodatkiem: bez dźwięku nic się nie psuje.
  }
}

/** Zatrzymuje lektora (ponowne kliknięcie 🔊). */
export function stopSpeaking(): void {
  if (!speechOutSupported()) return;
  try {
    speechSynthesis.cancel();
  } catch {
    // Bez lektora nic do zatrzymania.
  }
}
