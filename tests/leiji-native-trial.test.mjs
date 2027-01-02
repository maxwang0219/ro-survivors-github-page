import assert from "node:assert/strict";
import {prepareLeijiTrialReceipt} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-trial.js";
import test from "node:test";
import {nativeLeijiProtection,nativeLeijiFlowLock,nativeLeijiBattleSnapshot,nativeLeijiSettlementOutcome,runLeijiNativeTrialPreflight} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-trial.js";
import {localLeijiHash,localPartyConfigKey,beginLocalLearning,settleLocalLearning,localLeijiTrial,localLeijiRejected,localBrainEvidence,localLearningEvidence,localLeijiRecommendation,exactGemBuild,LOCAL_LEARNING_KEY,LOCAL_RECOMMENDATION_KEY,LOCAL_RECOMMENDATION_MAX} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {settlementEffects,effectsStillCurrent,replaySettlementEffects} from "../ro-survivors-frontend-2026-12-02/settlement-effects.js";
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))}};
const account=localLeijiHash(["account",1]),ruleset="native",mode="raid",stage="abbey_03",config=localPartyConfigKey(null),environment="native-gem-env";
const settings={account,generation:"task-g1",mode,environment,config,ruleset,authorized:true,manualOverride:false,locked:false};
const permission={autonomous:true,safeBoundary:true,allowTrials:true,generation:settings.generation};
const hero=()=>({id:"h",job:"monk",advancedJob:"champion",level:99,jobLevel:100,spec:1,secondarySpec:2,stats:{str:99,agi:50,vit:65,int:1,dex:1,luk:1},talents:{"monk.1.x":1},sealedSkills:[],pet:null,mount:null,
 inventory:[{uid:"a",itemId:5038,tier:4,quality:5,refine:10,affixes:[],cards:[],jewels:["o.crit.4"]},{uid:"b",itemId:5039,tier:4,quality:5,refine:10,affixes:[],cards:[],jewels:["o.crit.4"]}],equipped:{head_top:"a"},cards:{}});
