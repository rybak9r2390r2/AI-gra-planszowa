// Zwierzęce Rewolucje. Własnymi słowami na podstawie polskiej instrukcji (Lucky Duck Games).
// Wszyscy grają naraz, więc „tura” to cała runda.
import type { GuideCtx, GuideSpec, GuideStep } from "./guideTypes.ts";

const solo = (c: GuideCtx) => c.n === 1;
const round = (c: GuideCtx) => c.turn + 1;
const small = (c: GuideCtx) => c.n <= 2;
/** Nazwy według numerów z tyłu plansz lokacji. */
const NAMED = ["Zielona budka", "Kuchnie świata", "Pływający targ", "Powietrzna przystań", "Zaułek latarni"];
const places = (c: GuideCtx) => ["Zupowóz", ...NAMED.slice(0, Math.max(2, c.n)), "Nocny kupiec", "Akademia"];

function shop(c: GuideCtx): GuideStep {
  const all = places(c);
  const at = c.v("place");
  const name = all[at];
  const last = at === all.length - 1;
  const sweep = "Zostały składniki lub przyprawy? Przenieś je do Akademii. Plotki usuń z gry.";
  const lines =
    name === "Zupowóz"
      ? ["Zupę można brać wiele razy, nigdy jej nie zabraknie. Bisque jest tylko 1."]
      : last
        ? [
            round(c) === 7 ? "Uniwersalna przyprawa liczy się jako 1 przedmiot." : "Zoostępca liczy się jako 1 przedmiot. Pomoże Ci w następnej rundzie.",
            `Resztę składników i przypraw przenieś do Zupowozu.${round(c) === 7 ? "" : " Niewybranego zoostępcę odłóż do pudełka."}`,
          ]
        : name === "Nocny kupiec"
          ? ["Najpierw zapełnij jego pola z sakiewki, nawet jeśli nikogo tu nie ma.", sweep]
          : [sweep];
  return {
    stage: "shop",
    icon: name === "Zupowóz" ? "pot" : last ? "hat" : "bag",
    title: name,
    lines,
    note: solo(c) ? "McPiesald bierze to, co pierwsze od lewej w rzędzie tego dnia na karcie „Wybór krytyka”." : "Najpierw kolejka 1, potem 2, na końcu 3. Tyle samo przedmiotów bierze kucharz.",
    rules: true,
    options: [last ? { label: "Zakupy skończone", go: "close", set: { place: 0 } } : { label: `Dalej: ${all[at + 1]}`, go: "shop", set: { place: at + 1 } }],
  };
}

