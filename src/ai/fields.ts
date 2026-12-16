// Deklaratywny opis pól parametrów każdego modułu dla Ekranu Weryfikacji
// oraz konwersja tekst ↔ wartość (bez DOM, testowane w Node).
import type { ModuleName } from "../engine/index.ts";

export type FieldKind =
  | { type: "number"; optional?: boolean; min?: number }
  | { type: "select"; options: [string, string][] }
  | { type: "sign" }
  | { type: "checkbox" }
  | { type: "numbers" } // "5, 2, 0"
  | { type: "strings" } // "Tabliczka, Cyrkiel"
  | { type: "table" } // "1:1, 2:2, 3:4"
  | { type: "rewards_by_players" } // "2: 2 | 3+: 3, 1"
  | { type: "rounds" } // liczba albo "dynamic"
  | { type: "module" }; // podmoduł round_tracker

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  help?: string;
  /** Pokaż pole tylko, gdy warunek spełniony. */
  when?: (params: Record<string, any>) => boolean;
}

const ROUNDING: [string, string][] = [
  ["floor", "w dół"],
  ["ceil", "w górę"],
  ["round", "matematycznie"],
];

export const FIELDS: Record<ModuleName, FieldDef[]> = {
  direct_sum: [
    {
      key: "input_mode",
      label: "Sposób wpisu",
      kind: { type: "select", options: [["additive_list", "Lista wartości (4 + 7 + 2)"], ["single", "Jedna liczba"], ["live_counter", "Licznik na żywo (+1/+2/+3)"]] },
    },
    { key: "sign", label: "Znak", kind: { type: "sign" }, help: "Kara: gracz wpisuje liczby dodatnie, silnik je odejmuje." },
    { key: "allow_negative", label: "Dopuszczaj ujemne wpisy", kind: { type: "checkbox" } },
    { key: "buttons", label: "Przyciski licznika", kind: { type: "numbers" }, when: (p) => p.input_mode === "live_counter" },
  ],
  ratio_multiplier: [
    { key: "per", label: "Co ile sztuk", kind: { type: "number", min: 1 } },
    { key: "points", label: "Punkty", kind: { type: "number" } },
    { key: "rounding", label: "Zaokrąglenie", kind: { type: "select", options: ROUNDING } },
    { key: "max_points", label: "Maks. punktów", kind: { type: "number", optional: true } },
  ],
  penalty_and_caps: [
    { key: "per", label: "Co ile sztuk", kind: { type: "number", min: 1 } },
    { key: "points", label: "Punkty (ujemne)", kind: { type: "number" } },
    { key: "rounding", label: "Zaokrąglenie", kind: { type: "select", options: ROUNDING } },
  ],
  tiered_table: [
    { key: "mode", label: "Tryb", kind: { type: "select", options: [["single_lookup", "Jedna łączna liczba"], ["multi_instance", "Wiele grup (np. każda trasa)"]] } },
    { key: "table", label: "Tabela (liczba:punkty)", kind: { type: "table" }, help: "Np. 1:1, 2:2, 3:4, 4:7" },
    { key: "overflow_rule", label: "Powyżej tabeli", kind: { type: "select", options: [["cap", "wartość ostatniego progu"], ["linear_extra", "dolicz za każdy kolejny"]] } },
    { key: "overflow_points", label: "Punkty za każdy kolejny", kind: { type: "number", optional: true }, when: (p) => p.overflow_rule === "linear_extra" },
  ],
  set_collection: [
    { key: "symbols", label: "Symbole", kind: { type: "strings" } },
    { key: "squared_each", label: "Kwadrat liczby każdego symbolu", kind: { type: "checkbox" } },
    { key: "distinct_set_bonus", label: "Premia za pełny komplet", kind: { type: "number", optional: true } },
    { key: "unique_count_table", label: "Tabela rodzajów (liczba:punkty)", kind: { type: "table" } },
    { key: "wildcards", label: "Jokery", kind: { type: "checkbox" } },
  ],
  majority_ranking: [
    { key: "rewards", label: "Nagrody za miejsca", kind: { type: "numbers" }, help: "Np. 5, 2 (1. i 2. miejsce)" },
    { key: "rewards_by_players", label: "Nagrody wg liczby graczy", kind: { type: "rewards_by_players" }, help: "Np. 2: 2 | 3+: 3, 1 (zastępuje pole wyżej)" },
    {
      key: "tie_rule",
      label: "Remisy",
      kind: {
        type: "select",
        options: [
          ["split_floor", "dziel sumę nagród w dół"],
          ["split_ceil", "dziel sumę nagród w górę"],
          ["full_each_skip_next", "każdy pełna nagroda, następne miejsce przepada"],
          ["full_each_keep_next", "każdy pełna nagroda, następne miejsce zostaje"],
          ["none", "remis bez nagrody"],
        ],
      },
    },
    { key: "base_multiplier", label: "Punkty za każdą jednostkę", kind: { type: "number" } },
    { key: "min_threshold", label: "Minimum do nagrody", kind: { type: "number" } },
  ],
  boolean_bonus: [
    { key: "points", label: "Punkty", kind: { type: "number" } },
    { key: "exclusive", label: "Tylko jeden gracz może mieć premię", kind: { type: "checkbox" } },
  ],
  round_tracker: [
    { key: "rounds", label: "Liczba rund", kind: { type: "rounds" }, help: "Liczba albo „dynamic” (gracze dodają rundy)." },
    { key: "round_labels", label: "Nazwy rund", kind: { type: "strings" } },
    { key: "sub_module", label: "Punktacja rundy", kind: { type: "module" } },
    { key: "penalty_module", label: "Kara w rundzie (opcjonalnie)", kind: { type: "module" } },
    { key: "clamp_min_per_round", label: "Minimalny wynik rundy", kind: { type: "number", optional: true } },
    {
      key: "clamp_mode",
      label: "Próg dotyczy",
      kind: { type: "select", options: [["per_round", "każdej rundy osobno"], ["cumulative", "toru punktów (suma nie spada poniżej)"]] },
      when: (p) => typeof p.clamp_min_per_round === "number",
    },
  ],
};

