// Kontrakt AI → Silnik: zamknięty katalog modułów i kształt odpowiedzi.
// Jedno źródło prawdy dla promptów, ekranu weryfikacji i walidacji ai_audit.
import type { ModuleName } from "../engine/index.ts";

export interface ModuleDoc {
  name: ModuleName;
  /** Polska nazwa w interfejsie. */
  label: string;
  /** Opis dla AI: kiedy używać modułu. */
  use: string;
  /** Parametry z typami i znaczeniem. */
  params: string;
  /** Co gracz wpisuje przy stole. */
  input: string;
  example: Record<string, unknown>;
}

export const MODULE_DOCS: ModuleDoc[] = [
  {
    name: "direct_sum",
    label: "Suma punktów",
    use: "Gracz wpisuje gotowe punkty (karty o różnych wartościach, tor punktacji, punkty liczone na bieżąco).",
    params:
      'input_mode: "single" (jedna liczba) | "additive_list" (dopisywanie wielu wartości, np. punkty z kart) | "live_counter" (tor na żywo z przyciskami); allow_negative: boolean; sign: 1 | -1 (-1 = wiersz kar, gracz wpisuje liczby dodatnie, silnik je odejmuje); buttons: number[] (tylko live_counter, np. [1,2,3])',
    input: "liczba lub lista liczb",
    example: { input_mode: "additive_list", allow_negative: false },
  },
  {
    name: "ratio_multiplier",
    label: "Przelicznik zasobów",
    use: "Zamiana liczby sztuk na punkty w stałej proporcji (np. 1 jajo = 1 pkt, 3 monety = 1 pkt, 1 żeton = 2 pkt).",
    params: 'per: number > 0 (dzielnik); points: number (mnożnik, ujemny dla kar); rounding: "floor" | "ceil" | "round"; max_points?: number',
    input: "liczba sztuk",
    example: { per: 3, points: 1, rounding: "floor" },
  },
  {
    name: "tiered_table",
    label: "Tabela progowa",
    use: "Punkty rosną nieliniowo z liczbą elementów (długości tras, liczba pól, zbite kafelki).",
    params:
      'mode: "single_lookup" (jedna łączna liczba) | "multi_instance" (wiele osobnych grup, np. każda trasa osobno); table: { "<liczba>": punkty } (klucze to liczby jako tekst, wartość z najwyższego progu <= wpisu); overflow_rule: "cap" | "linear_extra"; overflow_points?: number (punkty za każdy element ponad tabelę przy linear_extra)',
    input: "liczba albo lista długości",
    example: { mode: "multi_instance", table: { "1": 1, "2": 2, "3": 4, "4": 7 }, overflow_rule: "cap" },
  },
  {
    name: "set_collection",
    label: "Zbiory i komplety",
    use: "Punkty za kombinacje symboli lub kolorów (np. nauka w 7 Cudach Świata).",
    params:
      "symbols: string[]; squared_each?: boolean | number (suma kwadratów liczności, liczba = mnożnik); distinct_set_bonus?: number (premia × liczba pełnych kompletów różnych symboli); unique_count_table?: { \"<liczba rodzajów>\": punkty }; wildcards?: boolean (jokery przypisywane optymalnie przez silnik). Reguły można łączyć w jednym wierszu.",
    input: "liczba sztuk każdego symbolu (+ jokery)",
    example: { symbols: ["Tabliczka", "Cyrkiel", "Koło"], squared_each: true, distinct_set_bonus: 7, wildcards: true },
  },
  {
    name: "majority_ranking",
    label: "Przewagi między graczami",
    use: "Punkty za 1., 2., 3. miejsce w kategorii porównywanej między graczami (przewagi, najlepsze danie, największy obszar).",
    params:
      'rewards: number[] (nagrody za kolejne miejsca) LUB rewards_by_players: { "2": number[], "3+": number[] } (gdy nagrody zależą od liczby graczy); base_multiplier: number (domyślnie 0; np. 1 = dodatkowo 1 pkt za każdą jednostkę wartości, bez ponownego wpisywania); min_threshold: number (domyślnie 1); tie_rule: "split_floor" (suma nagród remisujących miejsc dzielona w dół) | "split_ceil" | "full_each_skip_next" (każdy pełna nagroda, kolejne miejsce przepada) | "full_each_keep_next" (każdy pełna nagroda, kolejne miejsce zostaje) | "none" (remis = brak nagrody)',
    input: "liczba (wartość porównywana)",
    example: { rewards: [5, 2], min_threshold: 1, tie_rule: "split_floor" },
  },
  {
    name: "boolean_bonus",
    label: "Premia Tak/Nie",
    use: "Jednorazowy warunek dający stałe punkty (np. najdłuższa trasa +10, skompletowane menu).",
    params: "points: number (może być ujemne); exclusive: boolean (true = premię może mieć tylko jeden gracz)",
    input: "tak / nie",
    example: { points: 10, exclusive: false },
  },
  {
    name: "penalty_and_caps",
    label: "Kara za sztukę",
    use: "Odejmowanie punktów za sztukę (np. 1 pkt za każdą kartę na ręce). Limity całego wyniku ustawiaj w rules, limity wiersza w caps.",
    params: 'per: number > 0; points: number (domyślnie -1); rounding: "floor" | "ceil" | "round"',
    input: "liczba sztuk",
    example: { per: 1, points: -1, rounding: "floor" },
  },
  {
    name: "round_tracker",
    label: "Punktacja rundowa",
    use: "Część punktów liczona po każdej rundzie lub etapie.",
    params:
      'rounds: liczba całkowita >= 1 | "dynamic" (gracze dodają rundy); round_label_prefix?: string; round_labels?: string[]; sub_module: dowolny moduł oprócz round_tracker; sub_params: parametry podmodułu; penalty_module?: moduł kary w każdej rundzie (np. tiered_table z ujemnymi punktami); penalty_params?; clamp_min_per_round?: number (minimalny wynik rundy, np. 0); clamp_mode?: "per_round" (domyślnie) | "cumulative" (tor punktów nie schodzi poniżej progu)',
    input: "lista wpisów, po jednym na rundę",
    example: { rounds: 4, round_label_prefix: "Runda", sub_module: "direct_sum", sub_params: { input_mode: "single" } },
  },
];

