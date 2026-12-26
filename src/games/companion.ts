import type { Deck } from "./companionDeck.ts";
import { companionBoard as B } from "./guideWingspan.ts";
import { reminders, resolveNext } from "../engine/reminders.ts";
import type { Reminder } from "../engine/reminders.ts";

export type Home = typeof B.IDS[number];
export type Power = typeof B.POWERS[number]["id"];
export type Bird = { home: Home; name: string; power: Power; points: number; eggs: number; food: number; tucked: number };
export type Phase = "turn" | "action" | "between" | "round" | "final" | "end";
export interface State {
  deck?: Deck;
  hand?: Bird[];
  smallBirdBonus?: boolean;
  nectar?: number;
  spent?: Partial<Record<Home,number>>;
  supplies?: Partial<Record<Food,number>>;
  picked?: Food[];
  laid?: number;
  ocean: boolean; round: number; left: number; birds: Bird[]; phase: Phase;
  queue: Reminder[]; goals: number[]; bonus: number; extra: number; log: string[];
}
export function start(ocean = true, round = 1, left = B.ROUNDS[round-1]): State {
  if (!Number.isInteger(round) || round < 1 || round > 4 || !Number.isInteger(left) || left < 1 || left > B.ROUNDS[round-1]) throw Error("Sprawdź numer rundy i liczbę ruchów");
  return { ocean, round, left, birds: [], phase: "turn", queue: [], goals: [0,0,0,0], bonus: 0, extra: 0, log: [] };
}
export const row = (s: State, home: Home) => s.birds.filter(b => b.home === home);
export function scores(s: State) {
  const sum = (key: "points" | "eggs" | "food" | "tucked") => s.birds.reduce((a,b) => a+b[key],0);
  return { Ptaki: sum("points"), Jaja: sum("eggs"), Zapasy: sum("food"), Wsunięte: sum("tucked"),
    Cele: s.goals.reduce((a,b) => a+b,0), Bonusy: s.bonus + (s.smallBirdBonus ? smallBirds(s).points : 0), Inne: s.extra };
}
export const total = (s: State) => Object.values(scores(s)).reduce((a,b) => a+b,0);
function targets(s: State, power: Power, home?: Home) {
  const ids = s.birds.flatMap((b,i) => b.power === power && (!home || b.home === home) ? [i] : []);
  return home ? ids.reverse() : ids;
}
export const activationOrder=(s:State,home:Home)=>targets(s,"brown",home);
function enter(s:State,phase:Phase,power:Power):State {
  return {...s,phase,queue:reminders(targets(s,power))};
}
export function play(s: State, action: Home | Bird): State {
  if (s.phase !== "turn") throw Error("Dokończ ruch");
  const next = { ...s, laid:action==="laka"?0:undefined, picked:action==="las"?[]:undefined, left: s.left-1, log: [...s.log, "R"+s.round+" · "+(typeof action === "string" ? B.HOMES[action].name : action.name)] };
  if (typeof action === "string") return {...next,phase:"action",queue:reminders(activationOrder(s,action))};
  if (row(s,action.home).length >= 5) throw Error("Brak miejsca");
  return { ...next, phase: "action", birds: [...s.birds, action], queue: reminders(action.power === "white" ? [s.birds.length] : []) };
}
export function advance(s: State): State {
  if (s.queue.some(x => x.status === "pending") && s.phase !== "between") throw Error("Pozostały moce");
  switch(s.phase) {
    case "action": return enter(s,"between","pink");
    case "between": return s.left ? { ...s, phase:"turn", queue:[] } : enter(s,"round","teal");
    case "round": return s.round === 4 ? enter({...s,nectar:0},"final","yellow") :
      { ...s, phase:"turn", nectar:0, round:s.round+1, left:B.ROUNDS[s.round], queue:[] };
    case "final": return { ...s, phase:"end", queue:[] };
    default: throw Error("Wybierz akcję");
  }
}
export function resolve(s: State, used: boolean): State {
  const pending=s.queue.find(x=>x.status==="pending");
  const gain=used && s.phase==="between" && pending && givesNectar(s.birds[pending.target]);
  return { ...s, ...(gain?{nectar:(s.nectar??0)+1}:{}), queue: resolveNext(s.queue, used ? "done" : "skip") };
}