const plan={stage,skills:["finger_offensive","advanced_zen"],focus:"finger_offensive",deity:"finger_offensive",focusCap:30,rounds:50};
const game=()=>({stageId:stage,_m7Q:{plan:structuredClone(plan),round:1},difficulty:{raid:3,pace:1},state:"playing",teamStarted:1000,time:0,player:{dead:false},revivesUsed:0,perksMax:{revive:0},perksLeft:{revive:0},raid:{teamShieldMiss:0},kills:50,dmgLog:new Map([[plan.focus,new Map([["physical",60000]])]])});
const inspect=h=>nativeLeijiBattleSnapshot(game(),h,{...settings,locked:!!h.locked,manualOverride:!!h.manual});
const candidate=h=>({...structuredClone(h),equipped:{head_top:"b"}});
const draftProof=(draft,restoreRef={uid:"a"})=>({draft,snapshot:inspect(draft),restoreRef,legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true});
const adapter={inspect,prepare:h=>draftProof(candidate(h)),restore:(h,r)=>{h.equipped.head_top=r.uid;return draftProof(h)}};
const proposal=h=>({id:"equip-b",type:"equipment",changes:1,beforeBuild:inspect(h).build,afterBuild:inspect(candidate(h)).build,legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,model:{provenance:"native-model",ruleset,context:inspect(h).common,gain:{dps:.2}}});
function settle(h,s,dps=100,deaths=0,protection={}){
 const g=game(),begun=nativeLeijiBattleSnapshot(g,h,{...settings,...protection});
 beginLocalLearning(g,h,{job:"champion",mode},{storage:s,gemEnvironment:environment,config,ruleset,autonomousTrial:begun});
 g.state="over";g.time=600;g.revivesUsed=deaths;g.dmgLog.set(plan.focus,new Map([["physical",dps*600]]));
 const nativeOutcome=nativeLeijiSettlementOutcome(g,nativeLeijiBattleSnapshot(g,h,{...settings,...protection}),{hero:h,outcome:{loot:[]},result:{received:new Map()},now:121000,atomic:true});
 settleLocalLearning(g,h,true,{managed:()=>false},{storage:s,deferDone:true,gemEnvironment:environment,nativeOutcome});
}
test("native snapshot exact account, authority, plan, lock, anchor; settlement counts only actual retained T4 gear and never guesses shields",()=>{
 const h=hero(),g=game(),s=inspect(h);
 assert.ok(s);assert.equal(inspect(candidate(h)).common,s.common);assert.notEqual(inspect(candidate(h)).anchor,s.anchor);
 assert.equal(nativeLeijiBattleSnapshot(g,h,{...settings,authorized:false}),null);
 assert.equal(nativeLeijiBattleSnapshot(g,h,{...settings,locked:undefined}),null);
 g.state="over";
 const out=nativeLeijiSettlementOutcome(g,s,{hero:h,outcome:{loot:[{id:5038,tier:4},{id:5039,tier:4}]},result:{received:new Map([[0,"a"]])},now:121000,atomic:true});
 assert.deepEqual({loot:out.loot,lootUnit:out.lootUnit,elapsed:out.elapsed},{loot:1,lootUnit:"retained-t4-gear",elapsed:120});
 assert.equal(out.shieldSeen,undefined);
 h.cards[4001]=2;const mixed=nativeLeijiSettlementOutcome(g,s,{hero:h,outcome:{loot:[{id:5038,tier:4}],cards:[4001,4001],jewels:["g.str.4","r.bash.4"]},result:{received:new Map([[0,"a"]])},now:121000,atomic:true,parseJewel:key=>({color:key[0]})});
 assert.equal(mixed.loot,4);assert.equal(mixed.lootUnit,"retained-t4-gear+cards+green-jewels");

 const invalid=nativeLeijiSettlementOutcome(g,s,{hero:h,outcome:{loot:[{id:5038,tier:4}]},result:{received:new Map([[0,"b"]])},now:0,atomic:true});
 assert.equal(invalid.loot,undefined);assert.equal(invalid.elapsed,undefined);
 assert.equal(nativeLeijiSettlementOutcome(g,s,{atomic:false}),undefined);
});
test("preflight commit stages receipt atomically; failure, authority drift, manual override cannot mutate native hero or local learning",async()=>{
 let h=hero();const s=storage();for(let i=0;i<5;i++)settle(h,s);
 const base=s.getItem(LOCAL_LEARNING_KEY);
 let authorized=true,commits=0;
 const args=()=>({hero:h,account,storage:s,permission,adapter,makeOverlay:settlementEffects,active:()=>authorized,readCurrent:()=>h,candidate:proposal(h)});
 const failed=await runLeijiNativeTrialPreflight({...args(),commit:async p=>{commits++;assert.ok(p.validate());assert.ok(p.effects.length);return false}});
 assert.equal(failed.reason,"cas-failed");assert.equal(s.getItem(LOCAL_LEARNING_KEY),base);assert.equal(h.equipped.head_top,"a");
 const stale=await runLeijiNativeTrialPreflight({...args(),commit:async p=>{authorized=false;assert.equal(p.validate(),false);return false}});
 assert.equal(stale.reason,"cas-failed");assert.equal(s.getItem(LOCAL_LEARNING_KEY),base);authorized=true;
 const commit=async p=>{if(!p.validate()||!effectsStillCurrent(p.effects,s))return false;if(p.draft)h=p.draft;replaySettlementEffects(p.effects,s);return true};
 const started=await runLeijiNativeTrialPreflight({...args(),commit});assert.equal(started.action,"start");assert.equal(h.equipped.head_top,"b");assert.ok(localLeijiTrial(h,{account},s));
 const exported=localLearningEvidence(h.id,s).autonomousTrial;
 assert.equal(exported.type,"equipment");assert.equal(exported.baselineCount,5);assert.equal(exported.sampleCount,0);
 for(const field of ["token","account","hero","before","after","restoreRef","candidateId"])assert.ok(!Object.hasOwn(exported,field));
 settle(h,s,120,1);
 const reverted=await runLeijiNativeTrialPreflight({...args(),commit});assert.equal(reverted.action,"rollback");assert.equal(h.equipped.head_top,"a");assert.equal(localLeijiTrial(h,{account},s),null);
});

