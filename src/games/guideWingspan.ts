import { sample } from "./birdCards.ts";
// Na Skrzydłach: plansza jak w grze komputerowej. Aplikacja pamięta ptaki każdego gracza (siedlisko,
// pole, pióra, kolor mocy), więc sama wie, co dostajesz, ile jaj kosztuje następny ptak i które moce
// działają: brązowe po kolei od prawej, różowe w turach innych, turkusowe po rundzie, żółte na końcu.
// Pola Lasu i Łąki z Oceanii spisane z planszy gry. Mokradła Oceanii czekają na sprawdzenie,
// dlatego tam przewodnik wskazuje numer pola zamiast liczby kart.
import type { GuideCtx, GuideOption, GuideSlot, GuideSpec, GuideStep } from "./guideTypes.ts";

type Home = "las" | "laka" | "woda";
/** Pole siedliska: ile dostajesz (0 = odczytaj z planszy), ile razy można dopłacić, czy można odświeżyć karmnik. */
interface Field { gain: number; trades: number; reset: boolean }
type Forms = [string, string, string];

const plural = (n: number, [one, few, many]: Forms): string => (n === 1 ? one : n % 10 >= 2 && n % 10 <= 4 && (n < 12 || n > 14) ? few : many);
const EGG: Forms = ["jajo", "jaja", "jaj"];
const DICE: Forms = ["kość", "kości", "kości"];
const CARD: Forms = ["kartę", "karty", "kart"];

const HOMES: Record<Home, { name: string; at: string; near: string; icon: string; unit: string; get: (n: number) => string; where: string }> = {
  las: { name: "Las", at: "w Lesie", near: "przy Lesie", icon: "h_wood", unit: "die", get: (n) => `Weź ${n} ${plural(n, DICE)}`, where: " z karmnika" },
  laka: { name: "Łąka", at: "na Łące", near: "przy Łące", icon: "h_grass", unit: "egg", get: (n) => `Złóż ${n} ${plural(n, EGG)}`, where: " na ptakach" },
  woda: { name: "Mokradła", at: "na Mokradłach", near: "przy Mokradłach", icon: "h_water", unit: "card1", get: (n) => `Dobierz ${n} ${plural(n, CARD)}`, where: "" },
};
const IDS = Object.keys(HOMES) as Home[];

/** Kolory mocy: numer w zapisie to pozycja na liście + 1. */
const POWERS = [
  { id: "brown", label: "Brązowa" },
  { id: "white", label: "Biała" },
  { id: "pink", label: "Różowa" },
  { id: "teal", label: "Turkusowa" },
  { id: "yellow", label: "Żółta" },
  { id: "none", label: "Bez mocy" },
] as const;
type Power = (typeof POWERS)[number]["id"];

const f = (gain: number, trades = 0, reset = false): Field => ({ gain, trades, reset });
const LADDER = (from: number): Field[] => [0, 1, 2].flatMap((i) => [f(from + i), f(from + i, 1)]);
const BASE: Record<Home, Field[]> = { las: LADDER(1), laka: LADDER(2), woda: LADDER(1) };
const OCEANIA: Record<Home, Field[]> = {
  las: [f(1, 1), f(2, 0, true), f(2, 1), f(2, 1, true), f(3, 1), f(4)],
  laka: [f(1, 1), f(2), f(2, 1), f(2, 2), f(3, 1), f(4)],
  woda: Array.from({ length: 6 }, () => f(0)),
};
/** Ile jaj kosztuje ptak w kolejnych kolumnach. */
const EGGS = [0, 1, 1, 2, 2];
const ROUNDS = [8, 7, 6, 5];

const oceania = (c: GuideCtx) => c.choice === 2;
const fields = (c: GuideCtx, home: Home) => (oceania(c) ? OCEANIA : BASE)[home];
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

// ---------- ptaki na planszach ----------

