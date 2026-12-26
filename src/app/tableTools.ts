import {h} from "./dom.ts";
import {portrait} from "./companionView.ts";
import {foods,powerHint} from "../games/companion.ts";
import {feeder,pantryFor,tableCards} from "../games/tableCards.ts";
import {nectarReaction,cardCounters,markers,companionBoard as B} from "../games/guideWingspan.ts";
import type {GuideCtx,GuideOption} from "../games/guideTypes.ts";

export function tableTools(c:GuideCtx,step:string,go:(o:GuideOption)=>void){
  const {stock,keys,key,spent}=pantryFor(c);
  const cards=step==="place"?tableCards(c):[];
  function action(label:string,run:()=>void,cls=""){
    return h("button",{type:"button",class:"btn wide "+cls,onclick:run},label);
  }
  function dialog(title:string){
    const box=h("dialog",{class:"mode-dialog card-picker","aria-label":title},h("h2",null,title));
    box.onclose=()=>box.remove();
    document.body.append(box);
    return box;
  }
  function edit(){
    const box=dialog("Jedzenie · "+c.names[c.player]);
    const draft={...stock};
    for(const k of keys){
      const n=h("b",null,draft[k]);
      function change(delta:number){
        draft[k]=Math.max(0,(draft[k]??0)+delta);
        n.textContent=String(draft[k]);
        less.disabled=!draft[k];
      }
      const less=action("−",()=>change(-1)),more=action("+",()=>change(1));
      less.setAttribute("aria-label","Mniej "+foods[k]);
      more.setAttribute("aria-label","Więcej "+foods[k]);
      less.disabled=!draft[k];
      box.append(h("div",{class:"food-line"},h("span",null,foods[k]),less,n,more));
    }
    if(c.choice===2)box.append(h("p",null,"Wydany nektar · "+B.IDS.map((x,i)=>B.HOMES[x].name+" "+spent[i]).join(" · ")));
    box.append(action("Zapisz jedzenie",()=>{
      box.close();
      const set=Object.fromEntries(keys.map(k=>[key(k),draft[k]??0]));
      if(["las","laka","woda"].includes(step) && (draft.nectar??0)>(stock.nectar??0)) set.reaction=nectarReaction(c);
      go({label:"Jedzenie",go:step,set});
    },"accent"),action("Anuluj",()=>box.close()));
    box.showModal();
  }
  function choose(){
    const box=dialog("Wybierz ptaka");
    for(const card of cards){
      const {bird,home,eggs,plans,play,at}=card;
      const pick=action(bird.name,()=>{
        box.replaceChildren(portrait(bird),h("h2",null,bird.name),
          h("p",null,B.HOMES[home].name+" · pole "+(at+1)+" · "+bird.points+" pkt"),
          h("p",null,h("b",null,bird.power==="brown"?"Przy aktywacji siedliska · ":bird.power==="pink"?"Między turami · ":"Przy zagraniu · "),powerHint(bird)),
          h("strong",null,eggs?"Zdejmij z planszy "+eggs+(eggs===1?" jajo":" jaja")+".":"Bez kosztu w jajach."));
        if(!plans.length)box.append(h("p",null,"Brakuje zapisanego jedzenia. Uzupełnij zapasy lub zapłać przy stole."));
        for(const plan of plans)box.append(action("Zapłać · "+plan.map(k=>foods[k]).join(" + "),()=>{box.close();go(play(plan));},"accent"));
        box.append(action("Zagraj bez zmiany zapasów",()=>{box.close();go(play());}),
          action("Wróć",()=>{box.close();choose();}));
      },"pick-bird");
      pick.prepend(portrait(bird));
      box.append(pick);
    }
    box.append(action("Inna karta · wpisz pióra",()=>box.close()));
    box.showModal();
  }
  const tray=step==="las"?feeder(c):null;
  const summary=keys.filter(k=>stock[k]).map(k=>foods[k].split(" ")[0]+" "+stock[k]).join("  ");
  return h("div",{class:"table-tools"},
    tray?h("section",{class:"feeder-strip"},
      h("strong",null,tray.picked>=tray.gain ? tray.options.length?"Jeszcze 1 za odrzuconą kartę":"Zebrano · "+tray.picked : "Wybierz z karmnika · "+tray.picked+" / "+tray.gain),
      tray.options.length?h("div",null,tray.options.map(o=>h("button",{type:"button","aria-label":o.label,title:o.label,onclick:()=>go(o)},o.label.split(" ")[0]))):null):null,
    step==="laka" && cardCounters(c).length?action("🥚 Rozłóż jaja",()=>layEggs(c,go),"accent"):null,
    cards.length?action("Wybierz znanego ptaka",choose,"accent"):null,
    action(summary?"Jedzenie · "+summary:"＋ Zapisz jedzenie",edit));
}

