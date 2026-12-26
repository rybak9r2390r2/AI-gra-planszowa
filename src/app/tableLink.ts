import * as G from "./guide.ts";
import type {GuideSpec} from "../games/guideTypes.ts";
import { h } from "./dom.ts";
import { encodeQr, qrToSvg } from "../share/qr.ts";
import type { GuideOption } from "../games/guideTypes.ts";

export interface PublicBoard {
  title:string; heading:string; step:string; left:number|null; now:number|null; note:string;
  activeTone?:string; reaction?:string;
  players:{name:string;points:number;rows:Omit<GuideOption,"go">[]}[];
}

export function publicBoard(spec:GuideSpec,s:G.GuideState):PublicBoard {
  if(!spec.team || s.pos.vars.basic) throw new Error("Brak wspólnej planszy");
  const c=G.context(spec,s);
  const step=s.end?null:G.currentStep(spec,s);
  const now=step?.stage && !step.everyone && step.stage!=="round"?c.player:null;
  const activeTone=now!==null && step?.row ? s.pos.step : undefined;
  return {
    activeTone, reaction:activeTone ? step?.alert : undefined,
    title:spec.title+" · Runda "+Math.min(c.round+(step?.stage==="round" && s.pos.step!=="fresh"?0:1),4)+" / 4",
    heading:s.end?"Punktacja":now===null?"Wszyscy":s.players[now],
    step:step?.title??"Koniec gry",now,left:now===null?null:c.left,note:spec.team.note,
    players:s.players.map((name,p)=>({name,points:spec.team!.points(c,p),
      rows:spec.team!.board(c,p).map(({label,sub,tone,icon,slots})=>({label,sub,tone,icon,
        slots:(p===now && activeTone && tone===activeTone ? step?.row : slots)?.map(({kind,icon,label,extra,power,order,name,bonus,activating})=>({kind,icon,label,extra,power,order,name,bonus,activating}))
      }))
    }))
  };
}
const mode=()=>typeof document==="undefined"?undefined:document.querySelector<HTMLMetaElement>('meta[name="table-mode"]')?.content;
export const isPilot=()=>mode()==="pilot";
export const isViewer=()=>mode()==="viewer";
const endpoint=()=>location.pathname+"/state";
let latest:PublicBoard|null=null;
let sending=false, changed=false, running=false;
let status="Łączenie…";
export function pilotStatus(){return h("span",{class:"pilot-state",role:"status"},status);}
function setStatus(value:string){
  status=value;
  const el=document.querySelector(".pilot-state");
  if(el && el.textContent!==value)el.textContent=value;
}
async function send(){
  if(sending)return;
  sending=true;
  changed=false;
  try{
    const r=await fetch(endpoint(),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(latest),signal:AbortSignal.timeout(4500)});
    if(!r.ok)throw Error();
    setStatus((await r.json()).viewer?"TV połączony":"Czekam na TV");
  }catch{setStatus("Brak połączenia · ponawiam");}
  finally{sending=false;if(changed)void send();}
}
export function publish(value:PublicBoard|null){
  if(!isPilot())return;
  latest=value;changed=true;
  if(!running){
    running=true;window.setInterval(()=>void send(),3000);
    window.addEventListener("online",()=>void send());
  }
  void send();
}

export function watchTable(root:HTMLElement,render:(board:PublicBoard)=>HTMLElement){
  let previous="";
  const poll=async()=>{
    try{
      const response=await fetch(endpoint(),{cache:"no-store",signal:AbortSignal.timeout(4500)});
      if(!response.ok)throw Error();
      const {revision,board,online,join}=await response.json();
      const tag=revision+"-"+online+"-"+!!join;
      if(tag!==previous){
        if(join){
          const qr=h("div",{class:"pair-qr"});
          const url=new URL(join);
          if(url.origin!==location.origin)throw Error();
          qr.innerHTML=qrToSvg(encodeQr(join),{title:"Zeskanuj telefonem"});
          root.replaceChildren(h("main",{class:"pair-table"},qr,h("div",null,
            h("small",null,"PRZY STOLE  /  NA SKRZYDŁACH"),
            h("h1",null,"Połącz telefon"),
            h("p",null,"Połącz się z tą samą siecią Wi-Fi i zeskanuj kod aparatem. Na telefonie wybierz „Asystent przy stole”."),
            h("p",null,"Kod daje dostęp do sterowania. Zeskanuj go na jednym telefonie."),
            h("span",null,online?"Telefon połączony · czekam na partię":"Czekam na telefon…"))));
        }else{
          root.replaceChildren(render(board));
          if(!online)root.append(h("div",{class:"tv-warning"},"Telefon rozłączony · ostatni zapis"));
        }
        previous=tag;
      }
    }catch{
      previous="";
      root.replaceChildren(h("main",{class:"pair-table"},h("h2",null,"Brak połączenia ze stołem. Ponawiam…")));
    }
    window.setTimeout(poll,900);
  };
  void poll();
}
