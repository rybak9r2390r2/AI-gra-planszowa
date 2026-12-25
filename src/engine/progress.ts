export type Tier = { min:number; points:number };
export function progress(count:number, tiers:readonly Tier[]) {
  if(!Number.isSafeInteger(count) || count<0 || !tiers.length) throw Error("Sprawdź wartość celu");
  let points=0, max=0, next:Tier|undefined;
  for(const tier of tiers){
    if(!Number.isSafeInteger(tier.min) || tier.min<=max || !Number.isFinite(tier.points))
      throw Error("Sprawdź kolejność progów");
    max=tier.min;
    if(count>=tier.min) points=tier.points;
    else next??=tier;
  }
  return {count,points,max,next:next?.min??null,nextPoints:next?.points??null,missing:next?next.min-count:0};
}
