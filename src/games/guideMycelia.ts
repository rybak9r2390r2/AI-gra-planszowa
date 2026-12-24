// Mycelia. Własnymi słowami na podstawie polskiej instrukcji (Ravensburger).
// Karta Gwidyona ze strzałkami: polska instrukcja powtarza opis innej karty; tu wersja zgodna z rysunkiem i czeską instrukcją.
import type { GuideCtx, GuideSpec, GuideStep } from "./guideTypes.ts";

const solo = (c: GuideCtx) => c.n === 1;
const extra = (c: GuideCtx) => c.choice === 2;
/** Otwór na kostkę: solo gra się jak we dwoje. */
const hole = (c: GuideCtx) => Math.max(2, c.n);
/** Tyle kropel zapełnia świątynię. */
const full = (c: GuideCtx) => hole(c) * 5;
const last = (c: GuideCtx) => c.v("last_round") > 0;

const rotate = (c: GuideCtx, go: string): GuideStep => ({
  stage: "temple",
  icon: "temple",
  title: "Obróć świątynię!",
  lines: [
    "Kręć zgodnie ze strzałką, aż wróci na start. Kostka się przerzuci.",
    `Znajdź symbol z kostki na karcie zasobów. ${solo(c) ? "Połóż" : "Każdy kładzie"} po 1 kropli na tych polach swojej planszy.`,
    "Pozostałe krople odłóż do pudełka, a kartę zasobów odwróć.",
    `Kostkę połóż znów na otworze z liczbą ${hole(c)}.`,
  ],
  ...(solo(c) ? { note: "Gwidyon nie dostaje nowych kropel." } : {}),
  options: [{ label: "Gotowe", go }],
});

