import {h} from "./dom.ts";
import {portrait} from "./companionView.ts";
import {foods,powerHint} from "../games/companion.ts";
import {pantryFor,tableCards} from "../games/tableCards.ts";
import {companionBoard as B} from "../games/guideWingspan.ts";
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
      go({label:"Jedzenie",go:step,set:Object.fromEntries(keys.map(k=>[key(k),draft[k]??0]))});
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
  const summary=keys.filter(k=>stock[k]).map(k=>foods[k].split(" ")[0]+" "+stock[k]).join("  ");
  return h("div",{class:"table-tools"},
    cards.length?action("Wybierz znanego ptaka",choose,"accent"):null,
    action(summary?"Jedzenie · "+summary:"＋ Zapisz jedzenie",edit));
}
