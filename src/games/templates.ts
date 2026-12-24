import type { GameManifest, RulePatch, Row } from "../engine/types.ts";
import { azulFlow, wingspanFlow, wingspanOceaniaFlow } from "./flows.ts";

const MANUAL = { enabled: true, label: "Korekty ręczne" } as const;
const meta = (
  game_id: string,
  title: string,
  min: number,
  max: number,
  extra: { original_title?: string; source_notes?: string } = {},
) => ({ schema_version: "1.0", game_id, title, players: { min, max }, ...extra });

const addList = (id: string, label: string, hint?: string, extra: Record<string, unknown> = {}): Row => ({
  id,
  label,
  ...(hint ? { hint } : {}),
  module: "direct_sum",
  params: { input_mode: "additive_list", allow_negative: false, ...extra },
});

const ratio = (id: string, label: string, per: number, points: number, hint?: string): Row => ({
  id,
  label,
  ...(hint ? { hint } : {}),
  module: "ratio_multiplier",
  params: { per, points, rounding: "floor" },
});

// ---------- Gra 1: Na Skrzydłach (+ Oceania) ----------

export const wingspanBase: GameManifest = {
  meta: meta("wingspan-base", "Na Skrzydłach", 1, 5, { original_title: "Wingspan" }),
  rules: {
    win_condition: "highest",
    global_min_score: 0,
    tie_breakers: [{ id: "unused_food", label: "Niewykorzystane żetony pożywienia", direction: "highest" }],
  },
  rows: [
    addList("birds", "Ptaki", "Suma punktów (piórek) ze wszystkich zagranych kart ptaków."),
    addList("bonus_cards", "Karty bonusowe", "Punkty ze spełnionych kart bonusowych."),
    {
      id: "round_goals",
      label: "Cele końca rund",
      hint: "Punkty zdobyte na planszy celów po każdej z 4 rund.",
      module: "round_tracker",
      params: {
        rounds: 4,
        round_label_prefix: "Runda",
        sub_module: "direct_sum",
        sub_params: { input_mode: "single", allow_negative: false },
      },
    },
    ratio("eggs", "Jaja", 1, 1, "1 punkt za każde jajo leżące na kartach ptaków."),
    ratio("cached_food", "Pożywienie na kartach", 1, 1, "1 punkt za każdy żeton pożywienia składowany na kartach ptaków."),
    ratio("tucked_cards", "Karty podłożone", 1, 1, "1 punkt za każdą kartę podłożoną pod karty ptaków."),
  ],
  manual_bonus: MANUAL,
  flow: wingspanFlow,
};

const nectarRow = (id: string, label: string): Row => ({
  id,
  label,
  group: "Nektar (Oceania)",
  module: "majority_ranking",
  params: { rewards: [5, 2, 0], min_threshold: 1, tie_rule: "split_floor", base_multiplier: 0 },
});

export const wingspanOceania: RulePatch = {
  patch_id: "wingspan-exp-oceania",
  target_game_id: "wingspan-base",
  type: "expansion",
  title: "Dodatek: Oceania",
  priority: 20,
  exclusive_group: null,
  operations: {
    add_rows: [
      { after_row_id: "tucked_cards", row: nectarRow("nectar_forest", "Nektar — Las") },
      { after_row_id: "nectar_forest", row: nectarRow("nectar_grassland", "Nektar — Łąka") },
      { after_row_id: "nectar_grassland", row: nectarRow("nectar_wetland", "Nektar — Mokradła") },
    ],
    flow: wingspanOceaniaFlow,
  },
};

/** Dodatek bez zmian w punktacji, służy tylko do oznaczania historii partii. */
export const wingspanEurope: RulePatch = {
  patch_id: "wingspan-exp-europe",
  target_game_id: "wingspan-base",
  type: "expansion",
  title: "Dodatek: Europa",
  priority: 20,
  exclusive_group: null,
  operations: {},
};

// ---------- Gra 2: 7 Cudów Świata ----------

