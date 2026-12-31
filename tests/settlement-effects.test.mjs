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
