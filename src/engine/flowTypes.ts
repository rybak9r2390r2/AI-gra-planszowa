// Kontrakt Asystenta Rozgrywki: 7 klocków (variables, setup, rounds, turn_actions, triggers,
// end_of_round, end_of_game). Opcjonalne pole GameManifest.flow; gry bez niego działają jak dotąd.
// Bez DOM i bez Node (tsconfig.engine.json).

export type VarScope = "global" | "player" | "round";

export interface FlowVariableDef {
  /** Np. "nektar_las". Unikalne w obrębie flow. */
  id: string;
  /** Np. "Wydany nektar (Las)". */
  label: string;
  /**
   * global: jedna wartość dla stołu; player: wartość każdego gracza przez całą grę;
   * round: wartość każdego gracza zerowana na koniec rundy (wcześniej zapisywana do archiwum rundy).
   */
  scope: VarScope;
  initial: number;
  min?: number;
  max?: number;
  /** Id wiersza w GameManifest.rows, do którego trafia wartość przy przejściu do punktacji. */
  maps_to_score_row?: string;
  /**
   * Dla wierszy rundowych z karą w każdej rundzie (np. Azul: mur i podłoga): do której części
   * wpisu rundy trafia wartość. Domyślnie "main".
   */
  score_part?: "main" | "penalty";
}

export interface SetupRule {
  id: string;
  label: string;
  kind: "checklist" | "sum_budget";
  hint?: string;
  /** Tylko sum_budget: zmienne gracza, których suma musi wynosić target_sum (np. karty + pożywienie = 5). */
  variable_ids?: string[];
  target_sum?: number;
}

export interface QuickDelta {
  /** Stała nagroda przyznawana razem z akcją. Bez pola jest to nadal przycisk. */
  automatic?: true;
  var_id: string;
  delta: number;
  /** Np. "+1 nektar (Las)". */
  label: string;
}

export interface FlowActionDef {
  id: string;
  /** Np. "Zagraj ptaka". */
  label: string;
  /** Koszt w akcjach (fixed_budget). Domyślnie 1. */
  action_cost: number;
  /** Najwyżej 3 krótkie kroki pokazywane w trybie „Uczę się zasad”. */
  steps: string[];
  /** Nieblokujące przypomnienia o zdolnościach po wykonaniu akcji. */
  triggers: string[];
  /** Szybkie przyciski zmiany zmiennych gracza, który wykonał akcję. */
  quick_deltas?: QuickDelta[];
}

export interface FlowRounds {
  /** fixed_budget: każdy gracz ma budżet akcji na rundę; manual_end: rundę kończy się ręcznie. */
  mode: "fixed_budget" | "manual_end";
  /** Liczba rund (brak = do ręcznego końca gry). */
  count?: number;
  /** Budżet akcji gracza w kolejnych rundach, np. [8, 7, 6, 5]. Wymagany przy fixed_budget. */
  budgets_per_round?: number[];
  /** sequential: gracze po kolei; simultaneous: wszyscy naraz, jeden przycisk „Następna tura”. */
  turn_order: "sequential" | "simultaneous";
  first_player_rule: "rotate_clockwise" | "manual_pick" | "fixed";
  /** Ile akcji gracz wykonuje w jednej turze, zanim tura przejdzie dalej (domyślnie 1). */
  actions_per_turn?: number;
  /**
   * Gry bez stałej liczby rund: pytanie przy zamykaniu rundy, czy gra się kończy
   * (np. Azul: „Ktoś ukończył poziomy rząd muru?”). Brak = tekst domyślny w UI.
   */
  end_game_question?: string;
}

/** Najdłuższe pytanie o koniec gry (po przycięciu). */
export const END_GAME_QUESTION_MAX = 120;

export interface FlowCard {
  name: string;
  action_id?: string;
  note?: string;
}

export interface GameFlowSpec {
  version: 1;
  variables: FlowVariableDef[];
  setup: SetupRule[];
  rounds: FlowRounds;
  turn_actions: FlowActionDef[];
  /** Checklista zamknięcia rundy. */
  end_of_round: string[];
  /** Przypomnienia przed punktacją końcową. */
  end_of_game: string[];
  /** Tabela kart pod przyszły czytnik (Etap 4). Klucz = id karty albo UID tagu. */
  cards?: Record<string, FlowCard>;
}

