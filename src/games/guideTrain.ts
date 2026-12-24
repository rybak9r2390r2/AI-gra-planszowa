// Wsiąść do Pociągu: Ameryka Północna (1) i Europa (2). Własnymi słowami na podstawie polskich instrukcji (Rebel).
import type { GuideCtx, GuideOption, GuideSpec } from "./guideTypes.ts";

const europe = (c: GuideCtx) => c.choice === 2;
/** Przy tylu wagonikach zaczynają się ostatnie tury. */
const few = (c: GuideCtx) => (europe(c) ? 2 : 3);
const done: GuideOption = { label: "Koniec tury", go: "next" };

export const trainGuide: GuideSpec = {
  id: "train",
  title: "Wsiąść do Pociągu",
  subtitle: "Ameryka Północna albo Europa",
  theme: "train",
  players: { min: 2, max: 5 },
  firstPlayerHint: "Wpiszcie się po kolei, w lewo. Zaczyna dowolna osoba, a na mapie Europy ta, która odwiedziła najwięcej jej państw.",
  choice: {
    label: "Mapa",
    options: [
      { value: 1, label: "Ameryka Płn.", hint: "wersja podstawowa" },
      { value: 2, label: "Europa", hint: "tunele i dworce" },
    ],
    initial: 1,
  },
  stages: [
    { id: "choose", label: "Wybór" },
    { id: "act", label: "Akcja" },
  ],
  setup: ["t_board", "t_cards", "t_tickets"],
  turnStart: "choose",
  steps: {
    // ---------- przygotowanie ----------
    t_board: (c) => ({
      icon: "train",
      title: "Mapa na środek stołu",
      lines: [`Każdy bierze 45 wagoników w swoim kolorze${europe(c) ? ", 3 dworce" : ""} i znacznik punktacji.`, "Znaczniki połóżcie na starcie toru punktacji.", "Obok planszy połóżcie kartę za najdłuższą trasę."],
      options: [{ label: "Gotowe", go: "t_cards" }],
    }),
    t_cards: () => ({
      icon: "cards",
      title: "Karty wagonów",
      lines: ["Potasuj i rozdaj każdemu po 4.", "Resztę połóż w zakrytym stosie i odkryj obok 5 kart.", "Są wśród nich co najmniej 3 lokomotywy? Odrzuć całą piątkę i odkryj nową."],
      options: [{ label: "Gotowe", go: "t_tickets" }],
    }),
    t_tickets: (c) =>
      europe(c)
        ? {
            icon: "ticket",
            title: "Bilety",
            lines: ["Rozdaj każdemu po 1 długiej trasie (niebieskie tło). Resztę długich odłóż do pudełka.", "Rozdaj każdemu po 3 zwykłe bilety. Reszta to zakryty stos.", "Każdy zostawia co najmniej 2 bilety. Niechciane odkłada zakryte do pudełka."],
            note: "Nie pokazujcie swoich biletów do końca gry.",
            options: [{ label: "Ruszamy!", go: "choose" }],
          }
        : {
            icon: "ticket",
            title: "Bilety",
            lines: ["Potasuj i rozdaj każdemu po 4.", "Każdy zostawia co najmniej 2. Niechciane odkłada na spód stosu biletów."],
            note: "Nie pokazujcie swoich biletów do końca gry. W starszym wydaniu mogą być inne liczby, sprawdźcie w swojej instrukcji.",
            options: [{ label: "Ruszamy!", go: "choose" }],
          },
    // ---------- tura ----------
    choose: (c) => ({
      stage: "choose",
      icon: "train",
      title: "Co robisz w tej turze?",
      note: "Tylko jedna rzecz na turę.",
      options: [
        { label: "Biorę karty", go: "cards", icon: "cards" },
        { label: "Buduję trasę", go: "route", icon: "track" },
        { label: "Biorę bilety", go: "tickets", icon: "ticket" },
        ...(europe(c) ? [{ label: "Stawiam dworzec", go: "station", icon: "station" }] : []),
      ],
    }),
    cards: () => ({
      stage: "act",
      icon: "cards",
      title: "Weź 2 karty wagonów",
      lines: ["Każdą z odkrytych albo w ciemno ze stosu. Odkrytą od razu zastąp nową.", "Bierzesz odkrytą lokomotywę? To jedyna karta w tej turze.", "Leżą odkryte 3 lokomotywy? Odrzuć całą piątkę i odkryj nową."],
      note: "Lokomotywa wzięta w ciemno liczy się jak zwykła karta.",
      options: [done],
    }),
    route: (c) => ({
      stage: "act",
      icon: "track",
      title: "Zbuduj jedną trasę",
      lines: ["Odrzuć tyle kart w jej kolorze, ile ma pól. Szara trasa: dowolny jeden kolor.", "Połóż wagoniki i przesuń swój znacznik punktacji."],
      note: europe(c) ? "Punkty: 1 pole 1, 2 pola 2, 3 pola 4, 4 pola 7, 6 pól 15, 8 pól 21." : "Punkty: 1 pole 1, 2 pola 2, 3 pola 4, 4 pola 7, 5 pól 10, 6 pól 15.",
      rules: true,
      options: [{ label: "Trasa gotowa", go: "next" }, ...(c.v("last_round") ? [] : [{ label: `Zostały mi najwyżej ${few(c)} wagoniki`, go: "last", icon: "flag" }])],
    }),
    tickets: () => ({
      stage: "act",
      icon: "ticket",
      title: "Weź 3 bilety",
      lines: ["Zostaw co najmniej 1. Możesz zostawić wszystkie.", "Niechciane odłóż na spód stosu."],
      note: "Niezrealizowany bilet odejmuje punkty na końcu gry.",
      options: [done],
    }),
    station: () => ({
      stage: "act",
      icon: "station",
      title: "Postaw dworzec",
      lines: ["W mieście, w którym nie ma jeszcze żadnego dworca.", "Pierwszy kosztuje 1 kartę, drugi 2, a trzeci 3 karty w jednym kolorze."],
      note: "Na końcu gry użyjesz dzięki niemu 1 cudzej trasy z tego miasta. Każdy niepostawiony dworzec to 4 punkty.",
      options: [done],
    }),
  },
  rules: [
    { title: "Tunel", icon: "tunnel", when: europe, lines: ["To trasa ze specjalną ramką wokół pól.", "Zagraj karty jak zwykle, a potem odkryj 3 karty ze stosu.", "Za każdą odkrytą w Twoim kolorze i za każdą lokomotywę dołóż 1 kartę w tym kolorze albo lokomotywę.", "Zagrywasz same lokomotywy? Liczą się tylko odkryte lokomotywy i tylko nimi dopłacasz.", "Nie możesz lub nie chcesz dopłacić? Zabierz swoje karty i zakończ turę."] },
    { title: "Prom", icon: "ferry", when: europe, lines: ["To szara trasa przez wodę z symbolem lokomotywy na polach.", "Za każdy taki symbol musisz zagrać lokomotywę. Resztę dołóż w jednym kolorze."] },
    { title: "Podwójna trasa", icon: "track", lines: ["Jedna osoba nie może zająć obu torów.", "We dwoje i w troje działa tylko jeden: gdy ktoś go zajmie, drugi jest zamknięty."] },
    { title: "Lokomotywy", icon: "train", lines: ["Zastępują każdy kolor, gdy budujesz trasę.", "Odkrytą możesz wziąć tylko jako pierwszą kartę i wtedy nie bierzesz drugiej."] },
    { title: "Bilety", icon: "ticket", lines: ["Połącz oba miasta z biletu nieprzerwanym ciągiem swoich wagoników.", "Udany bilet dodaje punkty, a nieudany je odejmuje.", "Zostawionego biletu nie można później oddać."] },
    { title: "Brakuje kart", icon: "cards", lines: ["Stos się skończył? Potasuj dokładnie karty odrzucone.", "Nie ma też odrzuconych? Wybierz inną akcję."] },
    { title: "Dworce", icon: "station", when: europe, lines: ["Dworzec pozwala użyć 1 cudzej trasy z tego miasta, tylko do biletów.", "Przy kilku biletach musi to być ta sama trasa.", "Do najdłuższej trasy się nie liczy."] },
  ],
  end: {
    kind: "score",
    game: "ticket-to-ride",
    button: "Kończą się wagoniki?",
    question: "Komuś zostały już ostatnie wagoniki?",
    lines: (c) => [`Gdy ktoś ma ich najwyżej ${few(c)}, każdy gra jeszcze 1 turę, także ta osoba.`],
    title: "Pokażcie bilety!",
    score: (c) => ["Udane bilety dodają punkty, nieudane je odejmują.", "Najdłuższa trasa: 10 punktów. Przy remisie dostają wszyscy.", ...(europe(c) ? ["Każdy niepostawiony dworzec: 4 punkty."] : [])],
    note: (c) => (europe(c) ? "Kalkulator zna mapę Ameryki. Punkty za dworce wpisz w korektach ręcznych. Przy trasie z 8 pól wybierz 6 i dopisz tam jeszcze 6 punktów." : ""),
  },
};
