// Przewodniki: gra krok po kroku, jedno pytanie albo polecenie na ekranie.
// Treść własnymi słowami na podstawie instrukcji; nową grę dodaje się samymi danymi.
// {gruz} i {gracze} są podmieniane na wartości bieżącej partii.

/** Id kroku albo: "next" = tura następnego gracza. */
export interface GuideOption {
  label: string;
  go: string;
}

export interface GuideStep {
  /** Etap tury z GuideSpec.stages; brak = krok przygotowania gry. */
  stage?: string;
  title: string;
  lines?: string[];
  note?: string;
  /** Kiedy ten krok może zakończyć grę przegraną. */
  danger?: string;
  /** Pod krokiem pokazuje wszystkie zasady w skrócie. */
  rules?: boolean;
  options: GuideOption[];
  /** Zmiany w grze jednoosobowej. */
  solo?: Partial<Omit<GuideStep, "solo">>;
}

export interface GuideSpec {
  id: string;
  title: string;
  subtitle: string;
  players: { min: number; max: number };
  firstPlayerHint: string;
  difficulty: { label: string; options: { value: number; label: string }[]; initial: number };
  stages: { id: string; label: string }[];
  setupStart: string;
  turnStart: string;
  steps: Record<string, GuideStep>;
  rules: { title: string; lines: string[] }[];
  end: { win: string[]; lose: string[]; winCount: { label: string; max: number }; loseCount: { label: string; max: number } };
}

const TOWER = ["Odkryj wierzchni żeton trolla.", "Połóż go z figurką trolla przed wejściem do tunelu.", "Wieżę odłóż do rezerwy."];
const TOWER_DANGER = "To był ostatni żeton trolla? Przegrywacie.";
const CATAPULT = [
  "Odkryj wierzchnią kartę katapulty.",
  "Połóż ją na polu planszy ulepszeń z tym samym numerem. Pole jest zablokowane do końca gry.",
  "Jeśli leżało tam ulepszenie, usuń je z gry, a zasoby z niego odłóż do warsztatów.",
  "Usuń z gry 1 samorodek złota z donżonu.",
  "Katapultę odłóż do rezerwy.",
];
const CATAPULT_DANGER = "To była ostatnia karta katapulty albo ostatni samorodek? Przegrywacie.";
const CATAPULT_NOTE = "Jeden z najemników pozwala nie odkrywać karty katapulty.";