export const MODULE_LABELS: Record<string, string> = Object.fromEntries(MODULE_DOCS.map((m) => [m.name, m.label]));

/** Opis struktury GameManifest dla promptu (TypeScript-podobny, zwięzły). */
export const MANIFEST_SHAPE = `GameManifest = {
  "meta": { "schema_version": "1.0", "game_id": string (kebab-case, np. "moja-gra"), "title": string, "original_title"?: string, "players": { "min": number, "max": number }, "source_notes"?: string },
  "rules": {
    "win_condition": "highest" | "lowest",
    "global_min_score"?: number, "global_max_score"?: number,
    "tie_breakers": [ { "id": string, "label": string, "direction": "highest" | "lowest", "source_row_id"?: string (id istniejącego wiersza), "source_value"?: "points" | "input" | "input_count" } ]
  },
  "rows": [ { "id": string (snake_case, unikalny), "label": string, "group"?: string, "hint"?: string, "module": <nazwa z katalogu>, "params": { ... }, "caps"?: { "min_points"?: number, "max_points"?: number } } ],
  "manual_bonus": { "enabled": true, "label": "Korekty ręczne" },
  "solo_config"?: { "model": "byos" | "automa", "solo_thresholds"?: [ { "min_score": number, "label": string } ] }
}`;

export const PATCH_SHAPE = `RulePatch = {
  "patch_id": string (kebab-case), "target_game_id": string, "type": "variant" | "expansion" | "solo", "title": string,
  "priority": number (warianty 10, dodatki 20/30/…, solo 90), "exclusive_group": string | null (warianty wzajemnie wykluczające się mają tę samą grupę),
  "operations": {
    "add_rows"?: [ { "after_row_id": string | null, "row": Row } ],
    "replace_row"?: [ { "row_id": string, "row": Row } ],
    "remove_row"?: string[],
    "modify_rules"?: { "win_condition"?, "global_min_score"?, "global_max_score"?, "tie_breakers"? },
    "modify_meta"?: { "title"?, "source_notes"?, "players"?: { "min"?: number, "max"?: number } },
    "solo_config"?: { "model": "byos" | "automa", "solo_thresholds"?: [ { "min_score": number, "label": string } ] }
  }
}
Dodatek, który nie zmienia punktacji, ma "operations": {}.`;

export const AUDIT_SHAPE = `ai_audit = {
  "confidence": number od 0 do 1 (ogólna pewność odczytu),
  "source_citations": [ { "row_id": string, "page"?: number, "quote": string (krótki cytat z instrukcji, do 200 znaków) } ],
  "warnings": string[] (wątpliwości, które gracz powinien sprawdzić),
  "unmapped_rules": string[] (zasady punktacji, których nie dało się wyrazić modułami; zostaną w korektach ręcznych)
}`;

export interface Citation {
  row_id: string;
  page?: number;
  quote: string;
}

export interface AiAudit {
  /** 0..1 albo null, gdy AI nie podało. */
  confidence: number | null;
  source_citations: Citation[];
  warnings: string[];
  unmapped_rules: string[];
}

export const EMPTY_AUDIT: AiAudit = { confidence: null, source_citations: [], warnings: [], unmapped_rules: [] };