test("locked or manually selected builds retain diagnostic evidence without authorizing a trial",async()=>{
 for(const protection of [{locked:true},{manualOverride:true}]){
  const h=hero(),s=storage();for(let i=0;i<5;i++)settle(h,s,100,1,protection);
  const snap=nativeLeijiBattleSnapshot(game(),h,{...settings,...protection});
  const query={mode,stage,focus:plan.focus,deity:plan.deity,account,common:snap.common,context:snap.context,ruleset,build:snap.build};
  assert.equal(localBrainEvidence(h,query,s)[0].samples.length,0);
  const observed=localBrainEvidence(h,{...query,includeProtected:true},s)[0];
  assert.equal(observed.samples.length,5);assert.ok(observed.samples.every(x=>x.protectedEvidence===true&&x.nativeExact===true));
  const exported=localLearningEvidence(h.id,s).gemGroups[0].samples;
  assert.ok(exported.every(x=>x.protectedEvidence&&x.scopeVerified));
  assert.ok(exported.every(x=>!Object.hasOwn(x,"accountScope")&&!Object.hasOwn(x,"commonScope")));
  const protectedAdapter={...adapter,inspect:x=>nativeLeijiBattleSnapshot(game(),x,{...settings,...protection})};
  let commits=0;
  const result=await runLeijiNativeTrialPreflight({hero:h,account,storage:s,permission,adapter:protectedAdapter,makeOverlay:settlementEffects,active:()=>true,readCurrent:()=>h,candidate:proposal(h),commit:async()=>{commits++;return true}});
  assert.equal(result.reason,"manual-or-locked");assert.equal(commits,0);
  for(let i=0;i<5;i++)settle(h,s);
  assert.equal(localBrainEvidence(h,query,s)[0].samples.length,5);
  assert.ok(localBrainEvidence(h,query,s)[0].samples.every(x=>x.protectedEvidence!==true));
 }
});

test("a protected item does not block unrelated slots; lock changes invalidate its exact anchor",()=>{
 const h=hero();h.inventory.push({uid:"shield",itemId:2110,tier:4,quality:5,refine:10,cards:[],jewels:[],affixes:[],safe:true});h.equipped.shield="shield";
 const a=nativeLeijiProtection(h);assert.equal(a.locked,false);assert.equal(a.protectedCount,1);assert.ok(a.protection);
 const b=candidate(h);b.equipped.shield="shield";assert.deepEqual(nativeLeijiProtection(b),a);
 const before=nativeLeijiBattleSnapshot(game(),h,{...settings,...a}),after=nativeLeijiBattleSnapshot(game(),b,{...settings,...nativeLeijiProtection(b)});
 assert.equal(before.common,after.common);assert.equal(before.locked,false);
 const changed=structuredClone(h);changed.inventory.find(x=>x.uid==="shield").safe=false;
 const c=nativeLeijiProtection(changed);assert.equal(c.locked,false);assert.equal(c.protectedCount,0);assert.notEqual(nativeLeijiBattleSnapshot(game(),changed,{...settings,...c}).anchor,before.anchor);
 assert.equal(nativeLeijiProtection(h,new Set(["shield"])).locked,true);
 const foreign=structuredClone(h);foreign.inventory.find(x=>x.uid==="shield").owner="different-hero";assert.equal(nativeLeijiProtection(foreign).locked,true);
 const missing=structuredClone(h);missing.inventory=missing.inventory.filter(x=>x.uid!=="shield");assert.equal(nativeLeijiProtection(missing).locked,true);
});

// Reproduce a valid equipment nomination being overwritten by an ineligible
// six-stat nomination under shield-only risk, at the fifth-round boundary.
test("native preflight dry-run policy preserves an eligible candidate when another family fails",()=>{
 const h=hero(),before=inspect(h),after=inspect(candidate(h));
 const baseline={...before,provenance:"native-exact",invalid:false,samples:Array.from({length:5},(_,i)=>({evidenceRun:String(i+1).repeat(16),win:1,time:600,deaths:0,revives:0,shield:i===0?1:0,allyDown:0,dps:100}))};
 const p={...proposal(h),model:{provenance:"native-panel",ruleset,context:before.common,panel:{axis:"focusMod:dmg",gain:.08,safety:{hp:0,ehp:0,dr:0}}}};
 const wrong={...p,type:"stats",model:{...p.model,panel:{axis:"panelEhp",gain:.15,statVerified:true,safety:{hp:0,ehp:0,dr:0,flee:0,regen:0,crit:0}}}};
 const eligible=proposal=>!!prepareLeijiTrialReceipt({proposal,before,after,baseline,restoreRef:{uid:"a"},permission,token:"0000000000000000",now:1});
 assert.equal(eligible(p),true);assert.equal(eligible(wrong),false);
 let pending=p;if(eligible(wrong))pending=wrong;assert.equal(pending.type,"equipment");
 assert.equal(!!prepareLeijiTrialReceipt({proposal:p,before,after,baseline:{...baseline,samples:baseline.samples.slice(0,4)},restoreRef:{uid:"a"},permission,token:"0000000000000000",now:1}),false);
});