export const myceliaGuide: GuideSpec = {
  id: "mycelia",
  title: "Mycelia",
  subtitle: "Dolina Tysiąca Kropel Rosy",
  theme: "forest",
  players: { min: 1, max: 4 },
  firstPlayerHint: "Zaczyna osoba, która najbardziej lubi grzyby. Potem w lewo. Jedna osoba gra przeciw Gwidyonowi.",
  choice: {
    label: "Karty",
    options: [
      { value: 1, label: "Podstawowe", hint: "na pierwsze gry" },
      { value: 2, label: "Z rozszerzeniem", hint: "karty ze słońcem" },
    ],
    initial: 1,
  },
  stages: [
    { id: "play", label: "Karty" },
    { id: "temple", label: "Świątynia" },
    { id: "finish", label: "Koniec tury" },
  ],
  setup: ["m_temple", "m_market", "m_player", "m_drops", "m_ghost"],
  turnStart: "play",
  rounds: { turnsEach: 1 },
  steps: {
    // ---------- przygotowanie ----------
    m_temple: (c) => ({
      icon: "temple",
      title: "Świątynia na środek",
      lines: [`Połóż kostkę na większym otworze z liczbą ${hole(c)}.`, "Wylosuj 1 kartę zasobów i połóż ją obok. Pozostałe 3 odłóż do pudełka.", "Liście połóż tak, żeby każdy do nich sięgał."],
      options: [{ label: "Gotowe", go: "m_market" }],
    }),
    m_market: (c) => ({
      icon: "cards",
      title: "Karty do kupienia",
      lines: extra(c)
        ? ["Potasuj razem 40 kart podstawowych i 30 kart ze słońcem.", "Połóż zakryty stos i odkryj obok 5 kart w rzędzie.", "Karty akcji c, d i e połóż obok. Można je zdobyć w trakcie gry."]
        : ["Potasuj 40 kart podstawowych. Karty ze słońcem zostają w pudełku.", "Połóż zakryty stos i odkryj obok 5 kart w rzędzie."],
      options: [{ label: "Gotowe", go: "m_player" }],
    }),
    m_player: (c) => ({
      icon: "mushroom",
      title: solo(c) ? "Teraz Ty" : "Teraz każdy gracz",
      lines: [
        solo(c) ? "Połóż przed sobą planszę." : "Połóż przed sobą planszę. Wszyscy tą samą stroną do góry.",
        "Pod planszą połóż karty akcji a i b.",
        "Weź 6 kart startowych z tą samą runą. Potasuj i połóż zakryte po lewej.",
        "Dobierz 3 karty na rękę.",
      ],
      options: [{ label: "Gotowe", go: "m_drops" }],
    }),
    m_drops: (c) => ({
      icon: "drop",
      title: "20 kropel rosy",
      lines: ["Wylosuj 1 kartę przygotowania i jej stronę.", `${solo(c) ? "Rozłóż" : "Każdy rozkłada"} swoje krople dokładnie tak, jak na karcie. Pole świątyni pomoże dobrze ją obrócić.`, ...(solo(c) ? [] : [`Grzybek pierwszego gracza dostaje: ${c.names[0]}.`])],
      options: [{ label: solo(c) ? "Gotowe" : "Zaczynamy!", go: "m_ghost" }],
    }),
    m_ghost: (c) =>
      solo(c)
        ? {
            icon: "ghost",
            title: "Twój rywal: Gwidyon",
            lines: ["Połóż jego planszę po prawej i rozłóż na niej 20 kropel.", "Potasuj 6 jego kart i połóż je zakryte.", "Połóż obok żeton Gwidyona stroną z czerwonym X do góry."],
            note: "Za trudno? Daj mu na start od 21 do 25 kropel.",
            options: [{ label: "Zaczynamy!", go: "play" }],
          }
        : "play",
    // ---------- tura ----------
    play: () => ({
      stage: "play",
      icon: "cards",
      title: "Zagraj 3 karty z ręki",
      lines: ["Po jednej, w dowolnej kolejności. W każdej chwili możesz też kupować karty i używać akcji."],
      rules: true,
      options: [{ label: "Wszystko zrobione", go: "tidy" }],
    }),
    tidy: (c) => ({
      stage: "temple",
      icon: "drop",
      title: "Posprzątaj po turze",
      lines: ["Zdjęte krople włóż do otworów świątyni.", "Uzupełnij rząd do 5 odkrytych kart.", "Odwróć z powrotem użyte karty akcji."],
      ...(last(c)
        ? { note: "To ostatnia runda, więc świątyni już nie obracacie.", options: [{ label: "Gotowe", go: "draw" }] }
        : {
            note: `Pełna świątynia to ${full(c)} kropel. Nadmiar odłóż do pudełka.`,
            options: [
              { label: "Jeszcze niepełna", go: "draw", icon: "drop" },
              { label: `Pełna! Jest ${full(c)}`, go: "rotate", icon: "temple" },
            ],
          }),
    }),
    rotate: (c) => rotate(c, "draw"),
    draw: (c) => ({
      stage: "finish",
      icon: "cards",
      title: "Dobierz 3 karty",
      lines: ["Masz w stosie mniej niż 3? Potasuj karty odrzucone i włóż je zakryte pod spód."],
      options: solo(c) ? [{ label: "Teraz Gwidyon", go: "ghost", icon: "ghost" }] : [{ label: "Koniec tury", go: "next" }],
    }),
    // ---------- Gwidyon (solo) ----------
    ghost: (c) => ({
      stage: "finish",
      icon: "ghost",
      title: "Odkryj kartę Gwidyona",
      lines: [
        "Żeton: odwróć go. Widać czerwony X? Zdejmij Gwidyonowi 1 kroplę.",
        "Czerwone X: zdejmij mu tyle kropel, ile widzisz X.",
        "Liść: weź 1. Kropla ze strzałkami: przesuń 1 u siebie.",
        "Rząd kart: wymień 5 kart do kupienia.",
        ...(c.turn % 5 === 4 ? ["To jego piąta karta. Potasuj teraz wszystkie 6."] : []),
      ],
      note: "Zrób tylko to, co jest na karcie. Zdjęte krople włóż do świątyni.",
      options: [
        { label: "Świątynia niepełna", go: "next", icon: "drop" },
        { label: `Pełna! Jest ${full(c)}`, go: "ghost_rotate", icon: "temple" },
      ],
    }),
    ghost_rotate: (c) => rotate(c, "next"),
  },
  rules: [
    { title: "Krople", icon: "drop", lines: ["Kropla z czterema strzałkami: przesuń 1 kroplę na sąsiednie pole, nigdy na ukos.", "Kropla z czerwonym X: zdejmij 1 kroplę.", "Kolor tła mówi, z jakiego pola: czerwone to liście, zielone to mech, niebieskie to woda. Jasnobrązowe to dowolne pole, także ziemia.", "Na polu musi być co najmniej tyle kropel, ile pokazuje karta."] },
    { title: "Pole świątyni", icon: "temple", lines: ["Kropla przesunięta na pole świątyni, z dowolnej strony, od razu znika z planszy.", "Zdjęte krople na koniec tury wkładasz do otworów świątyni."] },
    { title: "Kupowanie", icon: "leaf", lines: ["Płacisz tyle liści, ile widać w prawym górnym rogu karty.", "Kupiona karta trafia zakryta na wierzch Twojego stosu dobierania.", "Możesz kupić kilka kart, w dowolnej chwili swojej tury.", "Liście możesz trzymać, jak długo chcesz."] },
    { title: "Akcje a i b", icon: "swap", lines: ["a: zapłać 1 liść i wymień wszystkie 5 kart do kupienia.", "b: zapłać 3 liście i przesuń dowolną kroplę o 1 pole.", "Każda raz na turę. Po użyciu odwróć kartę akcji.", "Nie w trakcie wykonywania karty, tylko przed nią albo po niej."] },
    { title: "Znaki / i &", icon: "cards", lines: ["Ukośnik oznacza „albo”: wybierz jedno działanie.", "& oznacza „i”: możesz zrobić wszystkie, po kolei od lewej.", "2×, 3×, 4×: powtórz działanie do tylu razy, na tym samym albo innym polu.", "Działanie możesz pominąć, ale kartę i tak musisz zagrać."] },
    { title: "Żuk", icon: "beetle", lines: ["Na polu musi być dokładnie tyle kropel, ile pokazuje karta. Ani więcej, ani mniej."] },
    { title: "Trzy grzybki", icon: "mushroom", when: (c) => !solo(c), lines: ["To bonus dla wszystkich oprócz Ciebie.", "Ty go nie dostajesz, ale nie możesz go też pominąć."] },
    { title: "Trzy grzybki", icon: "mushroom", when: solo, lines: ["To bonus dla Gwidyona.", "Zdejmowanie kropel: zdejmij tyle samo z jego planszy.", "Ruch kropli: odwróć jego żeton. Widać czerwony X? Zdejmij mu 1 kroplę.", "Liście: Gwidyon nic nie dostaje."] },
    { title: "Usuwanie kart", icon: "axe", when: extra, lines: ["Karta przekreślona X: możesz wybrać 1 ze swoich odrzuconych kart i odłożyć ją do pudełka.", "Zagrana karta też już tam leży, więc może usunąć samą siebie."] },
    { title: "Błyskawica", icon: "bolt", when: extra, lines: ["Działa tylko raz, od razu przy kupnie karty.", "Potem połóż kartę na stosie dobierania, jak zwykle.", "Dodatkowe pole świątyni: zdejmij kroplę z pola, na którym jest dokładnie 1, i połóż tam to pole. Działa jak zwykła świątynia."] },
    { title: "Akcje c, d, e", icon: "swap", when: extra, lines: ["Dostajesz je za karty z odpowiednim symbolem. Każda kosztuje 3 liście i działa raz na turę.", "c: przesuń kroplę o 1 pole. Była tam druga? Możesz przesunąć ją też, na to samo albo inne pole.", "d: zdejmij 1 kroplę z dowolnego pola.", "e: usuń z gry 1 swoją odrzuconą kartę."] },
  ],
  end: {
    kind: "race",
    button: "Ktoś nie ma już kropel?",
    question: "Czyjaś plansza jest pusta?",
    lines: ["Dogrywacie rundę, żeby każdy miał tyle samo tur. Świątyni już nie obracacie."],
    pick: "Kto nie ma już kropel?",
    tie: "Kilka osób? Wygrywa ta z największą sumą liści. Nadal remis? Zaznaczcie wszystkie.",
    rival: { name: "Gwidyon", tie: "Skończyliście w tej samej turze? Zaznacz oba imiona, to remis." },
  },
};
