import test from "node:test";
import assert from "node:assert/strict";
import {createLocalMvpRun,localMvpBalance} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss.js";
import {BOSSES,WORLD_BOSS_PACE} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";
import {LOCAL_LEARNING_KEY,LOCAL_LEARNING_MAX,localPartyConfigKey,localMvpEvidenceStage,localMvpGemContext,localMvpTrainingContext,localBrainEvidence,
  beginLocalMvpLearning,settleLocalMvpLearning,recordLocalMvpDamage,beginLocalLearning,settleLocalLearning,
  gemEvidenceContext,localGemEvidence,localGemTrial,recordGemDecision}
  from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {withProfile,isProfileKey} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
const storage=()=>{const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const focus="asura_strike",skills=[focus,"advanced_investigate","advanced_zen","fury","advanced_palm_strike"];
const hero=(id="boss-fixture")=>({id,job:"monk",advancedJob:"champion",level:99,jobLevel:100,spec:1,secondarySpec:2,
  stats:{str:99,agi:53,vit:80,int:1,dex:1,luk:1},talents:{"monk.1.x":1},sealedSkills:[],pet:null,mount:null,
  equipped:{head_top:"item"},inventory:[{uid:"item",itemId:5038,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:focus,value:.2}],cards:[4001,4001],jewels:["o.crit.4","o.critDmg.4"]}]});
