import { pcDeck, sets, size, type Deck, type SetId } from "../games/companionDeck.ts";
import { h } from "./dom.ts";
import { companionBoard as B } from "../games/guideWingspan.ts";
import { knownHomes, payments, activationOrder, advance, takeSapsuckerFood, smallBirds, eggSpace, meadowLeft, lay, indigoFood, amount, collect, foods, type Food, isIndigo, setFood, cardKey, givesNectar, play, extraHome, isWren, isSapsucker, placeBird, powerHint, resolve, row, scores, start, total } from "../games/companion.ts";
import type { State, Bird, Home } from "../games/companion.ts";

const key = "table-companion-v1";
const names = { turn:"Twój ruch", action:"Rozpatrz ruch", between:"Ruchy rywali", round:"Koniec rundy", final:"Koniec gry", end:"Twój wynik" };
const button = (label:string, onclick:()=>void, cls="") => h("button",{type:"button",class:cls,onclick},label);
const line = (...items:HTMLElement[]) => h("div",{class:"cp-line"},items);
const note = (text:string) => h("p",null,text);
const title = (text:string) => h("h2",null,text);
const powerName = (b:Bird) => B.POWERS.find(p=>p.id===b.power)!.label;
const blank = ():Bird => ({home:"las",name:"",points:0,power:"brown",eggs:0,food:0,tucked:0});
const sample:Bird[]=[
  {...blank(),home:"laka",name:"Łuszczyk indygowy",points:5},
  {...blank(),name:"Strzyżyk śpiewny",points:1,power:"white"},
  {...blank(),name:"Oskomik czerwonogardły",points:3},
  {...blank(),name:"Dziwogon włochaty",points:1,power:"pink"}
];
function portrait(b:Bird) {
  const art=h("div",{class:"cp-portrait","aria-hidden":"true"});
  const [base,wing,light]=isIndigo(b)?["#2189c8","#124b85","#6edafa"]:
    isWren(b)?["#ac6b40","#6f402a","#f6d2a3"]:isSapsucker(b)?["#273e42","#122e33","#fff4d5"]:
    givesNectar(b)?["#22344d","#111f36","#547991"]:["#41796b","#204945","#a0c9a7"];
  art.innerHTML=`<svg viewBox="0 0 64 58">
    <circle cx="32" cy="29" r="27" fill="${light}" opacity=".28"/>
    <path d="M5 51 59 43M28 48l-4-10m12 9-4-9" stroke="#735032" stroke-width="2"/>
    <path fill="${wing}" d="${isWren(b)?"M27 29 1 11l9 23 14 6":"M30 28 1 47l17-4-8 7 24-12"}"/>
    <path fill="${base}" d="M12 36Q21 23 32 17Q35 4 46 7Q56 9 54 21Q55 33 43 40Q28 48 12 36"/>
    <path fill="${light}" d="M53 20Q49 22 43 21Q43 38 25 42Q52 45 53 20"/>
    <path fill="${wing}" d="M40 23Q28 12 9 40Q39 39 40 23"/>
    <path d="M19 36 32 26M26 35l8-6" stroke="${light}" opacity=".65" stroke-width="2"/>
    ${isSapsucker(b)?'<path fill="#c93a33" d="M32 17Q35 3 48 7L37 13ZM42 22l10-2-5 9Z"/>':""}
    <path d="M52 14l12 5-11 2" fill="#795332"/>
    <circle cx="46" cy="15" r="3" fill="white"/><circle cx="47" cy="15" r="2" fill="#132529"/>
  </svg>`;
  return art;
}

function counter(label:string, n:number, change:(n:number)=>void, max=999, min=0) {
  const less=button("−",()=>change(n-1)), more=button("+",()=>change(n+1));
  less.disabled=n<=min; more.disabled=n>=max;
  less.setAttribute("aria-label","Mniej · "+label); more.setAttribute("aria-label","Więcej · "+label);
  return line(h("strong",null,label),less,h("b",null,n),more);
}