export const sevenWonders: GameManifest = {
  meta: meta("7-wonders", "7 Cudów Świata", 2, 7, { original_title: "7 Wonders" }),
  rules: {
    win_condition: "highest",
    tie_breakers: [
      { id: "coins", label: "Monety", direction: "highest", source_row_id: "coins", source_value: "input" },
    ],
  },
  rows: [
    addList("military", "Konflikty militarne", "Żetony militarne: dodatnie i ujemne.", { allow_negative: true }),
    ratio("coins", "Skarbiec (monety)", 3, 1, "1 punkt za każde 3 monety."),
    addList("wonders", "Cuda"),
    addList("civil", "Cywilne"),
    addList("commercial", "Handlowe"),
    addList("guilds", "Gildie"),
    {
      id: "science",
      label: "Nauka",
      module: "set_collection",
      params: {
        symbols: ["Tabliczka", "Cyrkiel", "Koło"],
        squared_each: true,
        distinct_set_bonus: 7,
        wildcards: true,
      },
    },
  ],
  manual_bonus: MANUAL,
};

// ---------- Gra 3: Kaskadia ----------

const HABITATS: [string, string][] = [
  ["mountain", "Góry"],
  ["forest", "Lasy"],
  ["prairie", "Prerie"],
  ["wetland", "Mokradła"],
  ["river", "Rzeki"],
];

const habitat = (id: string, label: string): Row => ({
  id,
  label,
  group: "Siedliska",
  hint: "Rozmiar największego obszaru siedliska (1 pkt za kafelek + premia za przewagę).",
  module: "majority_ranking",
  params: {
    base_multiplier: 1,
    rewards_by_players: { "2": [2], "3+": [3, 1] },
    min_threshold: 1,
    tie_rule: "split_floor",
  },
});

export const cascadia: GameManifest = {
  meta: meta("cascadia", "Kaskadia", 2, 4, { original_title: "Cascadia" }),
  rules: {
    win_condition: "highest",
    tie_breakers: [
      { id: "nature_tokens", label: "Żetony natury", direction: "highest", source_row_id: "nature_tokens" },
    ],
  },
  rows: [
    ...["bear:Niedźwiedź", "salmon:Łosoś", "hawk:Jastrząb", "elk:Jeleń", "fox:Lis"].map((s) => {
      const [id, label] = s.split(":");
      return {
        id,
        label,
        group: "Zwierzęta",
        module: "direct_sum",
        params: { input_mode: "single", allow_negative: false },
      } as Row;
    }),
    ...HABITATS.map(([id, label]) => habitat(id, label)),
    ratio("nature_tokens", "Szyszki (żetony natury)", 1, 1),
  ],
  manual_bonus: MANUAL,
};

/** Solo: brak przewag; 1 pkt za kafelek i +2 pkt, gdy siedlisko ma co najmniej 7 kafelków. */
const SOLO_HABITAT_TABLE: Record<string, number> = { "0": 0, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 9 };

export const cascadiaSolo: RulePatch = {
  patch_id: "cascadia-solo",
  target_game_id: "cascadia",
  type: "solo",
  title: "Tryb solo",
  priority: 90,
  exclusive_group: null,
  operations: {
    modify_meta: { players: { min: 1, max: 1 } },
    replace_row: HABITATS.map(([id, label]) => ({
      row_id: id,
      row: {
        id,
        label,
        group: "Siedliska",
        hint: "Rozmiar największego obszaru siedliska: 1 pkt za kafelek, +2 pkt przy 7 lub więcej kafelkach.",
        module: "tiered_table",
        params: { mode: "single_lookup", table: SOLO_HABITAT_TABLE, overflow_rule: "linear_extra", overflow_points: 1 },
      } as Row,
    })),
    solo_config: {
      model: "byos",
      solo_thresholds: [60, 70, 80, 90, 100, 110].map((min_score) => ({ min_score, label: `${min_score}+ pkt` })),
    },
  },
};

// ---------- Gra 4: Azul ----------

export const azul: GameManifest = {
  meta: meta("azul", "Azul", 2, 4, {
    source_notes:
      "Kara za podłogę liczona razem z punktami z muru; wynik na torze nie spada poniżej 0 (clamp_mode: cumulative).",
  }),
  rules: {
    win_condition: "highest",
    global_min_score: 0,
    tie_breakers: [
      { id: "complete_rows", label: "Pełne poziome rzędy", direction: "highest", source_row_id: "complete_rows", source_value: "input" },
    ],
  },
  rows: [
    {
      id: "rounds",
      label: "Punktacja rund",
      hint: "Punkty z muru oraz kafelki zbite na podłogę, osobno dla każdej rundy.",
      module: "round_tracker",
      params: {
        rounds: "dynamic",
        sub_module: "direct_sum",
        sub_params: { input_mode: "single", allow_negative: false },
        penalty_module: "tiered_table",
        penalty_params: {
          mode: "single_lookup",
          table: { "1": -1, "2": -2, "3": -4, "4": -6, "5": -8, "6": -11, "7": -14 },
          overflow_rule: "cap",
        },
        clamp_min_per_round: 0,
        clamp_mode: "cumulative",
      },
    },
    ratio("complete_rows", "Pełne poziome rzędy", 1, 2),
    ratio("complete_cols", "Pełne pionowe kolumny", 1, 7),
    ratio("complete_colors", "Pełne kolory", 1, 10),
  ],
  manual_bonus: MANUAL,
  flow: azulFlow,
};