export function playFromHand(s:State,index:number,card=s.hand?.[index]):State {
  if(!s.hand?.[index] || !card) throw Error("Brak karty w ręce");
  return play({...s,hand:s.hand.filter((_,i)=>i!==index)},card);
}
export const cardKey=(name:string)=>name.trim().toLowerCase().replace(/\s+/g," ");
export const givesNectar=(b:Bird)=>b.power==="pink" && cardKey(b.name)==="dziwogon włochaty";
export function powerHint(b:Bird) {
  const name=cardKey(b.name);
  if(isWren(b)) return "Możesz zagrać drugiego ptaka w tym samym siedlisku. Płacisz jedzenie i jaja, bez kolejnego ruchu.";
  if(givesNectar(b))
    return "Gdy inny gracz otrzyma nektar, możesz wziąć 1 nektar z zasobów. Tylko raz między swoimi turami.";
  if(isIndigo(b) && b.power==="brown")
    return "Jeśli w karmniku jest bezkręgowiec lub owoc, weź jeden z tych pokarmów.";
  if(name==="oskomik czerwonogardły" && b.power==="brown")
    return "Weź 1 bezkręgowca z zasobów.";
  return "Sprawdź warunek na PC. Zmiany liczników wpisz na kartach poniżej.";
}

export const foods={nectar:"🌸 Nektar",fruit:"🍒 Owoc",fish:"🐟 Ryba",worm:"🐛 Bezkręgowiec",mouse:"🐁 Gryzoń",grain:"🌾 Ziarno"};
export type Food=keyof typeof foods;
export const isIndigo=(b:Bird)=>["łuszczyk indygo","łuszczyk indygowy"].includes(cardKey(b.name));
export const amount=(s:State,k:Food)=>k==="nectar"?s.nectar??0:s.supplies?.[k]??0;
export function setFood(s:State,k:Food,n:number):State {
  if(!Number.isInteger(n)||n<0) throw Error("Sprawdź ilość jedzenia");
  return k==="nectar"?{...s,nectar:n}:{...s,supplies:{...s.supplies,[k]:n}};
}
export function collect(s:State,k:Food):State {
  if(s.phase!=="action" || !s.log.at(-1)?.endsWith("· Las")) throw Error("Wybierz las");
  return {...setFood(s,k,amount(s,k)+1),picked:[...s.picked??[],k]};
}

export function meadowLeft(s:State) {
  if(s.phase!=="action" || !s.log.at(-1)?.endsWith("· Łąka")) return 0;
  return (s.ocean?B.OCEANIA:B.BASE).laka[row(s,"laka").length].gain-(s.laid??0);
}
export function eggSpace(b:Bird) {
  const capacity=isIndigo(b)?3:givesNectar(b)?2:Infinity;
  return Math.max(0,capacity-b.eggs);
}
export function lay(s:State,index:number,n=1):State {
  const b=s.birds[index];
  if(!b || !Number.isInteger(n) || n<1 || n>eggSpace(b) || n>meadowLeft(s)) throw Error("Sprawdź liczbę jaj");
  return {...s,laid:(s.laid??0)+n,birds:s.birds.map((x,i)=>i===index?{...x,eggs:x.eggs+n}:x)};
}
export function indigoFood(s:State,k:"worm"|"fruit"):State {
  const q=s.queue.find(x=>x.status==="pending");
  if(s.phase!=="action" || !q || !isIndigo(s.birds[q.target]) || s.birds[q.target].power!=="brown")
    throw Error("Brak aktywnej mocy Łuszczyka");
  return resolve(setFood(s,k,amount(s,k)+1),true);
}

