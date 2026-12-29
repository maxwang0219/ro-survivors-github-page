import test from "node:test";
import assert from "node:assert/strict";
import {displayFlowLabel,kitModes} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {resumeSkills} from "../ro-survivors-frontend-2026-12-02/ui-session.js";
import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
import {readRecentLoadouts} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
import {withProfile,profileChanges} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
import {encodeCloud,checkedCloud,fingerprint} from "../ro-survivors-frontend-2026-12-02/cloud-state.js";
const old="大型"+"副本推圖流",name="特殊副本推圖流";
test("raid display labels preserve job, stage, variant and user-named presets",()=>{
 assert.equal(LOADOUT_JOBS.length,17);
 assert.equal(kitModes.raid,name);
 for(const job of LOADOUT_JOBS){
  assert.deepEqual(Object.keys(job.modes).sort(),["boss","clear","hybrid","raid"]);
  assert.ok(job.modes.raid.label.startsWith(name));
  const record={kind:"apply-builtin",job:job.id,mode:"raid",label:job.name+" · "+old+"（深淵湖 3F） · 雙短劍毒刃"};
  const raw=JSON.stringify([record,{...record,kind:"apply-custom"}]);
  const [builtin,custom]=readRecentLoadouts({storage:{getItem:()=>raw}});
  assert.equal(displayFlowLabel(builtin),record.label.replace(old,name).replace("深淵湖 3F","深淵湖地下洞穴"));
  assert.equal(displayFlowLabel(custom),record.label);
  assert.equal(displayFlowLabel({...record,label:job.modes.raid.label}),job.modes.raid.label);
  assert.equal(displayFlowLabel({...record,label:old.slice(0,-1)}),name);
  assert.deepEqual(builtin,record);
  const plan={mode:"raid",label:old,stage:"abbey_03",skills:job.modes.raid.skillIds,focus:job.modes.raid.skill,deity:job.modes.raid.deity};
  const before=structuredClone(plan);
  assert.deepEqual(resumeSkills({plan},null).plan,{...before,label:name});
  assert.deepEqual(plan,before);
 }
});
test("cloud round trip keeps the raid key, stage, skills and dual weapon lock",async()=>{
 const save={data:{"ro-survivors.characters.v1":[{id:"A",level:90,job:"assassin",record:{runs:2,totalKills:6}}],"ro-survivors.account.v1":{inventory:[],kafra:9}}};
 const entries=new Map([["ro.custom.tools.v1.flow.A",JSON.stringify({jobId:"assassin_cross",mode:"raid"})],["ro-survivors.raid-weapon.v1.A","dual"],["leiji.plan.v1.A",JSON.stringify({stage:"abbey_03",skills:["venom_knife"],focus:"venom_knife",deity:"venom_knife",strategy:"crowd"})]]);
 const device=m=>({getItem:k=>m.get(k)??null});
 const {payload,hash}=await encodeCloud(withProfile(save,device(entries)),JSON.parse,"iPhone");
 const verified=await checkedCloud(payload,JSON.parse);
 const restored=new Map(profileChanges(verified,device(new Map())));
 assert.deepEqual(restored,entries);
 assert.equal(await fingerprint(withProfile(save,device(restored))),hash);
});

import {raidArmor,stageBuild,raidVariant} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
test("raid armor stays locked across stages, weapon variants and future raids",()=>{
 for(const job of LOADOUT_JOBS){
  for(const stage of ["abyss_03","abbey_03","future"]){
   for(const dual of job.id==="assassin_cross"?[0,1]:[0]){
    const variant=raidVariant(job,dual);
    const build=stageBuild(variant,"raid",stage);
    const spec=build.modes.raid;
    assert.equal(spec.cards.armor[0],4386);
    assert.deepEqual(spec.skillIds,variant.modes.raid.skillIds);
    if(stage==="abbey_03"){assert.equal(spec.cards.armor[1],4299);assert.match(spec.label,/無名島修道院/)}
    if(stage==="abyss_03")assert.deepEqual(spec.cards.armor,[4386,4099]);
   }
  }
  assert.deepEqual(job.modes.raid.cards.armor,[4386,4099]);
  assert.equal(stageBuild(job,"boss","abbey_03"),job);
 }
 assert.deepEqual(raidArmor([4299,4386]),[4386,4299]);
 assert.deepEqual(raidArmor([4099,4417]),[4386,4099]);
});
