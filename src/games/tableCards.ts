import {nectarReaction,companionBoard as B} from "./guideWingspan.ts";
import {sample} from "./birdCards.ts";
import {knownHomes, payments, start, foods, isWren, type Food} from "./companion.ts";
import type {GuideCtx,GuideOption} from "./guideTypes.ts";

export function pantryFor(c:GuideCtx) {
  const keys=(Object.keys(foods) as Food[]).filter(k=>k!=="nectar"||c.choice===2);
  const key=(k:Food)=>"food_"+c.player+"_"+k;
  const stock=Object.fromEntries(keys.map(k=>[k,c.v(key(k))])) as Partial<Record<Food,number>>;
  const spent=B.IDS.map(home=>c.v("spent_"+c.player+"_"+home));
  return {keys,key,stock,spent};
}

export function tableCards(c:GuideCtx){
  const home=B.IDS[c.v("home")];
  const cells=B.EGGS.map((_,i)=>c.v("b_"+c.player+"_"+home+"_"+i));
  const at=cells.indexOf(0);
  const {keys,key,stock}=pantryFor(c);
  const owned=new Set(c.names.flatMap((_,p)=>B.IDS.flatMap(h=>B.EGGS.map((_,i)=>Math.floor(c.v("b_"+p+"_"+h+"_"+i)/100)))));
  if(at<0) return [];
  return sample.flatMap((bird,i)=>{
    if(owned.has(i+1)||!knownHomes(bird)?.includes(home)||(!keys.includes("nectar") && bird.power==="pink")) return [];
    const plans=payments({...start(c.choice===2),supplies:stock,nectar:stock.nectar},bird);
    const play=(food?:Food[]):GuideOption=>{
      if(food && !plans.some(plan=>plan.join()===food.join())) throw Error("Sprawdź jedzenie");
      const power=B.POWERS.findIndex(x=>x.id===bird.power);
      const set:Record<string,number>={["b_"+c.player+"_"+home+"_"+at]:(i+1)*100+bird.points*10+power+1};
      for(const k of food??[]){
        set[key(k)]=(set[key(k)]??c.v(key(k)))-1;
        if(k==="nectar"){
          const spent="spent_"+c.player+"_"+home;
          set[spent]=(set[spent]??c.v(spent))+1;
        }
      }
      return {label:bird.name,go:isWren(bird)?"white":"next",set};
    };
    return [{bird,plans,play,home,eggs:B.EGGS[at],at}];
  });
}

export function feeder(c:GuideCtx){
  const field=(c.choice===2?B.OCEANIA:B.BASE).las[c.v("pole")];
  const {keys,key}=pantryFor(c);
  const picked=c.v("picked");
  const options:GuideOption[]=picked>=field.gain+field.trades?[]:keys.map(k=>({
    label:foods[k],go:"las",set:{[key(k)]:c.v(key(k))+1,picked:picked+1,
      reaction:k==="nectar"?nectarReaction(c):0}
  }));
  return {picked,gain:field.gain,options};
}
