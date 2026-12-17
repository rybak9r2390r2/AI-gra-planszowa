// Kontrakt Przewodnika Krok po Kroku (Asystent Rozgrywki v2): lista kroków z instrukcją,
// przykładem, szczegółami i ściągawką tury. Zero wpisywania danych za graczy i zero blokad:
// stan to tylko bieżący krok, lista ukończonych kroków i licznik rund.
// Opcjonalne pole GameManifest.guide. Bez DOM i bez Node (tsconfig.engine.json).

export type GuideStepKind = "setup" | "turn" | "round_end" | "game_end";

export const GUIDE_STEP_KINDS: readonly GuideStepKind[] = ["setup", "turn", "round_end", "game_end"];

export interface GuideActionCard {
  id: string;
  icon?: string;
  title: string;
  subtitle?: string;
  /** Najwyżej 4 krótkie punkty (np. siedlisko, koszt w pożywieniu/jajach, moc). */
  steps: string[];
  /** Np. przypomnienie o mocach brązowych/różowych. */
  reminder?: string;
  /** Opcjonalne synonimy do komend głosowych (np. „ptak”, „jedzenie”). */
  voice_aliases?: string[];
}

export interface GuideStep {
  id: string;
  /** Np. "PRZYGOTOWANIE", "RUNDA 1 z 4", "KONIEC RUNDY 1". „{N}” = bieżący numer rundy (roundCounter). */
  phaseLabel: string;
  kind: GuideStepKind;
  /** Tytuł kroku („{N}” = numer rundy). */
  title: string;
  /** Krótki opis (1–2 akapity, rozdzielone pustą linią). */
  description: string;
  /** Żółta ramka „💡 Przykład:”. */
  example?: string;
  /** Treść pod przyciskiem „👁 Szczegóły / Dodatki” (także dopiski z nakładek). */
  details?: string[];
  /** Kafelki ściągawki tury (dla kind === "turn"). */
  actions?: GuideActionCard[];
  /** Napis na zielonym przycisku (domyślnie „ZALICZONE — DALEJ”). */
  doneLabel?: string;
  /** Gry bez stałej liczby rund (np. Azul): id kroku startu kolejnej rundy. */
  repeatLoopTargetId?: string;
  /** Napis na przycisku kolejnej rundy (domyślnie „NASTĘPNA RUNDA”). */
  repeatLabel?: string;
}

export interface GameGuideSpec {
  version: 1;
  steps: GuideStep[];
}

export interface GuideState {
  currentStepId: string;
  /** Dziennik kliknięć „ZALICZONE” w kolejności (w grach z pętlą rund id mogą się powtarzać). */
  completedStepIds: string[];
  /** Używane w grach z pętlą repeatLoopTargetId (np. Azul: Runda 1, 2, 3...). */
  roundCounter: number;
  /** Numer rundy przy każdym wpisie completedStepIds (Cofnij przywraca właściwą rundę). */
  completedRounds?: number[];
  /** Ostatni krok zaliczony: gra przeszła do Arkusza Punktów (Cofnij wraca do przewodnika). */
  finished?: boolean;
}

/** Dopiski nakładki (dodatku, wariantu) do przewodnika gry bazowej. */
export interface GuidePatch {
  /** Całkowite zastąpienie przewodnika. */
  replace?: GameGuideSpec;
  /** Dopisanie szczegółów do kroków wskazanych przez id albo do wszystkich kroków danego rodzaju. */
  extend_steps?: GuideStepExtension[];
}

export interface GuideStepExtension {
  step_id?: string;
  kind?: GuideStepKind;
  details: string[];
}
