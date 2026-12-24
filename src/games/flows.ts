// Asystent Rozgrywki dla gier z pakietu startowego (Etap 1: Na Skrzydłach + Oceania, Azul).
// Ręcznie napisane w formie kanonicznej (taki sam wynik po sanitizeFlow).
import type { FlowPatch, GameFlowSpec } from "../engine/flowTypes.ts";

// ---------- Na Skrzydłach ----------

export const wingspanFlow: GameFlowSpec = {
  version: 1,
  variables: [
    { id: "karty_start", label: "Wybrane karty ptaków", scope: "player", initial: 0, min: 0, max: 5 },
    { id: "jedzenie_start", label: "Wybrane żetony pożywienia", scope: "player", initial: 0, min: 0, max: 5 },
    { id: "jaja", label: "Jaja na kartach", scope: "player", initial: 0, min: 0, maps_to_score_row: "eggs" },
    { id: "pozywienie_na_kartach", label: "Pożywienie na kartach", scope: "player", initial: 0, min: 0, maps_to_score_row: "cached_food" },
    { id: "karty_podlozone", label: "Karty podłożone", scope: "player", initial: 0, min: 0, maps_to_score_row: "tucked_cards" },
    { id: "cel_rundy", label: "Punkty za cel rundy", scope: "round", initial: 0, min: 0, maps_to_score_row: "round_goals" },
  ],
  setup: [
    { id: "rozdanie", label: "Każdy wybiera razem 5 rzeczy, np. 3 karty ptaków i 2 żetony pożywienia. Do wyboru ma 5 kart i 5 żetonów, po 1 z każdego rodzaju", kind: "checklist" },
    {
      id: "wybor_startowy",
      label: "Ile kart i żetonów bierzesz? Razem 5",
      kind: "sum_budget",
      hint: "Za każdą wybraną kartę ptaka oddajesz 1 żeton pożywienia.",
      variable_ids: ["karty_start", "jedzenie_start"],
      target_sum: 5,
    },
    { id: "bonus", label: "Każdy bierze 2 karty bonusowe, wybiera jedną, a drugą odrzuca", kind: "checklist" },
    { id: "tacka", label: "Wyłóż 3 karty na tackę i wrzuć kości do karmnika", kind: "checklist" },
  ],
  rounds: {
    mode: "fixed_budget",
    count: 4,
    budgets_per_round: [8, 7, 6, 5],
    turn_order: "sequential",
    first_player_rule: "rotate_clockwise",
  },
  turn_actions: [
    {
      id: "zagraj_ptaka",
      label: "Zagraj ptaka",
      action_cost: 1,
      steps: ["Zapłać pożywienie (i jaja za kolumnę)", "Połóż ptaka w pierwszym wolnym polu siedliska", "Użyj mocy „po zagraniu”, jeśli ją ma"],
      triggers: ["Biała moc „po zagraniu”?", "Różowe moce innych graczy?"],
      quick_deltas: [{ var_id: "jaja", delta: -1, label: "−1 jajo (koszt)" }],
    },
    {
      id: "zdobadz_pozywienie",
      label: "Zdobądź pożywienie",
      action_cost: 1,
      steps: ["Kostka w Lesie, w pierwszym wolnym polu", "Weź kości z karmnika (liczba z pola)", "Brązowe moce w Lesie"],
      triggers: ["Brązowe moce od prawej do lewej", "Różowe moce innych graczy?"],
      quick_deltas: [{ var_id: "pozywienie_na_kartach", delta: 1, label: "+1 pożywienie na karcie" }],
    },
    {
      id: "zloz_jaja",
      label: "Złóż jaja",
      action_cost: 1,
      steps: ["Kostka na Łące, w pierwszym wolnym polu", "Połóż jaja na ptakach (do limitu gniazda)", "Brązowe moce na Łące"],
      triggers: ["Brązowe moce od prawej do lewej", "Różowe moce innych graczy?"],
      quick_deltas: [
        { var_id: "jaja", delta: 1, label: "+1 jajo" },
        { var_id: "jaja", delta: 2, label: "+2 jaja" },
      ],
    },
    {
      id: "dobierz_karty",
      label: "Dobierz karty",
      action_cost: 1,
      steps: ["Kostka na Mokradłach, w pierwszym wolnym polu", "Dobierz karty z tacki lub talii", "Brązowe moce na Mokradłach"],
      triggers: ["Brązowe moce od prawej do lewej", "Różowe moce innych graczy?"],
      quick_deltas: [{ var_id: "karty_podlozone", delta: 1, label: "+1 karta podłożona" }],
    },
  ],
  end_of_round: [
    "Rozlicz cel rundy i wpisz punkty",
    "Zdejmij kostki akcji (1 zostaje na planszy celów)",
    "Odrzuć karty z tacki i wyłóż 3 nowe",
    "Przekaż znacznik 1. gracza w lewo",
  ],
  end_of_game: [
    "Policz punkty z kart ptaków i kart bonusowych",
    "Jaja, pożywienie na kartach, karty podłożone i cele rund wypełni Asystent: sprawdź je w arkuszu",
  ],
};

