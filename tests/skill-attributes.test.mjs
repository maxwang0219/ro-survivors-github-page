import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import {skillAttributeInfo,skillNameWithAttribute,skillAttributeDetail,SKILL_ATTRIBUTES} from "../ro-survivors-frontend-2026-12-02/standalone-skill-attributes.js";
import {loadAuditInput} from "../scripts/check-upstream-compat.mjs";
test("every native active definition is classified by its current power source; generated files cannot drift",async()=>{
 const {skills}=await loadAuditInput();
 const active=Object.values(skills).filter(d=>d.kind==="weapon").map(d=>d.id).sort();
 assert.equal(active.length,242);
 assert.deepEqual(Object.keys(SKILL_ATTRIBUTES).sort(),active);
 for(const id of active){const row=skillAttributeInfo(id);assert.ok(row.label&&row.detail&&row.name);assert.ok(skillNameWithAttribute(id,row.name).endsWith("〔"+row.label+"〕"))}
 for(const row of Object.values(skills).filter(d=>d.kind!=="weapon"))assert.equal(skillAttributeInfo(row.id),null);
 execFileSync(process.execPath,["scripts/sync-skill-attributes.mjs","--check"],{stdio:"pipe"});
});
test("display uses native exception truth, not job labels or name-based speculation",()=>{
 const cases={acid_terror:"STR",call_homunculus:"STR",advanced_acid_bomb:"INT＋DEX",advanced_soul_rend:"INT＋DEX",advanced_martyr:"STR＋HP",advanced_sharpshot:"DEX·爆擊",ruwach:"STR／INT",tornado_kick:"STR／INT",full_moon_kick:"STR",asura_strike:"STR",advanced_reflect_shield:"反傷",frost_diver:"控制",advanced_slim_pitcher:"HP／INT治療",advanced_create_poison:"DEX·毒INT",atk_bow:"DEX",atk_rod:"INT",atk_sword:"STR",basic:"依武器",advanced_preserve:"依複製技能",advanced_deadly_poison:"輔助",hindsight:"輔助",beast_strafe:"DEX"};
 for(const [id,label] of Object.entries(cases))assert.equal(skillAttributeInfo(id)?.label,label,id);
 assert.match(skillAttributeDetail("hindsight"),/非 INT 威力.*未裝備本技能/);
 assert.match(skillAttributeDetail("asura_strike"),/未見最大或剩餘 SP/);
 assert.match(skillAttributeDetail("firebolt"),/DEX 亦縮短變動詠唱/);
 assert.match(skillAttributeDetail("double_strafe"),/STR ×1/);
 assert.equal(skillNameWithAttribute("unknown","無資料"),"無資料");
});


test("NPC and LeiJi flow classify the actual Ruwach higher-family power rather than its magic tag",async()=>{
 const {skills}=await loadAuditInput();
 const {waveAttributes,compatibleWaveSkill}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 const ctx={skillRegistry:skills},skill=skills.ruwach.create();
 assert.equal(skill.power({stats:{powerMelee:17,powerMagic:5}}),17);
 assert.equal(skill.power({stats:{powerMelee:7,powerMagic:19}}),19);
 for(const mode of ["clear","raid","boss"]){
  const report=waveAttributes(ctx,"high_priest",mode,{skill:"ruwach",skillIds:["ruwach"],primaryStats:["int"]});
  assert.equal(report.wavePower,"powerKick");
  assert.deepEqual(report.primaryStats,["str","int"]);
 }
 assert.equal(compatibleWaveSkill(ctx,"holy_light","ruwach"),true);
 assert.equal(compatibleWaveSkill(ctx,"holy_smite","ruwach"),true);
 assert.equal(compatibleWaveSkill(ctx,"acid_terror","ruwach"),true);
});


test("LeiJi stat readout distinguishes direct-hit attributes from generic cadence and survival effects",()=>{
 const src=fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
 assert.match(src,/主要（單擊）/);
 assert.match(src,/次要（傷害、詠唱、毒傷）/);
 assert.match(src,/DEX 影響雙重施放（僅適用允許重複的技能）及變動詠唱/);
 assert.match(src,/次要顯示無，不代表這些屬性沒有作用/);
});