export const isWren=(b:Bird)=>b.power==="white" && cardKey(b.name)==="strzyżyk śpiewny";
export const isSapsucker=(b:Bird)=>cardKey(b.name)==="oskomik czerwonogardły";
export function knownHomes(b:Bird):Home[]|undefined {
  if(isSapsucker(b)||givesNectar(b)) return ["las"];
  if(isWren(b)||isIndigo(b)) return ["las","laka"];
}
function foodKey(food:Food[]) { return [...food].sort().join(","); }
// Direct payment and nectar substitutions. Other exchanges stay manual.
export function payments(s:State,b:Bird):Food[][] {
  const cost:(Food|"any")[]=isWren(b)?["worm"]:isSapsucker(b)?["fruit","worm"]:
    isIndigo(b)?["fruit","worm","grain"]:givesNectar(b)?["nectar","worm","any"]:[];
  if(!cost.length) return [];
  let plans:Food[][]=[[]];
  for(const item of cost){
    const choices:Food[]=item==="any"?Object.keys(foods) as Food[]:item==="nectar"?[item]:[item,"nectar"];
    plans=plans.flatMap(plan=>choices.filter(k=>(s.ocean||k!=="nectar") &&
      amount(s,k)>plan.filter(x=>x===k).length).map(k=>[...plan,k]));
  }
  return [...new Map(plans.map(plan=>[foodKey(plan),plan])).values()];
}
export function extraHome(s:State) {
  const q=s.queue.find(x=>x.status==="pending");
  if(s.phase==="action" && q && isWren(s.birds[q.target])) return s.birds[q.target].home;
}
export function placeBird(s:State,b:Bird,index?:number,payment?:{food:Food[],eggs:number[]}):State {
  const extra=extraHome(s);
  if(extra!==undefined && extra!==b.home) throw Error("Wybierz to samo siedlisko");
  const homes=knownHomes(b);
  if(homes && !homes.includes(b.home)) throw Error("Sprawdź siedlisko");
  if(index!==undefined && !s.hand?.[index]) throw Error("Brak karty");
  let next=index===undefined?s:{...s,hand:s.hand!.filter((_,i)=>i!==index)};
  if(payment) {
    if(homes && !payments(s,b).some(plan=>foodKey(plan)===foodKey(payment.food))) throw Error("Sprawdź koszt jedzenia");
    if(payment.eggs.length!==B.EGGS[row(s,b.home).length]) throw Error("Sprawdź koszt w jajach");
    for(const i of payment.eggs){
      if(!next.birds[i]?.eggs) throw Error("Brak jaja");
      next={...next,birds:next.birds.map((x,j)=>i===j?{...x,eggs:x.eggs-1}:x)};
    }
    for(const k of payment.food){
      next=setFood(next,k,amount(next,k)-1);
      if(k==="nectar") next={...next,spent:{...next.spent,[b.home]:(next.spent?.[b.home]??0)+1}};
    }
  }
  if(extra===undefined) return play(next,b);
  if(row(next,extra).length>=5) throw Error("Brak miejsca");
  return {...next,birds:[...next.birds,b],queue:reminders(b.power==="white"?[next.birds.length]:[]),
    log:[...next.log,"R"+s.round+" · "+b.name+" (moc Strzyżyka)"]};
}

import { progress } from "../engine/progress.ts";
const birdTiers=[{min:5,points:3},{min:7,points:6}];
export function smallBirds(s:State) {
  const count=s.birds.filter(b=>b.points<4).length;
  return progress(count,birdTiers);
}

export function takeSapsuckerFood(s:State):State {
  const q=s.queue.find(x=>x.status==="pending");
  if(s.phase!=="action" || !q || !isSapsucker(s.birds[q.target]) || s.birds[q.target].power!=="brown")
    throw Error("Brak aktywnej mocy Oskomika");
  return resolve(setFood(s,"worm",amount(s,"worm")+1),true);
}