// ---------- Gra 5: Wsiąść do Pociągu ----------

export const ticketToRide: GameManifest = {
  meta: meta("ticket-to-ride", "Wsiąść do Pociągu", 2, 5, { original_title: "Ticket to Ride" }),
  rules: {
    win_condition: "highest",
    tie_breakers: [
      { id: "tickets_done", label: "Liczba ukończonych biletów", direction: "highest", source_row_id: "tickets_done", source_value: "input_count" },
      { id: "longest_route", label: "Najdłuższa trasa", direction: "highest", source_row_id: "longest_route" },
    ],
  },
  rows: [
    {
      id: "routes",
      label: "Trasy na planszy",
      hint: "Dotknij długość każdej ułożonej trasy.",
      module: "tiered_table",
      params: {
        mode: "multi_instance",
        table: { "1": 1, "2": 2, "3": 4, "4": 7, "5": 10, "6": 15 },
        overflow_rule: "cap",
      },
    },
    addList("tickets_done", "Ukończone bilety", undefined, { sign: 1 }),
    addList("tickets_failed", "Nieukończone bilety", "Wpisuj liczby dodatnie, aplikacja odejmie.", { sign: -1 }),
    { id: "longest_route", label: "Najdłuższa trasa", module: "boolean_bonus", params: { points: 10, exclusive: false } },
  ],
  manual_bonus: MANUAL,
};

export const ticketToRideEurope: GameManifest = {
  meta: meta("ticket-to-ride-europe", "Wsiąść do Pociągu: Europa", 2, 5, { original_title: "Ticket to Ride: Europe" }),
  rules: {
    win_condition: "highest",
    tie_breakers: [
      { id: "tickets_done", label: "Liczba ukończonych biletów", direction: "highest", source_row_id: "tickets_done", source_value: "input_count" },
      { id: "stations", label: "Najmniej postawionych dworców", direction: "highest", source_row_id: "stations", source_value: "input" },
      { id: "longest_route", label: "Europejski Ekspres", direction: "highest", source_row_id: "longest_route" },
    ],
  },
  rows: [
    {
      id: "routes",
      label: "Trasy na planszy",
      hint: "Dotknij długość każdej ułożonej trasy.",
      module: "tiered_table",
      params: { mode: "multi_instance", table: { "1": 1, "2": 2, "3": 4, "4": 7, "6": 15, "8": 21 }, overflow_rule: "cap" },
    },
    addList("tickets_done", "Ukończone bilety", undefined, { sign: 1 }),
    addList("tickets_failed", "Nieukończone bilety", "Wpisuj liczby dodatnie, aplikacja odejmie.", { sign: -1 }),
    {
      id: "stations",
      label: "Dworce, które Ci zostały",
      hint: "Od 0 do 3. Każdy niepostawiony dworzec to 4 punkty.",
      module: "ratio_multiplier",
      params: { per: 1, points: 4, rounding: "floor", max_points: 12 },
    },
    { id: "longest_route", label: "Europejski Ekspres (najdłuższa trasa)", module: "boolean_bonus", params: { points: 10, exclusive: false } },
  ],
  manual_bonus: MANUAL,
};

// ---------- Gra 6: Zwierzęce Rewolucje (+ Jadłowózki) ----------

const FRIENDLY_TIE = { rewards: [1], min_threshold: 1, tie_rule: "full_each_keep_next", base_multiplier: 0 } as const;

const dish = (n: number): Row => ({
  id: `dish_${n}`,
  label: `Danie ${n}`,
  group: "Posiłek dla Krytyka",
  hint: "Wartość dania po uwzględnieniu przypraw. Najlepsze danie w kategorii: 1★ (każdy remisujący też 1★).",
  module: "majority_ranking",
  params: { ...FRIENDLY_TIE },
});

