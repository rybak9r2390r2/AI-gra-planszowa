// Kontrakt danych: GameManifest (szablon gry) vs MatchState (stan partii).
import type { FlowPatch, GameFlowSpec } from "./flowTypes.ts";
import type { GameGuideSpec, GuidePatch } from "./guideTypes.ts";

export type ModuleName =
  | "direct_sum"
  | "ratio_multiplier"
  | "tiered_table"
  | "set_collection"
  | "majority_ranking"
  | "boolean_bonus"
  | "penalty_and_caps"
  | "round_tracker";

export const MODULE_NAMES: readonly ModuleName[] = [
  "direct_sum",
  "ratio_multiplier",
  "tiered_table",
  "set_collection",
  "majority_ranking",
  "boolean_bonus",
  "penalty_and_caps",
  "round_tracker",
];

export type TieRule =
  | "split_floor"
  | "split_ceil"
  | "full_each_skip_next"
  | "full_each_keep_next"
  | "none";

export interface RowCaps {
  min_points?: number;
  max_points?: number;
}

export interface Row {
  id: string;
  label: string;
  group?: string;
  hint?: string;
  module: ModuleName;
  // Parametry zależą od modułu (patrz modules.ts). Walidacja w sanitizeManifest.
  params: Record<string, any>;
  caps?: RowCaps;
  /** Role graczy, których dotyczy wiersz (domyślnie wszyscy). */
  applies_to?: string[];
}

export interface TieBreaker {
  id: string;
  label: string;
  direction: "highest" | "lowest";
  /** Jeśli podane, wartością jest wynik punktowy istniejącego wiersza (bez pytania gracza). */
  source_row_id?: string;
  /**
   * Co brać z wiersza source_row_id: "points" (domyślnie) wynik punktowy wiersza,
   * "input" surowy wpis (suma, np. liczba monet zamiast punktów z monet),
   * "input_count" liczba pozycji na liście wpisów (np. liczba ukończonych biletów).
   */
  source_value?: "points" | "input" | "input_count";
}

export interface SoloThreshold {
  min_score: number;
  label: string;
}

export interface GameManifest {
  meta: {
    schema_version: string;
    game_id: string;
    title: string;
    original_title?: string;
    players: { min: number; max: number };
    source_notes?: string;
  };
  rules: {
    win_condition: "highest" | "lowest";
    global_min_score?: number;
    global_max_score?: number;
    tie_breakers: TieBreaker[];
  };
  rows: Row[];
  manual_bonus: { enabled: boolean; label: string };
  /** Opcjonalny Asystent Rozgrywki (przebieg tur). Brak = tryb „Tylko policz punkty”. */
  flow?: GameFlowSpec;
  /** Opcjonalny Przewodnik Krok po Kroku (Asystent Rozgrywki v2): instrukcje bez wpisywania danych. */
  guide?: GameGuideSpec;
  solo_config?: { model: "byos" | "automa"; solo_thresholds?: SoloThreshold[] };
}

export interface RulePatch {
  patch_id: string;
  target_game_id: string;
  type: "variant" | "expansion" | "solo";
  title: string;
  /** Warianty bazowe 10, dodatki 20, 30..., solo 90. */
  priority: number;
  exclusive_group: string | null;
  operations: {
    add_rows?: { after_row_id: string | null; row: Row }[];
    replace_row?: { row_id: string; row: Row }[];
    remove_row?: string[];
    modify_rules?: Partial<GameManifest["rules"]>;
    modify_meta?: Partial<Omit<GameManifest["meta"], "players">> & {
      players?: Partial<GameManifest["meta"]["players"]>;
    };
    solo_config?: NonNullable<GameManifest["solo_config"]>;
    /** Zmiany przebiegu rozgrywki (Asystent). */
    flow?: FlowPatch;
    /** Dopiski do Przewodnika Krok po Kroku (np. nektar z Oceanii w szczegółach kroków). */
    guide?: GuidePatch;
  };
}

export interface Player {
  id: string;
  name: string;
  role?: "human" | "automa";
}

export interface ManualBonusEntry {
  points: number;
  note?: string;
}

export interface MatchState {
  match_id: string;
  date: string;
  players: Player[];
  active_patch_ids: string[];
  /** Surowe wpisy graczy: inputs[playerId][rowId]. Nigdy gotowe punkty. */
  inputs: Record<string, Record<string, unknown>>;
  manual_bonuses?: Record<string, ManualBonusEntry[]>;
  /** Wpisy do remisów, które nie mają source_row_id: tie_breaker_inputs[tieBreakerId][playerId]. */
  tie_breaker_inputs?: Record<string, Record<string, number>>;
  /** Rekord osobisty w trybie solo (BYOS), do porównania z wynikiem. */
  solo_personal_best?: number;
  /** Kopia użytego manifestu zapisywana przy archiwizacji partii. */
  manifest_snapshot?: GameManifest;
}

export interface RankingEntry {
  player_id: string;
  total: number;
  /** Miejsce (1-based); równe miejsca przy nierozstrzygniętym remisie. */
  place: number;
}

export interface SoloResult {
  player_id: string;
  score: number;
  /** Najwyższy osiągnięty próg rangi (null, jeśli żaden). */
  achieved: SoloThreshold | null;
  /** Następny próg do zdobycia (null, jeśli osiągnięto najwyższy). */
  next: SoloThreshold | null;
  personal_best?: number;
  beat_personal_best?: boolean;
}

export interface MatchResult {
  breakdown: Record<string, Record<string, number>>;
  /** Punkty per runda dla wierszy round_tracker: round_details[playerId][rowId]. */
  round_details: Record<string, Record<string, number[]>>;
  totals: Record<string, number>;
  ranking: RankingEntry[];
  needs_tie_breaker: boolean;
  tied_player_ids: string[];
  /** Kryteria remisowe bez danych, o które trzeba dopytać graczy. */
  missing_tie_breaker_ids: string[];
  warnings: string[];
  /** Wynik trybu solo, gdy manifest ma solo_config z progami i przy stole jest jeden człowiek. */
  solo?: SoloResult;
}