interface Bird { eggs:number; cached_food:number; tucked_cards:number; name?:string; home: Home; at: number; points: number; power: Power }
const cell = (p: number, home: Home, at: number) => `b_${p}_${home}_${at}`;
/** Ptak w jednej liczbie: numer karty × 100 + pióra × 10 + kolor mocy. 0 = puste pole. */
const encode = (points: number, power: number) => points * 10 + power + 1;
const codes = (c: GuideCtx, p: number, home: Home) => EGGS.map((_, i) => c.v(cell(p, home, i))).filter(Boolean);
const count = (c: GuideCtx, home: Home, p = c.player) => codes(c, p, home).length;
export const markers=["eggs","cached_food","tucked_cards"] as const;
type Marker=typeof markers[number];
const markerKey=(p:number,h:Home,i:number,k:Marker)=>cell(p,h,i)+"_"+k;
function copyMarkers(c:GuideCtx,p:number,home:Home,i:number,to:Home,j:number){
  return Object.fromEntries(markers.map(k=>[markerKey(p,to,j,k),c.v(markerKey(p,home,i,k))]));
}
const birdsIn = (c: GuideCtx, p: number, home: Home): Bird[] => codes(c, p, home).map((v, at) => ({ home, at, eggs:c.v(markerKey(p,home,at,"eggs")),cached_food:c.v(markerKey(p,home,at,"cached_food")),tucked_cards:c.v(markerKey(p,home,at,"tucked_cards")),name:sample[Math.floor(v/100)-1]?.name, points: Math.floor(v%100 / 10), power: POWERS[(v % 10) - 1].id }));
const birdsOf = (c: GuideCtx, p: number): Bird[] => IDS.flatMap((home) => birdsIn(c, p, home));
export function cardCounters(c:GuideCtx,p=c.player){
  return birdsOf(c,p).map(b=>{
    const id=Math.floor(c.v(cell(p,b.home,b.at))/100);
    const capacity=[Infinity,3,5,3,2][id]??Infinity;
    const label=b.name??HOMES[b.home].name+" · pole "+(b.at+1);
    function change(k:Marker,value:number){
      if(!Number.isSafeInteger(value)||value<0||(k==="eggs"&&value>capacity))throw Error("Sprawdź liczbę znaczników");
      return {[markerKey(p,b.home,b.at,k)]:value};
    }
    return {...b,label,capacity,change};
  });
}
function markerTotals(c:GuideCtx,p:number){
  const birds=birdsOf(c,p);
  return Object.fromEntries(markers.map(k=>[k,sum(birds.map(b=>b[k]))]).filter(([,n])=>n));
}
const store = (p: number, home: Home, list: number[]) => Object.fromEntries(EGGS.map((_, i) => [cell(p, home, i), list[i] ?? 0]));
const goals = (c: GuideCtx, p: number) => ROUNDS.map((_, r) => c.v(`cel_${p}_${r}`));

/** Kto i gdzie ma moc w tym kolorze, np. „Ania: Las, pole 1 i 3”. */
function owners(c: GuideCtx, power: Power, players: number[],manualOnly=false): string[] {
  return players.flatMap((p) => {
    const at = IDS.flatMap((home) => {
      const list = birdsIn(c, p, home).filter((b) => b.power === power && (b.name!==sample[3].name || (!manualOnly && drongoReady(c,p)))).map((b) => b.at + 1);
      return list.length ? [`${HOMES[home].name}, pole ${list.join(" i ")}`] : [];
    });
    return at.length ? [`${c.names[p]}: ${at.join("; ")}`] : [];
  });
}
/** Różowe moce działają w turach innych osób. */
function drongoReady(c:GuideCtx,p:number){
  return oceania(c) && p!==c.player && c.v("reacted_"+p)<=c.lastTurnOf(p)+1 &&
    birdsOf(c,p).some(b=>b.name===sample[3].name);
}
export function nectarReaction(c:GuideCtx){
  const owner=c.names.findIndex((_,p)=>drongoReady(c,p));
  return owner+1;
}
function pinkAlert(c: GuideCtx,manualOnly=false): string | undefined {
  const list = owners(c, "pink", c.names.map((_, p) => p).filter((p) => p !== c.player),manualOnly);
  return list.length ? `Czy działa różowa moc? ${list.join(". ")}.` : undefined;
}

// ---------- pola planszy ----------

