// Twierdza: Oblężenie Runedar. Własnymi słowami na podstawie polskiej instrukcji (Lucrum Games).
import type { GuideCtx, GuideOption, GuideSpec, GuideStep } from "./guideTypes.ts";

const SIEGE = 50;
const TROLLS = 5;
const CATAPULTS = 5;
const SECTIONS = 5;

type Machine = "tower" | "catapult";
/** Wartość = numer tury + 1, w której machina stanęła przed graczem; 0 = w rezerwie. */
const placed = (c: GuideCtx, m: Machine) => c.v(m) - 1;
const owner = (c: GuideCtx, m: Machine) => c.names[placed(c, m) % c.n];
/** Solo: machina najpierw leży, w następnej turze się ją stawia, a działa dopiero w kolejnej. */
const active = (c: GuideCtx, m: Machine) => c.v(m) > 0 && (c.n === 1 ? c.turn >= placed(c, m) + 2 : c.turn > placed(c, m) && placed(c, m) % c.n === c.player);
const lying = (c: GuideCtx, m: Machine) => c.n === 1 && c.v(m) > 0 && c.turn === placed(c, m) + 1 && c.v(`raised_${m}`) !== c.v(m);

/** Talia to 12 kart, w tym 2 orki; tasuje się ją co 2 tury gracza. */
const orcKey = (c: GuideCtx) => `orcs_${c.player}_${Math.floor(c.own / 2)}`;

const MACHINE = {
  tower: {
    icon: "tower",
    name: "Wieża",
    fires: "Działa wieża oblężnicza",
    counter: "trolls",
    lines: ["Odkryj wierzchni żeton trolla.", "Połóż go z figurką trolla przed wejściem do tunelu.", "Wieżę odłóż do rezerwy."],
  },
  catapult: {
    icon: "catapult",
    name: "Katapulta",
    fires: "Działa katapulta",
    counter: "catapults",
    lines: ["Odkryj kartę katapulty i połóż na polu planszy ulepszeń z tym numerem. To pole jest już zablokowane.", "Leżało tam ulepszenie? Usuń je z gry, a zasoby z niego odłóż do warsztatów.", "Usuń z gry 1 samorodek złota.", "Katapultę odłóż do rezerwy."],
  },
} as const;

const stands = (c: GuideCtx, m: Machine, yes: string, no: string): GuideOption[] => [
  { label: "Tak, stoi", go: yes, icon: m },
  { label: "Nie, zestrzelona", go: no, set: { [m]: 0 } },
];

/** Machina działa na początku tury (wraca do kontroli machin). */
const fire = (c: GuideCtx, m: Machine): GuideStep => ({
  stage: "machines",
  icon: m,
  title: MACHINE[m].fires,
  lines: [...MACHINE[m].lines],
  ...(m === "catapult" ? { danger: "To był ostatni samorodek? Przegrywacie." } : {}),
  options: [
    { label: "Gotowe", go: "machines", set: { [m]: 0, [MACHINE[m].counter]: c.v(MACHINE[m].counter) + 1 } },
    ...(m === "catapult" ? [{ label: "Najemnik ją zatrzymał", go: "machines", set: { catapult: 0 } }] : []),
  ],
});

/** Po efekcie karty oblężenia: strzałka czy nie. */
const arrow = (set?: Record<string, number>): GuideOption[] => [
  { label: "Na karcie jest strzałka", go: "march", icon: "march", ...(set ? { set } : {}) },
  { label: "Nie ma strzałki", go: "orcs", ...(set ? { set } : {}) },
];

const fireNow = (c: GuideCtx, m: Machine): GuideStep => ({
  stage: "orcs",
  icon: m,
  title: `${MACHINE[m].fires} od razu`,
  lines: [...MACHINE[m].lines],
  ...(m === "catapult" ? { danger: "To był ostatni samorodek? Przegrywacie.", note: "Zatrzymał ją najemnik? Nie odkrywaj karty, tylko odłóż katapultę do rezerwy." } : {}),
  options:
    m === "catapult"
      ? [{ label: "Gotowe", go: "arrow", set: { catapult: 0, catapults: c.v("catapults") + 1 } }, { label: "Najemnik ją zatrzymał", go: "arrow", set: { catapult: 0 } }]
      : arrow({ tower: 0, trolls: c.v("trolls") + 1 }),
});

