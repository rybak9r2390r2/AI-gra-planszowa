// Moje Pierwsze Zamki Burgundii. Własnymi słowami na podstawie polskiej instrukcji (Ravensburger).
// Wariant: 1 = podstawowy, 2 = Korony Królowej Krab, 3 = korony i specjalne umiejętności.
import type { GuideCtx, GuideSpec } from "./guideTypes.ts";

const crowns = (c: GuideCtx) => c.choice >= 2;
const skills = (c: GuideCtx) => c.choice === 3;
const side = (c: GuideCtx) => (crowns(c) ? "z koroną" : "z robaczkiem");
/** Ta tura coś już dała (zwierzę wprowadziło się do sklepu), więc nie ma chrząszcza na pocieszenie. */
const lucky = (c: GuideCtx) => c.v("got") === c.turn + 1;

export const sandcastlesGuide: GuideSpec = {
  id: "sandcastles",
  title: "Moje Pierwsze Zamki Burgundii",
  subtitle: "Festiwal na plaży",
  theme: "beach",
  players: { min: 2, max: 4 },
  firstPlayerHint: "Zaczyna osoba, która ostatnio budowała zamek z piasku. Potem w lewo.",
  choice: {
    label: "Wariant",
    options: [
      { value: 1, label: "Podstawowy", hint: "od 5 lat" },
      { value: 2, label: "Korony", hint: "od 7 lat" },
      { value: 3, label: "Umiejętności", hint: "z koronami" },
    ],
    initial: 1,
  },
  stages: [
    { id: "roll", label: "Rzut" },
    { id: "choose", label: "Wybór" },
    { id: "act", label: "Akcja" },
  ],
  setup: ["k_board", "k_village", "k_crest", "k_deco", "k_skills"],
  turnStart: "choose",
  rounds: { turnsEach: 2, start: "roll", rotate: true },
  steps: {
    // ---------- przygotowanie ----------
    k_board: (c) => ({
      icon: "castle",
      title: "Plaża na środek stołu",
      lines: [
        `Złóż planszę stroną ${side(c)} i postaw 6 zamków na polach w ich kolorach.`,
        crowns(c) ? "Najmłodsza osoba sadza Królową Krab na dowolnym zamku." : "Postaw Królową Krab przy girlandach, na końcu pomostu.",
        crowns(c) ? "Chrząszcze i korony połóż obok planszy." : "Chrząszcze połóż obok planszy.",
      ],
      options: [{ label: "Gotowe", go: "k_village" }],
    }),
    k_village: (c) => ({
      icon: "village",
      title: "Teraz każdy gracz",
      lines: [
        "Wybierz zwierzę: bóbr, jeż, lis albo ptak. Weź jego wioskę, magazyn i wózek.",
        `Połóż je stroną ${side(c)} do góry. Wózek stoi po ${crowns(c) ? "lewej" : "prawej"} stronie wioski, a magazyn przy planszy.`,
        "Połóż w wiosce po 1 sklepie każdego koloru, nieozdobioną stroną do góry.",
        "Weź 2 kostki.",
      ],
      options: [{ label: "Gotowe", go: "k_crest" }],
    }),
    k_crest: (c) => ({
      icon: "flag",
      title: "Herby na start",
      lines: [`Połóżcie swoje herby na polu z ${c.n} herbami.`, `Wiadro z piaskiem dostaje: ${c.names[0]}.`],
      options: [{ label: "Gotowe", go: "k_deco" }],
    }),
    k_deco: (c) => ({
      icon: "shell",
      title: "Skarby pod zamki",
      lines: [`Weź po ${2 * c.n} dekoracji żółtych, czerwonych i niebieskich. Pomieszaj je.`, `Połóż po ${c.n} losowe pod każdym zamkiem.`, "Schowaj 3 zwierzęta pod 3 różnymi zamkami. Niech wszyscy widzą, gdzie są."],
      options: [{ label: "Gotowe", go: "k_skills" }],
    }),
    k_skills: (c) =>
      skills(c)
        ? {
            icon: "crown",
            title: "Specjalne umiejętności",
            lines: ["Potasuj osobno żółte, czerwone i niebieskie kafelki.", "Każdy losuje po 1 z każdego koloru i zakrywa nimi lewe pola umiejętności w wiosce.", "Resztę odłóż do pudełka."],
            options: [{ label: "Gotowe", go: "roll" }],
          }
        : "roll",
    // ---------- runda ----------
    roll: (c) => ({
      stage: "roll",
      icon: "dice",
      title: "Wszyscy rzucają 2 kostkami!",
      lines: [`Wiadro stoi przed: ${c.names[c.player]}.`, "Połóżcie kostki w lewym górnym rogu swoich wiosek."],
      ...(skills(c) ? { note: "Masz odblokowaną czerwoną umiejętność i dwie kostki w tym samym kolorze? Użyj jej teraz." } : {}),
      options: [{ label: "Rzuciliśmy", go: "choose", icon: "dice" }],
    }),
    choose: (c) => ({
      stage: "choose",
      icon: "dice",
      title: Math.floor(c.turn / c.n) % 2 ? "Co robisz drugą kostką?" : "Wybierz kostkę. Co robisz?",
      options: [
        { label: "Szukam pod zamkiem", go: "lift", icon: "castle" },
        { label: "Wiozę dekorację", go: "cart", icon: "cart" },
        { label: "Nic nie mogę zrobić", go: "beetle", icon: "beetle" },
      ],
      note: "Masz chrząszcza? Oddaj go, a ustawisz kostkę na dowolny kolor.",
    }),
    lift: (c) => ({
      stage: "act",
      icon: "castle",
      title: "Podnieś zamek w kolorze kostki",
      lines: ["Połóż kostkę w swoim magazynie.", ...(crowns(c) ? ["Siedzi tam Królowa Krab? Najpierw weź koronę do magazynu, jeśli jest miejsce, i przesuń Królową na sąsiedni zamek."] : []), "Wybierz 1 z 2 zamków w tym kolorze i podnieś. Wszyscy patrzą!"],
      note: "Czy pod zamkiem jest zwierzę?",
      options: [
        { label: "Jest zwierzę!", go: "animal", icon: "otter" },
        { label: "Nie ma", go: "deco" },
      ],
    }),
    animal: () => ({
      stage: "act",
      icon: "otter",
      title: "Masz gotowy sklep w jego kolorze?",
      lines: ["Gotowy, czyli z 2 dekoracjami."],
      options: [
        { label: "Tak!", go: "animal_in", icon: "village" },
        { label: "Jeszcze nie", go: "animal_out" },
      ],
    }),
    animal_in: (c) => ({
      stage: "act",
      icon: "otter",
      title: "Zwierzę zamieszka u Ciebie!",
      lines: ["Postaw je na sklepie. Zostaje tam do końca gry.", "Przesuń swój herb o 1 pole."],
      note: "Było tam więcej zwierząt? Zrób to samo z każdym, dla którego masz gotowy sklep. Pozostałe chowasz pod sąsiednimi zamkami.",
      options: [{ label: "Gotowe", go: "deco", set: { got: c.turn + 1 } }],
    }),
    animal_out: () => ({
      stage: "act",
      icon: "castle",
      title: "Zwierzę wędruje dalej",
      lines: ["Schowaj je pod sąsiednim zamkiem, w lewo albo w prawo wzdłuż ścieżki.", "Niech wszyscy widzą, pod którym."],
      options: [{ label: "Gotowe", go: "deco" }],
    }),
    deco: (c) => ({
      stage: "act",
      icon: "shell",
      title: "Jest dekoracja dla Ciebie?",
      lines: ["Możesz wziąć 1, jeśli nie masz jeszcze dwóch w tym kolorze, licząc magazyn i wioskę."],
      options: [
        { label: "Tak, biorę", go: "store", icon: "shell" },
        { label: "Nie", go: lucky(c) ? "cover" : "beetle" },
      ],
    }),
    store: () => ({
      stage: "act",
      icon: "shell",
      title: "Połóż ją w magazynie",
      lines: ["Resztę skarbów przykryj z powrotem zamkiem."],
      options: [{ label: "Koniec", go: "next" }],
    }),
    cover: () => ({ stage: "act", icon: "castle", title: "Odstaw zamek na miejsce", options: [{ label: "Koniec", go: "next" }] }),
    beetle: (c) => ({
      stage: "act",
      icon: "beetle",
      title: "Weź chrząszcza na pocieszenie",
      lines: ["Połóż go w swojej wiosce. Możesz mieć najwyżej 2.", "Podniesiony zamek odstaw na miejsce."],
      ...(c.choice === 2 ? { note: "Masz odblokowaną niebieską umiejętność? Weź od razu 2, jeśli się zmieszczą." } : {}),
      options: [{ label: "Koniec", go: "next" }],
    }),
    cart: (c) => ({
      stage: "act",
      icon: "cart",
      title: "Brum! Wieziesz dekorację",
      lines: [
        "Połóż kostkę na wózku i podjedź do magazynu.",
        "Przewieź 1 dekorację w kolorze kostki do sklepu w tym kolorze.",
        "Przesuń swój herb o 1 pole.",
        ...(crowns(c) ? ["Możesz zabrać też 1 koronę. Lewe pole w tym kolorze odblokowuje umiejętność, a prawe daje 1 pole herbem."] : []),
      ],
      note: "Czy ten sklep ma już 2 dekoracje?",
      options: [
        { label: "Tak, gotowy!", go: "shop", icon: "village" },
        { label: "Jeszcze nie", go: "next" },
      ],
    }),
    shop: () => ({
      stage: "act",
      icon: "village",
      title: "Sklep gotowy na festiwal!",
      lines: ["Odwróć sklep na ozdobioną stronę.", "Przesuń swój herb o jeszcze 1 pole."],
      note: "Teraz może w nim zamieszkać zwierzę w tym kolorze.",
      options: [{ label: "Koniec", go: "next" }],
    }),
  },
  rules: [
    { title: "Kolory", icon: "village", lines: ["Żółty: stragan, dekoracje z drewna, papuga.", "Czerwony: stolarnia, muszle, ośmiornica.", "Niebieski: piekarnia, kamienie, wydra."] },
    { title: "Punkty", icon: "flag", lines: ["Herb idzie o 1 pole za każdą dekorację dowiezioną do wioski, za każdy gotowy sklep i za każde zwierzę, które się wprowadzi."] },
    { title: "Chrząszcz", icon: "beetle", lines: ["Oddaj go w swojej turze, a ustawisz 1 nieużytą kostkę na dowolny kolor.", "Bierzesz go, gdy w swoim ruchu nic nie możesz wziąć ani przewieźć. Najwyżej 2 naraz."] },
    { title: "Pełny magazyn", icon: "cart", lines: ["Nie możesz szukać nowych dekoracji. Przewieź coś do wioski.", "Nie masz kostki w dobrym kolorze ani chrząszcza? Weź chrząszcza."] },
    { title: "Korony", icon: "crown", when: crowns, lines: ["Zajmują miejsce w magazynie.", "Jedziesz z dekoracją? Możesz zabrać dokładnie 1 koronę i kładziesz ją na polu w kolorze tej dekoracji.", "Gdy sklep jest już gotowy, w jego kolorze nie użyjesz więcej koron."] },
    { title: "Umiejętności", icon: "crown", when: (c) => c.choice === 2, lines: ["Działają do końca gry od chwili odblokowania.", "Czerwona: zaglądasz pod oba zamki w swoim kolorze i wybierasz jeden.", "Żółta: od Królowej Krab bierzesz 2 korony zamiast 1.", "Niebieska: bierzesz 2 chrząszcze zamiast 1."] },
    { title: "Specjalne umiejętności", icon: "crown", when: skills, lines: ["Żółte: chrząszcz albo korona do wyboru, albo nagroda za znalezienie zwierzęcia.", "Czerwone działają, gdy wyrzucisz dwie kostki w tym samym kolorze.", "Niebieskie dotyczą Królowej Krab: przesunięcie jej przed szukaniem albo chrząszcz, gdy trafi na zamek w danym kolorze.", "Koronę i chrząszcza bierzesz tylko wtedy, gdy masz na nie miejsce."] },
  ],
  end: {
    kind: "race",
    button: "Ktoś dotarł na festiwal?",
    question: "Herb stoi przy girlandach?",
    lines: ["Pierwsze pole przy girlandach kończy grę, ale dogrywacie rundę do końca: każdy używa obu kostek."],
    pick: "Kto jest najdalej na pomoście?",
    tie: "Kilka osób na tym samym polu? Zaznaczcie wszystkie, dzielą się zwycięstwem.",
  },
};