test("a selected NPC alternative or edited skill plan protects only skills; exact prior observations authorize an unrelated reversible trial",async()=>{
 const h=hero(),device=storage(),g=game();
 for(const [session,rec] of [[{manualSkills:true},null],[{plan:{editedSkills:true}},null],[{}, {manualPick:true}]]){
   assert.equal(nativeLeijiFlowLock(session,rec),false);
 }
 assert.equal(nativeLeijiFlowLock({},{}),false);assert.equal(nativeLeijiFlowLock({plan:{lockSkills:true}},{}),true);
 for(let i=0;i<5;i++)settle(h,device,100,0,{manualOverride:true});
 const lockedPlan=x=>nativeLeijiBattleSnapshot(game(),x,{...settings,flowLocked:true});
 const before=lockedPlan(h),after=lockedPlan(candidate(h));
 assert.equal(before.manualOverride,false);assert.equal(before.flowLocked,true);
 assert.notEqual(before.anchor,inspect(h).anchor);assert.equal(before.common,inspect(h).common);
 const query={...before,includeProtected:true};
 const baseline=localBrainEvidence(h,query,device)[0];assert.equal(baseline.samples.length,5);
 const p=proposal(h),mk=(type,shot=after)=>prepareLeijiTrialReceipt({proposal:{...p,type,...(type==="flow"?{completeFlow:true}:{}),afterBuild:shot.build},before,after:shot,baseline,restoreRef:{uid:"a"},permission,token:"0000000000000000",now:1});
 for(const type of ["equipment","card","gem","stats","pet","flow"])assert.ok(mk(type),type);
 assert.equal(mk("flow",{...after,context:"cccccccccccccccc"}),null,"manual plan cannot be changed by flow trial");
 const lockedAdapter={...adapter,inspect:lockedPlan,prepare:x=>({...draftProof(candidate(x)),snapshot:lockedPlan(candidate(x))})};
 let mounted=h;
 const result=await runLeijiNativeTrialPreflight({hero:h,account,storage:device,permission,adapter:lockedAdapter,makeOverlay:settlementEffects,active:()=>true,readCurrent:()=>mounted,candidate:p,commit:async({draft,effects,validate})=>{assert.ok(validate());replaySettlementEffects(effects,device);mounted=draft;return true}});
 assert.equal(result.action,"start");assert.equal(mounted.equipped.head_top,"b");assert.equal(localLeijiTrial(mounted,{account},device).before.flowLocked,true);
});

test("NPC feedback only prioritizes matching stage, ruleset, difficulty and team, and rejects other accounts",()=>{
 const h=hero(),s=storage(),base={hero:h.id,account,level:h.level,jobLevel:h.jobLevel,build:inspect(h).build,common:inspect(h).common,mode,stage,ruleset,at:Date.now()-100,skills:plan.skills,focus:plan.focus,deity:plan.deity,stats:h.stats,talents:h.talents,gear:[{slot:"head_top",uid:"a",itemId:5038,tier:4,quality:5,refine:10,affixes:[],cards:[],jewels:["o.crit.4"]}],team:[],baseline:{runs:5},confirmed:{runs:10,wins:10,deaths:0,down:0,shield:0},difficulty:3,teamConfig:config};
 const other={...base,at:Date.now(),difficulty:2,teamConfig:localPartyConfigKey({enabled:true,count:2,members:[{job:"high_priest",role:"heal"}]})};
 s.setItem(LOCAL_LEARNING_KEY,JSON.stringify({v:1,settings:{},groups:[],trials:{},results:[],recommendations:[other,base]}));
 const q={account,mode,stage,ruleset,difficulty:3,teamConfig:config};
 const match=localLeijiRecommendation(h,q,s);assert.equal(match.matchedContext,true);assert.equal(match.difficulty,3);
 const leveled=localLeijiRecommendation({...h,level:h.level+1},q,s);assert.equal(leveled.matchedContext,false);assert.equal(leveled.staleReason,"level");
 assert.equal(localLeijiRecommendation({...h,jobLevel:h.jobLevel-1},q,s).matchedContext,false);
 assert.equal(localLeijiRecommendation(h,{...q,difficulty:1},s).matchedContext,false);
 const previous=localLeijiRecommendation(h,{...q,ruleset:"new-upstream"},s);assert.equal(previous.matchedContext,false);assert.equal(previous.staleReason,"ruleset");
 assert.equal(localLeijiRecommendation(h,{...q,account:"0000000000000000"},s),null);
});