// ---------- tekst ↔ wartość ----------

export function formatField(kind: FieldKind, value: unknown): string {
  switch (kind.type) {
    case "numbers":
    case "strings":
      return Array.isArray(value) ? value.join(", ") : "";
    case "table":
      return value && typeof value === "object"
        ? Object.entries(value as Record<string, number>)
            .sort((a, b) => Number(a[0]) - Number(b[0]))
            .map(([k, v]) => `${k}:${v}`)
            .join(", ")
        : "";
    case "rewards_by_players":
      return value && typeof value === "object"
        ? Object.entries(value as Record<string, number[]>)
            .map(([k, v]) => `${k}: ${(v ?? []).join(", ")}`)
            .join(" | ")
        : "";
    case "rounds":
    case "number":
      return value === undefined || value === null ? "" : String(value);
    default:
      return value === undefined || value === null ? "" : String(value);
  }
}

const toNum = (s: string): number | undefined => {
  const t = s.trim().replace(",", ".");
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

export class FieldError extends Error {}

/** Dla pól typu "module": gdzie leżą parametry podmodułu. */
export const SUB_PARAMS_KEY: Record<string, string> = { sub_module: "sub_params", penalty_module: "penalty_params" };

/** Zwraca wartość parametru albo undefined (= usuń parametr). Rzuca FieldError przy błędnym tekście. */
export function parseField(kind: FieldKind, text: string): unknown {
  const t = text.trim();
  switch (kind.type) {
    case "number": {
      if (t === "") {
        if (kind.optional) return undefined;
        throw new FieldError("Wpisz liczbę.");
      }
      const n = toNum(t);
      if (n === undefined) throw new FieldError(`„${t}” nie jest liczbą.`);
      if (kind.min !== undefined && n < kind.min) throw new FieldError(`Minimum to ${kind.min}.`);
      return n;
    }
    case "numbers": {
      if (t === "") return undefined;
      const list = t.split(/[;,\s]+/).filter(Boolean).map((x) => toNum(x));
      if (list.some((n) => n === undefined)) throw new FieldError("Wpisz liczby oddzielone przecinkami.");
      return list as number[];
    }
    case "strings": {
      const list = t.split(/[,;]/).map((x) => x.trim()).filter(Boolean);
      return list.length ? list : undefined;
    }
    case "table": {
      if (t === "") return undefined;
      const out: Record<string, number> = {};
      for (const pair of t.split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
        const m = /^(-?\d+)\s*(?::|→|->|=)\s*(-?\d+(?:[.,]\d+)?)$/.exec(pair);
        if (!m) throw new FieldError(`Nie rozumiem „${pair}”. Użyj formatu liczba:punkty, np. 3:4.`);
        out[String(Number(m[1]))] = Number(m[2].replace(",", "."));
      }
      return out;
    }
    case "rewards_by_players": {
      if (t === "") return undefined;
      const out: Record<string, number[]> = {};
      for (const group of t.split("|").map((x) => x.trim()).filter(Boolean)) {
        const m = /^(\d+\+?)\s*:\s*(.+)$/.exec(group);
        if (!m) throw new FieldError(`Nie rozumiem „${group}”. Użyj formatu 2: 2 | 3+: 3, 1.`);
        const list = m[2].split(/[,\s]+/).filter(Boolean).map(toNum);
        if (list.some((n) => n === undefined)) throw new FieldError(`Nagrody dla „${m[1]}” muszą być liczbami.`);
        out[m[1]] = list as number[];
      }
      return out;
    }
    case "rounds": {
      if (t === "" || /^dyn/i.test(t)) return "dynamic";
      const n = toNum(t);
      if (n === undefined || !Number.isInteger(n) || n < 1) throw new FieldError("Wpisz liczbę rund (≥ 1) albo „dynamic”.");
      return n;
    }
    case "sign":
      return t === "-1" ? -1 : undefined;
    default:
      return t;
  }
}