export const critterGuide: GuideSpec = {
  id: "critter",
  title: "Zwierzęce Rewolucje",
  subtitle: "Tydzień restauracji w Zatoce Bistro",
  theme: "kitchen",
  players: { min: 1, max: 5 },
  firstPlayerHint: "Kolejność nie ma znaczenia, bo gracie wszyscy naraz. Jedna osoba gra przeciw McPiesaldowi.",
  choice: {
    label: "Restauratorzy",
    options: [
      { value: 1, label: "Bez nich", hint: "na pierwsze gry" },
      { value: 2, label: "Z nimi", hint: "każdy ma zdolność" },
    ],
    initial: 1,
  },
  stages: [
    { id: "start", label: "Początek" },
    { id: "plan", label: "Plan" },
    { id: "run", label: "Wyścig" },
    { id: "shop", label: "Zakupy" },
    { id: "close", label: "Koniec rundy" },
  ],
  setup: ["c_harbor", "c_cards", "c_places", "c_player", "c_rest", "c_solo"],
  turnStart: "start",
  simultaneous: 7,
  steps: {
    // ---------- przygotowanie ----------
    c_harbor: () => ({
      icon: "bag",
      title: "Nabrzeże na środek",
      lines: ["Wrzuć do sakiewki żetony składników, przypraw i plotek. Potrząśnij.", "Na torze rund: znacznik na 1, żeton blokady na 3, uniwersalna przyprawa na 7.", "Żetony gwiazdek połóż z boku."],
      options: [{ label: "Gotowe", go: "c_cards" }],
    }),
    c_cards: () => ({
      icon: "cards",
      title: "Karty nad planszą",
      lines: ["Potasuj osobno wyzwania, krytyków i plotki.", "Połóż od lewej: 6 zakrytych wyzwań, 1 odkrytego krytyka i 3 zakryte plotki.", "Resztę odłóż do pudełka bez patrzenia."],
      note: "Pierwsza gra? Weźcie Mysz jako krytyka i usuńcie trudniejsze plotki, te z pomarańczową ściereczką.",
      options: [{ label: "Gotowe", go: "c_places" }],
    }),
    c_places: (c) => ({
      icon: "village",
      title: "Lokacje w rzędzie",
      lines: [
        `Od lewej: ${places(c).join(", ")}.`,
        small(c) ? "Nocnego kupca i Akademię połóż stroną z cyfrą 2." : "Nocnego kupca i Akademię połóż stroną bez cyfry 2.",
        "Na Zupowóz daj żetony zupy, a obok bisque.",
        "Potasowane karty zoostępców połóż zakryte na Akademii.",
      ],
      options: [{ label: "Gotowe", go: "c_player" }],
    }),
    c_player: (c) => ({
      icon: "hat",
      title: solo(c) ? "Twoja kuchnia" : "Teraz każdy gracz",
      lines: [
        `Weź planszę kuchni, ${solo(c) ? "" : "zasłonkę, "}czapkę i 3 kucharzy w swoim kolorze.`,
        "Weź półmisek krytyka, 3 talerze i 1 zupę.",
        solo(c) ? "Karty lokacji zostają w pudełku." : "Weź na rękę karty tych lokacji, które leżą na stole.",
        solo(c) ? "Czapkę połóż na torze pierwszeństwa." : "Wymieszajcie czapki i ułóżcie je losowo na torze pierwszeństwa.",
      ],
      options: [{ label: "Gotowe", go: "c_rest" }],
    }),
    c_rest: (c) =>
      c.choice === 2
        ? { icon: "star", title: "Restauratorzy", lines: [solo(c) ? "Weź 2 karty restauratorów i wybierz jedną." : "Rozdaj każdemu 2 karty. Każdy wybiera jedną.", "Połóż ją odkrytą obok kuchni, a drugą odłóż do pudełka."], options: [{ label: "Gotowe", go: "c_solo" }] }
        : "c_solo",
    c_solo: (c) =>
      solo(c)
        ? {
            icon: "burger",
            title: "Twój rywal: McPiesald",
            lines: ["Połóż jego kuchnię, a na niej 3 kucharzy i półmisek w wolnym kolorze.", "Potasuj osobno 4 talie: menadżera, myszy, jaszczurki i dzika.", "Jego czapkę połóż na początku toru pierwszeństwa.", "Obok krytyka połóż jego kartę „Wybór krytyka”. Daj McPiesaldowi pokazane tam gwiazdki i odwróć kartę."],
            options: [{ label: "Otwieramy!", go: "start" }],
          }
        : "start",
    // ---------- runda ----------
    start: (c) => {
      const r = round(c);
      return {
        stage: "start",
        icon: "bell",
        title: r === 7 ? "Ostatnia runda!" : "Świeża dostawa",
        lines: [
          ...(r === 7 ? [] : [`Odkryj następne wyzwanie od lewej.${r % 3 === 0 ? " Żetonem blokady zakryj na nim składnik najbardziej po prawej." : ""}`]),
          "Nie ma bisque w Zupowozie? Dołóż 1.",
          small(c) ? "Zapełnij z sakiewki pola w lokacjach i 2 pola na Akademii. Nocny kupiec zostaje pusty." : "Zapełnij z sakiewki pola w lokacjach. Nocny kupiec i Akademia zostają puste.",
          r === 7 ? "Na Akademii połóż uniwersalną przyprawę z toru rund, zamiast zoostępcy." : "Odkryj zoostępcę w Akademii i połóż na niej jego żeton.",
        ],
        options: [{ label: "Gotowe", go: "plan" }],
      };
    },
    plan: (c) => ({
      stage: "plan",
      icon: "hat",
      title: solo(c) ? "Wyślij swoich kucharzy" : "Zaplanujcie w tajemnicy",
      lines: [
        solo(c) ? "Postaw ich od razu w lokacjach, każdego w innej." : "Połóż zakrytą kartę lokacji nad każdym z 3 kucharzy. Każdy idzie gdzie indziej.",
        ...(round(c) > 1 ? [solo(c) ? "Masz zoostępcę? Wyślij też jego." : "Masz zoostępcę? Jemu też daj kartę."] : []),
      ],
      note: "Mysz: pierwsza, 1 przedmiot. Jaszczurka: 2 przedmioty. Dzik: ostatni, 3 przedmioty.",
      options: [{ label: solo(c) ? "Wysłani" : "Wszyscy gotowi", go: "run" }],
    }),
    run: (c) =>
      solo(c)
        ? {
            stage: "run",
            icon: "burger",
            title: "Teraz kucharze McPiesalda",
            lines: ["Odkryj kartę menadżera i zrób, co każe.", "Kto został w kuchni, dostaje kartę ze swojej talii: mysz, potem jaszczurka, potem dzik.", ...(round(c) > 1 ? ["Ma zoostępcę? Odkryj kartę z talii z jego udźwigiem."] : [])],
            note: "Jest tam już jego kucharz? Wybierz następną pasującą lokację. Przy remisie decyduje strzałka na dole karty.",
            options: [{ label: "Na zakupy!", go: "shop" }],
          }
        : {
            stage: "run",
            icon: "march",
            title: "Odkrywamy i biegniemy!",
            lines: ["Wszyscy odkrywają karty i stawiają kucharzy w wybranych lokacjach.", "Każdy staje w kolejce ze swoim numerem: mysz 1, jaszczurka 2, dzik 3."],
            options: [{ label: "Na zakupy!", go: "shop" }],
          },
    shop,
    close: (c) => {
      const r = round(c);
      const lines = [
        ...(solo(c) ? ["Odrzuć odkryte karty McPiesalda."] : ["Weźcie karty lokacji z powrotem na rękę."]),
        ...(r > 1 ? ["Zoostępcy, którzy pomagali w tej rundzie, odchodzą. Usuń ich karty i żetony."] : []),
      ];
      if (r === 7) return { stage: "close", icon: "star", title: "Koniec zakupów", lines, options: [{ label: "Krytyk już jest!", go: "critic" }] };
      if (r % 3 === 0) return { stage: "close", icon: "dish", title: `Koniec dnia ${r / 3}`, lines, options: [{ label: "Podajemy wyzwania", go: "dishes" }] };
      return { stage: "close", icon: "bell", title: "Koniec rundy", lines: [...lines, "Przesuń znacznik rundy."], options: [{ label: "Dalej", go: "next" }] };
    },
    dishes: (c) => ({
      calculator: {label:"Wartość dania",unit:"★",tiers:[{min:6,points:1},{min:12,points:2},{min:21,points:4}]},
      stage: "close",
      icon: "dish",
      title: "Dania-wyzwania!",
      lines: [
        "Na każde z 3 wyzwań możesz podać 1 danie. Daj co najmniej po 1 z każdego wymaganego składnika.",
        "Brakujący składnik zastąpi zupa, ale co najmniej 1 musi być prawdziwy. Możesz dodać więcej tych samych składników i zupy.",
        "Zsumuj wartości: od 6 masz 1 gwiazdkę, od 12 masz 2, a od 21 aż 4.",
        ...(solo(c) ? ["McPiesald zabiera gwiazdki leżące na kartach wyzwań."] : []),
      ],
      options: [{ label: "Gwiazdki rozdane", go: "fridge" }],
    }),
    fridge: (c) => {
      const first = round(c) === 3;
      return {
        stage: "close",
        icon: "fridge",
        title: `Lodówka mieści ${first ? 5 : 10}`,
        lines: ["Podaną zupę oddaj do puli, a składniki i przyprawy do sakiewki.", `Z reszty zostaw najwyżej ${first ? 5 : 10} składników i przypraw. Nadmiar wrzuć do sakiewki.`, `Przesuń znacznik rundy.${first ? " Żeton blokady połóż na rundzie 6." : ""}`],
        note: `Zupy i plotek nie liczysz.${solo(c) ? " McPiesalda limit nie dotyczy." : ""}`,
        options: [{ label: "Nowy dzień", go: "next" }],
      };
    },
    critic: (c) => ({
      stage: "close",
      icon: "star",
      title: "Posiłek dla krytyka",
      lines: [
        "Połóż na półmisku po 1 składniku na każde z 7 dań. Do każdego możesz dodać 1 przyprawę. Zupy nie wolno.",
        "Przeczytaj kartę krytyka, bo może zmieniać te zasady.",
        ...(solo(c) ? ["McPiesald podaje najlepszy składnik każdego typu. Uniwersalną przyprawę dodaj do najwyższego bez przyprawy."] : []),
        solo(c) ? "Odkryj wszystkie plotki." : "Pokażcie półmiski naraz i odkryjcie wszystkie plotki.",
      ],
      options: [{ label: "Liczymy gwiazdki", go: "end", icon: "star" }],
    }),
  },
  rules: [
    { title: "Kolejka", icon: "hat", lines: ["Najpierw cała kolejka 1, potem 2, na końcu 3.", "Kilku kucharzy w jednej kolejce bierze na zmianę po 1. Zaczyna czapka najdalej po prawej na torze pierwszeństwa.", "Taki remis był o pierwszy wybór w lokacji? Czapka osoby, która wybrała pierwsza, idzie na koniec toru.", "Skończyły się przedmioty? Kucharz wraca do kuchni."] },
    { title: "Zupa pociechy", icon: "pot", lines: ["Kucharz wraca z niczym? Weź 1 zupę.", "Możesz też zrezygnować z zakupów i wziąć zupę, ale tylko zanim ten kucharz weźmie pierwszy przedmiot."] },
    { title: "Przyprawy", icon: "bag", lines: ["Podwajają wartość 1 pasującego składnika.", "Uniwersalna pasuje do każdego.", "Przyprawy nie można podać samej."] },
    { title: "Zupa", icon: "dish", lines: ["Zupa ma wartość 1, a bisque 3.", "W wyzwaniach zastępuje składnik albo podnosi wartość dania. Możesz dodać jej, ile chcesz.", "Krytykowi zupy podać nie wolno."] },
    { title: "Plotki", icon: "ticket", lines: ["Masz żeton plotki? Możesz podglądać pasującą kartę do końca gry.", "Tej samej plotki nie bierzesz drugi raz.", "Pogłoska pasuje do dowolnej plotki, której jeszcze nie znasz.", "Wszyscy znają tę samą? Odkryjcie jej kartę."] },
    { title: "Zoostępca", icon: "star", lines: ["Działa jak czwarty kucharz, tylko w następnej rundzie.", "Udźwig i zdolność ma na karcie. Zdolność działa w lokacji, do której idzie."] },
    { title: "McPiesald", icon: "burger", when: solo, lines: ["Przy remisie składników decyduje lista na dole karty „Wybór krytyka”.", "Najlepszy składnik każdego typu kładzie na półmisku, a gorsze obok.", "Bierze to, czego wymaga wyzwanie? Połóż gwiazdkę nad tym składnikiem na karcie, najwyżej 1 na składnik. Uniwersalna przyprawa się nie liczy.", "Zupę oddaje do puli. Za plotkę od razu dostaje gwiazdki pokazane dla tego dnia na jego karcie."] },
  ],
  end: {
    kind: "score",
    game: () => "critter-kitchen",
    rival: "McPiesald",
    title: "Kto ma najwięcej gwiazdek?",
    score: (c) => [
      "Po 1 gwiazdce: najwięcej zupy, wszystkie 7 dań i każde najlepsze danie. Przy remisie dostają wszyscy.",
      "Potem plotki oraz karty krytyka i restauratorów.",
      "Na końcu suma wartości całego posiłku. Tor z tyłu planszy kuchni zamienia ją na gwiazdki.",
      ...(solo(c) ? ["McPiesald: za zupę liczy się wartość 1 żetonu z sakiewki. Za plotki dostaje tyle, ile kropek jest na ich kartach."] : []),
    ],
    note: () => "Dolicz gwiazdki z wyzwań, które już macie.",
  },
};
