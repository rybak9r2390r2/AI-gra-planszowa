import { readFileSync } from "node:fs";
import { it } from "node:test";
import assert from "node:assert/strict";
import { parseBundle } from "../src/share/bundle.ts";
import * as M from "../src/app/match.ts";
import * as FC from "../src/app/flowController.ts";
import type { FlowEvent } from "../src/engine/index.ts";

for (const n of [2,3,4]) it("Łowcy iskier · od importu do podium dla "+n+" osób",()=>{
  const data=JSON.parse(readFileSync(new URL("../examples/lowcy-iskier.json",import.meta.url),"utf8"));
  const {bundle,warnings}=parseBundle(data);
  assert.deepEqual(warnings,[]);
  const players=Array.from({length:n},(_,i)=>({id:"p"+i,name:"Gracz "+(i+1)}));
  let rec=M.createMatch(bundle.games[0],[],[],players,new Date(),{assistant:true});
  const flow=rec.manifest_snapshot.flow!;
  let state=M.flowStateOf(rec)!.state;
  function send(e:FlowEvent){
    const r=M.flowDispatch(rec,e,state);
    assert.ok(r.result.ok);
    rec=r.rec;
    state=r.result.state;
  }
  send({type:"COMPLETE_SETUP"});
  for(let round=0;round<3;round++){
    for(let i=0;i<2*n;i++){
      const actor=(round+i)%n;
      assert.equal(state.current_player_index,actor);
      const safe=actor===0 || n===4;
      const button=FC.actionButtons(flow,state,null)[safe?0:1];
      assert.ok(!button.disabled);
      const before=state;
      send(button.event);
      const card=FC.lastActionCard(flow,state,players)!;
      assert.equal(card.playerId,players[actor].id);
      // Gracz 1 rzuca 4 i 6, gracz 2 wyrzuca same jedynki.
      if(safe){
        assert.equal(card.quick.length,0);
        assert.equal(FC.opensActionCard(flow,button.id,true),false);
        assert.equal(FC.opensActionCard(flow,button.id,false),false);
        assert.match(FC.rewardMessage(flow,before,state,players),/Iskry \+2/);
        if(!round && !i){
          send({type:"UNDO"});
          assert.deepEqual(state,before);
          send(button.event);
        }
      } else if(actor===1){
        send(card.quick[i<n?0:1].event);
      }
      assert.deepEqual(M.flowStateOf(rec)!.state,state);
    }
    assert.equal(state.phase,"round_end");
    send({type:"END_ROUND"});
  }
  send({type:"FINISH_GAME"});
  const score=M.calculate(M.applyFlowToScoreSheet(rec));
  assert.deepEqual(Object.values(score.totals),n===4?[12,12,12,12]:n===3?[12,30,0]:[12,30]);
  if(n===4) assert.ok(score.ranking.every(r=>r.place===1));
  else assert.equal(score.ranking.find(r=>r.player_id==="p1")?.place,1);
});

it("Starsza gra zachowuje szybki przycisk bez automatycznej nagrody",()=>{
  const data=JSON.parse(readFileSync(new URL("../examples/lowcy-iskier.json",import.meta.url),"utf8"));
  delete data.games[0].flow.turn_actions[0].quick_deltas[0].automatic;
  const game=parseBundle(data).bundle.games[0];
  const players=[{id:"a",name:"Anna"},{id:"b",name:"Jan"}];
  const rec=M.createMatch(game,[],[],players,new Date(),{assistant:true});
  const ready=M.flowDispatch(rec,{type:"COMPLETE_SETUP"},M.flowStateOf(rec)!.state);
  const next=M.flowDispatch(ready.rec,{type:"PERFORM_ACTION",actionId:"zbierz"},ready.result.state);
  assert.ok(next.result.ok);
  assert.equal(next.result.state.player_vars.a.zebrane,0);
  assert.equal(FC.lastActionCard(game.flow!,next.result.state,players)?.quick.length,1);
  assert.equal(FC.opensActionCard(game.flow!,"zbierz",false),true);
});