export function companionView(standalone=false) {
  const root=h("div",{class:"cp"});
  let history:State[]=[], warning="";
  try {
    const saved=JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) throw Error();
    for(const s of saved) {
      if (!B.ROUNDS[s.round-1] || !Object.hasOwn(names,s.phase) || !Array.isArray(s.queue) ||
          !s.queue.every((q:{target:number})=>s.birds[q.target]) || !Array.isArray(s.log) ||
          !s.birds.every((b:Bird)=>B.IDS.includes(b.home) && powerName(b)) || !Number.isFinite(total(s))) throw Error();
    }
    history=saved;
  } catch { warning="Nie udało się odczytać zapisu. Sprawdź pamięć przeglądarki."; }
  const current=()=>history[history.length-1];
  function save() {
    try { localStorage.setItem(key,JSON.stringify(history)); warning=""; }
    catch { warning="Zapis niedostępny. Nie zamykaj tej karty."; }
    draw();
  }
  function commit(s:State) { history.push(s); history=history.slice(-150); save(); }
  function page(...parts:HTMLElement[]) {
    root.classList.toggle("dashboard",parts[0]?.classList.contains("round-strip"));
    root.replaceChildren(line(standalone ? h("b",null,"NA SKRZYDŁACH") : h("a",{href:"#/"},"← Gry"),h("small",null,"PARTIA NA PC")),
      ...(warning?[note(warning)]:[]),...parts);
  }
  function setup(ocean=true, round=1, left=B.ROUNDS[round-1], correction=false,
    initial:Deck=correction ? current().deck ?? {selected:ocean?["base","ocean"]:["base"],ravens:true} : pcDeck()) {
    const s=current();
    let deck=initial;
    const counts=h("strong");
    const options=h("div",{class:"cp-sets"});
    const saveButton=button(correction?"Zapisz ustawienia":"Zaczynam",()=>{
      const next=correction?{...s,ocean,round,left}:start(ocean,round,left);
      commit({...next,deck});
    },"on");
    function refresh() {
      const n=size(deck);
      counts.textContent=n.birds+" kart ptaków · "+n.bonuses+" bonusów · "+n.goals+" celów";
      saveButton.disabled=!n.birds;
      const ids=Object.keys(sets) as SetId[];
      const toggle=(id:SetId)=>{
        const checked=deck.selected.includes(id);
        const el=button(sets[id][0]+" · "+sets[id][1],()=>{
          deck={...deck,selected:checked?deck.selected.filter(x=>x!==id):[...deck.selected,id]};
          refresh();
          options.querySelector<HTMLButtonElement>('[data-set="'+id+'"]')?.focus({preventScroll:true});
        });
        el.dataset.set=id;
        el.setAttribute("aria-pressed",String(checked));
        return el;
      };
      const packs=h("details",{open:options.querySelector("details")?.open??false},
        h("summary",null,"Ptasie paczki · "+ids.slice(5).filter(i=>deck.selected.includes(i)).length+" / 4"),
        note("Na zrzucie wszystkie cztery są zablokowane. Włącz tylko posiadane paczki."),ids.slice(5).map(toggle));
      const ravens=button("Kruk meksykański i kruk zwyczajny",()=>{deck={...deck,ravens:!deck.ravens};refresh();});
      ravens.setAttribute("aria-pressed",String(deck.ravens));
      options.replaceChildren(...ids.slice(0,5).map(toggle),packs,...(deck.selected.includes("base")?[ravens]:[]));
    }
    refresh();
    page(title(correction?"Dopasuj do gry":"Graj równolegle"),
      note("Zapisuj tylko własne ruchy. Ekran komputera nie jest odczytywany."),
      h("small",null,"Plansza gracza"),
      line(...[true,false].map(v=>button(v?"Oceania":"Podstawowa",()=>setup(v,round,left,correction,deck),v===ocean?"on":""))),
      h("section",null,h("small",null,"Zestawy kart"),counts,
        h("details",null,h("summary",null,"Wybierz dodatki i paczki"),options,
          button("Przywróć zestawy ze zrzutu",()=>{deck=pcDeck();refresh();}))),
      counter("Runda",round,n=>setup(ocean,n,B.ROUNDS[n-1],correction,deck),4,1),
      counter("Pozostałe ruchy",left,n=>setup(ocean,round,n,correction,deck),B.ROUNDS[round-1],1),
      note("Wpisz stan sprzed swojego ruchu. Karty już leżące na stole dodasz przez „Uzupełnij planszę”."),
      saveButton,...(s?[button("Wróć",draw)]:[]));
  }
  function chooseCard(s:State) {
    const hand=s.hand??[];
    const available=sample.filter(b=>![...s.birds,...hand].some(x=>cardKey(x.name)===cardKey(b.name)||isIndigo(x)&&isIndigo(b)));
    const input=h("input",{type:"search",placeholder:"Wpisz fragment nazwy","aria-label":"Szukaj ptaka",maxLength:48});
    const results=h("div",{class:"quick-birds"});
    const normalize=(text:string)=>cardKey(text).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replaceAll("ł","l");
    function refresh(){
      const matches=available.filter(b=>normalize(b.name).includes(normalize(input.value)));
      results.replaceChildren(...matches.map(b=>{
        const add=button("",()=>commit({...s,hand:[...hand,{...b}]}),"quick-card");
        add.append(portrait(b),h("b",null,b.name),h("span",null,b.points+" pkt · "+powerName(b)+" · "+knownHomes(b)!.map(x=>B.HOMES[x].name).join(" / ")),h("strong",null,"＋"));
        return add;
      }));
      if(!matches.length) results.append(note("Brak pasującej karty do dodania. Możesz wpisać własną."));
    }
    input.oninput=refresh;
    refresh();
    page(title("Dodaj do ręki"),note("Szybki wybór z Twojej partii · "+available.length+" z "+sample.length+" dostępnych"),input,results,
      button("Wpisz inną kartę",()=>edit({...blank(),name:input.value},"hand")),button("Wróć",draw));
  }
  function fromHand(s:State,b:Bird,index:number){
    const homes=knownHomes(b);
    if(!homes) return edit({...b},"play",index);
    const open=homes.filter(x=>row(s,x).length<5);
    if(open.length===1) return pay({...b,home:open[0]},index);
    page(line(title(b.name),portrait(b)),note(open.length?"Wybierz siedlisko":"Brak wolnych pól dla tego ptaka"),
      ...open.map(home=>button(B.HOMES[home].name+" · pole "+(row(s,home).length+1)+" · 🥚 "+B.EGGS[row(s,home).length],()=>pay({...b,home},index),home)),
      button("Wróć",draw));
  }
  function pay(b:Bird,index?:number,eggs:number[]=[]){
    const s=current(), cost=B.EGGS[row(s,b.home).length];
    const parts:HTMLElement[]=[line(title(b.name),portrait(b)),note(B.HOMES[b.home].name+" · pole "+(row(s,b.home).length+1)+" · "+(extraHome(s)?"Drugi ptak · bez dodatkowego ruchu":"Zagranie za jeden ruch"))];
    const available=s.birds.flatMap((x,i)=>x.eggs>eggs.filter(j=>i===j).length?[i]:[]);
    while(eggs.length<cost && available.length===1 && s.birds[available[0]].eggs>=cost) eggs.push(available[0]);
    if(eggs.length) parts.push(note("Oddajesz 🥚 "+eggs.map(i=>s.birds[i].name).join(", ")));
    if(eggs.length<cost){
      parts.push(note("Wybierz, skąd oddajesz jajo."),...available.map(i=>button(s.birds[i].name,()=>pay(b,index,[...eggs,i]))));
      if(!available.length) parts.push(note("Brak zapisanych jaj. Sprawdź planszę."));
    } else {
      const options=payments(s,b);
      const cost=isWren(b)?"🐛":isIndigo(b)?"🍒 + 🐛 + 🌾":givesNectar(b)?"🌸 + 🐛 + dowolny pokarm":"🍒 + 🐛";
      parts.push(h("section",null,h("strong",null,"Koszt · "+cost),note("Masz · "+((Object.keys(foods) as Food[]).filter(k=>amount(s,k)).map(k=>foods[k]+" "+amount(s,k)).join(" · ")||"brak zapisanego jedzenia"))));
      if(!options.length) parts.push(note("Brakuje zapisanego jedzenia. Jeśli płacisz inaczej, rozlicz koszt ręcznie."));
      for(const food of options){
        parts.push(button("Zapłać · "+food.map(k=>foods[k]).join(" + "),()=>commit(placeBird(s,b,index,{food,eggs})),"on"));
      }
    }
    parts.push(button("Rozliczę jedzenie i jaja ręcznie",()=>commit(placeBird(s,b,index))),button("Anuluj",draw));
    page(...parts);
  }
  function edit(b:Bird,mode:"play"|"add"|"hand"|number,index?:number) {
    const s=current(), count=row(s,b.home).length;
    const update=(patch:Partial<Bird>)=>edit({...b,...patch},mode,index);
    const input=h("input",{value:b.name,maxLength:48,placeholder:"Nazwa ptaka (opcjonalnie)","aria-label":"Nazwa ptaka",oninput:()=>{b.name=input.value;}});
    const inHand=mode==="hand";
    const full=!inHand && count>=5 && typeof mode!=="number";
    const ok=button(inHand?"Zapisz w ręce":mode==="play"?(extraHome(s)?"Zagraj bez dodatkowego ruchu":"Zagraj · zużyj ruch"):"Zapisz bez zużycia ruchu",()=>{
      const bird={...b,name:b.name.trim() || "Ptak "+(typeof mode==="number"?mode+1:s.birds.length+1)};
      const hand=s.hand??[];
      if(inHand) return commit({...s,hand:index===undefined?[...hand,bird]:hand.map((x,i)=>i===index?bird:x)});
      if(mode==="play"){
        const homes=knownHomes(bird);
        if(homes && !homes.includes(bird.home)) return edit({...bird,home:homes[0]},mode,index);
        if(knownHomes(bird)) return pay(bird,index);
        return commit(placeBird(s,bird,index));
      }
      commit({...s,birds:mode==="add"?[...s.birds,bird]:s.birds.map((x,i)=>i===mode?bird:x)});
    },"on");
    ok.disabled=full || (mode==="play" && !!extraHome(s) && b.home!==extraHome(s));
    page(title(inHand?"Karta w ręce":mode==="play"?"Zagraj ptaka":mode==="add"?"Uzupełnij planszę":"Popraw kartę"),input,
      ...(typeof mode==="number"?[note(B.HOMES[b.home].name)]:[line(...B.IDS.map(home=>button(B.HOMES[home].name,()=>update({home}),home===b.home?"on":""))),
      note(inHand?"Wybierz domyślne siedlisko. Możesz je zmienić przy zagraniu.":full?"Siedlisko pełne":mode==="play"?"Pole "+(count+1)+" · koszt w jajach "+B.EGGS[count]+(B.EGGS[count] && !knownHomes(b)?". Odejmij je na kartach po zagraniu.":""):"Dodajesz kartę na koniec rzędu.")]),
      counter("Pióra",b.points,points=>update({points}),99),
      line(...B.POWERS.map(p=>button(p.label,()=>update({power:p.id}),b.power===p.id?"on":""))),
      ...(mode==="play"||inHand?[]:[counter("Jaja",b.eggs,eggs=>update({eggs})),counter("Zapasy na karcie",b.food,food=>update({food})),counter("Wsunięte karty",b.tucked,tucked=>update({tucked}))]),
      ok,...(inHand && index!==undefined?[button("Odrzuć z ręki",()=>commit({...s,hand:s.hand!.filter((_,i)=>i!==index)}))]:[]),button("Anuluj",draw));

  }
  function pantry(s:State) {
    const keys=(Object.keys(foods) as Food[]).filter(k=>k!=="nectar"||s.ocean||s.nectar||s.birds.some(givesNectar));

    function adjust() {
      const state=current();
      page(title("Jedzenie do wydania"),...keys.map(k=>counter(foods[k],amount(state,k),n=>{
        commit(setFood(state,k,n));
        adjust();
      })),...(state.ocean||state.spent?[title("Wydany nektar"),...B.IDS.map(home=>
        counter(B.HOMES[home].name,state.spent?.[home]??0,n=>{
          commit({...state,spent:{...state.spent,[home]:n}});
          adjust();
        }))]:[]),button("Gotowe",draw,"on"));
    }
    const resources=button("",adjust,"food-bar");
    resources.setAttribute("aria-label","Popraw jedzenie · "+keys.map(k=>foods[k]+" "+amount(s,k)).join(", "));
    resources.append(...keys.map(k=>h("span",{title:foods[k],class:amount(s,k)?"owned":""},
      foods[k].split(" ")[0],h("span",{class:"food-name"},foods[k].slice(foods[k].indexOf(" ")))," "+amount(s,k))),
      h("span",{class:"edit-food"},"Popraw jedzenie"));
    const panel=h("section",{class:"pantry"},resources);
    if(s.phase==="action" && s.log.at(-1)?.endsWith("· Las")) {
      const field=(s.ocean?B.OCEANIA:B.BASE).las[row(s,"las").length];
      panel.prepend(title("Karmnik"),note("Zapisz każdy wybrany pokarm · "+(s.picked?.length??0)+" / "+field.gain+" z pola"),
        h("div",{class:"food-choice"},keys.map(k=>button("＋ "+foods[k],()=>commit(collect(s,k))))));
    }
    if(s.spent) panel.append(note("Wydany nektar · "+B.IDS.map(k=>B.HOMES[k].name+" "+(s.spent?.[k]??0)).join(" · ")));
    return panel;
  }
  function handPanel(s:State) {
    const hand=s.hand??[];
    const panel=h("section",null,line(h("strong",null,"Karty w ręce · "+hand.length),button("＋ Dodaj kartę",()=>chooseCard(s))));
    hand.forEach((b,i)=>{
      const change=()=>edit({...b},"hand",i);
      const label=b.name+" · "+b.points+" p. · "+powerName(b);
      panel.append(s.phase==="turn"?line(button("Zagraj · "+label,()=>fromHand(s,b,i)),button("Edytuj",change)):button(label,change));
    });
    const missing=sample.filter(b=>![...s.birds,...hand].some(x=>cardKey(x.name)===cardKey(b.name) || isIndigo(x)&&isIndigo(b)));
    if(missing.length && s.round===1) {
      panel.append(h("details",null,h("summary",null,"Karty ze zrzutów · do dodania "+missing.length),
        missing.map(b=>button("＋ "+b.name,()=>commit({...s,hand:[...hand,b]}))),
        button("Dodaj wszystkie widoczne ("+missing.length+")",()=>commit({...s,hand:[...hand,...missing]}))));
    }
    return panel;
  }
  function compare(pc?:number) {
    const s=current(), sum=total(s);
    const input=h("input",{type:"number",min:0,placeholder:"Wynik z PC","aria-label":"Wynik z PC"});
    const report=note("");
    input.oninput=()=>{
      const delta=sum-input.valueAsNumber;
      report.textContent=Number.isFinite(delta)?delta===0?"Wyniki zgodne":"Różnica (aplikacja − PC) "+(delta>0?"+":"")+delta:"";
    };
    if(pc!==undefined) {input.value=String(pc); input.dispatchEvent(new Event("input"));}
    const change=(patch:Partial<State>)=>{commit({...s,...patch});compare(Number.isFinite(input.valueAsNumber)?input.valueAsNumber:undefined);};
    page(title("Zapisane punkty · "+sum),note("Porównaj te same kategorie. Brakujące dane liczę jako zero."),
      input,report,
      ...(s.round===1?[h("details",null,h("summary",null,"Porównaj ze zrzutem · 12 pkt"),note("Na PC · ptaki 9, jaja 0, wsunięte 1, nektar 2. Sprawdź wybranego gracza przed zmianą punktów."),button("Sprawdź różnicę z 12 pkt",()=>compare(12)))]:[]), ...Object.entries(scores(s)).slice(0,4).map(([k,v])=>line(h("strong",null,k),h("b",null,v))),
      ...s.goals.map((v,i)=>counter("Cel rundy "+(i+1),v,n=>change({goals:s.goals.map((x,j)=>i===j?n:x)}))),
      ...(s.smallBirdBonus?[note("Miłośnik ptaszków · "+smallBirds(s).points+" pkt wliczone automatycznie.")]:[]),counter(s.smallBirdBonus?"Pozostałe bonusy":"Bonusy",s.bonus,n=>change({bonus:n})),counter("Inne, np. nektar",s.extra,n=>change({extra:n})),button("Wróć do planszy",draw,"on"));
  }
  function birdTile(s:State,b:Bird,order=0) {
    const tile=button("",()=>edit({...b},s.birds.indexOf(b)),"bird-tile "+b.power);
    if(s.queue.find(x=>x.status==="pending")?.target===s.birds.indexOf(b)) tile.classList.add("active-power");
    const stock=["🥚 "+b.eggs,b.food?"🌾 "+b.food:"",b.tucked?"🃏 "+b.tucked:""].filter(Boolean);
    const effect=isIndigo(b)?"Owoc lub bezkręgowiec z karmnika":isSapsucker(b)?"1 bezkręgowiec z zasobów":"Brązowa moc";
    tile.append(portrait(b),h("b",null,b.name),h("span",null,powerName(b)+" · "+b.points+" pkt"),
      h("span",{class:"bird-stock"},stock.join("  ")));
    if(order) tile.append(h("div",{class:"bird-effect"},h("strong",{"aria-label":"Aktywacja "+order},order),effect));
    return tile;
  }
  function draw() {
    const s=current();
    if(!s) return setup();
    const log=s.log.map(entry=>entry.replace(/^(R[1-4] · )Ptak (\d+)$/, (all,prefix,id)=> {
      const bird=s.birds[Number(id)-1];
      return bird?prefix+bird.name:all;
    }));
    const capacity=B.ROUNDS[s.round-1];
    const parts:HTMLElement[]=[h("div",{class:"round-strip"},
      line(title(names[s.phase]),button(total(s)+" pkt · porównaj",()=>compare())),
      line(h("span",null,"Runda "+s.round+" / 4 · "+(s.ocean?"Oceania":"Podstawowa")),h("b",null,"Ruchy "+s.left+" / "+capacity)),
      h("div",{class:"turn-track","aria-hidden":"true"},Array.from({length:capacity},(_,i)=>h("i",{class:i<s.left?"available":""}))))];
    const drawing=s.phase==="action" && s.log.at(-1)?.endsWith("· Mokradła");
    if(s.phase==="turn") {
      parts.push(button("＋ Zagraj ptaka",()=>{
        if(!s.hand?.length) return edit(blank(),"play");
        page(title("Zagraj ptaka"),handPanel(s),button("Inny ptak",()=>edit(blank(),"play")),button("Wróć",draw));
      },"on"));
      for(const home of B.IDS) {
        const birds=row(s,home), order=activationOrder(s,home), powers=order.length;
        const field=(s.ocean?B.OCEANIA:B.BASE)[home][birds.length];
        const gain=s.ocean && home==="woda" && birds.length===0 ? "Dobierz 1 kartę" : home==="laka" && !s.birds.length ? "Brak zapisanych ptaków" : field.gain?B.HOMES[home].get(field.gain):"Sprawdź pole "+(birds.length+1)+" na PC";
        const action=button("",()=>commit(play(s,home)),home);
        const symbol=h("span",{"aria-hidden":"true",class:"habitat-icon"});
        const paths={
          las:'<path d="M12 2 5 12h3l-5 7h18l-5-7h3z"/><path d="M12 19v3"/>',
          laka:'<circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
          woda:'<path d="M2 8q2.5 3 5 0t5 0 5 0 5 0M2 13q2.5 3 5 0t5 0 5 0 5 0M2 18q2.5 3 5 0t5 0 5 0 5 0"/>'
        };
        symbol.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+paths[home]+'</svg>';
        action.append(symbol,h("b",null,B.HOMES[home].name),h("span",{hidden:true},"  ·  "),h("span",{class:"habitat-gain"},gain+(powers?"  ·  "+powers+(powers===1?" moc":powers===5?" mocy":" moce"):"")));
        const habitat=h("div",{class:"habitat "+home},action);
        action.append(h("span",{class:"occupancy"},birds.length+" / 5",h("span",{"aria-hidden":"true"},"  ›")));
        if(birds.length) habitat.append(h("div",{class:"bird-grid"},birds.map(b=>birdTile(s,b,order.indexOf(s.birds.indexOf(b))+1))));
        parts.push(habitat);
      }

    } else if(s.phase!=="end") {
      const q=s.queue.find(x=>x.status==="pending");
      if(drawing) parts.push(note("Mokradła · Dodane karty zostają w ręce do zagrania."),handPanel(s));
      else if(s.phase==="action") parts.push(note(log.at(-1)!));
      if(s.phase==="between") parts.push(note("Obserwuj ruchy rywali. Gdy wróci Twoja kolej, wybierz „Moja kolej”, jeśli masz jeszcze ruchy."));
      if(s.phase==="round") parts.push(note("Sprawdź moce końca rundy. Punkty za cel wpisz w „porównaj”."));
      const remaining=meadowLeft(s);
      if(remaining>0 && s.birds.length) {
        const panel=h("section",null,title("Złóż jaja · pozostało "+remaining),note("Wybierz kartę dla każdego jaja. Jeśli jaja są już wpisane, przejdź do mocy lub zakończ ruch."));
        s.birds.forEach((bird,i)=>{
          const n=Math.min(remaining,eggSpace(bird));
          const one=button(bird.name+" · 🥚 "+bird.eggs+(n?" · +1":" · pełne"),()=>commit(lay(s,i)));
          one.disabled=!n;
          panel.append(line(one,...(n>1?[button("+"+n+" 🥚",()=>commit(lay(s,i,n)),"on")]:[])));
        });
        parts.push(panel);
      }
      if(q) {
        const b=s.birds[q.target];
        const payExtra=(card:Bird,i:number)=>{
          const bird={...card,home:b.home};
          if(knownHomes(bird)) pay(bird,i);
          else edit(bird,"play",i);
        };
        parts.push(h("section",{class:"next-power "+b.power},
          line(h("strong",null,"Moc "+(s.queue.indexOf(q)+1)+" z "+s.queue.length),portrait(b)),
          h("small",null,powerName(b)+" · "+B.HOMES[b.home].name+" · pole "+(row(s,b.home).indexOf(b)+1)),title(b.name),
          note(powerHint(b)),
          s.queue[s.queue.indexOf(q)+1] ? note("Następnie · "+s.birds[s.queue[s.queue.indexOf(q)+1].target].name) : null,
          extraHome(s) ? h("div",null,
            ...(row(s,b.home).length>=5?[note("Siedlisko pełne")]:[
              ...(s.hand??[]).flatMap((card,i)=>knownHomes(card)?.includes(b.home)===false?[]:[button("Drugi ptak · "+card.name,()=>payExtra(card,i),"on")]),
              ...(b.home==="las" && ![...s.hand??[],...s.birds].some(isSapsucker)?[button("Drugi ptak · "+sample[2].name,()=>pay(sample[2]),"on")]:[]),
              button("Inny ptak w tym siedlisku",()=>edit({...blank(),home:b.home},"play"))
            ]),button("Pomiń",()=>commit(resolve(s,false)))) :
          isSapsucker(b) && b.power==="brown" ? line(button("Weź 1 🐛 z zasobów",()=>commit(takeSapsuckerFood(s)),"on"),button("Pomiń",()=>commit(resolve(s,false)))) :
          isIndigo(b) && b.power==="brown" ? line(button("Weź 🍒 owoc",()=>commit(indigoFood(s,"fruit")),"on"),button("Weź 🐛 bezkręgowca",()=>commit(indigoFood(s,"worm")),"on"),button("Pomiń",()=>commit(resolve(s,false)))) : line(button(s.phase==="between" && givesNectar(b)?"Weź 1 nektar":"Wykorzystano",()=>commit(resolve(s,true)),"on"),button("Pomiń",()=>commit(resolve(s,false))))));
      }
      if(!q||s.phase==="between") {
        const after=advance(s);
        const next=after.phase==="between" && !after.queue.length ? advance(after) : after;
        const label=next.phase==="between"?"Sprawdź reakcje":next.phase==="round"?"Rozlicz rundę":next.phase==="turn"?(s.phase==="round"?"Zacznij rundę "+next.round:s.phase==="action"?"Zakończ ruch":"Moja kolej"):next.phase==="final"?"Sprawdź koniec gry":"Pokaż wynik";
        parts.push(button(label,()=>commit(next),"on"));
      }
    } else parts.push(note("Sprawdź cele, bonusy i pozostałe punkty w porównaniu z PC."));
    const actions=parts.splice(1);
    if(s.phase!=="end" && s.phase!=="final") {
      const stock=pantry(s);
      if(s.phase==="action" && s.log.at(-1)?.endsWith("· Las")) actions.splice(1,0,stock);
      else parts.push(stock);
      if(s.phase==="round" && s.nectar) parts.push(note("Po zakończeniu rundy niewydany nektar zniknie."));
    }
    const tools=parts.splice(1);
    const bonus=smallBirds(s);
    if(s.smallBirdBonus){
      const progress=h("progress",{max:bonus.max,value:Math.min(bonus.max,bonus.count),"aria-label":"Ptaki warte mniej niż 4 punkty"});
      progress.style.width="100%";
      parts.push(h("section",null,h("strong",null,"Miłośnik ptaszków · "+bonus.points+" pkt"),progress,
        note("Ptaki poniżej 4 pkt · "+bonus.count+(bonus.next?" · Do "+bonus.nextPoints+" pkt brakuje "+bonus.missing:" · Cel osiągnięty")),
        h("details",null,h("summary",null,"Pokaż ptaki i ustawienia"),
          note(s.birds.filter(b=>b.points<4).map(b=>b.name).join(", ")||"Brak pasujących ptaków"),
          button("Wyłącz automatyczny bonus",()=>commit({...s,smallBirdBonus:false})))));
    } else parts.push(h("details",null,h("summary",null,"Karta bonusowa"),
      note("Miłośnik ptaszków · 5–6 ptaków poniżej 4 pkt daje 3 pkt, od 7 ptaków dostajesz 6 pkt. Jeśli liczysz ten bonus ręcznie, odejmij go przed włączeniem."),
      button("Włącz Miłośnika ptaszków",()=>commit({...s,smallBirdBonus:true}))));
    if(!drawing && s.phase!=="end") parts.push(handPanel(s));
    if(s.phase!=="turn"){
    parts.push(title("Moja plansza"),note(s.birds.length?"Dotknij ptaka, żeby wpisać jaja, zapasy i wsunięte karty.":"Tu pojawią się zagrane ptaki."));
    for(const home of B.IDS) {
      const birds=row(s,home);
      if(birds.length) parts.push(h("section",null,h("small",null,B.HOMES[home].name),h("div",{class:"bird-grid"},birds.map(b=>birdTile(s,b)))));
    }
    } else parts.push(button("Dopasuj dodatki, rundę i ruchy",()=>setup(s.ocean,s.round,s.left,true)));
    if(s.phase!=="action" && s.phase!=="between") parts.push(button("Uzupełnij planszę",()=>edit(blank(),"add")));
    if(s.deck) parts.push(h("details",null,h("summary",null,"Zestawy · "+size(s.deck).birds+" kart ptaków"),note(s.deck.selected.map(id=>sets[id][0]).join(", ")),s.deck.selected.includes("base")?note(s.deck.ravens?"Oba kruki w talii":"Bez obu kruków"):null));
    if(s.log.length) parts.push(h("details",null,h("summary",null,"Ostatnio · "+log[log.length-1]),log.map(note)));
    const undo=button("↶ Cofnij",()=>{history.pop();save();});
    undo.disabled=history.length<2;
    parts.push(line(undo,button("Nowa partia",()=>setup())));
    const [strip,...extras]=parts;
    if(!actions.length) actions.push(...extras.splice(0,1));
    page(strip,...tools,h("div",{class:"cp-layout"},
      h("div",{class:"cp-actions"},actions),
      h("div",{class:"cp-side"},extras)));
  }
  draw();
  return root;
}
