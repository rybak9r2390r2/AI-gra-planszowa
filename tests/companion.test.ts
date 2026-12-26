import { payments, activationOrder } from "../src/games/companion.ts";
import { it } from "node:test";
import assert from "node:assert/strict";
import { start, takeSapsuckerFood, advance, smallBirds, placeBird, lay, indigoFood, amount, collect, play, playFromHand, powerHint, resolve, total } from "../src/games/companion.ts";
import type { Bird, State } from "../src/games/companion.ts";
const bird: Bird = { name:"A", power:"brown", home:"las", points:2, eggs:1, tucked:2, food:1 };
it("26 własnych ruchów bez wpisywania akcji botów",()=>{
  let s=start();
  for(let n=0;n<26;n++){
    s=advance(advance(play(s,"las")));
    if(s.phase==="round") s=advance(s);
  }
  assert.equal(s.phase,"final");
  assert.equal(advance(s).phase,"end");
  assert.throws(()=>play(s,"las"));
});
it("Start w trakcie gry i wznowienie między mocami",()=>{
  const s={...start(true,3,2),birds:[bird,{...bird,power:"pink" as const},bird]};
  const a=play(s,"las");
  assert.deepEqual(a.queue.map(q=>q.target),[2,0]);
  assert.throws(()=>advance(a));
  const resumed:State=JSON.parse(JSON.stringify(resolve(a,true)));
  const between=advance(resolve(resumed,false));
  assert.equal(between.queue[0].target,1);
  assert.equal(advance(between).left,1);
  assert.equal(s.left,2);
  assert.equal(total({...s,bonus:3,extra:1,goals:[1,2,0,0]}),25);
});
it("Moce po zagraniu, końcu rundy i gry nie mieszają się",()=>{
  const s:State={...start(false,4,1),birds:[{...bird,power:"yellow"},{...bird,power:"teal"}]};
  const a=play(s,{...bird,power:"white"});
  assert.equal(a.queue[0].target,2);
  const r=advance(advance(resolve(a,true)));
  assert.equal(r.queue[0].target,1);
  assert.equal(advance(resolve(r,false)).queue[0].target,0);
});
it("Nieprawidłowy start i pełny rząd",()=>{
  assert.throws(()=>start(true,4,8));
  assert.throws(()=>play({...start(),birds:Array(5).fill(bird)},bird));
});

import { pcDeck, size } from "../src/games/companionDeck.ts";
it("Zestawy PC z wyłączonymi krukami oraz paczki",()=>{
  const deck=pcDeck();
  assert.deepEqual(size(deck),{birds:444,bonuses:47,goals:34});
  assert.equal(size({...deck,ravens:true}).birds,446);
  assert.equal(size({...deck,selected:[...deck.selected,"uk","usa","east","continent"]}).birds,544);
  assert.equal(size({selected:["asia"],ravens:false}).birds,90);
});

it("Dwa dobrania i Dziwogon w lesie",()=>{
  const card:Bird={name:"Dziwogon Włochaty",home:"las",power:"pink",points:1,eggs:0,food:0,tucked:0};
  let s=start();
  for(let i=0;i<2;i++) s=advance(advance(play(s,"woda")));
  s.hand=[bird,card];
  assert.equal(total(s),0);
  assert.throws(()=>playFromHand(s,2));
  const played=playFromHand(s,1);
  assert.equal(s.hand.length,2);
  assert.deepEqual(played.hand,[bird]);
  assert.equal(played.left,5);
  assert.equal(total(played),1);
  assert.deepEqual(played.queue,[]);
  const reaction=advance(played);
  assert.match(powerHint(reaction.birds[0]),/nektar/);
  const used=resolve(reaction,true);
  assert.equal(used.nectar,1);
  assert.equal(total(used),1);
  assert.equal(resolve(reaction,false).nectar??0,0);
  assert.equal(advance(advance({...used,left:0})).nectar,0);
  assert.throws(()=>resolve(used,true));
  assert.equal(advance(used).left,5);
});

it("Karmnik i łąka w tej samej rundzie",()=>{
  const forest=collect(collect(play(start(true,1,5),"las"),"fruit"),"worm");
  assert.equal(forest.left,4);
  assert.equal(amount(forest,"worm"),1);
  assert.equal(total(forest),0);
  const meadow=play(advance(advance(forest)),{...bird,name:"Łuszczyk indygowy",home:"laka"});
  assert.equal(meadow.left,3);
  assert.equal(meadow.queue.length,0);
  assert.match(powerHint(meadow.birds[0]),/karmniku/);
  assert.throws(()=>collect(meadow,"grain"));
});

it("Dwa jaja i jeden pokarm z mocy Łuszczyka kosztują jeden ruch",()=>{
  const b:Bird={...bird,name:"Łuszczyk Indygowy",points:5,home:"laka",eggs:0,food:0,tucked:0};
  const action=play({...start(true,1,3),birds:[{...b,name:"Dziwogon włochaty",home:"las",power:"pink",points:1},b]},"laka");
  const eggs=lay(action,1,2);
  assert.throws(()=>lay(eggs,0));
  assert.equal(action.birds[1].eggs,0);
  for(const k of ["worm","fruit"] as const){
    const done=indigoFood(eggs,k);
    assert.equal(amount(done,k),1);
    assert.equal(done.left,2);
    assert.equal(total(done),8);
    assert.throws(()=>indigoFood(done,k));
    assert.equal(advance(done).queue.length,1);
  }
  assert.equal(amount(resolve(eggs,false),"fruit"),0);
});