const config=localPartyConfigKey(null),ruleset="mvp-native-test",environment='["artifact-off",{},"pet-off"]';
const plan=(key="maya")=>({stage:localMvpEvidenceStage(key),skills:skills.slice(),focus,deity:focus,focusCap:30,distance:"auto"});
function fixture(key="maya",opts={}){
 const run=createLocalMvpRun(key,{random:()=>.5,pace:[2,3,5].includes(opts.difficulty?.pace)?opts.difficulty.pace:WORLD_BOSS_PACE}),party=opts.party,difficulty={pace:WORLD_BOSS_PACE,easy:0,bank:0,...opts.difficulty};
 run.balance=localMvpBalance(1+(party?.members?.length??0),key);
 Object.assign(run.balance,opts.balance);
 const game={wbRun:run,stageId:BOSSES[key].stage,difficulty,soloSquad:party,time:10,player:{dead:false},revivesUsed:0,
    perksMax:{revive:0},perksLeft:{revive:0},slots:skills.slice(),runItems:{skillDeity:()=>({item:focus,vals:[1]})},
    // Deliberately massive unrelated total combat/mob damage, never used for boss proof.
    dmgLog:new Map([[focus,new Map([["mob",1e12]])]])};
 return {run,game,plan:opts.plan||plan(key),config:opts.config||config,environment:opts.environment||environment,ruleset:opts.ruleset||ruleset};
}
const exact=f=>localMvpGemContext({bossKey:f.run.bossKey,balance:f.run.balance,plan:f.plan,difficulty:f.game.difficulty,soloSquad:f.game.soloSquad},f);
const scope=f=>({mode:"boss",stage:localMvpEvidenceStage(f.run.bossKey),focus,deity:focus,context:exact(f)});
function begin(h,s,f){
 const context=beginLocalMvpLearning(f.game,h,{fixed:true,plan:f.plan,environment:f.environment,config:f.config,ruleset:f.ruleset,storage:s});
 assert.equal(context,exact(f));return context;
}
function finish(h,s,f,{win=true,time=110,observed=f.environment,deferDone=false,damage=10000,custom}={}){
  if(damage!==null)recordLocalMvpDamage(f.game,{bossKey:f.run.bossKey,damage,source:focus});
  custom?.(f);
  if(win){f.run.complete();f.run.victoryGameSeconds=time;f.game.time=time+25}
  else{f.run.ended="dead";f.game.player.dead=true;f.game.time=time}
  return settleLocalMvpLearning(f.game,h,win,{fixed:true,plan:f.plan,environment:observed,config:f.config,ruleset:f.ruleset,storage:s,deferDone});
}
test("context exact boss identity, difficulty, balance, fixed plan, native team and environment; no ordinary map substitution",()=>{
 const f=fixture("maya");
 assert.equal(localMvpEvidenceStage("maya"),"local-mvp:maya");assert.equal(localMvpEvidenceStage("phreeoni"),"local-mvp:phreeoni");
 assert.equal(localMvpEvidenceStage("doppelganger"),null);assert.match(exact(f),/^[0-9a-f]{16}$/);
 assert.notEqual(exact(f),exact(fixture("phreeoni")));
 for(const balance of [{hp:16},{attack:6},{defense:3}])assert.notEqual(exact(f),exact(fixture("maya",{balance})));
 assert.equal(exact(fixture("maya",{balance:{count:2}})),null);
 assert.equal(exact(fixture("maya",{difficulty:{pace:1}})),null);
 assert.notEqual(exact(f),exact(fixture("maya",{difficulty:{bank:1}})));
 assert.notEqual(exact(f),exact(fixture("maya",{plan:{...plan(),focusCap:20}})));
 assert.equal(exact(fixture("maya",{plan:{...plan(),stage:"local-mvp:phreeoni"}})),null);
 assert.notEqual(exact(f),exact(fixture("maya",{environment:"artifact-on"})));
 assert.notEqual(exact(f),exact(fixture("maya",{ruleset:"new-balance"})));
 const party={selfTank:false,members:[{job:"champion",role:"attack",stance:false,falls:0,build:{kit:"boss",skill:focus,deity:focus,ids:skills,c:hero("virtual")}}]};
 const team=fixture("maya",{party,config:localPartyConfigKey({enabled:true,count:2,members:[{job:"champion",role:"attack"}]})});
 assert.match(exact(team),/^[0-9a-f]{16}$/);assert.notEqual(exact(team),exact(f));
 const other=structuredClone(party);other.members[0].build.kit="safe";
 assert.notEqual(exact(team),exact(fixture("maya",{party:other,config:team.config})));
 const unknown=structuredClone(party);delete unknown.members[0].build;
 assert.equal(exact(fixture("maya",{party:unknown,config:team.config})),null);
});
test("real personal boss HP damage is separated from mob/teammates and overkill source lower bound; uses victory time, never loot",()=>{
 const h=hero(),s=storage(),f=fixture();begin(h,s,f);
 assert.equal(recordLocalMvpDamage(f.game,{bossKey:"phreeoni",damage:1e9,source:focus}),false);
 assert.equal(recordLocalMvpDamage(f.game,{bossKey:"maya",damage:1000,source:focus}),true);
 assert.equal(recordLocalMvpDamage(f.game,{bossKey:"maya",damage:600,source:"other",member:{mid:1}}),true);
 // Raw parts 100+50, effective loss only 60. Attribution known lower bound 10 to focus, remainder unknown.
 assert.equal(recordLocalMvpDamage(f.game,{bossKey:"maya",damage:60,parts:[[focus,100],["provoke",50]]}),true);
 assert.equal(recordLocalMvpDamage(f.game,{bossKey:"maya",damage:40,source:null}),true);
 const r=finish(h,s,f,{damage:null,time:110,deferDone:true});
 assert.ok(r);assert.equal(r.time,100);assert.equal(r.bossDamage,1100);assert.equal(r.squadDamage,600);assert.equal(r.dps,11);
 assert.equal(r.unattributed,90);assert.ok(r.top.some(([id,pct])=>id===focus&&pct===91));
 assert.equal(r.win,1);assert.equal(r.kills,1);assert.equal(r.deaths,0);assert.equal(r.revives,0);
 assert.equal(localGemEvidence(h,scope(f),s)[0].samples.length,1);
 // Same physical settlement cannot count twice, even if durability preparation is retried.
 assert.equal(settleLocalMvpLearning(f.game,h,true,{fixed:true,plan:f.plan,environment:f.environment,config:f.config,ruleset:f.ruleset,storage:s,deferDone:true}),null);
 assert.equal(localGemEvidence(h,scope(f),s)[0].samples.length,1);
});
test("native fixed-plan proof rejects ordinary/online/unspawned and incomplete deity/skill or unknown outcome",()=>{
 const h=hero(),s=storage(),f=fixture();
 assert.equal(beginLocalMvpLearning(f.game,h,{fixed:false,plan:f.plan,environment:f.environment,config:f.config,ruleset:f.ruleset,storage:s}),null);
 const ordinary=fixture();ordinary.game.wbRun.localMvp=false;
 assert.equal(beginLocalMvpLearning(ordinary.game,h,{fixed:true,plan:ordinary.plan,environment,config,ruleset,storage:s}),null);
 const online=fixture();online.game.coop={};
 assert.equal(beginLocalMvpLearning(online.game,h,{fixed:true,plan:online.plan,environment,config,ruleset,storage:s}),null);
 const wrongMap=fixture();wrongMap.game.stageId="sograt_desert";
 assert.equal(beginLocalMvpLearning(wrongMap.game,h,{fixed:true,plan:wrongMap.plan,environment,config,ruleset,storage:s}),null);
 for(const mutate of [
   x=>{x.game.slots.pop()},x=>{x.game.runItems.skillDeity=()=>null},x=>{x.game.revivesUsed=undefined}
 ]){
   const x=fixture();begin(h,s,x);assert.equal(finish(h,s,x,{custom:mutate}),null);
   assert.equal(localGemEvidence(h,scope(x),s)[0].invalid,true);
 }
 const short=fixture();begin(h,s,short);assert.equal(finish(h,s,short,{time:20}),null);
 const mismatch=fixture();begin(h,s,mismatch);assert.equal(finish(h,s,mismatch,{observed:"artifact expired"}),null);
 assert.equal(localGemEvidence(h,scope(mismatch),s)[0].invalid,true);
 const bad=fixture();begin(h,s,bad);recordLocalMvpDamage(bad.game,{bossKey:"maya",damage:NaN,source:focus});
 assert.equal(finish(h,s,bad),null);assert.equal(localGemEvidence(h,scope(bad),s)[0].invalid,true);
});
test("real native failed local boss counts loss; false success flag and ambiguous termination cannot prove",()=>{
 const h=hero(),s=storage(),f=fixture();begin(h,s,f);
 const r=finish(h,s,f,{win:false});
 assert.ok(r);assert.equal(r.win,0);assert.equal(r.deaths,1);assert.equal(r.kills,0);
 const x=fixture();begin(h,s,x);recordLocalMvpDamage(x.game,{bossKey:"maya",damage:2000,source:focus});
 x.game.time=100;x.run.ended="time";
 assert.equal(settleLocalMvpLearning(x.game,h,true,{fixed:true,plan:x.plan,environment,config,ruleset,storage:s}),null);
 assert.ok(localGemEvidence(h,scope(x),s)[0].invalid);
});
test("ordinary Leiji generic stage cannot add local MVP proof and cross-boss runs never mix",()=>{
 const h=hero(),s=storage(),f=fixture(),fake={stageId:localMvpEvidenceStage("maya"),difficulty:{pace:2},_m7Q:{plan:f.plan},time:0,player:{dead:false},revivesUsed:0,kills:2,
   dmgLog:new Map([[focus,new Map([["mob",99999]])]])};
 assert.equal(gemEvidenceContext(fake,{environment,config,ruleset}),null);
 beginLocalLearning(fake,h,{job:"champion",mode:"boss"},{storage:s,environment:"legacy",gemEnvironment:environment,config,ruleset});
 fake.time=100;settleLocalLearning(fake,h,true,{managed:()=>false},{storage:s,gemEnvironment:environment});
 assert.deepEqual(localGemEvidence(h,scope(f),s),[]);
 for(let nr=0;nr<5;nr++){const x=fixture("maya");begin(h,s,x);finish(h,s,x)}
 const other=fixture("phreeoni");begin(h,s,other);finish(h,s,other);
 assert.equal(localGemEvidence(h,scope(f),s)[0].samples.length,5);
 assert.equal(localGemEvidence(h,scope(other),s)[0].samples.length,1);
});
test("one-gem receipt requires five native same-boss samples and five fresh candidate samples; rollback on context switch",()=>{
 const h=hero(),s=storage(),base="o.crit.4",candidate="o.cd.4",scopeM=scope(fixture("maya"));
 for(let nr=0;nr<5;nr++){const x=fixture("maya");begin(h,s,x);finish(h,s,x)}
 h.inventory[0].jewels[0]=candidate;
 const move={gemAction:"start",slot:"head_top",i:0,base,key:candidate,...scopeM};
 assert.equal(recordGemDecision(h,move,s),true);
 const receipt=localGemTrial(h,{focus,deity:focus},s);assert.ok(receipt);
 for(let nr=0;nr<4;nr++){const x=fixture("maya");begin(h,s,x);finish(h,s,x,{damage:12000})}
 assert.equal(recordGemDecision(h,{...move,gemAction:"accept"},s),false);
 const other=fixture("phreeoni");begin(h,s,other);finish(h,s,other,{damage:12000});
 assert.equal(recordGemDecision(h,{...move,gemAction:"accept"},s),false);
 const last=fixture("maya");begin(h,s,last);finish(h,s,last,{damage:12000});
 assert.equal(recordGemDecision(h,{...move,gemAction:"accept"},s),true);
 assert.equal(localGemTrial(h,{focus,deity:focus},s).status,"accepted");
 // The manager uses the receipt to restore on changed actual encounter, not ordinary profile.
 assert.notEqual(scope(other).context,receipt.context);
 h.inventory[0].jewels[0]=base;assert.equal(recordGemDecision(h,{...move,gemAction:"rollback",key:base},s),true);
 assert.equal(localGemTrial(h,{focus,deity:focus},s),null);
 assert.ok(new TextEncoder().encode(s.getItem(LOCAL_LEARNING_KEY)).length<=LOCAL_LEARNING_MAX);
 assert.equal(isProfileKey(LOCAL_LEARNING_KEY),false);assert.ok(!JSON.stringify(withProfile({data:{}},s)).includes("local-mvp:maya"));
});