import {learnedLeijiOutfit,prepareLearnedLeijiOutfit} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
test("NPC learned recommendation mounts the exact owned kit only, without minting stock or overriding locks",()=>{
 const h=hero();h.inventory.push({uid:"weapon",itemId:1813,tier:4,quality:5,refine:10,affixes:[],cards:[],jewels:[]});h.equipped.weapon="weapon";
 const row={hero:h.id,level:h.level,jobLevel:h.jobLevel,spec:h.spec,secondarySpec:h.secondarySpec,stats:h.stats,talents:h.talents,focus:plan.focus,deity:plan.deity,skills:plan.skills,pet:null,build:exactGemBuild(h,plan.focus,plan.deity),gear:Object.entries(h.equipped).map(([slot,uid])=>({slot,...h.inventory.find(i=>i.uid===uid)}))};
 const ctx={itemsRegistry:{5038:{slot:"head_top"},5039:{slot:"head_top"},1813:{slot:"weapon"}},parseJewel:k=>({color:k.split(".")[0]}),colorFits:(color,slot)=>color==="o"&&slot==="head_top",skillJewels:{official:{canUse:()=>true}},statRules:{min:1,max:99,left:()=>0},equipItem:(draft,uid,slot)=>{draft.equipped[slot]=uid;return true},talentSelection:()=>[],validateTalents:entries=>Object.fromEntries(entries),flowSkills:()=>new Map(plan.skills.map(id=>[id,{deity:true}]))};
 const edited=structuredClone(h);edited.equipped.head_top="b";
 const after=learnedLeijiOutfit(ctx,edited,row);assert.ok(after);assert.equal(after.equipped.head_top,"a");assert.deepEqual(edited.inventory,after.inventory);assert.equal(edited.equipped.head_top,"b");
 edited.inventory.find(i=>i.uid==="b").safe=true;assert.ok(learnedLeijiOutfit(ctx,edited,row),"sale protection is not an equipment lock");
 edited.inventory.find(i=>i.uid==="b").locked=true;assert.equal(learnedLeijiOutfit(ctx,edited,row),null);edited.inventory.find(i=>i.uid==="b").locked=false;
 edited.inventory.find(i=>i.uid==="b").safe=false;edited.inventory.find(i=>i.uid==="a").jewels=["o.area.4"];assert.equal(learnedLeijiOutfit(ctx,edited,row),null);
});

test("two five-run memory blocks survive the decision boundary, evict oldest block at runs 11 and 16",()=>{
 const h=hero(),device=storage(),q=inspect(h);
 const list=()=>localBrainEvidence(h,q,device)[0].samples.map(r=>r.dps);
 for(let n=1;n<=10;n++)settle(h,device,100+n);
 assert.deepEqual(list(),Array.from({length:10},(_,i)=>101+i));
 settle(h,device,111);assert.deepEqual(list(),[106,107,108,109,110,111]);
 for(let n=12;n<=15;n++)settle(h,device,100+n);
 assert.deepEqual(list(),Array.from({length:10},(_,i)=>106+i));
 settle(h,device,116);assert.deepEqual(list(),[111,112,113,114,115,116]);
 assert.ok(new TextEncoder().encode(device.getItem(LOCAL_LEARNING_KEY)).length<=96*1024);
});

