import assert from "node:assert/strict";
import test from "node:test";
import {LOCAL_LEARNING_KEY,LOCAL_LEARNING_MAX,beginLocalLearning,settleLocalLearning,localLearningSummary,
  localRunBuild,localTrialEnabled,setLocalTrialEnabled,compareLocalTrials,holdLocalTrial,localPartyConfigKey,localAcceptedCard} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {withProfile,runPreferences,isProfileKey,profileChanges} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
import {readFileSync} from "node:fs";
function storage(){const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),keys:()=>[...m.keys()]}}
const hero=()=>({id:"test-hero",job:"assassin",advancedJob:"assassin_cross",level:99,jobLevel:100,stats:{str:99,agi:50},talents:{"x":5},pet:"wolf",
  equipped:{armor:"armor1"},inventory:[{uid:"armor1",itemId:2367,tier:4,quality:5,refine:10,cards:[4001,4001],jewels:["b.hp.4","b.dr.4"]}],cards:{4419:2}});
const plan={stage:"ice_dun03",skills:["venom_knife","cloaking"],focus:"venom_knife",deity:"venom_knife",focusCap:30,rounds:100,distance:"melee"};
const diff={raid:null,pace:1,easy:0};
const party=localPartyConfigKey(null);
const flow={job:"assassin_cross",mode:"clear"};
const game=(round,{win=true,time=600,dps=100,deaths=0,stage="ice_dun03",difficulty=diff,config=plan}={})=>({
  stageId:stage,difficulty,time:0,_m7Q:{round,plan:{...config,stage},reviveCount:deaths},player:{dead:!win},revivesUsed:deaths,
  perksMax:{revive:0},perksLeft:{revive:0},kills:1200,
  dmgLog:new Map([["venom_knife",new Map([["physical",dps*time]])]]),_out:{win,time}
});
const card=h=>h.inventory[0].cards[0];
const api={
  managed(){return true},
  choose(h,f,s,allowed){
    if(card(h)!==4001)return null;
    const p={slot:"armor",uid:"armor1",itemId:2367,index:0,a:4001,b:4419,an:"波利",bn:"水晶龍"};
    return allowed(p)?p:null;
  },
  legal(h,p,id){return [4001,4419].includes(id)},
  socketCard(h,uid,i,id){
    const item=h.inventory.find(e=>e.uid===uid),old=item.cards[i];
    if(!(h.cards[id]>0))return "missing";
    item.cards[i]=id;h.cards[old]=(h.cards[old]||0)+1;
    if(!--h.cards[id])delete h.cards[id];return null;
  }
};
function exercise(h,s,options={},services=api,n=1){
  const g=game(n,options),initial=card(h);
  beginLocalLearning(g,h,flow,{storage:s,build:'original-'+initial,environment:"artifact-off",config:party});
  g.time=g._out.time;
  const r=settleLocalLearning(g,h,g._out.win,services,{storage:s});
  assert.equal(localRunBuild(g),'original-'+initial);
  assert.equal(settleLocalLearning(g,h,g._out.win,services,{storage:s}),null,"duplicate settlement ignored");
  return r;
}
test("passive summary starts with auto experimentation off and stays entirely outside cloud saves",()=>{
  const h=hero(),s=storage();
  const save={data:{"ro-survivors.characters.v1":[h]}};
  const before=withProfile(structuredClone(save),s),beforeRun=runPreferences(save,s);
  for(let n=1;n<=5;n++)exercise(h,s,{},api,n);
  assert.equal(card(h),4001);assert.equal(localLearningSummary(h.id,s).groups[0].n,5);
  assert.equal(localTrialEnabled(h.id,s),false);
  assert.ok(!isProfileKey(LOCAL_LEARNING_KEY));assert.deepEqual(s.keys(),[LOCAL_LEARNING_KEY]);
  assert.deepEqual(withProfile(structuredClone(save),s),before);
  assert.deepEqual(runPreferences(save,s),beforeRun);
  assert.ok(!JSON.stringify(profileChanges(before,s)).includes(LOCAL_LEARNING_KEY));
  assert.equal(localLearningSummary(h.id,s).groups[0].top[0][0],"venom_knife");
});
test("A/B alternates one owned slot, accepts only three candidates with no worse survival and no spends",()=>{
  const h=hero(),s=storage();setLocalTrialEnabled(h.id,true,s);
  for(let n=1;n<=3;n++)exercise(h,s,{},api,n);
  assert.equal(card(h),4419);assert.equal(h.cards[4001],1);assert.equal(h.cards[4419],1);
  assert.ok(holdLocalTrial(h,{plan},plan.stage,diff,s,party));
  for(let n=4;n<=8;n++){
    const candidate=card(h)===4419;
    exercise(h,s,{time:candidate?530:600,dps:candidate?120:100},api,n);
  }
  assert.equal(card(h),4419);assert.equal(h.cards[4001],1);assert.equal(h.cards[4419],1);
  const info=localLearningSummary(h.id,s);
  assert.equal(info.trial,null);assert.equal(info.results[0].status,"accept");assert.equal(info.results[0].bSamples,3);
  assert.equal(holdLocalTrial(h,{plan},plan.stage,diff,s,party),true);
  assert.equal(localAcceptedCard(h,"clear",plan.stage,plan,party,s)?.b,4419);
  assert.equal(localAcceptedCard(h,"clear","other",plan,party,s),null);
  assert.equal(localAcceptedCard(h,"clear",plan.stage,{...plan,focusCap:20},party,s),null);
  assert.equal(localAcceptedCard(h,"clear",plan.stage,plan,"other-team",s),null);
  assert.equal(localAcceptedCard(h,"clear",plan.stage,plan,party,s,"new-upstream"),null);
  assert.equal(holdLocalTrial(h,{plan},plan.stage,diff,s,party,"new-upstream"),false);
  assert.equal(holdLocalTrial(h,{plan},"another",diff,s,party),false);
  assert.equal(holdLocalTrial(h,{plan},plan.stage,{...diff,pace:2},s,party),false);
  assert.equal(holdLocalTrial(h,{plan},plan.stage,diff,s,"other-party"),false);
  assert.deepEqual(h.inventory[0].jewels,["b.hp.4","b.dr.4"]);
});
test("one failed candidate restores the baseline at the ordinary settlement and is not retried",()=>{
  const h=hero(),s=storage();setLocalTrialEnabled(h.id,true,s);
  for(let n=1;n<=3;n++)exercise(h,s,{},api,n);
  assert.equal(card(h),4419);
  assert.equal(exercise(h,s,{win:false,time:20,deaths:1},api,4),"reject");
  assert.equal(card(h),4001);assert.equal(h.cards[4419],2);assert.equal(h.cards[4001],undefined);
  assert.equal(localLearningSummary(h.id,s).results[0].status,"reject");
  for(let n=5;n<=12;n++)exercise(h,s,{},api,n);
  assert.equal(card(h),4001);assert.equal(localLearningSummary(h.id,s).trial,null);
});
test("stopping or disabling a trial restores the original at next matched normal settlement",()=>{
  const h=hero(),s=storage();setLocalTrialEnabled(h.id,true,s);
  for(let n=1;n<=3;n++)exercise(h,s,{},api,n);
  assert.equal(card(h),4419);
  setLocalTrialEnabled(h.id,false,s);
  assert.equal(exercise(h,s,{},api,4),"cancelled");
  assert.equal(card(h),4001);
  const h2=hero(),s2=storage();setLocalTrialEnabled(h2.id,true,s2);
  for(let n=1;n<=3;n++)exercise(h2,s2,{},api,n);
  exercise(h2,s2,{config:{...plan,rounds:4}},api,4);
  assert.equal(card(h2),4001,"last natural round retains baseline");
});
test("different stage, skill cap, character, difficulty, equipment and party are separated",()=>{
  const h=hero(),s=storage();setLocalTrialEnabled(h.id,true,s);
  for(let n=1;n<=2;n++)exercise(h,s,{},api,n);
  exercise(h,s,{stage:"abbey_03"},api,3);
  exercise(h,s,{difficulty:{...diff,pace:5}},api,4);
  exercise(h,s,{config:{...plan,focusCap:20}},api,5);
  assert.equal(card(h),4001);assert.equal(localLearningSummary(h.id,s).groups.length,4);
  exercise(h,s,{},api,6);assert.equal(card(h),4419);
  h.stats.str=85; // manual change: no forced rollback of manually edited configuration
  exercise(h,s,{},api,7);
  assert.equal(card(h),4419);assert.equal(localLearningSummary(h.id,s).results[0].status,"changed");
});
test("quota failure, missing candidate, protected gear and negative outcomes are safe",()=>{
  const h=hero(),s=storage();setLocalTrialEnabled(h.id,true,s);
  for(let n=1;n<=2;n++)exercise(h,s,{},api,n);
  s.setItem=()=>{throw Error("quota")};
  exercise(h,s,{},api,3);assert.equal(card(h),4001);assert.equal(h.cards[4419],2);
  const h2=hero(),s2=storage();setLocalTrialEnabled(h2.id,true,s2);delete h2.cards[4419];
  for(let n=1;n<=3;n++)exercise(h2,s2,{},api,n);
  assert.equal(card(h2),4001);
  const ref=Array.from({length:3},()=>({win:1,deaths:0,shield:0,time:100,dps:100}));
  assert.equal(compareLocalTrials(ref,ref.map(x=>({...x,time:85,deaths:1})),"clear"),"reject");
  assert.equal(compareLocalTrials(ref,ref.map(x=>({...x,time:94})),"clear"),"accept");
  assert.equal(compareLocalTrials(ref,ref.map(x=>({...x,dps:108})),"boss"),"accept");
});
test("device-wide retention is bounded even with many characters, contexts and Unicode log names",()=>{
  const s=storage();
  for(let i=0;i<300;i++){
    const h=hero();h.id="hero-"+i;
    exercise(h,s,{stage:"stage-"+i},api,1);
  }
  assert.ok(new TextEncoder().encode(s.getItem(LOCAL_LEARNING_KEY)).length<=LOCAL_LEARNING_MAX);
  assert.ok(!isProfileKey(LOCAL_LEARNING_KEY));assert.deepEqual(s.keys(),[LOCAL_LEARNING_KEY]);
});
test("real integration uses existing settlement save and does not expand cloud profile schema",()=>{
  const root=new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url);
  const main=readFileSync(new URL("build/main-B5fPZH1M.js",root),"utf8");
  const profile=readFileSync(new URL("cloud-profile.js",root),"utf8");
  const local=readFileSync(new URL("standalone-local-learning.js",root),"utf8");
  assert.match(main,/function Rw\(a,e,saleExclusions=null,localLearning=null\)/);
  assert.match(main,/if\(learn\)try\{learn\(hero,local,result\)/);
  assert.match(main,/effectRows=local\.entries\(\);[\s\S]*?buildCharacterStash\(hero,account/);
  assert.match(main,/await outfitStorage\.drainSettlementEffects/);
  assert.match(main,/const learn=!e&&autoMvp&&game\.wbRun\?\.localMvp[\s\S]*?settleLocalMvpLearning[\s\S]*?autonomousTrial:trainingTrialSnapshot[\s\S]*?!e&&fixed&&game\.wbRun\?\.localMvp[\s\S]*?!e&&!W\.wbRun\?\.localMvp&&W\._m7Q/);
  assert.match(main,/!e&&isStandaloneGame\(\)&&!en\(\)&&!W\.serverDrops&&!W\.wbRun\?\.localMvp&&W\._m7Q/);
  assert.match(main,/between&&trialTask\?\.stageChanged&&isStandaloneGame\(\)/);
  const nextStage=main.slice(main.indexOf("if(between&&trialTask?.stageChanged&&isStandaloneGame()"),main.indexOf("if((!bagChecked||traceError)"));
  assert.match(nextStage,/使用目前實際配置作為新關卡基準/);
  assert.doesNotMatch(nextStage,/adjustTrainingSockets\(/);
  assert.match(main,/const localTrialHold=genericHold\|\|preservePlan/);
  assert.doesNotMatch(profile,/ro\.device\.ai-(?:learning|recommendations)/);
  assert.doesNotMatch(local,/fetch\(|notifyCloudCheckpoint\(|saveCharacterWithStash\(/);
});

test("legacy raid accessory experiment no longer holds or overwrites the fixed policy",()=>{
  const h=hero(),s=storage();setLocalTrialEnabled(h.id,true,s);
  for(let n=1;n<=3;n++)exercise(h,s,{},api,n);
  assert.equal(card(h),4419);
  const raw=JSON.parse(s.getItem(LOCAL_LEARNING_KEY));
  const trial=raw.trials[h.id];
  trial.mode="raid";trial.slot="acc1";
  s.setItem(LOCAL_LEARNING_KEY,JSON.stringify(raw));
  assert.equal(holdLocalTrial(h,{plan},plan.stage,diff,s,party),false);
  const snapshot=structuredClone(h);
  exercise(h,s,{},api,4);
  assert.deepEqual(h,snapshot);
  assert.equal(localLearningSummary(h.id,s).trial,null);
  assert.equal(localLearningSummary(h.id,s).results[0].status,"cancelled");
});

test("card trial rejects any new revival even if damage increases",()=>{
 const old=Array.from({length:3},()=>({win:1,deaths:0,revives:0,shield:0,time:100,dps:100}));
 assert.equal(compareLocalTrials(old,old.map(x=>({...x,revives:1,time:80,dps:140})),"clear"),"reject");
});

test("Leiji evidence export reads selected character only and does not write cloud or inventory",async()=>{
 const {leijiEvidence}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
 const h=hero(),s=storage(),data={stage:"abbey_03",rounds:301};
 s.setItem("ro.custom.tools.v1.combat."+h.id,JSON.stringify([{stage:"abbey_03",win:true,dps:100}]));
 s.setItem("ro.results.v2."+h.id,JSON.stringify({stages:[data]}));
 s.setItem("ro.custom.tools.v1.combat.other",JSON.stringify([{stage:"private-other"}]));
 const before=s.keys().map(k=>[k,s.getItem(k)]),e=leijiEvidence(h,s);
 assert.equal(e.recentRuns.length,1);assert.equal(e.stageTotals[0].rounds,301);
 assert.ok(!JSON.stringify(e).includes("private-other"));assert.ok(!JSON.stringify(e).includes("armor1"));
 assert.deepEqual(s.keys().map(k=>[k,s.getItem(k)]),before);
});

test("range evidence v2 records team falls in bounded device-only groups; unknown data resets the proof",async t=>{
 const {localRangeGemEvidence}=await import("../ro-survivors-frontend-2026-12-02/standalone-local-learning.js");
 const h=hero(),s=storage(),p={...plan,stage:"abbey_03",skills:["finger_offensive"],focus:"finger_offensive",deity:"finger_offensive"};
 const flow={job:"champion",mode:"raid"},config=localPartyConfigKey({enabled:true,count:2,members:[{job:"high_priest",role:"heal"}]}),ruleset="gem-v2",tier=3;
 const options={mode:"raid",stage:"abbey_03",focus:p.focus,deity:p.deity,tier,config,ruleset,distance:p.distance};
 let now=1000;t.mock.method(Date,"now",()=>++now);
 const run=(shield,falls=0,job="high_priest")=>{
   const g=game(1,{stage:"abbey_03",difficulty:{raid:tier,pace:2},config:p});
   g.raid={teamShieldMiss:shield};g.soloSquad={members:[{job,role:"heal",falls}]};
   g.dmgLog=new Map([[p.focus,new Map([["physical",60000]])]]);
   beginLocalLearning(g,h,flow,{storage:s,config,ruleset,build:"fixture"});g.time=600;
   settleLocalLearning(g,h,true,{managed:()=>false},{storage:s,enabled:false});
 };
 for(let i=0;i<5;i++)run(0);
 let proof=localRangeGemEvidence(h,options,s)[0];assert.equal(proof.samples.length,5);assert.ok(proof.samples.every(x=>x.allyDown===0));
 const save={data:{"ro-survivors.characters.v1":[{id:h.id,job:h.job}]}};
 assert.ok(!JSON.stringify(withProfile(save,s)).includes("gemContext"));
 run(0,1);proof=localRangeGemEvidence(h,options,s)[0];assert.equal(proof.samples.at(-1).allyDown,1);
 run(undefined);proof=localRangeGemEvidence(h,options,s)[0];assert.equal(proof.invalid,true);assert.equal(proof.samples.length,0);
 for(let i=0;i<4;i++)run(0);
 proof=localRangeGemEvidence(h,options,s)[0];assert.equal(proof.samples.length,4);assert.equal(proof.invalid,false);
 run(0,0,"gypsy");const groups=localRangeGemEvidence(h,options,s);assert.equal(groups.length,2);assert.equal(groups[0].samples.length,1);assert.notEqual(groups[0].context,groups[1].context);
 assert.deepEqual(localRangeGemEvidence(h,{...options,tier:2},s),[]);
 assert.deepEqual(localRangeGemEvidence(h,{...options,config:localPartyConfigKey(null)},s),[]);
 assert.deepEqual(localRangeGemEvidence(h,{...options,deity:"advanced_palm_strike"},s),[]);
 assert.ok(new TextEncoder().encode(s.getItem(LOCAL_LEARNING_KEY)).length<=LOCAL_LEARNING_MAX);
});