// Przewodnik Krok po Kroku (Asystent Rozgrywki v2) dla gier z pakietu startowego:
// Na Skrzydłach (+ dopiski Oceanii) i Azul. Forma kanoniczna (taki sam wynik po sanitizeGuide).
import type { GameGuideSpec, GuideActionCard, GuidePatch, GuideStep } from "../engine/guideTypes.ts";

// ---------- Na Skrzydłach ----------

const WINGSPAN_ACTIONS: GuideActionCard[] = [
  {
    id: "zagraj_ptaka",
    icon: "🐦",
    title: "Zagraj ptaka",
    subtitle: "Z ręki na planszę",
    steps: [
      "Wybierz siedlisko zgodne z ikoną na karcie (pierwsze wolne pole od lewej).",
      "Zapłać pożywienie z karty + koszt jaj nad kolumną (kol. 1 = 0 jaj, kol. 2–3 = 1 jajo, kol. 4–5 = 2 jaja).",
      "Wykonaj białą moc „GDY ZAGRYWASZ”, jeśli ptak ją ma.",
    ],
    reminder: "Zagranie ptaka nie uruchamia brązowych mocy.",
    voice_aliases: ["ptak", "zagraj"],
  },
  {
    id: "zdobadz_pozywienie",
    icon: "🍒",
    title: "Zdobądź pożywienie",
    subtitle: "Las",
    steps: [
      "Połóż kostkę akcji w Lesie, w pierwszym wolnym polu od lewej.",
      "Weź z karmnika tyle kości, ile pokazuje to pole.",
      "Aktywuj brązowe moce ptaków w Lesie od prawej do lewej.",
    ],
    reminder: "Wszystkie kości w karmniku mają ten sam symbol (albo karmnik jest pusty)? Przerzuć je przed dobraniem.",
    voice_aliases: ["jedzenie", "pożywienie", "las", "karmnik"],
  },
  {
    id: "zloz_jaja",
    icon: "🥚",
    title: "Złóż jaja",
    subtitle: "Łąka",
    steps: [
      "Połóż kostkę akcji na Łące, w pierwszym wolnym polu od lewej.",
      "Połóż na swoich ptakach tyle jaj, ile pokazuje pole (do limitu gniazd).",
      "Aktywuj brązowe moce ptaków na Łące od prawej do lewej.",
    ],
    reminder: "Jaja możesz rozdzielić między różne ptaki.",
    voice_aliases: ["jaja", "jajo", "łąka"],
  },
  {
    id: "dobierz_karty",
    icon: "🃏",
    title: "Dobierz karty",
    subtitle: "Mokradła",
    steps: [
      "Połóż kostkę akcji na Mokradłach, w pierwszym wolnym polu od lewej.",
      "Dobierz tyle kart, ile pokazuje pole: z tacki albo z wierzchu talii.",
      "Aktywuj brązowe moce ptaków na Mokradłach od prawej do lewej.",
    ],
    reminder: "Tackę uzupełniasz dopiero po zakończeniu swojej tury.",
    voice_aliases: ["karty", "karta", "mokradła", "dobierz"],
  },
];

const WINGSPAN_BUDGETS = [8, 7, 6, 5];

const wingspanRound = (r: number): GuideStep => ({
  id: `runda_${r}`,
  phaseLabel: `RUNDA ${r} z 4`,
  kind: "turn",
  title: `Runda ${r}: ${WINGSPAN_BUDGETS[r - 1]} akcji na gracza`,
  description: `Gracze po kolei (zgodnie z ruchem wskazówek zegara) kładą kostkę akcji i wybierają 1 z 4 akcji poniżej. W tej rundzie każdy ma ${WINGSPAN_BUDGETS[r - 1]} kostek.`,
  ...(r === 1 ? { example: "Ania kładzie kostkę w Lesie, bierze kość z karmnika i aktywuje brązowe moce Lasu. Teraz Bob." } : {}),
  details: [
    "Runda kończy się, gdy wszyscy wyłożą swoje kostki akcji.",
    "Różowe moce reagują na akcje innych graczy: każda działa najwyżej raz między twoimi turami.",
    "Masz za mało pożywienia, żeby zagrać ptaka? Wybierz inną akcję albo wymień 2 dowolne zasoby na 1 pożywienie, jeśli pozwala na to pole planszy.",
  ],
  actions: WINGSPAN_ACTIONS,
  doneLabel: `ZALICZONE — KONIEC RUNDY ${r}`,
});