/** Oceania: nektar wydany przez całą grę (zasięg player) wypełnia wiersze przewag nektaru. */
export const wingspanOceaniaFlow: FlowPatch = {
  add_variables: [
    { id: "nektar_las", label: "Wydany nektar (Las)", scope: "player", initial: 0, min: 0, maps_to_score_row: "nectar_forest" },
    { id: "nektar_laka", label: "Wydany nektar (Łąka)", scope: "player", initial: 0, min: 0, maps_to_score_row: "nectar_grassland" },
    { id: "nektar_woda", label: "Wydany nektar (Mokradła)", scope: "player", initial: 0, min: 0, maps_to_score_row: "nectar_wetland" },
  ],
  add_setup: [{ id: "nektar_start", label: "Każdy dostaje jeszcze 1 nektar, poza wybranymi 5 rzeczami", kind: "checklist" }],
  extend_actions: [
    {
      action_id: "zagraj_ptaka",
      triggers: ["Wydany nektar kładziesz w siedlisku ptaka"],
      quick_deltas: [
        { var_id: "nektar_las", delta: 1, label: "+1 nektar (Las)" },
        { var_id: "nektar_laka", delta: 1, label: "+1 nektar (Łąka)" },
        { var_id: "nektar_woda", delta: 1, label: "+1 nektar (Mokradła)" },
      ],
    },
  ],
  add_end_of_round: ["Odrzuć niewydany nektar"],
  add_end_of_game: ["Przewagi nektaru w siedliskach policzy arkusz z wydanego nektaru"],
};

// ---------- Azul ----------

export const azulFlow: GameFlowSpec = {
  version: 1,
  variables: [
    { id: "punkty_muru", label: "Punkty z muru (runda)", scope: "round", initial: 0, min: 0, maps_to_score_row: "rounds", score_part: "main" },
    { id: "podloga", label: "Kafelki na podłodze (runda)", scope: "round", initial: 0, min: 0, max: 7, maps_to_score_row: "rounds", score_part: "penalty" },
    { id: "pelne_rzedy", label: "Pełne poziome rzędy", scope: "player", initial: 0, min: 0, max: 5, maps_to_score_row: "complete_rows" },
    { id: "pelne_kolumny", label: "Pełne pionowe kolumny", scope: "player", initial: 0, min: 0, max: 5, maps_to_score_row: "complete_cols" },
    { id: "pelne_kolory", label: "Pełne kolory", scope: "player", initial: 0, min: 0, max: 5, maps_to_score_row: "complete_colors" },
  ],
  setup: [
    { id: "warsztaty", label: "Rozłóż warsztaty: 2 × liczba graczy + 1", kind: "checklist" },
    { id: "kafelki", label: "Na każdy warsztat 4 losowe kafelki z worka", kind: "checklist" },
    { id: "znacznik", label: "Znacznik 1. gracza na środek stołu", kind: "checklist" },
  ],
  rounds: {
    mode: "manual_end",
    turn_order: "sequential",
    first_player_rule: "manual_pick",
    end_game_question: "Ktoś ukończył poziomy rząd muru?",
  },
  turn_actions: [
    {
      id: "wez_kafelki",
      label: "Weź kafelki",
      action_cost: 1,
      steps: ["Wszystkie kafelki 1 koloru z warsztatu (resztę na środek) albo ze środka", "Połóż je w jednym rzędzie wzoru", "Nadmiar spada na podłogę"],
      triggers: ["Pierwszy bierzesz ze środka? Znacznik 1. gracza idzie na twoją podłogę"],
      quick_deltas: [
        { var_id: "podloga", delta: 1, label: "+1 kafelek na podłogę" },
        { var_id: "podloga", delta: 1, label: "Znacznik 1. gracza na podłogę" },
      ],
    },
  ],
  end_of_round: [
    "Przenieś kafelki z pełnych rzędów wzoru na mur i wpisz punkty muru",
    "Sprawdź liczbę kafelków na podłodze i oczyść podłogę",
    "Kto ma znacznik 1. gracza, zaczyna następną rundę",
    "Uzupełnij warsztaty",
  ],
  end_of_game: [
    "Gra kończy się po rundzie, w której ktoś ułożył pełny poziomy rząd",
    "Wpisz pełne rzędy (2 pkt), kolumny (7 pkt) i kolory (10 pkt)",
  ],
};
