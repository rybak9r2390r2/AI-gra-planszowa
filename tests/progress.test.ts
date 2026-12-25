import {it} from "node:test";
import assert from "node:assert/strict";
import {progress} from "../src/engine/progress.ts";
import {critterGuide} from "../src/games/guideCritter.ts";
import {currentStep,startGuide} from "../src/app/guide.ts";

it("Dania Wyzwania · przeliczenie w obu kierunkach",()=>{
  const state=startGuide(critterGuide,["A","B"],2);
  state.pos.step="dishes";
  const {tiers}=currentStep(critterGuide,state).calculator!;
  for(const [count,points,missing] of [[0,0,6],[5,0,1],[6,1,6],[12,2,9],[21,4,0],[24,4,0],[11,1,1]]){
    const p=progress(count,tiers);
    assert.deepEqual([p.points,p.missing],[points,missing]);
  }
  assert.throws(()=>progress(-1,tiers));
  assert.throws(()=>progress(1,[...tiers].reverse()));
});
