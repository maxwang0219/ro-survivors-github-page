import test from "node:test";
import assert from "node:assert/strict";
import {settlementEffects,effectsStillCurrent,replaySettlementEffects} from "../ro-survivors-frontend-2026-12-02/settlement-effects.js";
const artifact="ro-survivors.artifact-exchange.v1",learning="ro.device.ai-learning.v1";
function store(){
  const values=new Map();let fail=null;
  return {getItem:key=>values.get(key)??null,setItem(key,value){if(key===fail)throw Error("quota");values.set(key,value)},fail:key=>fail=key};
}
test("effects stage without mutation and preserve initial compare value",()=>{
  const s=store(),draft=settlementEffects(s);
  draft.setItem(artifact,"first");draft.setItem(artifact,"second");draft.setItem(learning,"local");
  const rows=draft.entries();assert.equal(rows[0].before,null);assert.equal(rows[0].after,"second");
  assert.equal(s.getItem(artifact),null);assert.equal(effectsStillCurrent(rows,s),true);
  replaySettlementEffects(rows,s);replaySettlementEffects(rows,s);assert.equal(s.getItem(artifact),"second");
});
test("partial local quota retry does not apply an effect twice",()=>{
  const s=store(),draft=settlementEffects(s);draft.setItem(artifact,"reward");draft.setItem(learning,"local");const rows=draft.entries();
  s.fail(learning);assert.throws(()=>replaySettlementEffects(rows,s),/quota/);assert.equal(s.getItem(artifact),"reward");
  s.fail(null);replaySettlementEffects(rows,s);assert.equal(s.getItem(learning),"local");assert.equal(s.getItem(artifact),"reward");
});
test("external state changes never overwritten by an old effect",()=>{
  const s=store(),draft=settlementEffects(s);draft.setItem(artifact,"reward");draft.setItem(learning,"local");const rows=draft.entries();
  s.setItem(learning,"newer");assert.throws(()=>replaySettlementEffects(rows,s),/another tab/);assert.equal(s.getItem(artifact),null);assert.equal(s.getItem(learning),"newer");
  assert.throws(()=>draft.setItem("unrelated","bad"),/Unexpected/);
});

test("full-size device-only learning values fit the temporary escaped outbox",()=>{
  const s=store(),before="\\".repeat(96*1024),after="\"".repeat(96*1024);
  s.setItem(learning,before);const draft=settlementEffects(s);draft.setItem(learning,after);
  const rows=draft.entries();assert.ok(JSON.stringify(rows).length>240*1024);
  replaySettlementEffects(rows,s);assert.equal(s.getItem(learning),after);
});

test("whole-flow plan effect permits only native skill treatment for same stage and preserves other controls",()=>{
 const s=store(),key="leiji.plan.v1.testhero",before={stage:"abbey_03",skills:["bash","provoke"],focus:"bash",deity:"bash",slots5:[],rounds:50,autoRevive:false,profiles:{abbey_03:{skills:["bash","provoke"],focus:"bash",deity:"bash",slots5:[],strategy:"safe"},prontera:{skills:["bash"],focus:"bash",deity:"bash"}}};
 const after={...before,skills:["bowling_bash","provoke"],focus:"bowling_bash",deity:"bowling_bash",profiles:{...before.profiles,abbey_03:{...before.profiles.abbey_03,skills:["bowling_bash","provoke"],focus:"bowling_bash",deity:"bowling_bash"}}};
 s.setItem(key,JSON.stringify(before));const d=settlementEffects(s);d.setItem(key,JSON.stringify(after));d.setItem(learning,"receipt");const rows=d.entries();assert.equal(s.getItem(key),JSON.stringify(before));replaySettlementEffects(rows,s);assert.equal(JSON.parse(s.getItem(key)).focus,"bowling_bash");
 for(const bad of [{...after,rounds:1},{...after,autoRevive:true},{...after,focus:"invalid"},{...after,profiles:{...after.profiles,prontera:{skills:["other"],focus:"other",deity:"other"}}}]){s.setItem(key,JSON.stringify(before));const x=settlementEffects(s);x.setItem(key,JSON.stringify(bad));assert.throws(()=>x.entries(),/Invalid/)}
});

test("flow plan replay and learning receipt recover idempotently if a local write fails",()=>{
 const s=store(),key="leiji.plan.v1.hero",before={stage:"prontera",skills:["bash"],focus:"bash",deity:"bash",rounds:10},after={...before,skills:["bowling_bash"],focus:"bowling_bash",deity:"bowling_bash"};
 s.setItem(key,JSON.stringify(before));const overlay=settlementEffects(s);overlay.setItem(learning,"receipt");overlay.setItem(key,JSON.stringify(after));const rows=overlay.entries();
 s.fail(key);assert.throws(()=>replaySettlementEffects(rows,s),/quota/);assert.equal(s.getItem(learning),"receipt");assert.equal(s.getItem(key),JSON.stringify(before));
 s.fail(null);replaySettlementEffects(rows,s);replaySettlementEffects(rows,s);assert.equal(s.getItem(key),JSON.stringify(after));
});

test("long-lived NPC recommendation and rolling proof commit together, retry without losing prior recommendations",()=>{
 const s=store(),archive="ro.device.ai-recommendations.v1";
 const initial=JSON.stringify({v:1,rows:[{hero:"existing"}]}),next=JSON.stringify({v:1,rows:[{hero:"existing"},{hero:"new"}]});
 s.setItem(archive,initial);const draft=settlementEffects(s);draft.setItem(archive,next);draft.setItem(learning,"finalized");
 const rows=draft.entries();assert.equal(s.getItem(archive),initial);
 s.fail(learning);assert.throws(()=>replaySettlementEffects(rows,s),/quota/);assert.equal(s.getItem(archive),next);
 s.fail(null);replaySettlementEffects(rows,s);assert.equal(s.getItem(learning),"finalized");assert.equal(s.getItem(archive),next);
 const bad=settlementEffects(s);bad.setItem(archive,"x".repeat(512*1024+1));assert.throws(()=>bad.entries(),/Invalid/);
 const unrelated=settlementEffects(s);unrelated.setItem(archive,next+" ");unrelated.setItem(artifact,"x");assert.throws(()=>unrelated.entries(),/Invalid/);
});
