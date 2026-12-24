// Kontrakt Przewodnika: gra jako kroki. Krok to funkcja, więc może zależeć od liczby graczy,
// wariantu i tego, co już się wydarzyło, a zamiast treści zwrócić id kroku, do którego przeskoczyć.

export interface GuideCtx {
  /** Liczba graczy. */
  n: number;
  /** Wybrany wariant albo trudność. */
  choice: number;
  /** Numer tury od 0. */
  turn: number;
  /** Która to tura tego gracza, od 0. */
  own: number;
  /** Indeks gracza, którego jest tura. */
  player: number;
  names: string[];
  /** Pamięć gry: brak wpisu = 0. */
  v: (key: string) => number;
}

export interface GuideOption {
  label: string;
  /** Id kroku albo: "next" (następna tura), "last" (jak next, ale zaczynają się ostatnie tury), "win", "end" (punktacja). */
  go: string;
  icon?: string;
  set?: Record<string, number>;
}

export interface GuideStep {
  /** Etap z GuideSpec.stages; brak = przygotowanie gry. */
  stage?: string;
  icon: string;
  title: string;
  lines?: string[];
  note?: string;
  /** Kiedy ten krok może zakończyć grę przegraną. */
  danger?: string;
  /** Pokazuje kafelki zasad pod krokiem. */
  rules?: boolean;
  options: GuideOption[];
}

export type GuideStepFn = (c: GuideCtx) => GuideStep | string;

export interface GuideRule {
  title: string;
  icon: string;
  lines: string[];
  when?: (c: GuideCtx) => boolean;
}

interface Counter {
  label: string;
  max: number;
}

export interface GuideSpec {
  id: string;
  title: string;
  subtitle: string;
  theme: "siege" | "beach" | "forest" | "train" | "kitchen";
  players: { min: number; max: number };
  firstPlayerHint: string;
  choice: { label: string; options: { value: number; label: string; hint: string }[]; initial: number };
  stages: { id: string; label: string }[];
  /** Kroki przygotowania po kolei (te, które przeskakują dalej, nie są liczone). */
  setup: string[];
  turnStart: string;
  /** Gra w rundach. start: wspólny krok na początku rundy; rotate: następną rundę zaczyna kolejna osoba. */
  rounds?: { turnsEach: number; start?: string; rotate?: boolean };
  /** Wszyscy grają naraz: tura to runda, a to jest ich liczba. */
  simultaneous?: number;
  steps: Record<string, GuideStepFn>;
  rules: GuideRule[];
  /** Liczniki, które aplikacja prowadzi sama. */
  status?: (c: GuideCtx) => { icon: string; label: string; value: string; low?: boolean }[];
  /** Przegrana, którą aplikacja rozpoznaje z liczników. */
  lost?: (c: GuideCtx) => string | null;
  end:
    /** Punkty liczy kalkulator (game = id szablonu). button: ktoś zaczyna ostatnie tury, każdy ma jeszcze jedną. */
    | { kind: "score"; game: (c: GuideCtx) => string; rival?: string; button?: string; question?: string; lines?: (c: GuideCtx) => string[]; title: string; score: (c: GuideCtx) => string[]; note: (c: GuideCtx) => string }
    | { kind: "coop"; win: string[]; lose: string[]; winCount: Counter; loseCount: Counter; note: string }
    | { kind: "race"; button: string; question: string; lines: string[]; pick: string; tie: string; /** Przeciwnik w grze jednoosobowej (koniec od razu, bez dogrywania rundy). */ rival?: { name: string; tie: string } };
}
