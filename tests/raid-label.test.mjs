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
