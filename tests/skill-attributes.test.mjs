import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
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
 const cases={acid_terror:"STR",call_homunculus:"STR",advanced_acid_bomb:"INT＋DEX",advanced_soul_rend:"INT＋DEX",advanced_martyr:"STR＋HP",advanced_sharpshot:"DEX·爆擊",ruwach:"STR／INT",tornado_kick:"STR／INT",full_moon_kick:"STR",asura_strike:"STR",advanced_reflect_shield:"反傷",frost_diver:"控制",advanced_slim_pitcher:"HP／INT治療",advanced_create_poison:"DEX·毒INT",atk_bow:"DEX",atk_rod:"INT",atk_sword:"STR",basic:"依武器",advanced_preserve:"依複製技能",advanced_deadly_poison:"輔助",beast_strafe:"DEX"};
 for(const [id,label] of Object.entries(cases))assert.equal(skillAttributeInfo(id)?.label,label,id);
 assert.match(skillAttributeDetail("asura_strike"),/未見最大或剩餘 SP/);
 assert.match(skillAttributeDetail("firebolt"),/DEX 亦縮短變動詠唱/);
 assert.match(skillAttributeDetail("double_strafe"),/STR ×1/);
 assert.equal(skillNameWithAttribute("unknown","無資料"),"無資料");
});
