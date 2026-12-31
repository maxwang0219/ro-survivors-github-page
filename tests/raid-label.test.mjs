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
  assert.deepEqual(Object.keys(job.modes).sort(),["boss","clear","raid"]);
  assert.ok(job.modes.raid.label.startsWith(name));
  const record={kind:"apply-builtin",job:job.id,mode:"raid",label:job.name+" · "+old+"（深淵湖 3F） · 雙短劍毒刃"};
  const customRecord={...record,kind:"apply-custom",slot:0};
  const raw=JSON.stringify([record,customRecord,{...customRecord,slot:1}]);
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
    if(stage==="abbey_03")assert.match(spec.label,/無名島修道院/);
    const source=stage==="abbey_03"&&!dual?variant.raidStages?.[stage]?.armor:variant.modes.raid.cards.armor;
    assert.deepEqual(spec.cards.armor,raidArmor(source||variant.modes.raid.cards.armor));
    const verified=globalThis.RO_VERIFIED_LOADOUTS[job.id+"/raid/"+stage+(dual?"/dual":"")];
    if(verified)assert.equal(verified.gear.armor.cards[0],4386);
   }
  }
  assert.deepEqual(job.modes.raid.cards.armor,raidArmor(job.modes.raid.cards.armor));
  assert.equal(stageBuild(job,"boss","abbey_03"),job);
 }
 assert.deepEqual(raidArmor([4299,4386]),[4386,4299]);
 assert.deepEqual(raidArmor([4099,4417]),[4386,4099]);
});

import {raidLoss,raidExit,raidWarning,raidRecord,raidSpell,squadIncoming,planTeam,scoreParty} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {raidBlue,scoringProfile} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
test("raid: independent wards, spell break, resistance and clock cooldown",()=>{
 const game={time:1},ext={magicWardChance:.05,spellBreakChance:.08,magicResist:.1},m={build:{stats:{ext}},hp:1000,max:1000};
 const hit=(v,magic=true)=>squadIncoming(game,m,100,null,false,magic,()=>v);
 assert.equal(hit(.01),0);assert.equal(hit(1),0);assert.equal(hit(1,false),100);
 game.time=3.1;assert.equal(hit(.06),0);assert.equal(hit(1),90);
 ext.clockGuard=.4;m.max=400;assert.equal(hit(1),54);assert.equal(hit(1),90);
 game.time+=8;assert.equal(hit(1),54);
});
test("raid: intersecting telegraphs hit each virtual member once per spell",()=>{
 let hits=0;
 const g={raid:{},soloSquad:{members:[1,2,3].map(mid=>({mid,x:mid,hp:10,hit(n,b,magic){assert.equal(n,20);assert.ok(magic);hits++}}))}};
 const spell=raidSpell(g,{damage:10},2,()=>{});
 for(let i=0;i<2;i++)spell.raidImpact(2,(radius,x)=>x<=radius);
 assert.equal(hits,2);
});
test("raid: warning expiry, different exits, pools and portal priority",()=>{
 const p={x:0,y:0},g={_m7Q:{},raid:{state:{}},time:0,player:p},boss={def:{boss:"mini"}};
 raidWarning(g,boss,90,2,(radius,x,y)=>Math.hypot(x,y)<radius);
 const go=(pos,i)=>raidExit(g,pos,0,0,()=>true,i);
 const a=go(p,0),b=go({...p},1);
 assert.ok(Math.hypot(...a)>=90);assert.notDeepEqual(a,b);
 g.time=3;assert.equal(go(p,0),undefined);
 g.raid.pools=[p];g.script={raidPools:{radius:60}};assert.ok(go(p,0));
 g.raid.state.gateAt=10;assert.equal(go(p,0),undefined);
});
test("raid: loss sources, missing legacy rows, squad adaptation and stages",()=>{
 const boss={def:{boss:"mvp"}},g={_m7Q:{},raid:{boss},stats:{maxHp:100}};
 raidLoss(g,{},3,false);raidLoss(g,{def:{boss:"mini"}},45,true);raidLoss(g,null,5,false,true);
 assert.deepEqual(raidRecord([{}, {rx:g.raidLosses}]),[1,1,1,1,1,1]);
 const h={n:5,deaths:3,style:"防禦",rx:[0,1,2,2,2,2]};
 assert.deepEqual(raidBlue(["b.dr.4","b.hp.4"],"armor","raid","star_gladiator",h),["b.dr.4","b.dr.4"]);
 let n=0;
 for(const j of LOADOUT_JOBS)for(const stage of ["abyss_03","abbey_03"])for(let count=1;count<=5;count++){
   const options={stage,raid:true,difficulty:"固定"};
   const cfg=planTeam({strategy:"auto",enabled:count>1,count,members:[]},j,"raid",options).config;
   const party=scoreParty(cfg);
   assert.equal(party.count,count);
   const a=scoringProfile("raid",cfg,h),b=scoringProfile("raid",cfg,null);
   assert.ok(a.move>b.move&&a.magic>b.magic&&a.life>b.life);
   if(count>1){
     const rows=Array.from({length:5},(_,i)=>({auto:true,job:j.id,mode:"raid",stage,squad:count,party:party.key,teamMode:"auto",cardDifficulty:"固定",seconds:20,at:1000-i,rx:[0,0,1,0,1,0]}));
     const picked=planTeam(cfg,j,"raid",{...options,rows});
     assert.match(picked.reason,/毒池/);
     assert.doesNotMatch(planTeam(cfg,j,"raid",{...options,stage:"other",rows}).reason,/毒池/);
   }
   n++;
 }
 assert.equal(n,170);
});