const birdSlot = (b: Bird, p: number, from: number): GuideSlot => ({
  kind: "bird",
  icon: "bird",
  label: String(b.points),
  bonus:b.eggs+b.cached_food+b.tucked_cards || undefined,
  power: b.power,
  name: b.name ?? `Ptak na polu ${b.at + 1}`,
  tap: { label: "Popraw ptaka", go: "fix", set: { fix_p: p, fix_h: IDS.indexOf(b.home), fix_i: b.at, fix_from: from } },
});
const emptySlot = (c: GuideCtx, home: Home, i: number, now: boolean): GuideSlot => {
  const x = fields(c, home)[i];
  return { kind: now ? "now" : "free", icon: HOMES[home].unit, label: x.gain ? String(x.gain) : "?", extra: x.trades > 0 || x.reset, name: `Pole ${i + 1}` };
};
/** Rząd jak na planszy: ptaki od lewej, podświetlone pole, z którego teraz bierzesz. */
const rowOf = (c: GuideCtx, home: Home, p: number, from = 0): GuideSlot[] => {
  const birds = birdsIn(c, p, home);
  return fields(c, home).map((_, i) => (i < birds.length ? birdSlot(birds[i], p, from) : emptySlot(c, home, i, i === birds.length)));
};
const gainShort = (c: GuideCtx, home: Home, p = c.player) => {
  const at = count(c, home, p);
  const { gain } = fields(c, home)[at];
  return gain ? HOMES[home].get(gain) : `Dobierz karty: pole ${at + 1}`;
};

function offers(c: GuideCtx, home: Home, { trades, reset }: Field): string[] {
  const pay = home === "las" ? "1 kartę z ręki" : home === "woda" ? "1 jajo" : oceania(c) ? "1 kartę albo 1 jedzenie" : "1 jedzenie";
  const more = home === "las" ? "weź 1 kość więcej" : home === "woda" ? "dobierz 1 kartę więcej" : "złóż 1 jajo więcej";
  return [...(reset ? ["Zanim weźmiesz: oddaj 1 jedzenie i rzuć wszystkimi kośćmi od nowa."] : []), ...(trades ? [`Oddaj ${pay} i ${more}.${trades > 1 ? " Do 2 razy." : ""}`] : [])];
}

/** Akcja siedliska: co dostajesz, za co możesz dopłacić i które brązowe moce działają. */
const visit = (home: Home) => (c: GuideCtx): GuideStep => {
  const h = HOMES[home];
  // Pole zapamiętane na wejściu: przeniesienie ptaka w trakcie akcji nie zmienia tego, co już wziąłeś.
  const at = c.v("pole");
  const field = fields(c, home)[at];
  const birds = birdsIn(c, c.player, home);
  const brown = birds.filter((b) => b.power === "brown").reverse();
  const row = rowOf(c, home, c.player, IDS.indexOf(home) + 1).map((s, i): GuideSlot => {
    const order = brown.findIndex((b) => b.at === i && i < birds.length);
    if (s.kind === "bird") return order < 0 ? s : { ...s, order: order + 1 };
    const next = i === birds.length && i < EGGS.length;
    return { ...s, kind: i === at ? "now" : "free", ...(next ? { tap: { label: "Dołóż ptaka", go: "place", set: { home: IDS.indexOf(home) } } } : {}) };
  });
  const locked=row.map(slot=>({...slot,tap:undefined}));
  const owner=c.v("reaction")-1;
  if(owner>=0 && drongoReady(c,owner)){
    const key="food_"+owner+"_nectar";
    return {
      stage:"act",resolving:true,scene:"birds_las",icon:"p_pink",row:locked,
      title:c.names[owner]+" · Dziwogon włochaty",
      lines:[c.names[c.player]+" otrzymuje nektar. Czy bierzesz 1 nektar z zasobów?"],
      note:"Raz między własnymi turami.",
      options:[
        {label:"Weź 1 nektar",go:home,set:{reaction:0,[key]:c.v(key)+1,["reacted_"+owner]:c.turn+1}},
        {label:"Pomiń",go:home,set:{reaction:0}}
      ]
    };
  }
  const index=c.v("activation")-1;
  const current=brown[index];
  if(current){
    const following=brown[index+1];
    const decide=(label:string,food?:string):GuideOption=>{
      const set:Record<string,number>={activation:following?index+2:0};
      if(food){
        const key="food_"+c.player+"_"+food;
        set[key]=c.v(key)+1;
      }
      return {label,go:following?home:"next",set};
    };
    const indigo=current.name===sample[0].name;
    const sap=current.name===sample[2].name;
    return {
      stage:"act",resolving:true,scene:"birds_"+home,icon:"p_brown",
      title:current.name??"Ptak na polu "+(current.at+1),
      row:locked.map((slot,i)=>({...slot,activating:i===current.at})),
      lines:[indigo?"Wybierz jeden dostępny pokarm z karmnika. Jeśli go nie ma, pomiń moc.":
        sap?"Weź 1 bezkręgowca z zasobów.":"Wykonaj brązową moc z karty przy stole."],
      note:"Moc "+(index+1)+" z "+brown.length+(following?" · Następnie "+(following.name??"pole "+(following.at+1)):" · Ostatnia w tym siedlisku"),
      options:[...(indigo?[decide("🍒 Owoc","fruit"),decide("🐛 Bezkręgowiec","worm")]:
        sap?[decide("Weź 1 🐛 z zasobów","worm")]:[decide("Wykonano")]),decide("Pomiń")]
    };
  }
  const guided=brown.some(b=>b.name);
  return {
    stage: "act",
    scene: `birds_${home}`,
    icon: h.icon,
    title: field.gain ? h.get(field.gain) + h.where : `Dobierz karty z pola ${at + 1}`,
    gains: field.gain && home!=="las" ? { icon: h.unit, n: field.gain } : undefined,
    row,
    offers: offers(c, home, field),
    lines: [...(field.gain ? [] : ["Weź tyle kart, ile pokazuje to pole na Twojej planszy. Jest pod spodem wymiana? Możesz z niej skorzystać."]), ...(guided?[]:brown.length ? [brown.length === 1 ? `Teraz brązowa moc: ptak na polu ${brown[0].at + 1}.` : `Teraz brązowe moce po kolei: ${brown.map((b) => `pole ${b.at + 1}`).join(", ")}.`] : [])],
    alert: pinkAlert(c,true),
    options: guided ? [{label:"Rozpatrz moce · "+brown.length,go:home,set:{activation:1}}] : [{ label: "Koniec tury", go: "next" }],
  };
};

