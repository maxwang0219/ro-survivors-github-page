import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import {SKILL_ATTRIBUTES} from "../ro-survivors-frontend-2026-12-02/standalone-skill-attributes-data.js";
import "../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js";
const data={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
const fixture=JSON.parse(fs.readFileSync(new URL("./fixtures/verified-main-rolls.json",import.meta.url),"utf8"));
const primary={powerMelee:["str"],powerRanged:["dex"],powerMagic:["int"],powerHybrid:["int","dex"],powerKick:["str","int"]};
test("all 89 reference kits / 870 equipped pieces have actual direct formula main, except weapon-dependent basic",()=>{
 let total=0,basic=0;
 for(const [profile,row] of Object.entries(data))for(const [slot,g] of Object.entries(row.gear)){
  total++;
  if(g.affix==="basic"){basic++;continue}
  const req=primary[SKILL_ATTRIBUTES[g.affix]?.power];
  assert(req,profile+"/"+slot+"/"+g.affix+" native direct skill formula required");
  assert(g.roll.some(a=>req.includes(a.stat)&&a.value===4),profile+"/"+slot+" actual +4 main required");
 }
 assert.equal(Object.keys(data).length,89);assert.equal(total,870);assert.equal(basic,1);
});
test("59 exact confirmed corrections preserve group4, a legal existing secondary, +20% skill and add +4CD without duplicate attributes",()=>{
 const marked=new Set();
 for(const ch of fixture.changed){
  const row=data[ch.profile],g=row.gear[ch.slot];
  assert.equal(g.id,ch.itemId);assert.equal(g.affix,ch.skill);assert.deepEqual(g.roll,ch.newRoll);
  assert(ch.oldRoll.every(x=>!ch.requiredMain.includes(x.stat)),"original was confirmed missing all actual main");
  assert(ch.newRoll[0].value===4&&ch.requiredMain.includes(ch.newRoll[0].stat));
  assert.equal(ch.newRoll[1].stat,ch.retainedSecondary);
  assert(ch.oldRoll.slice(0,2).some(a=>a.stat===ch.retainedSecondary&&a.value===4));assert(row.secondary.includes(ch.retainedSecondary));
  assert.deepEqual(g.roll[2],{stat:"cd",value:.04});assert.deepEqual(g.roll[3],ch.oldRoll[3]);assert.equal(new Set(g.roll.map(x=>x.stat)).size,4);
  assert(row.rollRevision.slots.includes(ch.slot));assert.equal(row.metrics.beforeMainAttributeChange,true);
  assert.match(row.summary,/修訂後尚未實戰.*修訂前歷史紀錄/);
  marked.add(ch.profile+"/"+ch.slot);
 }
 assert.equal(marked.size,59);assert.equal(new Set(fixture.changed.map(x=>x.profile)).size,17);
 assert.equal(fixture.changed.filter(x=>x.addedCooldown).length,50);
 for(const [profile,row]of Object.entries(data))for(const slot of row.rollRevision?.slots??[])assert(marked.has(profile+"/"+slot));
});
test("Martyr's ten Holy Cross STR fallback and weapon-dependent basic are untouched",()=>{
 assert.equal(fixture.exceptions.length,10);assert.equal(fixture.conditional.length,1);
 for(const ex of fixture.exceptions){assert.deepEqual(data[ex.profile].gear[ex.slot].roll,ex.roll);assert.equal(ex.affix,"holy_cross");assert.equal(ex.focus,"advanced_martyr")}
 for(const ex of fixture.conditional)assert.deepEqual(data[ex.profile].gear[ex.slot].roll,ex.roll);
});