const siegeMachine = (c: GuideCtx, m: Machine): GuideStep | string =>
  c.v(m) > 0
    ? { stage: "orcs", icon: m, title: c.n === 1 ? `${MACHINE[m].name} nadal jest przed Tobą?` : `${MACHINE[m].name} nadal stoi przed: ${owner(c, m)}?`, ...(c.n === 1 ? { note: "Nie ma znaczenia, czy leży, czy stoi." } : {}), options: stands(c, m, `${m}_now`, `place_${m}`) }
    : `place_${m}`;

const place = (c: GuideCtx, m: Machine): GuideStep => ({
  stage: "orcs",
  icon: m,
  title: c.n === 1 ? `Połóż figurkę przed sobą: ${MACHINE[m].name.toLowerCase()}` : `Postaw figurkę przed sobą: ${MACHINE[m].name.toLowerCase()}`,
  lines: [c.n === 1 ? "Ma leżeć. Postawisz ją w następnej turze, a zadziała dopiero w kolejnej." : "Zadziała na początku Twojej następnej tury.", "Do tego czasu można ją zestrzelić z dowolnej wieży twierdzy."],
  options: arrow({ [m]: c.turn + 1 }),
});

const raise = (c: GuideCtx, m: Machine): GuideStep => ({
  stage: "machines",
  icon: m,
  title: `${MACHINE[m].name} nadal leży przed Tobą?`,
  lines: ["Jeśli tak, postaw ją.", "W tej turze jeszcze nie działa. To ostatnia szansa, żeby ją zestrzelić."],
  options: [
    { label: "Postawiona", go: "machines", icon: m, set: { [`raised_${m}`]: c.v(m) } },
    { label: "Nie, zestrzelona", go: "machines", set: { [m]: 0 } },
  ],
});