test("verified NPC archive keeps prior professions after more than eight contexts and after seven days, but stale advice is not applicable",()=>{
 const h=hero(),s=storage(),base={hero:h.id,account,level:h.level,jobLevel:h.jobLevel,build:inspect(h).build,common:inspect(h).common,mode,stage,ruleset,at:Date.now()-1000,skills:plan.skills,focus:plan.focus,deity:plan.deity,stats:h.stats,talents:h.talents,gear:[{slot:"head_top",uid:"a",itemId:5038,tier:4,quality:5,refine:10,affixes:[],cards:[],jewels:["o.crit.4"]}],team:[],baseline:{runs:5},confirmed:{runs:10,wins:10,deaths:0,down:0,shield:0},difficulty:3,teamConfig:config};
 const rows=Array.from({length:84},(_,i)=>({...base,hero:"hero_"+i,at:Date.now()-i}));rows.push(base);
 s.setItem(LOCAL_RECOMMENDATION_KEY,JSON.stringify({v:1,rows}));
 s.setItem(LOCAL_LEARNING_KEY,JSON.stringify({v:1,settings:{},groups:[],trials:{},results:[],recommendations:rows.slice(0,8)}));
 const q={account,mode,stage,ruleset,difficulty:3,teamConfig:config};
 assert.equal(localLeijiRecommendation(h,q,s).matchedContext,true);
 const history=localLeijiRecommendation(h,{...q,stage:null},s);assert.equal(history.matchedContext,false);assert.equal(history.stage,stage);
 assert.equal(localLeijiRecommendation(h,{...q,account:"0000000000000000"},s),null);
 rows[84]={...base,at:Date.now()-8*864e5};s.setItem(LOCAL_RECOMMENDATION_KEY,JSON.stringify({v:1,rows}));
 const old=localLeijiRecommendation(h,q,s);assert.equal(old.matchedContext,false);assert.equal(old.staleReason,"age");
 assert.ok(new TextEncoder().encode(s.getItem(LOCAL_RECOMMENDATION_KEY)).length<=LOCAL_RECOMMENDATION_MAX);
});

test("a confirmed winning treatment does not re-test its exact reverse in the same encounter",()=>{
 const s=storage(),h=hero(),before=inspect(h),after=inspect(candidate(h));
 s.setItem(LOCAL_LEARNING_KEY,JSON.stringify({v:1,settings:{},groups:[],trials:{},results:[],autonomousHistory:[{hero:h.id,account,common:before.common,before:before.build,after:after.build,candidate:"equip-b",type:"equipment",ruleset,outcome:"accepted",reason:"confirmed-improvement",at:Date.now()}]}));
 const inverse={id:"reverse",beforeBuild:after.build,afterBuild:before.build};
 assert.equal(localLeijiRejected(h,after,inverse,s),true);
 assert.equal(localLeijiRejected(h,{...after,common:localLeijiHash("new encounter")},inverse,s),false);
});