export const runedarGuide: GuideSpec = {
  id: "runedar",
  title: "Twierdza: Oblężenie Runedar",
  subtitle: "Gracie razem przeciwko orkom",
  players: { min: 1, max: 4 },
  firstPlayerHint: "Wpisz w kolejności siedzenia, w lewo. Zaczyna osoba z najbujniejszą brodą albo wylosowana.",
  difficulty: {
    label: "Trudność (kawałki gruzu)",
    options: [
      { value: 6, label: "6 łatwy" },
      { value: 8, label: "8 normalny" },
      { value: 10, label: "10 trudny" },
      { value: 12, label: "12 epicki" },
    ],
    initial: 8,
  },
  stages: [
    { id: "machines", label: "Machiny" },
    { id: "orcs", label: "Orki" },
    { id: "dwarves", label: "Krasnoludy" },
    { id: "finish", label: "Koniec tury" },
  ],
  setupStart: "s_fort",
  turnStart: "machines",
  steps: {
    // ---------- przygotowanie ----------
    s_fort: {
      title: "Twierdza i zasoby",
      lines: ["Złóż twierdzę i postaw ją na środku stołu.", "Stolarnia: 10 drewna. Garbarnia: 10 skór. Odlewnia: 10 metalu.", "Donżon (środek): 20 samorodków złota.", "Przed wejściem do tunelu: {gruz} kawałków gruzu."],
      options: [{ label: "Gotowe", go: "s_goblins" }],
    },
    s_goblins: {
      title: "Tunel i gobliny",
      lines: ["Podziel żetony goblinów według numerów od 1 do 5 i pomieszaj każdą grupę osobno.", "Z każdej grupy połóż 2 żetony na polu tunelu z tym numerem. Nie podglądaj.", "Przykryj każdą parę drewnianym bloczkiem.", "Pozostałe żetony goblinów odłóż do pudełka."],
      options: [{ label: "Gotowe", go: "s_siege" }],
    },
    s_siege: {
      title: "Talia oblężenia",
      lines: ["Podziel karty oblężenia według numerów od 1 do 5 i potasuj każdy stos osobno.", "Ułóż jedną zakrytą talię: na samym dole 5, potem 4, 3, 2, a na wierzchu 1."],
      options: [{ label: "Gotowe", go: "s_reserve" }],
    },
    s_reserve: {
      title: "Rezerwa, trolle i katapulta",
      lines: ["Obok twierdzy odłóż figurki orków, goblinów i trolli, wieżę, katapultę, kości i znaczniki obrażeń.", "Pomieszaj 5 żetonów trolli i ułóż zakryty stos.", "Potasuj 5 kart katapulty i ułóż zakrytą talię.", "Wyłóż odkryte 5 kart najemników."],
      options: [{ label: "Gotowe", go: "s_upgrades" }],
    },
    s_upgrades: {
      title: "Plansza ulepszeń",
      lines: ["Obróć planszę na stronę z symbolem liczby graczy: {gracze}.", "Potasuj osobno czerwone, szare i żółte ulepszenia. Połóż 3 zakryte talie na ich polach.", "Wyłóż 5 żółtych kart na pola przy krawędzi z symbolem: {gracze}."],
      options: [{ label: "Gotowe", go: "s_players" }],
    },
    s_players: {
      title: "Każdy gracz",
      lines: ["Postaw swojego krasnoluda w donżonie.", "Weź znacznik stosu odrzuconych i 12 kart startowych w swoim kolorze. Są wśród nich 2 karty orków.", "Potasuj talię. Włóż 2 karty zakryte pod znacznik, bez podglądania.", "Dobierz 5 kart na rękę."],
      note: "Możecie rozmawiać o swoich kartach, ale ich nie pokazujcie.",
      options: [{ label: "Zaczynamy grę", go: "machines" }],
    },
    // ---------- A. machiny ----------
    machines: {
      stage: "machines",
      title: "Czy przed Tobą stoi wieża lub katapulta?",
      note: "Jeśli stoją obie, wybierz jedną, a potem drugą.",
      options: [
        { label: "Nic nie stoi", go: "orcs" },
        { label: "Wieża", go: "tower" },
        { label: "Katapulta", go: "catapult" },
      ],
      solo: {
        note: "Chodzi tylko o figurki, które stoją. Leżącymi zajmiesz się za chwilę.",
        options: [
          { label: "Nic nie stoi", go: "raise" },
          { label: "Wieża stoi", go: "tower" },
          { label: "Katapulta stoi", go: "catapult" },
        ],
      },
    },
    tower: { stage: "machines", title: "Działa wieża oblężnicza", lines: TOWER, danger: TOWER_DANGER, options: [{ label: "Gotowe", go: "machines" }] },
    catapult: { stage: "machines", title: "Działa katapulta", lines: CATAPULT, note: CATAPULT_NOTE, danger: CATAPULT_DANGER, options: [{ label: "Gotowe", go: "machines" }] },
    raise: {
      stage: "machines",
      title: "Postaw leżące machiny",
      lines: ["Jeśli wieża lub katapulta leży przed Tobą, postaw ją.", "W tej turze jeszcze nie działa. Masz czas, żeby ją zestrzelić."],
      options: [{ label: "Gotowe", go: "orcs" }],
    },
    // ---------- B. orki ----------
    orcs: {
      stage: "orcs",
      title: "Masz na ręce kartę orków?",
      note: "Każdą kartę orków trzeba zagrać teraz, przed kartami krasnoludów.",
      options: [
        { label: "Tak, zagrywam ją", go: "siege" },
        { label: "Nie mam", go: "dwarves" },
      ],
    },
    siege: {
      stage: "orcs",
      title: "Odkryj 1 kartę oblężenia. Co na niej jest?",
      note: "Strzałką zajmiemy się na końcu. Jeden z najemników pozwala zignorować tę kartę.",
      danger: "To była ostatnia karta oblężenia? Przegrywacie.",
      options: [
        { label: "Orki", go: "siege_orcs" },
        { label: "Wieża", go: "siege_tower" },
        { label: "Katapulta", go: "siege_catapult" },
        { label: "Ignoruję ją (najemnik)", go: "orcs_again" },
      ],
    },
    siege_orcs: {
      stage: "orcs",
      title: "Postaw orki pod murem",
      lines: ["Weź z rezerwy tyle orków, ile pokazuje karta.", "Postaw je na zewnątrz twierdzy, przy murze wskazanym na karcie."],
      danger: "W rezerwie nie został żaden ork? Przegrywacie.",
      options: [{ label: "Gotowe", go: "arrow" }],
    },
    siege_tower: {
      stage: "orcs",
      title: "Czy wieża stoi już przed którymś graczem?",
      options: [
        { label: "Nie, stawiam ją przed sobą", go: "arrow" },
        { label: "Tak, działa od razu", go: "siege_tower_now" },
      ],
      solo: {
        title: "Czy wieża jest już przed Tobą?",
        note: "Nie ma znaczenia, czy leży, czy stoi.",
        options: [
          { label: "Nie, kładę ją na leżąco", go: "arrow" },
          { label: "Tak, działa od razu", go: "siege_tower_now" },
        ],
      },
    },
    siege_catapult: {
      stage: "orcs",
      title: "Czy katapulta stoi już przed którymś graczem?",
      options: [
        { label: "Nie, stawiam ją przed sobą", go: "arrow" },
        { label: "Tak, działa od razu", go: "siege_catapult_now" },
      ],
      solo: {
        title: "Czy katapulta jest już przed Tobą?",
        note: "Nie ma znaczenia, czy leży, czy stoi.",
        options: [
          { label: "Nie, kładę ją na leżąco", go: "arrow" },
          { label: "Tak, działa od razu", go: "siege_catapult_now" },
        ],
      },
    },
    siege_tower_now: { stage: "orcs", title: "Działa wieża oblężnicza", lines: TOWER, danger: TOWER_DANGER, options: [{ label: "Gotowe", go: "arrow" }] },
    siege_catapult_now: { stage: "orcs", title: "Działa katapulta", lines: CATAPULT, note: CATAPULT_NOTE, danger: CATAPULT_DANGER, options: [{ label: "Gotowe", go: "arrow" }] },
    arrow: {
      stage: "orcs",
      title: "Czy na karcie jest strzałka ⬆?",
      options: [
        { label: "Tak, orki idą", go: "march" },
        { label: "Nie ma", go: "orcs_again" },
      ],
    },
    march: {
      stage: "orcs",
      title: "Wszystkie orki idą o krok",
      lines: ["Najpierw te z warsztatów: wchodzą do donżonu. Każdy kradnie 1 samorodek (usuń go z gry) i wraca do rezerwy.", "Potem te z murów: schodzą do sąsiedniego warsztatu.", "Na końcu te spod twierdzy: wchodzą na mury."],
      note: "Najemnik usuwający orki z warsztatów działa tylko, zanim ruszy pierwszy ork.",
      danger: "Zniknął ostatni samorodek? Przegrywacie.",
      options: [{ label: "Gotowe", go: "orcs_again" }],
    },
    orcs_again: {
      stage: "orcs",
      title: "Masz jeszcze jedną kartę orków?",
      note: "Jeśli nie, usuń z gry odkryte karty oblężenia. Karty orków zostają przed Tobą do końca tury.",
      options: [
        { label: "Tak, zagrywam ją", go: "siege" },
        { label: "Nie mam", go: "dwarves" },
      ],
    },
    // ---------- C. krasnoludy ----------
    dwarves: {
      stage: "dwarves",
      title: "Zagraj wszystkie karty krasnoludów",
      lines: ["Zagrywaj po jednej. Z każdej wybierz 1 akcję albo żadnej.", "Do ataku możesz zagrać kilka kart naraz."],
      rules: true,
      options: [
        { label: "Wszystkie karty zagrane", go: "refill" },
        { label: "Usunięto ostatni gruz", go: "tunnel" },
      ],
    },
    tunnel: {
      stage: "dwarves",
      title: "Sekcja tunelu odkopana!",
      lines: ["Usuń z gry bloczek najbliższy wieży tunelowej.", "Odkryj 2 żetony goblinów spod niego i postaw je z figurkami przed wejściem do tunelu.", "Gdy pokonacie oba gobliny, połóż tam {gruz} nowych kawałków gruzu."],
      note: "To był ostatni bloczek? Nie kładziecie już gruzu: pokonajcie te 2 gobliny, a wygracie.",
      options: [{ label: "Wracam do kart", go: "dwarves" }],
    },
    // ---------- D. koniec tury ----------
    refill: {
      stage: "finish",
      title: "Czy Twój krasnolud jest w donżonie?",
      note: "Donżon to środek twierdzy.",
      options: [
        { label: "Nie", go: "draw" },
        { label: "Tak", go: "upgrades" },
      ],
    },
    upgrades: {
      stage: "finish",
      title: "Możesz uzupełnić planszę ulepszeń",
      lines: ["Najpierw możesz usunąć z gry dowolne karty z planszy. Zasoby z nich odłóż do warsztatów.", "Na puste pola wyłóż karty z wybranych talii."],
      note: "Czerwone są najsilniejsze i najdroższe, szare pośrednie, żółte najtańsze.",
      options: [{ label: "Gotowe", go: "draw" }],
    },
    draw: {
      stage: "finish",
      title: "Dobierz 5 kart",
      lines: ["Zagrane karty włóż zakryte pod znacznik stosu odrzuconych.", "Talia jest pusta? Weź wszystkie 12 kart spod znacznika i potasuj. Włóż pod niego 2 zakryte karty, bez podglądania.", "Dobierz 5 kart na następną turę."],
      options: [{ label: "Koniec tury", go: "next" }],
    },
  },
  rules: [
    { title: "Ruch", lines: ["Liczba przy krasnoludzie to liczba kroków. ∞ oznacza dowolne miejsce i jeszcze 1 inną akcję z tej karty.", "Donżon sąsiaduje z warsztatami i miejscem przed tunelem, a warsztat ze swoim murem.", "Na wieżę wchodzi się tylko z sąsiedniego muru. Z muru na sąsiedni mur jest 1 krok, bez wchodzenia na wieżę.", "Z muru możesz zejść przed twierdzę i wrócić, po 1 kroku."] },
    { title: "Zasoby", lines: ["Stolarnia daje drewno, garbarnia skórę, odlewnia metal.", "W warsztacie nie może być orków.", "Zasoby od razu kładziesz na kartach planszy ulepszeń albo oddajesz goblinom. Nie wolno brać na zapas."] },
    { title: "Atak wręcz", lines: ["Musisz być w tym samym miejscu co wróg.", "Najpierw zagraj karty, potem rzuć. Suma liczb z kart to liczba kości, najwyżej 5.", "Symbol dwóch sukcesów bez liczby daje je od razu, bez rzutu. Też zagraj go przed rzutem.", "2 sukcesy pokonują 1 orka. Niewykorzystane sukcesy przepadają."] },
    { title: "Atak dystansowy", lines: ["Musisz być na wieży. Liczą się tylko symbole kuszy, każdy to 1 rana.", "Najwyżej 5 kości, a karty zagrywasz przed rzutem.", "Cel: wieża oblężnicza lub katapulta dowolnego gracza (z każdej wieży), orki na sąsiednim murze albo pod nim. Każdemu wystarczy 1 kusza.", "Z wieży tunelowej możesz też strzelać do wrogów przed tunelem. W warsztaty strzelać nie wolno."] },
    { title: "Podkop", lines: ["Musisz być przed wejściem do tunelu, bez trolli i goblinów obok.", "Usuń tyle gruzu, ile pokazuje karta.", "Wyjątek: gruz przy goblinie możesz usuwać mimo wrogów."] },
    { title: "Branie ulepszeń", lines: ["Koszt to zasoby z karty i z pola, przy którym leży. Możecie zbierać je wspólnie, przez kilka tur.", "Opłaconą kartę bierzesz w dowolnej chwili swojej tury.", "Najpierw usuń z gry 1 kartę z ręki. Nie może to być karta orków ani karta już zagrana.", "Zasoby wracają do warsztatów, a nową kartę musisz zagrać jeszcze w tej turze."] },
    { title: "Trolle", lines: ["Stoją przed tunelem i blokują kopanie.", "Każde kółko na żetonie to 1 rana. Wręcz potrzebujesz tylu sukcesów, ile jest w kółku. Z wieży tunelowej 1 kusza to 1 rana.", "Zakrywaj kółka znacznikami. Rany zostają do następnych tur."] },
    { title: "Gobliny", lines: ["Też blokują kopanie. Żeton mówi, jak pokonać goblina.", "Zasoby: oddaj te z żetonu, można na raty.", "Gruz: połóż przy goblinie tyle kawałków, ile pokazuje żeton, i usuń je podkopem.", "Symbole sukcesów: walcz jak z trollem. Tylko takiego goblina można pokonać walką."] },
    { title: "Najemnicy", lines: ["Użyjesz ich w dowolnej chwili swojej tury, bez karty z ręki.", "Usuń z gry tyle złota z donżonu, ile pokazuje karta, i odwróć ją. Każdy działa raz na grę.", "Pokonują orki we wszystkich warsztatach, trolla albo goblina, powstrzymują kartę katapulty lub kartę oblężenia."] },
  ],
  end: {
    win: ["Ostatni bloczek tunelu jest usunięty.", "Oba gobliny spod niego są pokonane."],
    lose: ["Odkryto ostatnią kartę oblężenia.", "Odkryto ostatnią kartę katapulty.", "Odkryto ostatni żeton trolla.", "Na planszę trafił ostatni ork z rezerwy.", "Zniknął ostatni samorodek złota."],
    winCount: { label: "Ocalone złoto", max: 20 },
    loseCount: { label: "Pokonane gobliny", max: 10 },
  },
};

export const GUIDES: readonly GuideSpec[] = [runedarGuide];
export const findGuide = (id: string): GuideSpec | undefined => GUIDES.find((g) => g.id === id);