test("autonomous MVP snapshot is keyed by boss, pace and full resolved kit; deity can change independently",async()=>{
  const {nativeLeijiBattleSnapshot}=await import("../ro-survivors-frontend-2026-12-02/standalone-leiji-native-trial.js");
  const h=hero(),f=fixture(),opts={environment:f.environment,config:f.config,ruleset:f.ruleset,account:"1234567890abcdef",generation:"isolated",authorized:true,manualOverride:false,locked:false,mode:"boss"};
  f.game._m7Q={plan:f.plan};const base=nativeLeijiBattleSnapshot(f.game,h,opts);assert.ok(base);assert.equal(base.stage,"local-mvp:maya");assert.equal(base.bossKey,"maya");
  const change={...f.plan,deity:skills[1]};f.game._m7Q.plan=change;
  const candidate=nativeLeijiBattleSnapshot(f.game,h,opts);assert.ok(candidate);assert.notEqual(candidate.context,base.context);assert.equal(candidate.common,base.common);
  const fast=fixture("maya",{difficulty:{pace:5}});fast.game._m7Q={plan:fast.plan};const b=nativeLeijiBattleSnapshot(fast.game,h,opts);assert.ok(b);assert.notEqual(b.common,base.common);
  assert.equal(nativeLeijiBattleSnapshot({...f.game,wbRun:null},h,opts),null);
  assert.equal(nativeLeijiBattleSnapshot(f.game,h,{...opts,mode:"clear"}),null);
  const bad={...f.game,difficulty:{...f.game.difficulty,pace:3}};
  assert.equal(localMvpTrainingContext(bad,opts),null);
});

