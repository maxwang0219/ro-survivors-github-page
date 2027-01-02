import test from "node:test";import assert from "node:assert/strict";import fs from "node:fs";import vm from "node:vm";
await import("../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js");
const refs={...RO_VERIFIED_LOADOUTS,...RO_VERIFIED_ALTERNATIVES,...RO_KNIGHT_VARIANTS};
const html=fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/builds.html",import.meta.url),"utf8");
const code=html.slice(html.indexOf("const GEAR_LINK_MAP ="),html.indexOf("const AFFIX_POOLS ="));
const {link,effects,searchByJob}=vm.runInNewContext(code+"\n({link:linkGearText,effects:CARD_EFFECTS,searchByJob:REFERENCE_SEARCH_BY_JOB})",{RO_VERIFIED_LOADOUTS,RO_VERIFIED_ALTERNATIVES,RO_KNIGHT_VARIANTS});
test("all 89 verified kits' exact equipment/card IDs link to the actual source item",()=>{
 let n=0,cardN=0;
 for(const [key,row] of Object.entries(refs))for(const [slot,g] of Object.entries(row.gear)){
  const gear=link(g.name+" ＋10 T4 聖物 (#"+g.id+")");
  assert.ok(gear.includes("#equipment:"+g.id+"\""),key+"/"+slot+" "+gear);
  const cards=link(g.cards.map((id,i)=>g.cardNames[i]+" (#"+id+")").join(" ＋ "));
  assert.deepEqual([...cards.matchAll(/data-card-id="(\d+)"/g)].map(m=>Number(m[1])),g.cards,key+"/"+slot);n++;cardN+=g.cards.length;
 }
 assert.equal(n,870);assert.equal(cardN,1924);
});
test("exact IDs beat conflicting names, unknown IDs not misdirected, generic prose unchanged",()=>{
 assert.match(link("小巴風特卡片 (#4129)"),/data-card-id="4129"/);
 assert.match(link("巴風特卡片 (#4129)"),/data-card-id="4129"/);
 assert.match(link("言靈魔杖 ＋10 T4 聖物 (#1612)"),/#equipment:1612/);
 assert.doesNotMatch(link("巴風特卡片 (#999999)"),/<a /);
 assert.equal(link("旋轉的斧"),"旋轉的斧");
 assert.match(effects[4195][2],/-5%/);assert.match(effects[4129][2],/\+3 AGI.*\+1% 爆擊/);
});
test("89 profiles restore exact identity through 267 detail, stat, talent hashes",()=>{
 const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)+1));
 const ctx=vm.createContext({RO_VERIFIED_LOADOUTS,RO_VERIFIED_ALTERNATIVES,RO_KNIGHT_VARIANTS,currentId:"sniper",currentMode:"clear",currentRaid:"abyss_03",currentAssassinRaidVariant:"dual",currentAltKey:"",currentSimTier:"clear",statSimMode:"clear",statSimLevel:99,JOBS:[...new Set(Object.keys(refs).map(k=>k.split("/")[0]))].map(id=>({id})),RAID_BUILDS:{abyss_03:{},abbey_03:{}},URLSearchParams,location:{hash:""},history:{replaceState:()=>{}},setView(v){ctx.view=v},loadStatPreset(){}});
 vm.runInContext(section("function measuredAlternativeEntries(","function petReferenceFor(")+section("function verifiedKitFor(","function verifiedConfig(")+section("function talentFlowMode(","function setView(")+section("function applyHash(){","\napplyHash();"),ctx);
 const reset=()=>Object.assign(ctx,{currentId:"sniper",currentMode:"clear",currentRaid:"abyss_03",currentAssassinRaidVariant:"dual",currentAltKey:"",currentSimTier:"clear",statSimMode:"clear"});
 for(const [key,row]of Object.entries(refs)){
  const [id,mode,stage,variant]=key.split("/"),alt=!Object.hasOwn(RO_VERIFIED_LOADOUTS,key);
  for(const view of ["detail","stats","talents"]){
   reset();Object.assign(ctx,{currentId:id,currentMode:mode,currentRaid:mode==="raid"?stage:"abyss_03",currentAssassinRaidVariant:variant==="dual"?"dual":"katar",currentAltKey:alt?key:"",currentSimTier:mode,statSimMode:mode});
   const hash=ctx.profileHash(view);reset();ctx.location.hash=hash;ctx.applyHash();
   assert.equal(ctx.view,view,key);assert.equal(ctx.verifiedKitFor(id,mode),row,key+" "+view+" "+hash);
   if(mode==="raid")assert.equal(ctx.currentRaid,stage,key);if(alt)assert.equal(ctx.currentAltKey,key,key);
  }
 }
 reset();ctx.location.hash="#stats/sniper/raid/abbey_03?kit=champion%2Fboss%2Finvestigate";ctx.applyHash();
 assert.equal(ctx.currentAltKey,"");assert.equal(ctx.verifiedKitFor("sniper","raid"),refs["sniper/raid/abbey_03"]);
});
test("all 89 talent labels display actual selected skills and honest evidence vintage",()=>{
 const ctx=vm.createContext({});vm.runInContext(html.slice(html.indexOf("function referenceEvidenceLabel("),html.indexOf("function verifiedSimulatorTree(")),ctx);
 let revised=0,exact=0;
 for(const [key,row]of Object.entries(refs)){
  assert.equal(ctx.referenceSkillText(row,{slots5:["WRONG"]}),row.skills.map(id=>row.skillNames[id]||id).join(" ＋ "),key);
  const label=ctx.referenceEvidenceLabel(row);
  if(row.balanceRevision||row.rollRevision||row.talentRevision||row.weaponPlan){assert.match(label,/未完整實戰|不等同完整驗證/,key);revised++;}
  else{assert.match(label,/已驗證參考.*歷史版本/,key);exact++;}
 }
 assert.equal(revised+exact,89);assert.ok(revised>0&&exact>0);
 assert.match(html,/const slotsText = referenceSkillText\(ref,modeObj\)/);
 assert.match(html,/專注／Lv20 神祇："\+ref.focusName\+"｜"\+referenceEvidenceLabel\(ref\)/);
});
test("all current canonical gear and card names searchable across 17 jobs",()=>{
 for(const [key,row]of Object.entries(refs)){
  const txt=searchByJob.get(key.split("/")[0]);assert.ok(txt.includes(row.focusName.toLowerCase()),key);
  for(const g of Object.values(row.gear)){assert.ok(txt.includes(g.name.toLowerCase()),key);for(const card of g.cardNames)assert.ok(txt.includes(card.toLowerCase()),key+" "+card);}
 }
 assert.equal(searchByJob.size,17);assert.match(html,/REFERENCE_SEARCH_BY_JOB.get\(j.id\)/);
});