export const wingspanGuide: GuideSpec = {
  id: "wingspan",
  title: "Na Skrzydłach",
  subtitle: "Twoja plansza w telefonie",
  theme: "birds",
  players: { min: 2, max: 5 },
  firstPlayerHint: "Wpiszcie się po kolei, w lewo, od osoby, która zaczyna.",
  choice: {
    label: "Plansze graczy",
    options: [
      { value: 1, label: "Podstawowe", hint: "także z Europą i Azją" },
      { value: 2, label: "Oceania", hint: "z nektarem" },
    ],
    initial: 1,
  },
  stages: [
    { id: "turn", label: "Twoja tura" },
    { id: "act", label: "Akcja" },
    { id: "round", label: "Koniec rundy" },
  ],
  setup: ["w_table", "w_pick", "w_bonus"],
  turnStart: "turn",
  rounds: { turnsEach: ROUNDS, start: "round_end", rotate: true },
  steps: {
    // ---------- przygotowanie ----------
    w_table: () => ({
      icon: "cards",
      title: "Środek stołu",
      lines: ["Wyłóż 3 karty ptaków na tackę.", "Wrzuć kości do karmnika.", "Połóż 4 cele na planszy celów, po jednym na rundę."],
      options: [{ label: "Gotowe", go: "w_pick" }],
    }),
    w_pick: (c) => ({
      icon: "bird",
      title: "Wybierz 5 rzeczy",
      lines: ["Do wyboru masz 5 kart ptaków i 5 różnych żetonów jedzenia.", "Weź razem 5, na przykład 3 karty i 2 żetony. Resztę odłóż."],
      note: oceania(c) ? "Do tego każdy dostaje 1 nektar." : "Każdy wybiera sam, nic nie musicie tu wpisywać.",
      options: [{ label: "Wybrane", go: "w_bonus" }],
    }),
    w_bonus: () => ({
      icon: "star",
      title: "Karta bonusowa",
      lines: ["Weź 2 karty bonusowe. Wybierz jedną, drugą odrzuć.", "Weź 8 kostek akcji w swoim kolorze."],
      options: [{ label: "Zaczynamy!", go: "turn" }],
    }),
    // ---------- tura ----------
    simple: (c) => {
      const action=c.v("action");
      const home=IDS[action-1];
      return {stage:"act",title:action?HOMES[home].name:"Zagraj ptaka",icon:action?HOMES[home].icon:"h_wing",
        lines:action?[
          ["Weź jedzenie z karmnika","Złóż jaja na ptakach","Dobierz karty"][action-1]+" według pierwszego wolnego pola.",
          "Sprawdź wymianę na polu, potem aktywuj brązowe moce od prawej do lewej."
        ]:["Wybierz dozwolone siedlisko i pierwsze wolne pole.","Zapłać jedzenie z karty i jaja z kolumny. Połóż ptaka i sprawdź jego białą moc."],
        alert:"Pozostali gracze sprawdzają różowe moce.",options:[{label:"Koniec tury",go:"next"}]};
    },
    turn: (c) => {
      if(c.v("basic")) return {stage:"turn",title:"Co robisz?",icon:"bird",options:
        ["Zagraj ptaka","Zdobądź jedzenie","Złóż jaja","Dobierz karty"].map((label,action)=>({
          label,icon:action?HOMES[IDS[action-1]].icon:"h_wing",go:"simple",set:{action}
        }))};
      const homes = IDS.map((x): GuideOption => ({ label: HOMES[x].name, sub: gainShort(c, x), go: x, icon: HOMES[x].icon, tone: x, slots: rowOf(c, x, c.player), set: { activation:0,reaction:0,picked:0,pole: count(c, x), ...(x==="laka"?{laid:0}:{}) } }));
      return {
        stage: "turn",
        icon: "bird",
        title: "Co robisz?",
        options: [...(IDS.some((x) => count(c, x) < EGGS.length) ? [{ label: "Zagraj ptaka", sub: "z ręki na planszę", go: "bird", icon: "h_wing", tone: "ptak" }] : []), ...homes],
      };
    },
    las: visit("las"),
    laka: visit("laka"),
    woda: visit("woda"),
    bird: (c) => ({
      stage: "act",
      icon: "h_wing",
      title: "Gdzie go zagrywasz?",
      note: "Siedliska ptaka są w lewym górnym rogu karty.",
      options: IDS.filter((x) => count(c, x) < EGGS.length).map((x): GuideOption => {
        const n = count(c, x);
        const eggs = EGGS[n];
        return {
          label: HOMES[x].name,
          sub: eggs ? `Oddaj ${eggs} ${plural(eggs, EGG)}` : "Bez jaj",
          go: "place",
          icon: HOMES[x].icon,
          tone: x,
          slots: EGGS.map((cost, i): GuideSlot => (i < n ? { ...birdSlot(birdsIn(c, c.player, x)[i], c.player, 0), tap: undefined } : { kind: i === n ? "now" : "free", icon: "egg", label: String(cost), name: `Pole ${i + 1}` })),
          set: { home: IDS.indexOf(x) },
        };
      }),
    }),
    place: (c) => {
      const home = IDS[c.v("home")];
      const n = count(c, home);
      const eggs = EGGS[n] ?? 0;
      return {
        stage: "act",
        scene: `birds_${home}`,
        icon: HOMES[home].icon,
        title: "Wybierz ptaka lub liczbę piór",
        lines: [`Zapłać jedzenie z karty${eggs ? ` i ${eggs} ${plural(eggs, EGG)}` : ""}.`, `Połóż ptaka ${HOMES[home].at}, na polu ${n + 1}.`],
        note: oceania(c) ? `Płacisz nektarem? Połóż go ${HOMES[home].near}.` : undefined,
        pad: 5,
        options: Array.from({ length: 10 }, (_, i) => ({ label: String(i), go: "power", set: { piora: i } })),
      };
    },
    power: (c) => {
      const home = IDS[c.v("home")];
      return {
        stage: "act",
        scene: `birds_${home}`,
        icon: "bolt",
        title: "Jaki kolor ma moc?",
        note: "To kolor paska z opisem na karcie. Przypomnę, kiedy moc działa.",
        alert: pinkAlert(c),
        pad: 3,
        options: POWERS.map((x, i) => ({ label: x.label, icon: `p_${x.id}`, go: x.id === "white" ? "white" : "next", set: { [cell(c.player, home, count(c, home))]: encode(c.v("piora"), i) } })),
      };
    },
    white: (c) => birdsIn(c,c.player,IDS[c.v("home")]).at(-1)?.name===sample[1].name ? ({
      stage:"act", icon:"p_white", title:"Strzyżyk śpiewny",
      lines:["Możesz zagrać drugiego ptaka w tym samym siedlisku. Zapłać jego zwykły koszt."],
      alert:pinkAlert(c),
      options:[...(count(c,IDS[c.v("home")])<5?[{label:"Drugi ptak · "+HOMES[IDS[c.v("home")]].name,go:"place"}]:[]),
        {label:"Koniec tury",go:"next"}]
    }) : ({
      stage: "act",
      scene: `birds_${IDS[c.v("home")]}`,
      icon: "p_white",
      title: "Biała moc działa teraz",
      lines: ["Zrób to, co jest na karcie. Tylko ten jeden raz."],
      alert: pinkAlert(c),
      options: [{ label: "Koniec tury", go: "next" }, ...(IDS.some((x) => count(c, x) < EGGS.length) ? [{ label: "Moc daje kolejnego ptaka", go: "bird", icon: "h_wing" }] : [])],
    }),
    // ---------- poprawianie planszy ----------
    fix: (c) => {
      const p = c.v("fix_p");
      const home = IDS[c.v("fix_h")];
      const i = c.v("fix_i");
      const bird = birdsIn(c, p, home)[i];
      const back = c.v("fix_from") ? IDS[c.v("fix_from") - 1] : "turn";
      if (!bird) return back;
      const list = codes(c, p, home);
      const rest = store(p, home, list.filter((_, k) => k !== i));
      for(let j=i;j<list.length;j++){
        Object.assign(rest,copyMarkers(c,p,home,j+1,home,j));
      }
      return {
        stage: "act",
        icon: "bird",
        title: `${c.names[p]}: ${bird.name??"ptak"} ${HOMES[home].at}`,
        lines: [`Pole ${i + 1}, pióra: ${bird.points}, moc: ${POWERS.find((x) => x.id === bird.power)!.label.toLowerCase()}.`],
        options: [
          { label: "Zostaw", go: back, icon: "bird" },
          ...IDS.filter((x) => x !== home && count(c, x, p) < EGGS.length).map((x) => ({ label: `Przenieś ${x === "las" ? "do Lasu" : x === "laka" ? "na Łąkę" : "na Mokradła"}`, go: back, icon: HOMES[x].icon, set: { ...rest, ...copyMarkers(c,p,home,i,x,count(c,x,p)), [cell(p, x, count(c, x, p))]: list[i] } })),
          { label: "Zdejmij z planszy", go: back, icon: "cards", set: rest },
        ],
      };
    },
    // ---------- koniec rundy ----------
    round_end: (c) => {
      if (c.turn === 0) return "turn";
      if(c.v("basic")) return {stage:"round",everyone:true,icon:"flag",title:"Koniec rundy "+c.round,
        lines:["Sprawdźcie turkusowe moce. Zdejmijcie kostki i rozliczcie cel rundy na planszy.",...(c.round===4?["Sprawdźcie żółte moce końca gry."]:[])],
        options:[{label:"Gotowe",go:"fresh"}]};
      const teal = owners(c, "teal", c.names.map((_, p) => p));
      return {
        stage: "round",
        icon: "flag",
        title: `Koniec rundy ${c.round}`,
        lines: [...(teal.length ? [`Turkusowe moce działają teraz. ${teal.join(". ")}.`] : []), "Zdejmijcie kostki z plansz.", "Porównajcie cel tej rundy i połóżcie na nim po 1 kostce."],
        options: [{ label: "Wpisz punkty za cel", go: "goal", set: { kto: 0 } }],
      };
    },
    goal: (c) => {
      const p = c.v("kto");
      return {
        stage: "round",
        everyone: true,
        icon: "flag",
        title: `${c.names[p]}: punkty za cel`,
        note: "Przepisz je z planszy celów. Brak punktów to 0.",
        pad: 4,
        options: Array.from({ length: 8 }, (_, i) => ({ label: String(i), go: p + 1 < c.n ? "goal" : "fresh", set: { [`cel_${p}_${c.round - 1}`]: i, kto: p + 1 } })),
      };
    },
    fresh: (c) => {
      const discard=Object.fromEntries(c.names.map((_,p)=>["food_"+p+"_nectar",0]));
      const nectar = oceania(c) ? ["Niewydany nektar odrzućcie. Ten przy siedliskach zostaje."] : [];
      if (c.round === ROUNDS.length) {
        const yellow = owners(c, "yellow", c.names.map((_, p) => p));
        return { stage: "round", everyone: true, icon: "star", title: "To była ostatnia runda!", lines: [...(yellow.length ? [`Żółte moce działają teraz. ${yellow.join(". ")}.`] : []), ...nectar], options: [{ label: "Liczymy punkty", go: "end",set:discard }] };
      }
      const cubes = ROUNDS[c.round];
      return {
        stage: "round",
        everyone: true,
        icon: "cards",
        title: `Runda ${c.round + 1}`,
        lines: ["Odrzućcie karty z tacki i wyłóżcie 3 nowe.", ...nectar, `Każdy ma teraz ${cubes} ${plural(cubes, ["kostkę", "kostki", "kostek"])}. Zaczyna ${c.names[c.player]}.`],
        options: [{ label: "Gramy!", go: "turn",set:discard }],
      };
    },
  },
  team: {
    points: (c, p) => sum(birdsOf(c, p).map((b) => b.points+b.eggs+b.cached_food+b.tucked_cards)) + sum(goals(c, p)),
    board: (c, p) => IDS.map((x) => ({ label: HOMES[x].name, sub: gainShort(c, x, p), icon: HOMES[x].icon, tone: x, slots: c.v("activation")||c.v("reaction")?rowOf(c,x,p).map(slot=>({...slot,tap:undefined})):rowOf(c,x,p) })),
    note: "Punkty za ptaki, cele, jaja, zapasy i wsunięte karty. Bonusy rozliczymy na końcu.",
  },
  rules: [
    { title: "Kolory mocy", icon: "bolt", lines: ["Biała: raz, gdy zagrywasz ptaka.", "Brązowa: za każdym razem, gdy wybierasz to siedlisko. Od prawej do lewej.", "Różowa: raz między Twoimi turami, gdy ktoś inny zrobi to, co na karcie.", "Turkusowa: na koniec każdej rundy.", "Żółta: na koniec gry."] },
    { title: "Karmnik", icon: "dice", lines: ["Bierzesz kość i dostajesz 1 jedzenie z jej ścianki. Dwa symbole: wybierz jeden.", "Karmnik pusty? Wrzuć wszystkie kości od nowa.", "Na wszystkich kościach jest to samo? Zanim weźmiesz, możesz rzucić nimi od nowa."] },
    { title: "Jaja", icon: "egg", lines: ["Każdy ptak mieści tyle jaj, ile pokazuje jego karta.", "Płacisz jajami z dowolnych swoich ptaków.", "Nie ma miejsca na jajo? Przepada."] },
    { title: "Jedzenie", icon: "drop", lines: ["Kolorowe koło na karcie to dowolne jedzenie.", "Brakuje Ci jedzenia? Oddaj 2 dowolne żetony zamiast 1 potrzebnego."] },
    { title: "Nektar", icon: "flower", when: oceania, lines: ["Zastępuje dowolne jedzenie.", "Wydany kładziesz przy siedlisku, w którym płacisz.", "Na koniec gry w każdym siedlisku: najwięcej nektaru to 5 punktów, drugie miejsce 2.", "Niewydany przepada na koniec rundy."] },
    { title: "Popraw planszę", icon: "swap", lines: ["Ptak zmienił siedlisko albo coś się nie zgadza? Dotknij go na planszy: możesz go przenieść albo zdjąć.", "Plansza innej osoby otwiera się po dotknięciu jej litery u góry.", "Moc dała ptaka w trakcie akcji? Dotknij podpowiedzianego wolnego pola obok ptaków."] },
  ],
  end: {
    kind: "score",
    game: () => "wingspan-base",
    fill: (c) => ({
      patches: oceania(c) ? ["wingspan-exp-oceania"] : [],
      inputs: c.names.map((_, p) => ({ birds: birdsOf(c, p).map((b) => b.points), round_goals: goals(c, p), ...markerTotals(c,p) })),
    }),
    title: "Policzcie resztę punktów",
    score: (c) => ["Karty bonusowe.", "Jaja, jedzenie na kartach i karty wsunięte pod ptaki.", ...(oceania(c) ? ["Nektar przy każdym siedlisku."] : [])],
    note: () => "Punkty za ptaki, cele i zapisane znaczniki są już wpisane. Sprawdź je z planszą.",
  },
};

// Wspólne dane planszy dla przewodnika i dziennika gracza.
export const companionBoard = { HOMES, IDS, POWERS, EGGS, ROUNDS, BASE, OCEANIA };
