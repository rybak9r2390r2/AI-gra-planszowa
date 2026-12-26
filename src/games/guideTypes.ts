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
  lastTurnOf: (player:number)=>number;
  names: string[];
  /** Runda od 0 (gdy gra ma rundy) i ile tur zostało w niej temu graczowi, z tą włącznie. */
  round: number;
  left: number;
  /** Pamięć gry: brak wpisu = 0. */
  v: (key: string) => number;
}

export interface GuideOption {
  label: string;
  /** Id kroku albo: "next" (następna tura), "last" (jak next, ale zaczynają się ostatnie tury), "win", "end" (punktacja). */
  go: string;
  icon?: string;
  /** Mały podpis: co dostaję, ile to kosztuje. */
  sub?: string;
  set?: Record<string, number>;
  /** Odpowiedź jako pas planszy: kolor siedliska i jego pola. */
  tone?: string;
  slots?: GuideSlot[];
}

/** Pole na planszy gracza. */
export interface GuideSlot {
  kind: "bird" | "now" | "free";
  icon: string;
  label: string;
  /** Można tu coś dopłacić. */
  extra?: boolean;
  /** Kolor mocy ptaka. */
  power?: string;
  /** Która z kolei działa ta moc. */
  order?: number;
  bonus?: number;
  activating?: boolean;
  name: string;
  tap?: GuideOption;
}

export interface GuideStep {
  calculator?: { label:string; unit:string; tiers:readonly import("../engine/progress.ts").Tier[] };
  /** Etap z GuideSpec.stages; brak = przygotowanie gry. */
  stage?: string;
  resolving?: boolean;
  icon: string;
  title: string;
  lines?: string[];
  note?: string;
  /** Kiedy ten krok może zakończyć grę przegraną. */
  danger?: string;
  /** Pokazuje kafelki zasad pod krokiem. */
  rules?: boolean;
  /** Obrazek i kolory inne niż w całej grze (np. siedlisko). */
  scene?: string;
  /** Co dostajesz, narysowane tyle razy, ile sztuk. */
  gains?: { icon: string; n: number };
  /** Rząd pól jak na planszy. */
  row?: GuideSlot[];
  /** Rzeczy dobrowolne: „możesz”. */
  offers?: string[];
  /** Coś, co dotyczy innych osób przy stole. */
  alert?: string;
  /** Odpowiedzi jako klawiatura: liczba kolumn. */
  pad?: number;
  /** Krok wspólny, bez awatara gracza. */
  everyone?: true;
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
  theme: "siege" | "beach" | "forest" | "train" | "kitchen" | "birds";
  players: { min: number; max: number };
  firstPlayerHint: string;
  choice: { label: string; options: { value: number; label: string; hint: string }[]; initial: number };
  stages: { id: string; label: string }[];
  /** Kroki przygotowania po kolei (te, które przeskakują dalej, nie są liczone). */
  setup: string[];
  turnStart: string;
  /** Gra w rundach. start: wspólny krok na początku rundy; rotate: następną rundę zaczyna kolejna osoba. */
  /** turnsEach jako lista: każda runda ma inną liczbę tur, a po ostatniej krok start jeszcze się pokazuje. */
  rounds?: { turnsEach: number | number[]; start?: string; rotate?: boolean };
  /** Wszyscy grają naraz: tura to runda, a to jest ich liczba. */
  simultaneous?: number;
  steps: Record<string, GuideStepFn>;
  rules: GuideRule[];
  /** Liczniki, które aplikacja prowadzi sama. */
  status?: (c: GuideCtx) => { icon: string; label: string; value: string; low?: boolean }[];
  /** Wszyscy gracze u góry ekranu; dotknięcie pokazuje planszę tej osoby. */
  team?: { points: (c: GuideCtx, player: number) => number; board: (c: GuideCtx, player: number) => Omit<GuideOption, "go">[]; note: string };
  /** Przegrana, którą aplikacja rozpoznaje z liczników. */
  lost?: (c: GuideCtx) => string | null;
  end:
    /** Punkty liczy kalkulator (game = id szablonu). button: ktoś zaczyna ostatnie tury, każdy ma jeszcze jedną. */
    | { kind: "score"; game: (c: GuideCtx) => string; rival?: string; button?: string; question?: string; lines?: (c: GuideCtx) => string[]; /** Dodatki i punkty znane z gry: od razu trafiają do kalkulatora. */ fill?: (c: GuideCtx) => { patches: string[]; inputs: Record<string, unknown>[] }; title: string; score: (c: GuideCtx) => string[]; note: (c: GuideCtx) => string }
    | { kind: "coop"; win: string[]; lose: string[]; winCount: Counter; loseCount: Counter; note: string }
    | { kind: "race"; button: string; question: string; lines: string[]; pick: string; tie: string; /** Przeciwnik w grze jednoosobowej (koniec od razu, bez dogrywania rundy). */ rival?: { name: string; tie: string } };
}