const wingspanRoundEnd = (r: number): GuideStep => ({
  id: `koniec_rundy_${r}`,
  phaseLabel: `KONIEC RUNDY ${r}`,
  kind: "round_end",
  title: `Koniec rundy ${r}`,
  description:
    `Rozliczcie cel rundy ${r} na planszy celów. Zdejmijcie kostki akcji z plansz: 1 kostka każdego gracza zostaje na planszy celów i oznacza jego wynik.\n\n` +
    "Odrzućcie 3 karty z tacki i wyłóżcie 3 nowe. Znacznik 1. gracza przechodzi do osoby po lewej.",
  ...(r === 1 ? { example: "Cel „ptaki w Lesie”: Ania ma 4, Bob 2. Ania stawia kostkę na wyższym polu celu, Bob na niższym." } : {}),
  details: ["Remis przy celu: gracze zajmują to samo miejsce i dzielą punkty (w dół) z tego i następnego pola."],
});

export const wingspanGuide: GameGuideSpec = {
  version: 1,
  steps: [
    {
      id: "rozdanie",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Rozdanie startowe",
      description: "Każdy gracz bierze planszę rezerwatu, 8 kostek akcji, 5 kart ptaków, 5 żetonów pożywienia (po 1 każdego rodzaju) i 2 karty bonusowe.",
      details: ["Talia ptaków, karty bonusowe, jaja i żetony pożywienia leżą obok jako wspólna pula."],
    },
    {
      id: "wybor_startowy",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Wybór 5 rzeczy (ptaki + pożywienie)",
      description: "Każdy gracz wybiera łącznie 5 rzeczy ze swoich 5 kart ptaków i 5 żetonów pożywienia. Za każdą zatrzymaną kartę ptaka oddajesz 1 żeton pożywienia.",
      example: "Możesz zatrzymać np. 2 ptaki i 3 pożywienia lub 3 ptaki i 2 pożywienia.",
      details: ["Odrzucone karty ptaków trafiają na stos kart odrzuconych, a oddane żetony do wspólnej puli."],
    },
    {
      id: "bonus",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Karta bonusowa",
      description: "Spośród 2 dobranych kart bonusowych każdy gracz zatrzymuje 1 kartę, a drugą odkłada do pudełka.",
      details: ["Kartę bonusową trzymasz w tajemnicy do końca gry."],
    },
    {
      id: "plansza_wspolna",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Plansza wspólna i karmnik",
      description: "Wyłóż 3 odkryte karty ptaków na tackę, wrzuć 5 kości pożywienia do karmnika i ułóż 4 losowe kafelki celów na planszy celów.",
    },
    {
      id: "pierwszy_gracz",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Pierwszy gracz",
      description: "Wybierzcie osobę rozpoczynającą (np. osobę, która ostatnio widziała dzikiego ptaka) i przekażcie jej znacznik pierwszego gracza.",
    },
    wingspanRound(1),
    wingspanRoundEnd(1),
    wingspanRound(2),
    wingspanRoundEnd(2),
    wingspanRound(3),
    wingspanRoundEnd(3),
    wingspanRound(4),
    {
      id: "koniec_gry",
      phaseLabel: "KONIEC GRY",
      kind: "game_end",
      title: "Koniec gry",
      description:
        "Rozliczcie cel rundy 4 i wykonajcie zdolności ptaków typu „KONIEC GRY”. Potem przejdźcie do Arkusza Punktów: ptaki, karty bonusowe, cele rund, jaja, pożywienie na kartach i karty podłożone.",
      details: ["Remis: wygrywa gracz z większą liczbą niewykorzystanych żetonów pożywienia."],
    },
  ],
};

/** Oceania: nektar w przygotowaniu, w turze, na końcu rundy i w punktacji. */
export const wingspanOceaniaGuide: GuidePatch = {
  extend_steps: [
    { step_id: "rozdanie", details: ["Oceania: każdy gracz dostaje dodatkowo 1 żeton nektaru; korzystacie z plansz rezerwatu Oceanii i kości z nektarem."] },
    { kind: "turn", details: ["Oceania: nektar zastępuje dowolne pożywienie. Wydany nektar kładziesz w siedlisku zagrywanego ptaka (liczy się do przewag nektaru)."] },
    { kind: "round_end", details: ["Oceania: odrzuć niewydany nektar ze swoich zasobów."] },
    { kind: "game_end", details: ["Oceania: w każdym siedlisku najwięcej wydanego nektaru daje 5 pkt, drugie miejsce 2 pkt."] },
  ],
};