test("native RNG miss preserves the last five complete local MVP samples without counting the miss",()=>{
 const h=hero(),s=storage(),base=fixture();
 for(let n=0;n<5;n++){const x=fixture();begin(h,s,x);finish(h,s,x)}
 const miss=fixture();begin(h,s,miss);assert.equal(finish(h,s,miss,{custom:x=>x.game.slots.pop()}),null);
 const retained=JSON.parse(s.getItem(LOCAL_LEARNING_KEY)).gemGroups.find(g=>g.stage==="local-mvp:maya");
 assert.equal(retained.samples.length,5);assert.equal(retained.invalid,true);
 const next=fixture();begin(h,s,next);finish(h,s,next);
 assert.equal(localGemEvidence(h,scope(base),s)[0].samples.length,6);
});

test("MVP baseline survives round cap or display-only changes, not combat policy",()=>{
 const f=fixture();f.game._m7Q={plan:{...f.plan,rounds:6,viewMode:4}};
 const a=localMvpTrainingContext(f.game,f);assert.ok(a);
 f.game._m7Q.plan.rounds=200;f.game._m7Q.plan.viewMode=2;
 const b=localMvpTrainingContext(f.game,f);assert.deepEqual(b,a);
 f.game._m7Q.plan.focusCap=30===f.plan.focusCap?20:30;
 const c=localMvpTrainingContext(f.game,f);assert.notEqual(c.common,a.common);assert.notEqual(c.context,a.context);
});