it("Ostatni ruch: reakcja, Strzyżyk i Oskomik z dwoma opłatami",()=>{
  const base:Bird={...bird,eggs:0,tucked:0,food:0,points:1};
  const w:Bird={...base,name:"Strzyżyk śpiewny",power:"white"};
  const o:Bird={...base,name:"Oskomik czerwonogardły",points:3};
  const s:State={...start(true,1,2),supplies:{worm:3,fruit:1},hand:[w,o],birds:[
    {...base,name:"Dziwogon włochaty",power:"pink"},{...base,home:"laka",points:5,eggs:2}]};
  const ready=advance(resolve(advance(play(s,"las")),true));
  const first=placeBird(ready,w,0,{food:["nectar"],eggs:[1]});
  assert.equal(first.left,0);
  assert.equal(first.spent?.las,1);
  assert.equal(first.birds[1].eggs,1);
  assert.throws(()=>placeBird(first,{...o,home:"woda"},0));
  assert.throws(()=>placeBird(first,o,0,{food:["fruit","worm"],eggs:[]}));
  const second=placeBird(first,o,0,{food:["fruit","worm"],eggs:[1]});
  assert.equal(second.left,0);
  assert.equal(total(second),10);
  assert.equal(second.hand?.length,0);
  assert.equal(amount(second,"worm"),2);
  assert.equal(amount(second,"fruit"),0);
  assert.throws(()=>placeBird(second,o));
  assert.equal(advance(advance(advance(second))).left,7);
});

it("Miłośnik ptaszków liczy tylko zagrane ptaki poniżej 4 pkt",()=>{
  for(const n of [3,4,5,6,7,8]){
    const s={...start(),birds:[{...bird,points:4},...Array(n).fill({...bird,points:3})],hand:[bird],bonus:2};
    const tracked={...s,smallBirdBonus:true};
    assert.equal(smallBirds(s).count,n);
    assert.equal(total(tracked)-total(s),n>=7?6:n>=5?3:0);
  }
});

it("Oskomik daje pokarm poza karmnikiem dokładnie raz w trakcie akcji",()=>{
  const initial={...start(true,2),birds:[{...bird,name:"Oskomik czerwonogardły"}]};
  const s=collect(collect(play(initial,"las"),"grain"),"fruit");
  const done=takeSapsuckerFood(s);
  assert.equal(amount(done,"worm"),1);
  assert.equal(amount(s,"worm"),0);
  assert.equal(done.left,6);
  assert.equal(done.picked?.length,2);
  assert.equal(total(done),total(initial));
  assert.throws(()=>takeSapsuckerFood(done));
  assert.throws(()=>takeSapsuckerFood(resolve(s,false)));
});

it("Podgląd mocy pomija inne siedliska i odpowiada kolejce po wybraniu akcji",()=>{
  const s:State={...start(),birds:[bird,{...bird,power:"pink"},{...bird,home:"woda"},{...bird,power:"white"},{...bird}]};
  const order=activationOrder(s,"las");
  assert.deepEqual(order,[4,0]);
  assert.deepEqual(activationOrder(s,"laka"),[]);
  assert.deepEqual(play(s,"las").queue.map(q=>q.target),order);
  assert.equal(s.left,8);
  assert.deepEqual(s.queue,[]);
});

it("Łuszczyk może zapłacić nektarem zamiast bezkręgowca na łące",()=>{
  const card:Bird={...bird,name:"Łuszczyk indygowy",home:"laka",power:"brown",eggs:0,food:0,tucked:0};
  const s:State={...start(),hand:[card],nectar:1,supplies:{worm:1,grain:1,fruit:1}};
  assert.equal(payments(s,card).length,4);
  const next=placeBird(s,card,0,{food:["nectar","fruit","grain"],eggs:[]});
  assert.equal(next.spent?.laka,1);
  assert.equal(next.supplies?.worm,1);
  assert.equal(next.hand?.length,0);
  assert.equal(s.hand?.length,1);
  assert.throws(()=>placeBird(s,card,0,{food:["fruit"],eggs:[]}));
  assert.throws(()=>placeBird(s,{...card,home:"woda"},0));
  assert.equal(payments({...s,ocean:false},card).length,1);
});

it("Dziwogon wymaga nektaru i lasu, a równoważne opłaty nie powtarzają się",()=>{
  const card:Bird={...bird,name:"Dziwogon włochaty",power:"pink"};
  const s:State={...start(),nectar:2,supplies:{worm:1,fruit:1}};
  assert.deepEqual(payments({...s,nectar:0},card),[]);
  assert.equal(payments(s,card).length,3);
  assert.throws(()=>placeBird(s,{...card,home:"laka"}));
  assert.equal(placeBird(s,card,undefined,{food:["nectar","worm","nectar"],eggs:[]}).spent?.las,2);
});
