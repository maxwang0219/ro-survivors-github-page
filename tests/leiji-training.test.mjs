import test from "node:test";
import assert from "node:assert/strict";
import {pick,chest,move,finish,stop} from "../ro-survivors-frontend-2026-12-02/leiji-training.js";

function battle(draws=[]) {
  return {
    training:{plan:{skills:["a","b"],focus:"b",deity:"a",chest:"quality"}},
    level:5,slots:[],maxSkills:2,perksLeft:{reroll:draws.length,focus:1},focused:new Set(),
    freshChoices(){return ["a","b"].filter(id=>!this.slots.includes(id)).map(id=>({id,isNew:true}))},
    rerollDeck(){this.perksLeft.reroll--;return draws.shift()},
    focusCard(card){this.focused.add(card.id);this.perksLeft.focus--}
  };
}
const a={id:"a",isNew:true},b={id:"b",isNew:true},other={id:"other",isNew:true};
test("reroll only until a requested skill appears",()=>{
  const g=battle([[other],[b],[a]]);
  assert.equal(pick(g,[other]),b);
  assert.equal(g.perksLeft.reroll,1);
  assert.equal(pick(g,[a,b]),a);
  assert.equal(g.perksLeft.reroll,1);
});
test("no rerolls left: prefer a learned upgrade to filling a reserved slot",()=>{
  const g=battle([[other,{id:"a"}]]);
  g.slots=["a"];
  assert.equal(pick(g,[other]).id,"a");
  assert.equal(g.perksLeft.reroll,0);
  assert.equal(pick(g,[other]),other);
});
test("full build spends remaining rerolls on focus, then uses the focus perk only once",()=>{
  const g=battle([[{id:"b"}]]);
  g.slots=["a","b"];
  assert.equal(pick(g,[{id:"a"}]).id,"b");
  assert.equal(g.perksLeft.focus,0);
  assert.equal(pick(g,[{id:"b"}]).id,"b");
  assert.equal(g.perksLeft.focus,0);
});
test("unlearned focus does not burn rerolls after slots fill",()=>{
  const g=battle([[b]]);
  g.slots=["a","other"];
  assert.equal(pick(g,[{id:"a"}]).id,"a");
  assert.equal(g.perksLeft.reroll,1);
});
test("chest priorities and refusing conflicting replacements",()=>{
  const g=battle();
  g.runItems={slots:new Map([["hat",{item:"cap"}]])};
  const x={slot:"hat",item:"cap",quality:2,refine:1},y={slot:"shoes",item:"boots",quality:4};
  assert.equal(chest(g,[x,y]),y);
  g.training.plan.chest="refine";
  assert.equal(chest(g,[x,y]),x);
  g.training.plan.chest="slot";
  assert.equal(chest(g,[x,y]),y);
  assert.equal(chest(g,[{slot:"hat",item:"other"}]),null);
});
test("auto movement walks toward uncollected experience",()=>{
  assert.deepEqual(move({player:{x:0,y:0},pickups:[{x:90,y:0,kind:"gem_blue"}],enemies:[]}),[1,0]);
});
test("final round ends training, manual stop cancels pending replay",()=>{
  for (const round of [3,2]){
    const g=battle();
    g.training.round=round;
    g.training.plan.rounds=3;
    g.training.button={remove(){}};
    finish(g,()=>assert.fail("unexpected replay"));
    if (round===2) {assert.ok(g.training.timer);stop(g)}
    assert.equal(g.training,undefined);
  }
});

test("release screen when hidden, reacquire on return, release on stop",async t=>{
  const {attach}=await import("../ro-survivors-frontend-2026-12-02/leiji-training.js");
  const doc=new EventTarget();
  doc.createElement=()=>({dataset:{},remove(){}});
  doc.body={append(){}};
  let requests=0,releases=0;
  globalThis.document=doc; t.after(()=>{delete globalThis.document;delete navigator.wakeLock});
  navigator.wakeLock={async request(){
    requests++;
    return Object.assign(new EventTarget(),{async release(){releases++}});
  }};
  const g={};
  attach(g,{round:1,plan:{awake:true,rounds:2}});
  await Promise.resolve();
  assert.equal(g.training.button.dataset.awake,"on");
  doc.hidden=true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(releases,1);
  doc.hidden=false;
  doc.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve();
  stop(g);
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(requests,2);
  assert.equal(releases,2);
});