export const runedarGuide: GuideSpec = {
  id: "runedar",
  title: "Twierdza",
  subtitle: "Oblężenie Runedar",
  theme: "siege",
  players: { min: 1, max: 4 },
  firstPlayerHint: "Wpiszcie się po kolei, w lewo. Zaczyna osoba z najbujniejszą brodą albo wylosowana.",
  choice: {
    label: "Trudność",
    options: [
      { value: 6, label: "Łatwy", hint: "6 gruzu" },
      { value: 8, label: "Normalny", hint: "8 gruzu" },
      { value: 10, label: "Trudny", hint: "10 gruzu" },
      { value: 12, label: "Epicki", hint: "12 gruzu" },
    ],
    initial: 8,
  },
  stages: [
    { id: "machines", label: "Machiny" },
    { id: "orcs", label: "Orki" },
    { id: "dwarves", label: "Krasnoludy" },
    { id: "finish", label: "Koniec tury" },
  ],
  setup: ["s_fort", "s_goblins", "s_siege", "s_reserve", "s_upgrades", "s_players"],
  turnStart: "machines",
  status: (c) => {
    const left = (icon: string, label: string, max: number, key: string, low: number) => ({ icon, label, value: String(max - c.v(key)), low: max - c.v(key) <= low });
    return [left("cards", "karty oblężenia", SIEGE, "siege", 5), left("troll", "żetony trolli", TROLLS, "trolls", 1), left("catapult", "karty katapulty", CATAPULTS, "catapults", 1), { icon: "tunnel", label: "odkopane sekcje tunelu", value: `${c.v("tunnel")}/${SECTIONS}` }];
  },
  lost: (c) => (c.v("siege") >= SIEGE ? "Odkryliście ostatnią kartę oblężenia." : c.v("trolls") >= TROLLS ? "Odkryliście ostatni żeton trolla." : c.v("catapults") >= CATAPULTS ? "Odkryliście ostatnią kartę katapulty." : null),
  steps: {
    // ---------- przygotowanie ----------
    s_fort: (c) => ({
      icon: "fort",
      title: "Twierdza na środek",
      lines: ["Stolarnia: 10 drewna. Garbarnia: 10 skór. Odlewnia: 10 metalu.", "Donżon, czyli środek: 20 samorodków złota.", `Przed wejściem do tunelu: ${c.choice} kawałków gruzu.`],
      options: [{ label: "Gotowe", go: "s_goblins" }],
    }),
    s_goblins: () => ({
      icon: "tunnel",
      title: "Gobliny pod tunel",
      lines: ["Pomieszaj osobno żetony goblinów z numerami 1, 2, 3, 4 i 5.", "Połóż po 2 na polu tunelu z ich numerem. Nie podglądaj.", "Przykryj każdą parę bloczkiem, a resztę odłóż do pudełka."],
      options: [{ label: "Gotowe", go: "s_siege" }],
    }),
    s_siege: () => ({
      icon: "cards",
      title: "Talia oblężenia",
      lines: ["Potasuj osobno karty z numerami 1, 2, 3, 4 i 5.", "Złóż jeden zakryty stos: 5 na spód, potem 4, 3, 2, a 1 na wierzch."],
      options: [{ label: "Gotowe", go: "s_reserve" }],
    }),
    s_reserve: () => ({
      icon: "troll",
      title: "Rezerwa obok twierdzy",
      lines: ["Odłóż na bok orki, gobliny, trolle, wieżę, katapultę, kości i znaczniki obrażeń.", "Zakryte stosy: 5 żetonów trolli i 5 kart katapulty, oba potasowane.", "Wyłóż odkryte 5 kart najemników."],
      options: [{ label: "Gotowe", go: "s_upgrades" }],
    }),
    s_upgrades: (c) => ({
      icon: "board",
      title: "Plansza ulepszeń",
      lines: [`Połóż ją stroną z symbolem liczby graczy: ${c.n}.`, "Potasuj osobno czerwone, szare i żółte ulepszenia i połóż zakryte na ich polach.", `Wyłóż 5 żółtych kart przy krawędzi z symbolem: ${c.n}.`],
      options: [{ label: "Gotowe", go: "s_players" }],
    }),
    s_players: () => ({
      icon: "axe",
      title: "Teraz każdy gracz",
      lines: ["Postaw swojego krasnoluda w donżonie.", "Weź znacznik i 12 kart w swoim kolorze (2 z nich to orki). Potasuj.", "Połóż 2 zakryte karty pod znacznik, bez podglądania.", "Dobierz 5 kart na rękę."],
      note: "O kartach możecie rozmawiać, ale ich nie pokazujcie.",
      options: [{ label: "Zaczynamy!", go: "machines" }],
    }),
    // ---------- machiny ----------
    machines: (c) => (active(c, "tower") ? "tower_ask" : active(c, "catapult") ? "catapult_ask" : lying(c, "tower") ? "raise_tower" : lying(c, "catapult") ? "raise_catapult" : "orcs"),
    tower_ask: (c) => ({ stage: "machines", icon: "tower", title: "Wieża przed Tobą nadal stoi?", options: stands(c, "tower", "tower", "machines") }),
    catapult_ask: (c) => ({ stage: "machines", icon: "catapult", title: "Katapulta przed Tobą nadal stoi?", options: stands(c, "catapult", "catapult", "machines") }),
    tower: (c) => fire(c, "tower"),
    catapult: (c) => fire(c, "catapult"),
    raise_tower: (c) => raise(c, "tower"),
    raise_catapult: (c) => raise(c, "catapult"),
    // ---------- orki ----------
    orcs: (c) => {
      const played = c.v(orcKey(c));
      if (played >= 2) return "dwarves"; // w talii są tylko dwie
      return {
        stage: "orcs",
        icon: "orc",
        title: played ? "Masz też drugą kartę orków?" : "Masz na ręce kartę orków?",
        options: [
          { label: "Tak, zagrywam", go: "siege", icon: "orc", set: { [orcKey(c)]: played + 1 } },
          { label: "Nie mam", go: "dwarves" },
        ],
      };
    },
    siege: (c) => {
      const set = { siege: c.v("siege") + 1 };
      return {
        stage: "orcs",
        icon: "cards",
        title: "Odkryj kartę oblężenia. Co na niej jest?",
        options: [
          { label: "Orki", go: "siege_orcs", icon: "orc", set },
          { label: "Wieża", go: "siege_tower", icon: "tower", set },
          { label: "Katapulta", go: "siege_catapult", icon: "catapult", set },
          { label: "Ignoruję: najemnik", go: "orcs", icon: "coin", set },
        ],
      };
    },
    siege_orcs: () => ({
      stage: "orcs",
      icon: "orc",
      title: "Postaw orki pod murem",
      lines: ["Tyle, ile pokazuje karta, na zewnątrz twierdzy, przy wskazanym murze."],
      danger: "To był ostatni ork z rezerwy? Przegrywacie.",
      options: arrow(),
    }),
    siege_tower: (c) => siegeMachine(c, "tower"),
    siege_catapult: (c) => siegeMachine(c, "catapult"),
    place_tower: (c) => place(c, "tower"),
    place_catapult: (c) => place(c, "catapult"),
    tower_now: (c) => fireNow(c, "tower"),
    catapult_now: (c) => fireNow(c, "catapult"),
    arrow: () => ({ stage: "orcs", icon: "march", title: "Jest na karcie strzałka?", options: arrow() }),
    march: () => ({
      stage: "orcs",
      icon: "march",
      title: "Wszystkie orki idą o krok",
      lines: ["Z warsztatów do donżonu: każdy kradnie 1 samorodek i wraca do rezerwy. Skradzione złoto usuń z gry.", "Z murów do sąsiedniego warsztatu.", "Spod twierdzy na mury."],
      note: "Najemnik na orki w warsztatach? Tylko teraz, zanim któryś się ruszy.",
      danger: "Zniknął ostatni samorodek? Przegrywacie.",
      options: [{ label: "Gotowe", go: "orcs" }],
    }),
    // ---------- krasnoludy ----------
    dwarves: (c) => {
      const sections = c.v("tunnel");
      const goblins = c.v("goblins") > 0;
      const extra: GuideOption =
        goblins && sections >= SECTIONS
          ? { label: "Oba gobliny pokonane!", go: "win", icon: "goblin" }
          : goblins
            ? { label: "Oba gobliny pokonane", go: "rubble", icon: "goblin" }
            : { label: "Usunięto ostatni gruz", go: "tunnel", icon: "pick", set: { tunnel: sections + 1, goblins: 1 } };
      return {
        stage: "dwarves",
        icon: "axe",
        title: "Zagraj resztę kart z ręki",
        lines: ["Z każdej wybierz 1 akcję albo żadnej. Do ataku możesz połączyć kilka kart."],
        rules: true,
        options: [{ label: "Wszystkie zagrane", go: "refill" }, extra],
      };
    },
    tunnel: (c) => {
      const last = c.v("tunnel") >= SECTIONS;
      return {
        stage: "dwarves",
        icon: "goblin",
        title: last ? "Ostatnia sekcja odkopana!" : "Sekcja tunelu odkopana!",
        lines: ["Usuń z gry bloczek najbliższy wieży tunelowej.", "Odkryj 2 gobliny spod niego i postaw je z figurkami przed tunelem."],
        note: last ? "Pokonajcie te 2 gobliny, a wygracie!" : "Dopóki ich nie pokonacie, nie można kopać dalej.",
        options: [{ label: "Gram dalej kartami", go: "dwarves" }],
      };
    },
    rubble: (c) => ({
      stage: "dwarves",
      icon: "pick",
      title: `Połóż ${c.choice} kawałków gruzu`,
      lines: ["Przed wejściem do tunelu. Można kopać kolejną sekcję."],
      options: [{ label: "Gram dalej kartami", go: "dwarves", set: { goblins: 0 } }],
    }),
    // ---------- koniec tury ----------
    refill: () => ({
      stage: "finish",
      icon: "fort",
      title: "Jesteś w donżonie?",
      note: "Donżon to środek twierdzy.",
      options: [
        { label: "Tak", go: "upgrades" },
        { label: "Nie", go: "draw" },
      ],
    }),
    upgrades: () => ({
      stage: "finish",
      icon: "board",
      title: "Możesz uzupełnić ulepszenia",
      lines: ["Jeśli chcesz, usuń z gry niepotrzebne karty z planszy. Zasoby z nich odłóż do warsztatów.", "Na puste pola wyłóż karty z dowolnych talii."],
      note: "Czerwone są najsilniejsze i najdroższe, żółte najtańsze.",
      options: [{ label: "Gotowe", go: "draw" }],
    }),
    draw: (c) => ({
      stage: "finish",
      icon: "cards",
      title: c.own % 2 ? "Potasuj talię i dobierz 5 kart" : "Dobierz 5 kart",
      lines: c.own % 2
        ? ["Zagrane karty włóż pod znacznik. Talia jest teraz pusta.", "Weź wszystkie 12 kart spod znacznika i potasuj.", "Połóż 2 zakryte karty pod znacznik, bez podglądania.", "Dobierz 5 kart."]
        : ["Zagrane karty włóż zakryte pod znacznik.", "Dobierz pozostałe 5 kart z talii."],
      options: [{ label: "Koniec tury", go: "next" }],
    }),
  },
  rules: [
    { title: "Ruch", icon: "boot", lines: ["Liczba przy krasnoludzie to liczba kroków. ∞ to dowolne miejsce i jeszcze 1 inna akcja z tej karty.", "Donżon sąsiaduje z warsztatami i miejscem przed tunelem, a warsztat ze swoim murem.", "Na wieżę wchodzi się tylko z sąsiedniego muru. Z muru na sąsiedni mur jest 1 krok, bez wchodzenia na wieżę.", "Z muru możesz zejść przed twierdzę i wrócić, po 1 kroku."] },
    { title: "Zasoby", icon: "wood", lines: ["Stolarnia daje drewno, garbarnia skórę, odlewnia metal.", "W warsztacie nie może być orków.", "Zasoby od razu kładziesz na ulepszeniach albo oddajesz goblinom. Nie wolno brać na zapas."] },
    { title: "Atak wręcz", icon: "axe", lines: ["Musisz być w tym samym miejscu co wróg.", "Najpierw zagraj karty, potem rzuć. Suma liczb z kart to liczba kości, najwyżej 5.", "Symbol dwóch sukcesów bez liczby daje je od razu, bez rzutu. Też zagraj go przed rzutem.", "2 sukcesy pokonują 1 orka. Niewykorzystane sukcesy przepadają."] },
    { title: "Strzał", icon: "bow", lines: ["Musisz być na wieży. Liczą się tylko symbole kuszy, każdy to 1 rana. Najwyżej 5 kości.", "Wieżę oblężniczą i katapultę dowolnego gracza zestrzelisz z każdej wieży. Wystarczy 1 kusza.", "Orki trafisz na sąsiednim murze albo pod nim. 1 kusza to 1 ork.", "Z wieży tunelowej możesz też strzelać do wrogów przed tunelem. W warsztaty strzelać nie wolno."] },
    { title: "Podkop", icon: "pick", lines: ["Musisz być przed tunelem, bez trolli i goblinów obok.", "Usuń tyle gruzu, ile pokazuje karta.", "Wyjątek: gruz przy goblinie możesz usuwać mimo wrogów."] },
    { title: "Ulepszenia", icon: "board", lines: ["Koszt to zasoby z karty i z pola, przy którym leży. Możecie zbierać je wspólnie, przez kilka tur.", "Opłaconą kartę bierzesz w dowolnej chwili swojej tury.", "Najpierw usuń z gry 1 kartę z ręki. Nie może to być karta orków ani karta już zagrana.", "Zasoby wracają do warsztatów, a nową kartę musisz zagrać jeszcze w tej turze."] },
    { title: "Trolle", icon: "troll", lines: ["Stoją przed tunelem i blokują kopanie.", "Każde kółko na żetonie to 1 rana. Wręcz potrzebujesz tylu sukcesów, ile jest w kółku. Z wieży tunelowej 1 kusza to 1 rana.", "Zakrywaj kółka znacznikami. Rany zostają do następnych tur."] },
    { title: "Gobliny", icon: "goblin", lines: ["Też blokują kopanie. Żeton mówi, jak pokonać goblina.", "Zasoby: oddaj te z żetonu, można na raty.", "Gruz: połóż przy goblinie tyle kawałków, ile pokazuje żeton, i usuń je podkopem.", "Symbole sukcesów: walcz jak z trollem. Tylko takiego goblina można pokonać walką."] },
    { title: "Najemnicy", icon: "coin", lines: ["Użyjesz ich w dowolnej chwili swojej tury, bez karty z ręki.", "Usuń z gry tyle złota z donżonu, ile pokazuje karta, i odwróć ją. Każdy działa raz na grę.", "Pokonują orki we wszystkich warsztatach, trolla albo goblina, zatrzymują kartę katapulty lub kartę oblężenia."] },
  ],
  end: {
    kind: "coop",
    win: ["Usunięty ostatni bloczek tunelu.", "Oba gobliny spod niego pokonane."],
    lose: ["Odkryta ostatnia karta oblężenia.", "Odkryta ostatnia karta katapulty.", "Odkryty ostatni żeton trolla.", "Postawiony ostatni ork z rezerwy.", "Zniknął ostatni samorodek złota."],
    winCount: { label: "Ile złota ocalało?", max: 20 },
    loseCount: { label: "Ile goblinów pokonaliście?", max: 10 },
    note: "Zapiszcie to w kronice z pudełka.",
  },
};