// ---------- Azul ----------

export const azulGuide: GameGuideSpec = {
  version: 1,
  steps: [
    {
      id: "warsztaty",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Warsztaty",
      description: "Ułóż na środku stołu warsztaty zgodnie z liczbą graczy: 2 × liczba graczy + 1 (2 graczy → 5, 3 graczy → 7, 4 graczy → 9) i wyłóż po 4 losowe kafelki z woreczka na każdy warsztat.",
      example: "3 graczy → 7 warsztatów, czyli 28 kafelków z woreczka.",
    },
    {
      id: "plansze",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Plansze graczy",
      description: "Każdy bierze planszę, ustawia znacznik punktów na 0 i układa znacznik 1. gracza na środku stołu.",
    },
    {
      id: "pierwszy_gracz",
      phaseLabel: "PRZYGOTOWANIE",
      kind: "setup",
      title: "Pierwszy gracz",
      description: "Zaczyna osoba, która ostatnio była w Portugalii (lub wylosowana).",
    },
    {
      id: "dobieranie",
      phaseLabel: "RUNDA {N}",
      kind: "turn",
      title: "Faza 1 — Dobieranie kafelków (Runda {N})",
      description: "Gracze po kolei biorą kafelki jednym z 2 sposobów poniżej, aż na warsztatach i na środku stołu nie zostanie żaden kafelek.",
      details: [
        "Rząd wzoru mieści tylko jeden kolor, a kolor nie może trafić do rzędu, w którym na murze już leży ten kolor.",
        "Nadmiar kafelków spada na podłogę: kolejne pola to −1, −1, −2, −2, −2, −3, −3 pkt.",
      ],
      actions: [
        {
          id: "z_warsztatu",
          icon: "🏭",
          title: "Weź z warsztatu",
          steps: [
            "Weź wszystkie kafelki jednego koloru z jednego warsztatu.",
            "Resztę kafelków z tego warsztatu zrzuć na środek stołu.",
            "Połóż wzięte kafelki w jednym rzędzie wzoru; nadmiar spada na podłogę.",
          ],
          voice_aliases: ["warsztat"],
        },
        {
          id: "ze_srodka",
          icon: "⭕",
          title: "Weź ze środka",
          steps: [
            "Weź wszystkie kafelki jednego koloru ze środka stołu.",
            "Połóż je w jednym rzędzie wzoru; nadmiar spada na podłogę.",
          ],
          reminder: "Pierwsza osoba, która bierze ze środka, kładzie też znacznik 1. gracza na swojej podłodze (−1 pkt).",
          voice_aliases: ["środek", "środka"],
        },
      ],
      doneLabel: "ZALICZONE — UKŁADANIE MURU",
    },
    {
      id: "ukladanie_muru",
      phaseLabel: "KONIEC RUNDY {N}",
      kind: "round_end",
      title: "Faza 2 — Układanie muru i punktowanie rundy",
      description: "Przenieś po 1 kafelku z pełnych rzędów wzoru na mur, policz punkty za sąsiadujące kafelki, odejmij kary z podłogi i uzupełnij warsztaty na kolejną rundę.",
      example: "Nowy kafelek tworzy poziomą linię 3 kafelków i pionową linię 2 kafelków → 3 + 2 = 5 pkt.",
      details: [
        "Pozostałe kafelki z pełnego rzędu wzoru idą do pudełka; niepełne rzędy czekają na następną rundę.",
        "Kto ma znacznik 1. gracza, zaczyna następną rundę; znacznik wraca na środek stołu.",
        "Wynik nie spada poniżej 0.",
      ],
    },
    {
      id: "sprawdzenie_konca",
      phaseLabel: "KONIEC RUNDY {N}",
      kind: "round_end",
      title: "Sprawdzenie końca gry",
      description: "Czy ktoś ukończył pełny poziomy rząd (5 kafelków) na murze?",
      details: ["Na koniec gry dolicz: 2 pkt za każdy pełny poziomy rząd, 7 pkt za każdą pełną kolumnę i 10 pkt za każdy kolor ułożony 5 razy."],
      doneLabel: "🏁 Tak — przejdź do Arkusza Punktów",
      repeatLoopTargetId: "dobieranie",
      repeatLabel: "✔ Nie — następna runda",
    },
  ],
};
