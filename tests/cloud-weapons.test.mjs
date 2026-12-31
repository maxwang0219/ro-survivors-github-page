import test from 'node:test';
import assert from 'node:assert/strict';
import {profileChanges,withProfile,checkProfile,isProfileKey,rescueSettings,FLOW_DUAL_WEAPON_IDS} from '../ro-survivors-frontend-2026-12-02/cloud-profile.js';
import {encodeCloud,checkedCloud,fingerprint} from '../ro-survivors-frontend-2026-12-02/cloud-state.js';
import {LOADOUT_JOBS} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js';
function device(){
  const rows=new Map();
  return {rows,getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v)};
}
const roster="ro-survivors.characters.v1",account="ro-survivors.account.v1";
const make=(...heroes)=>({data:{[roster]:heroes.map(h=>({level:90,record:{runs:2,totalKills:6},...h})),[account]:{inventory:[],kafra:9}}});
async function send(save,a,b){
  const src=withProfile(save,a);
  const {payload,hash}=await encodeCloud(src,JSON.parse,"iPhone");
  const verified=await checkedCloud(payload,JSON.parse);
  for(const [k,v] of profileChanges(verified,b))b.setItem(k,v);
  assert.equal(await fingerprint(withProfile(save,b)),hash);
}
for(const j of LOADOUT_JOBS)test(j.id+" three weapons, restore, unlock, stable fingerprint",async()=>{
  const a=device(),b=device(),save=make({id:"A",job:j.baseJob,look:{gender:j.gender}});
  for(const [mode,spec] of Object.entries(j.modes)){
    const dual=j.id==="assassin_cross";
    const key=dual&&mode==="raid"?"ro-survivors.raid-weapon.v1.A":"ro-survivors.weapon.v1.A."+j.id+"."+mode;
    const v=dual&&mode==="raid"?"dual":dual&&["clear"].includes(mode)?"1265-1219":String(spec.gear.weapon[0]);
    assert.ok(isProfileKey(key));
    a.setItem(key,v);
  }
  await send(save,a,b);
  assert.deepEqual(a.rows,b.rows);
  assert.equal(rescueSettings(save,b).length,3);
  for(const k of a.rows.keys())a.setItem(k,"auto");
  await send(save,a,b);
  assert.deepEqual(a.rows,b.rows);
  assert.equal(withProfile(save,b).customV1.length,1);
});
test("independent raid settings, old backups and strict input",async()=>{
  const a=device(),b=device(),save=make({id:"A",job:"assassin"},{id:"B",job:"assassin"});
  const k="ro-survivors.raid-weapon.v1.";
  a.setItem(k+"A","dual");a.setItem(k+"B","katar");a.setItem(k+"C","dual");
  b.setItem("ro-survivors.weapon.v1.A.assassin_cross.boss","1262");
  assert.deepEqual(profileChanges(save,b),[]);
  const packed=withProfile(save,a);
  assert.equal(packed.customV1.length,2);
  for(const [key,v] of profileChanges(packed,b))b.setItem(key,v);
  assert.equal(b.getItem(k+"A"),"dual");assert.equal(b.getItem(k+"B"),"katar");assert.equal(b.getItem(k+"C"),null);
  assert.equal(b.getItem("ro-survivors.weapon.v1.A.assassin_cross.boss"),"1262");
  for(const v of [["weapons","A",[null,null,null,"1262"]],["weapons","Z",[null,null,null,"dual"]],["weapons","B",["malformed"]]]){
    assert.throws(()=>checkProfile({...save,customV1:[v]}));
  }
  a.setItem(k+"A","bad");const bad=[];
  assert.equal(withProfile(save,a,bad).customV1.length,1);assert.equal(bad.length,1);
});

