import test from "node:test";
import assert from "node:assert/strict";
import {z9 as move} from "../ro-survivors-frontend-2026-12-02/ui-session.js";
import {ABBEY_GATE} from "../ro-survivors-frontend-2026-12-02/standalone-nameless-abbey.js";

function setup(){
 const gate={x:200,y:0,r:26},player={x:0,y:0};
 const raid={state:{floor:0,gateAt:1+ABBEY_GATE.secs,time:1,moveAt:0},gate,
   inGate:p=>Math.hypot(gate.x-p.x,gate.y-p.y)<=gate.r&&game.walk.lineClear(p.x,p.y,gate.x,gate.y)};
 const game={time:1,raid,player,walk:{lineClear:()=>true,nearestWalkable:(x,y)=>[x,y]},
   _m7Q:{plan:{}},enemies:[],pickups:[{x:-10,y:0,kind:"chest"}]};
 return game;
}
test("solo and squad move on opening, wait for transition and retarget next floor",()=>{
 for(const squad of [undefined,{members:[{hp:0,x:-50,y:0}]}]){
  const g=setup();g.soloSquad=squad;
  assert.deepEqual(move(g),[1,0]);
  g.player.x=180;assert.deepEqual(move(g),[0,0]);
  g.player.x=0;g.raid.state.moveAt=4;assert.deepEqual(move(g),[0,0]);
  g.raid.state={floor:1,gateAt:300,moveAt:0};g.raid.gate={x:0,y:300,r:26};
  assert.deepEqual(move(g),[0,1]);
 }
});
test("blocked portal retries failed search, follows cached corner and checks sight even inside radius",()=>{
 const g=setup();g.player.x=180;let calls=0;
 g.walk.lineClear=(x,y,X,Y)=>y>=80||X===x;
 g.walk.pathTo=()=>++calls===1?null:[{x:180,y:80},{x:200,y:0}];
 assert.deepEqual(move(g),[0,0]);g.time+=.1;
 assert.deepEqual(move(g),[0,0]);assert.equal(calls,1);
 g.time+=.3;assert.deepEqual(move(g),[0,1]);
 g.time+=.01;assert.deepEqual(move(g),[0,1]);assert.equal(calls,2);
 g.player.y=80;assert.ok(move(g)[0]>0);
});