/** Zmiany flow w nakładce (dodatek, wariant). Kolejność: replace → add_* → extend_actions. */
export interface FlowPatch {
  /** Całkowite zastąpienie (np. tryb solo z innym przebiegiem rund). */
  replace?: GameFlowSpec;
  add_variables?: FlowVariableDef[];
  add_setup?: SetupRule[];
  add_actions?: FlowActionDef[];
  /** Dopisanie kroków, przypomnień i szybkich przycisków do istniejących akcji. */
  extend_actions?: { action_id: string; steps?: string[]; triggers?: string[]; quick_deltas?: QuickDelta[] }[];
  add_end_of_round?: string[];
  add_end_of_game?: string[];
  /** Zmiana parametrów rund (np. inny budżet w wariancie). */
  modify_rounds?: Partial<FlowRounds>;
}

// ---------- zdarzenia (jedna szyna: ekran i w przyszłości czytnik kart) ----------

export type FlowEvent =
  | { type: "COMPLETE_SETUP"; firstPlayerId?: string }
  | { type: "PERFORM_ACTION"; actionId: string; playerId?: string }
  | { type: "CHECK_TRIGGER"; index: number; checked: boolean }
  | { type: "ADJUST_VAR"; varId: string; delta: number; playerId?: string }
  | { type: "ADJUST_BUDGET"; delta: number; playerId: string }
  | { type: "END_TURN" }
  /** last: „to była ostatnia runda” (gry bez stałej liczby rund, np. Azul). */
  | { type: "END_ROUND"; nextFirstPlayerId?: string; last?: boolean }
  | { type: "FINISH_GAME" }
  | { type: "UNDO" }
  | { type: "CARD_SCANNED"; cardId: string; rawUid?: string };

/** Zdarzenia zapisywane w historii (UNDO nie jest zapisywane: usuwa ostatni wpis). */
export type RecordedFlowEvent = Exclude<FlowEvent, { type: "UNDO" }>;

/** Zapis w IndexedDB: tylko lista zdarzeń. Stan wylicza replayFlow(). */
export interface PersistedFlowState {
  version: 1;
  events: RecordedFlowEvent[];
}

export type FlowPhase =
  /** Przygotowanie gry (checklista, zmienne startowe). */
  | "setup"
  /** Trwa runda. */
  | "playing"
  /** Budżety wyczerpane: checklista końca rundy, potem END_ROUND. */
  | "round_end"
  /** Po ostatniej rundzie: przypomnienia końcowe, potem FINISH_GAME. */
  | "game_end"
  | "finished";

export interface FlowLastAction {
  checked?: number[];
  playerId: string;
  actionId: string;
  /** Przypomnienia akcji (do pokazania po jej wykonaniu). */
  triggers: string[];
}

/** Stan wyliczony z listy zdarzeń. Niemutowalny: każde zdarzenie daje nowy obiekt. */
export interface FlowState {
  phase: FlowPhase;
  /** Kolejność graczy przy stole (zgodnie z ruchem wskazówek zegara). */
  player_ids: string[];
  /** Numer rundy od 1. */
  round: number;
  /** Indeks gracza rozpoczynającego rundę. */
  first_player_index: number;
  /** Indeks gracza, który ma turę (sequential). */
  current_player_index: number;
  /** Numer tury w rundzie (od 1). */
  turn: number;
  /** Akcje wykonane w bieżącej turze (sequential). */
  actions_this_turn: number;
  /** Zdarzenia w bieżącej rundzie (akcje, zmiany zmiennych). 0 = runda jeszcze pusta. */
  round_activity: number;
  /** Pozostały budżet akcji w rundzie (fixed_budget). */
  budgets: Record<string, number>;
  global_vars: Record<string, number>;
  /** player_vars[playerId][varId]: zmienne o zasięgu player i round. */
  player_vars: Record<string, Record<string, number>>;
  /** round_archive[playerId][varId][r]: wartość zmiennej rundowej z rundy r+1. */
  round_archive: Record<string, Record<string, number[]>>;
  /** Ile razy każdy gracz wykonał każdą akcję (cała gra). */
  action_counts: Record<string, Record<string, number>>;
  last_action: FlowLastAction | null;
  /** Liczba zastosowanych zdarzeń (= długość historii). */
  event_count: number;
}

export type FlowErrorCode =
  | "wrong_phase"
  | "unknown_action"
  | "unknown_var"
  | "unknown_player"
  | "unknown_card"
  | "no_budget"
  | "setup_invalid"
  | "first_player_required"
  | "nothing_to_undo";

export interface FlowError {
  code: FlowErrorCode;
  message: string;
}

export type FlowResult =
  | { ok: true; state: FlowState; persisted: PersistedFlowState }
  | { ok: false; state: FlowState; persisted: PersistedFlowState; error: FlowError };
