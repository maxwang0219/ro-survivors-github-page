import test from 'node:test';
import assert from 'node:assert/strict';
import {profileChanges,withProfile,checkProfile,isProfileKey,rescueSettings} from '../ro-survivors-frontend-2026-12-02/cloud-profile.js';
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
for(const j of LOADOUT_JOBS)test(j.id+" four weapons, restore, unlock, stable fingerprint",async()=>{
  const a=device(),b=device(),save=make({id:"A",job:j.baseJob,look:{gender:j.gender}});
  for(const [mode,spec] of Object.entries(j.modes)){
    const dual=j.id==="assassin_cross";
    const key=dual&&mode==="raid"?"ro-survivors.raid-weapon.v1.A":"ro-survivors.weapon.v1.A."+j.id+"."+mode;
    const v=dual&&mode==="raid"?"dual":dual&&["clear","hybrid"].includes(mode)?"1265-1219":String(spec.gear.weapon[0]);
    assert.ok(isProfileKey(key));
    a.setItem(key,v);
  }
  await send(save,a,b);
  assert.deepEqual(a.rows,b.rows);
  assert.equal(rescueSettings(save,b).length,4);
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