export const critterKitchen: GameManifest = {
  meta: meta("critter-kitchen", "Zwierzęce Rewolucje", 1, 5, { original_title: "Critter Kitchen" }),
  rules: { win_condition: "highest", tie_breakers: [] },
  rows: [
    {
      id: "challenges",
      label: "Dania Wyzwania",
      hint: "Gwiazdki po 3. rundzie (Wyzwania I) i po 6. rundzie (Wyzwania II). Progi: 6+ = 1★, 12+ = 2★, 21+ = 4★.",
      module: "round_tracker",
      params: {
        rounds: 2,
        round_label_prefix: "Wyzwania",
        round_labels: ["Wyzwania I", "Wyzwania II"],
        sub_module: "direct_sum",
        sub_params: { input_mode: "additive_list", allow_negative: false },
      },
    },
    ...[1, 2, 3, 4, 5, 6, 7].map(dish),
    {
      id: "full_menu",
      label: "Pełne 7-daniowe menu",
      group: "Posiłek dla Krytyka",
      hint: "1★ za skompletowanie wszystkich 7 dań.",
      module: "boolean_bonus",
      params: { points: 1, exclusive: false },
    },
    {
      id: "soup",
      label: "Pozostała zupa / krem",
      group: "Posiłek dla Krytyka",
      hint: "Wartość pozostałej zupy lub kremu. Największa: 1★ (każdy remisujący też 1★).",
      module: "majority_ranking",
      params: { ...FRIENDLY_TIE },
    },
    addList("critic_rumors", "Plotki i wymagania Krytyka", "Sprawdź wylosowane w tej partii karty Plotek i Krytyka."),
    {
      id: "critic_track",
      label: "Tor wartości Posiłku dla Krytyka",
      group: "Posiłek dla Krytyka",
      module: "direct_sum",
      params: { input_mode: "single", allow_negative: false },
    },
  ],
  manual_bonus: MANUAL,
};

export const critterKitchenFoodTrucks: RulePatch = {
  patch_id: "critter-kitchen-exp-food-trucks",
  target_game_id: "critter-kitchen",
  type: "expansion",
  title: "Dodatek: Jadłowózki",
  priority: 20,
  exclusive_group: null,
  operations: {
    modify_meta: { players: { max: 7 } },
    add_rows: [
      { after_row_id: "critic_track", row: addList("food_truck_bonus", "Premie z wózków", "Opcjonalne punkty z Jadłowózków.") },
    ],
  },
};

// ---------- Gra 7: Moje Pierwsze Zamki Burgundii ----------

export const sandcastles: GameManifest = {
  meta: meta("my-first-sandcastles", "Moje Pierwsze Zamki Burgundii", 2, 4, {
    original_title: "The Sandcastles of Burgundy",
  }),
  rules: { win_condition: "highest", tie_breakers: [] },
  rows: [
    {
      id: "points",
      label: "Punkty",
      hint: "Dekoracje, sklepy, zwierzęta Królewskiej Gildii, żuczki. Dotykaj na bieżąco.",
      module: "direct_sum",
      params: { input_mode: "live_counter", buttons: [1, 2, 3], allow_negative: false },
    },
  ],
  manual_bonus: MANUAL,
};

const variant = (id: string, title: string): RulePatch => ({
  patch_id: id,
  target_game_id: "my-first-sandcastles",
  type: "variant",
  title,
  priority: 10,
  exclusive_group: "difficulty_mode",
  operations: {},
});

export const sandcastlesBasic = variant("sandcastles-variant-basic", "Wariant podstawowy (5+)");
export const sandcastlesAdvanced = variant("sandcastles-variant-advanced", "Wariant zaawansowany (7+)");
export const sandcastlesSkills: RulePatch = {
  patch_id: "sandcastles-exp-skills",
  target_game_id: "my-first-sandcastles",
  type: "expansion",
  title: "Rozszerzenie: Specjalne umiejętności",
  priority: 20,
  exclusive_group: null,
  operations: {},
};

export const STARTER_GAMES: GameManifest[] = [
  wingspanBase,
  sevenWonders,
  cascadia,
  azul,
  ticketToRide,
  ticketToRideEurope,
  critterKitchen,
  sandcastles,
];

export const STARTER_PATCHES: RulePatch[] = [
  wingspanOceania,
  wingspanEurope,
  cascadiaSolo,
  critterKitchenFoodTrucks,
  sandcastlesBasic,
  sandcastlesAdvanced,
  sandcastlesSkills,
];
