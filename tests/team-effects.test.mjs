import test from "node:test";
import assert from "node:assert/strict";
import {squadIncoming,squadRecover,squadBonuses,squadBuff,squadRoll,squadEnqueue,squadTick,squadReset} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {applyWeaponCrit} from "../ro-survivors-frontend-2026-12-02/standalone-stealth.js";
import {withProfile,profileChanges} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
test("temporary crit scales once with katar and rolls per segment",()=>{
  const v={critChance:.32};
  applyWeaponCrit(v,"assassin","atk_katar");
  assert.equal(v.critChance,.64);
  assert.equal(squadRoll(v,.1,3,()=>.85),0);
  assert.equal(squadRoll(v,.1,3,()=>.83),3);
  const rolls=[.3,.65,.95];
  assert.equal(squadRoll(v,0,3,()=>rolls.pop()),1);
  assert.equal(squadRoll(v,.25,5,()=>.999),5);
});
test("distinct buffs coexist and a recast refreshes only its own source",()=>{
  const m={};
  squadBuff(m,"a",{damage:.2},3);squadBuff(m,"b",{damage:.1,crit:.2},5);
  squadBuff(m,"a",{damage:.3},4);
  assert.equal(squadBonuses(m,2).damage,.4);
  assert.equal(squadBonuses(m,4).damage,.1);
  assert.equal(squadBonuses(m,5).crit,undefined);
});
test("per-member pulses refresh without stacking, cancel on death and obey a bound",()=>{
  const a={hp:1},b={hp:1};let v=0;
  for(let i=0;i<5;i++)squadEnqueue(a,0,.5,3,()=>v++,"dot");
  squadEnqueue(b,0,.5,2,()=>v++,"dot");
  squadTick(a,.3);assert.equal(v,0);
  squadTick(a,.5);squadTick(b,.5);assert.equal(v,2);
  b.hp=0;squadTick(b,1);squadTick(a,1);assert.equal(v,3);
  for(let i=0;i<200;i++)squadEnqueue(a,2,1,5,()=>true);
  assert.equal(a.tasks.length,96);
});
test("resets belong to the triggering member and obey the cooldown gate",()=>{
  const m={build:{rotation:[{id:"back_stab"},{id:"detecting"}]},ready:[8,7]};
  squadReset(m,2,"back_stab");assert.deepEqual(m.ready,[2,7]);
  m.ready[0]=10;squadReset(m,2.5,"back_stab");assert.equal(m.ready[0],10);
  squadReset(m,3,"back_stab");assert.equal(m.resets,2);
});
test("old and new compact performance records restore in one profile",()=>{
  const rows=[[],[3,2,1]].map(fields=>({dps:10,sums:[],kitLog:[["sniper","strike","raid",0,500,0,...fields]]}));
  const key="ro.custom.tools.v1.combat.A",save={data:{"ro-survivors.characters.v1":[{id:"A"}]}};
  const pack=withProfile(save,{getItem:k=>k===key?JSON.stringify(rows):null});
  assert.deepEqual(profileChanges(pack,{getItem:()=>null}),[[key,JSON.stringify(rows)]]);
});
test("drain cap is per member and resets after one simulated second",()=>{
  const m={hp:20,max:100,build:{stats:{lifesteal:.8,ext:{}}}};
  squadRecover(m,0,50,2);squadRecover(m,.8,50,2);assert.equal(m.hp,23);
  squadRecover(m,1,50,1);assert.equal(m.hp,26);
  m.hp=0;squadRecover(m,2,50,1);assert.equal(m.hp,0);
});
test("guard avoids direct hits, not hits with no attacker, and expires",()=>{
  const m={hp:30,max:100,build:{stats:{ext:{xmasLowHpGuard:.1}}}};
  squadBuff(m,"parry",{autoguard:1},2);
  assert.equal(squadIncoming({time:0},m,100,{def:{}},false),0);
  assert.equal(squadIncoming({time:1},m,100,null,false),90);
  assert.equal(squadIncoming({time:2},m,100,{def:{}},false),90);
});