test("rapid flow switch can restore the historical same-UID sockets from owned moved stock",()=>{
 const h=hero();h.inventory.push({uid:"weapon",itemId:1813,tier:4,quality:5,refine:10,affixes:[],cards:[4001],jewels:["g.str.4"]});h.equipped.weapon="weapon";
 const row={hero:h.id,level:h.level,jobLevel:h.jobLevel,spec:h.spec,secondarySpec:h.secondarySpec,stats:h.stats,talents:h.talents,focus:plan.focus,deity:plan.deity,skills:plan.skills,pet:null,build:exactGemBuild(h,plan.focus,plan.deity),gear:Object.entries(h.equipped).map(([slot,uid])=>({slot,...structuredClone(h.inventory.find(i=>i.uid===uid))}))};
 const edited=structuredClone(h);edited.inventory.find(i=>i.uid==="weapon").cards=[null];edited.inventory.find(i=>i.uid==="weapon").jewels=[null];edited.cards={4001:1};
 const stock={jewels:{"g.str.4":1}};
 const ctx={itemsRegistry:{5038:{slot:"head_top"},5039:{slot:"head_top"},1813:{slot:"weapon"}},parseJewel:k=>({color:k.split(".")[0]}),colorFits:(color,slot)=>color==="o"&&slot==="head_top",skillJewels:{official:{canUse:()=>true}},statRules:{min:1,max:99,left:()=>0},equipItem:(draft,uid,slot)=>{draft.equipped[slot]=uid;return true},talentSelection:()=>[],validateTalents:entries=>Object.fromEntries(entries),flowSkills:()=>new Map(plan.skills.map(id=>[id,{deity:true}])),readAccount:()=>stock,
  socketCard:(d,uid,i,key)=>{d.inventory.find(x=>x.uid===uid).cards[i]=key;d.cards[key]--;return null},
  unsocketCard:(d,uid,i)=>{const it=d.inventory.find(x=>x.uid===uid),key=it.cards[i];it.cards[i]=null;d.cards[key]=(d.cards[key]||0)+1},
  parseJewel:key=>({color:key[0]}),colorFits:()=>true,jewelHoles:(tier,quality)=>2,itemsRegistry:{1813:{slot:"weapon"},5038:{slot:"head_top"}},cardsRegistry:{4001:{compound:"weapon"}},skillJewels:{official:{canUse:()=>true}}};
 const before=structuredClone(edited),after=prepareLearnedLeijiOutfit(ctx,edited,row);
 assert.ok(after.draft,"same-UID sockets may be safely restored without minting");
 assert.equal(exactGemBuild(after.draft,row.focus,row.deity),row.build);assert.deepEqual(edited,before);
 assert.equal(after.draft.cards[4001]??0,0);assert.equal(after.account.jewels["g.str.4"]??0,0);
 assert.deepEqual(stock,{jewels:{"g.str.4":1}},"preview is side-effect free");
 // Recreate the next-flow outfit, with the same card/gem on a different
 // current piece, then with the same resources on an own reserved spare.
 const donor={uid:"retired",itemId:1813,tier:4,quality:5,refine:10,affixes:[],cards:[4001],jewels:["g.str.4"]};
 for(const worn of [true,false]){
   const next=structuredClone(edited);next.cards={};next.inventory.push(structuredClone(donor));if(worn)next.equipped.weapon=donor.uid;
   const a={jewels:{},kafraBag:{byHero:{[h.id]:[donor.uid]}}};
   const c={...ctx,readAccount:()=>a};
   const snapshot=structuredClone(next),result=prepareLearnedLeijiOutfit(c,next,row);
   assert.ok(result.draft,result.reason);assert.equal(exactGemBuild(result.draft,row.focus,row.deity),row.build);assert.deepEqual(next,snapshot);
   assert.deepEqual(result.draft.inventory.find(i=>i.uid===donor.uid).cards,[null]);assert.deepEqual(result.draft.inventory.find(i=>i.uid===donor.uid).jewels,[null]);
   next.inventory.find(i=>i.uid===donor.uid).locked=true;
   const blocked=prepareLearnedLeijiOutfit(c,next,row);assert.equal(blocked.draft,null);assert.match(blocked.reason,/鎖定|缺少/);
 }
 // A prior flow may have sealed a skill needed by this archived flow.
 // Official stageSeals may reconstruct the exact historical state before
 // active-skill validation. Hash mismatch still refuses the draft.
 const sealed=structuredClone(h);sealed.sealedSkills=["invalid-current-seal"];
 const sealCtx={...ctx,flowSkills:d=>new Map(plan.skills.filter(k=>!d.sealedSkills?.length||k!==plan.focus).map(id=>[id,{deity:true}])),stageSeals:d=>{d.sealedSkills=[]}};
 assert.ok(prepareLearnedLeijiOutfit(sealCtx,sealed,row).draft);
 assert.equal(prepareLearnedLeijiOutfit({...sealCtx,stageSeals:d=>{d.sealedSkills=["wrong-seal"]}},sealed,row).draft,null);
 // A higher-level historical replay proves the normalized previous kit,
 // never pretends the old BaseLv remains current; no earned level is lost.
 const leveled={...structuredClone(edited),level:h.level+1};
 assert.equal(prepareLearnedLeijiOutfit(ctx,leveled,row).draft,null);
 const historical=prepareLearnedLeijiOutfit(ctx,leveled,row,{historical:true});
 assert.ok(historical.draft,historical.reason);assert.equal(historical.draft.level,leveled.level);
 assert.equal(historical.historical,true);assert.notEqual(historical.build,row.build);
 const missing=structuredClone(edited);missing.inventory=missing.inventory.filter(i=>i.uid!=="weapon");
 assert.match(prepareLearnedLeijiOutfit(ctx,missing,row).reason,/原裝備|不在背包/);
 assert.equal(prepareLearnedLeijiOutfit(ctx,{...edited,level:h.level-1},row,{historical:true}).draft,null);
});

test("gemLocked and jewelLocked share native protection anchor",()=>{
 const a=hero(),b=structuredClone(a);a.inventory[0].gemLocked=true;b.inventory[0].jewelLocked=true;
 assert.deepEqual(nativeLeijiProtection(a),nativeLeijiProtection(b));
});