type Go=(option:GuideOption)=>void;
const labels={eggs:"Jaja",cached_food:"Zapasy",tucked_cards:"Wsunięte karty"};
function counter(label:string,n:number,max:number,change:(n:number)=>void){
  const value=h("b",null,n);
  const adjust=(by:number)=>{
    n+=by;
    value.textContent=String(n);
    minus.disabled=n<=0;
    plus.disabled=n>=max;
    change(n);
  };
  const button=(by:number)=>h("button",{type:"button",class:"btn","aria-label":(by>0?"Więcej · ":"Mniej · ")+label,onclick:()=>adjust(by)},by>0?"+":"−");
  const minus=button(-1),plus=button(1);
  minus.disabled=!n;
  plus.disabled=n>=max;
  return h("div",{class:"food-line"},h("span",null,label),minus,value,plus);
}
export function markerEditor(c:GuideCtx,go:Go){
  const b=cardCounters(c,c.v("fix_p")).find(x=>x.home===B.IDS[c.v("fix_h")]&&x.at===c.v("fix_i"));
  if(!b)return null;
  return h("section",{class:"marker-editor card-picker"},
    markers.map(k=>counter(labels[k]+(k==="eggs"&&Number.isFinite(b.capacity)?" / "+b.capacity:""),b[k],k==="eggs"?b.capacity:Infinity,
      n=>go({label:labels[k],go:"fix",set:b.change(k,n)}))));
}

function eggDialog(title:string){
  const box=h("dialog",{class:"mode-dialog card-picker","aria-label":title},h("h2",null,title));
  box.onclose=()=>box.remove();
  document.body.append(box);
  return box;
}
function eggButton(label:string,run:()=>void,accent=false){
  return h("button",{type:"button",class:"btn wide"+(accent?" accent":""),onclick:run},label);
}
function layEggs(c:GuideCtx,go:Go){
  const box=eggDialog("Jaja na ptakach");
  const cards=cardCounters(c);
  const draft=cards.map(b=>b.eggs);
  const base=(c.choice===2?B.OCEANIA:B.BASE).laka[c.v("pole")].gain;
  const delta=h("p",{"aria-live":"polite"});
  let gain=0;
  const refresh=()=>{
    gain=draft.reduce((a,x,j)=>a+x-cards[j].eggs,0);
    const total=c.v("laid")+gain;
    delta.textContent="Jaja z pola · "+Math.min(base,Math.max(0,total))+" / "+base+(total>base?" · Dodatkowe jaja · "+(total-base)+". Sprawdź wymianę lub moc.":total<0?" · Korekta wcześniejszych jaj":"");
  };
  refresh();
  box.append(delta,...cards.map((b,i)=>counter(b.label+(Number.isFinite(b.capacity)?" / "+b.capacity:""),b.eggs,b.capacity,n=>{
    draft[i]=n;
    refresh();
  })),eggButton("Zapisz jaja",()=>{
    box.close();
    go({label:"Zapisz jaja",go:"laka",set:Object.assign({laid:Math.max(0,c.v("laid")+gain)},...cards.map((b,i)=>b.change("eggs",draft[i])))});
  },true),eggButton("Anuluj",()=>box.close()));
  box.showModal();
}

export function payEggs(c:GuideCtx,o:GuideOption,commit:Go){
  const cards=cardCounters(c);
  const cost=B.EGGS[cards.filter(x=>x.home===B.IDS[c.v("home")]).length];
  const available=cards.filter(b=>b.eggs>0);
  if(!cost||!available.length)return commit(o);
  const box=eggDialog("Wydaj jaja");
  const remaining=available.map(b=>b.eggs);
  const finish=()=>{
    const set=Object.assign({},o.set,...available.map((b,i)=>b.change("eggs",remaining[i])));
    box.close();
    commit({...o,set});
  };
  const draw=(left:number)=>{
    box.replaceChildren(h("h2",null,"Wydaj jaja · "+left),
      h("p",null,"Wybierz kartę, z której zdejmujesz jajo. Płatność i zagranie zapiszą się razem."));
    available.forEach((b,i)=>{
      if(remaining[i])box.append(eggButton(b.label+" · 🥚 "+remaining[i],()=>{
        remaining[i]--;
        if(left===1)finish();
        else draw(left-1);
      },true));
    });
    if(!remaining.some(Boolean))box.append(eggButton("Pozostałe jajo zdejmę ręcznie",finish,true));
    box.append(eggButton("Rozliczę wszystkie jaja ręcznie",()=>{box.close();commit(o);}),
      eggButton("Anuluj zagranie",()=>box.close()));
  };
  draw(cost);
  box.showModal();
}