import {raidSkillReview} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
import {rankSealOptions,autoPickSkillSeals,raidSealKeep} from "../ro-survivors-frontend-2026-12-02/ui-session.js";

test("raid seals protect the effective five, priest support and manual pins",()=>{
 const base=["kunai","huuma","shuriken","mirror_image","lightning_strike"],selected=[...base.slice(0,4),"flaming_petals"];
 const pool=[...base,"flaming_petals"],raid={mode:"raid"};
 assert.deepEqual(autoPickSkillSeals(pool,selected,1,{protectedIds:raidSealKeep(raid,pool,selected,base)}),["lightning_strike"]);
 assert.equal(raidSealKeep(raid,pool,selected.slice(0,4),base),base);
 assert.equal(raidSealKeep({mode:"clear"},pool,selected,base),base);
 const opts=["benedictio","heal","holy_smite","holy_light","decrease_agi","blessing"];
 const order=rankSealOptions(opts,{...raid,starts:["benedictio"],style:"防禦",rx:[0,0,2,2,0,2]});
 assert.deepEqual(order.slice(0,3).sort(),["decrease_agi","holy_light","holy_smite"]);
 assert.equal(rankSealOptions(opts,{...raid,pins:["holy_light"]})[0],"holy_light");
});
test("raid review keeps up to five legal skills and links deity, focus and compatible gems across 170 parties",()=>{
 let checked=0;
 for(const j of LOADOUT_JOBS)for(const stage of ["abbey_03","abyss_03"])for(let count=1;count<=5;count++){
  const job=stageBuild(j,"raid",stage),base=job.modes.raid;
  const allowed=new Map([...base.skillIds,"heal","benedictio"].map(id=>[id,{deity:true}]));
  const party={enabled:count>1,count,members:[{role:"heal"},{role:"tank"},{role:"strike"},{role:"aid"}]};
  const ctx={scoringParty:party,flowSkills:()=>allowed,skillJewels:{lookup:()=>({dmg:true,utils:["haste","area"]})}};
  const spec={...base,calibration:{samples:5,tuned:{},shares:{bowling_bash:.35,grand_cross:.35,advanced_palm_strike:.35,axe_tornado:.35}}};
  const h={n:5,rx:[0,1,2,2,0,3],style:"防禦"};
  const next=raidSkillReview(ctx,{},job,spec,h);
  assert.equal(next.skill,next.deity);
  assert.ok(next.skillIds.includes(next.deity));
  assert.equal(new Set(next.skillIds).size,next.skillIds.length);assert.ok(next.skillIds.length>=1&&next.skillIds.length<=5);
  assert.equal(raidSkillReview(ctx,{},job,spec,{...h,n:4}),spec);
  if(j.id==="high_priest"){
    assert.ok(next.skillIds.includes("heal"));
    assert.ok(raidSkillReview(ctx,{sealedSkills:["heal","benedictio"]},job,spec,h).skillIds.includes("advanced_gloria"));
  }
  if(["lord_knight","paladin","champion","whitesmith"].includes(j.id)){
    const wave=raidSkillReview(ctx,{},job,spec,{...h,rx:[3,0,0,0,0,0]});
    assert.equal(wave.skill,base.skill);assert.equal(wave.deity,base.skill);
    assert.equal(next.skill,base.skill);
    assert.ok(Object.values(wave.calibration.tuned).flat().every(key=>key.split(".")[1]===wave.skill));
    allowed.get(wave.skill).deity=false;
    assert.equal(raidSkillReview(ctx,{},job,spec,{...h,rx:[3,0,0,0,0,0]}).skill,base.skill);
  }
  checked++;
 }
 assert.equal(checked,170);
});