import {retireMixedFlow} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
test("retired flow is removed on device without reassigning a hero or changing other records",()=>{
 const dev=device(),prefix="ro.custom.tools.v1.",flow=prefix+"flow.A",kit=prefix+"squad.A",pref="ro-survivors.weapon.v1.A.assassin_cross.";
 const members=[{job:"sniper",role:"strike",kit:"hybrid",manualKit:true},{job:"creator",role:"aid",kit:"boss",manualKit:true}];
 const team={enabled:true,count:3,members,locks:[true,true],manual:{stance:false,members}};
 const old={jobId:"assassin_cross",mode:"hybrid"},keep={jobId:"sniper",mode:"raid"};
 const data={[kit]:team,[flow]:old,["leiji.loadout.v1.A"]:old,[prefix+"combat.A"]:[old,keep],[prefix+"analysis.A"]:[[0,1,1,"推圖打王兼顧流","",""],[1,2,2,"特殊副本推圖流","",""]],[prefix+"flow.B"]:keep,["ro-survivors.loadout-recent.v1"]:[{kind:"apply-builtin",mode:"hybrid"},{kind:"apply-custom",label:"兼顧流"}]};
 for(const [k,v] of Object.entries(data))dev.setItem(k,JSON.stringify(v));
 dev.setItem(pref+"hybrid","1265-1219");dev.setItem(pref+"boss","1262");
 const storage={...dev,get length(){return dev.rows.size},key:i=>[...dev.rows.keys()][i],removeItem:k=>dev.rows.delete(k)};
 retireMixedFlow(storage);const snapshot=[...dev.rows];retireMixedFlow(storage);assert.deepEqual([...dev.rows],snapshot);
 for(const k of [flow,"leiji.loadout.v1.A",pref+"hybrid"])assert.equal(dev.getItem(k),null);
 assert.equal(dev.getItem(pref+"boss"),"1262");assert.equal(dev.getItem(prefix+"flow.B"),JSON.stringify(keep));
 assert.deepEqual(JSON.parse(dev.getItem(prefix+"combat.A")),[keep]);
 assert.equal(JSON.parse(dev.getItem(prefix+"analysis.A")).length,1);
 assert.equal(JSON.parse(dev.getItem("ro-survivors.loadout-recent.v1"))[0].kind,"apply-custom");
 const result=JSON.parse(dev.getItem(kit));assert.equal(result.manual.members[0].kit,"auto");assert.deepEqual(result.members[1],members[1]);assert.deepEqual(result.locks,team.locks);
});
test("legacy cloud weapons retain boss and raid positions without importing retired AI records",async()=>{
 const dev=device(),save=make({id:"A",job:"assassin"}),base="ro-survivors.weapon.v1.A.assassin_cross.";
 const old={...save,customV1:[["weapons","A",["1265-1219","1219-1219","1262","dual"]],["flow","A",{jobId:"assassin_cross",mode:"hybrid"}],["combat","A",[{dps:1,sums:[],mode:"hybrid"},{dps:2,sums:[],mode:"raid"}]]]};
 const original=JSON.stringify(old);
 for(const [k,v] of profileChanges(old,dev))dev.setItem(k,v);
 assert.equal(JSON.stringify(old),original);
 assert.equal(dev.getItem(base+"clear"),"1265-1219");assert.equal(dev.getItem(base+"boss"),"1262");assert.equal(dev.getItem("ro-survivors.raid-weapon.v1.A"),"dual");
 assert.ok(!JSON.stringify(withProfile(save,dev)).includes("hybrid"));assert.equal(dev.getItem("ro.custom.tools.v1.flow.A"),null);
 await send(save,dev,device());
});

test("all current dual NPC weapon pairs fit the existing cloud row, preserving exact hands",async()=>{
 const a=device(),b=device(),save=make({id:"A",job:"assassin"}),
 key="ro-survivors.weapon.v1.A.assassin_cross.clear";
 for(const left of FLOW_DUAL_WEAPON_IDS)for(const right of FLOW_DUAL_WEAPON_IDS){
   const v=left+"-"+right,recovery=[];a.setItem(key,v);
   const packed=withProfile(save,a,recovery);assert.equal(recovery.length,0);
   assert.deepEqual(packed.customV1,[["weapons","A",[v,null,null]]]);
   await send(save,a,b);assert.equal(b.getItem(key),v);
 }
 for(const v of ["1265-1222","1-2","1135-1228-1234","1135- 1219"]){
   assert.throws(()=>checkProfile({...save,customV1:[["weapons","A",[v,null,null]]]}));
 }
});