test("raid separates priest amplification from self care and respects seals",()=>{
 const job=LOADOUT_JOBS.find(j=>j.id==="high_priest"),base=job.modes.raid;
 const spec={...base,calibration:{samples:5,shares:{}}};
 const ctx={scoringParty:{enabled:true,count:2,members:[{role:"heal"}]},stats:()=>({critChance:.98}),flowSkills:()=>new Map([...base.skillIds,"heal","benedictio"].map(k=>[k,{deity:true}]))};
 const h={n:5,deaths:0,style:"攻擊"};
 const run=()=>raidSkillReview(ctx,{},job,spec,h);
 assert.ok(run().skillIds.includes("benedictio"));
 ctx.stats=()=>({critChance:.6});assert.ok(run().skillIds.includes("advanced_gloria"));
 h.rx=[0,1,2,0,0,3];h.deaths=3;assert.ok(run().skillIds.includes("heal"));
 ctx.storage={getItem:()=> '["heal"]'};assert.ok(run().skillIds.includes("advanced_gloria"));
});
test("raid learns net health cost, unique targets, boss immunity and party coverage",()=>{
 function run(id,shares,rx,metrics,heal=false,n=5){
  const job=LOADOUT_JOBS.find(j=>j.id===id),base=job.modes.raid;
  const spec={...base,calibration:{samples:5,shares}};
  const ctx={scoringParty:{enabled:heal,count:2,members:[{role:"heal"}]},flowSkills:()=>new Map(base.skillIds.map(k=>[k,{deity:true}]))};
  const h={n:5,rx,deaths:rx[0]+rx[2]};
  return raidSkillReview(ctx,{},job,spec,h,Array.from({length:n},()=>({pulseStats:metrics})));
 }
 const quiet=[0,0,0,0,0,0],boss=[0,0,2,0,0,2];
 assert.equal(run("paladin",{},quiet,{hpBalance:12}).skill,"grand_cross");
 assert.equal(run("paladin",{},quiet,{hpBalance:-5}).skill,"grand_cross");
 assert.equal(run("paladin",{},boss,{hpBalance:-2},true).skill,"grand_cross");
 for(const [job,k] of [["clown","advanced_tarot"],["gypsy","advanced_tarot"],["gunslinger","desperado"],["star_gladiator","solar_burst"],["high_wizard","advanced_gravity"]]){
  const stats={raid:{[k]:38}};
  assert.equal(run(job,{[k]:.33},quiet,stats).skill,k);
  assert.notEqual(run(job,{[k]:.33},quiet,stats,false,4).skill,k);
  assert.notEqual(run(job,{[k]:.33},boss,stats).skill,k);
 }
 assert.equal(run("professor",{},boss,{}).skill,"advanced_soul_burn");
 assert.match(run("ninja",{},boss,{}).calibration.skillReason,/分身/);
});

test("raid duplicate card reservations use real stock, never owner entitlement",async()=>{
 const {raidArmor,verifyCardStock}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
 assert.deepEqual(raidArmor([4386,4386]),[4386,4299]);
 const cards={armor:[4386,4386]}; // Explicit manual requests may still stack cards; stock checks remain valid.
 const arm={uid:"a",cards:[4386,4054]},other={uid:"b",cards:[4386,null]};
 const hero={equipped:{armor:"a"},inventory:[arm,other],cards:{}};
 const check=(old={},holder=null)=>verifyCardStock({isOwner:true,unequipHolder:()=>holder},hero,cards,old,{cards});
 const snapshot=structuredClone(hero);
 assert.throws(()=>check(),/#4386.*缺 1 張.*其他裝備/);
 assert.throws(()=>check({armor:"b"},"foreign"),/#4386/);
 assert.deepEqual(hero,snapshot);
 check({armor:"b"});
 other.locked=true;
 assert.throws(()=>check({armor:"b"}),/#4386/);
 hero.cards[4386]=1;
 check();
 arm.cardLocked=true;
 assert.throws(()=>check(),/鎖定/);
 arm.cards=[4386];
 assert.throws(()=>check(),/卡槽不足/);
});
