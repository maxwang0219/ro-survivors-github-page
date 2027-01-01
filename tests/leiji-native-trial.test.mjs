import assert from "node:assert/strict";
import test from "node:test";
import {nativeLeijiBattleSnapshot,nativeLeijiSettlementOutcome,runLeijiNativeTrialPreflight} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-trial.js";
import {localLeijiHash,localPartyConfigKey,beginLocalLearning,settleLocalLearning,localLeijiTrial,LOCAL_LEARNING_KEY} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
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
function settle(h,s,dps=100,deaths=0){
 const g=game(),begun=nativeLeijiBattleSnapshot(g,h,settings);
 beginLocalLearning(g,h,{job:"champion",mode},{storage:s,gemEnvironment:environment,config,ruleset,autonomousTrial:begun});
 g.state="over";g.time=600;g.revivesUsed=deaths;g.dmgLog.set(plan.focus,new Map([["physical",dps*600]]));
 const nativeOutcome=nativeLeijiSettlementOutcome(g,nativeLeijiBattleSnapshot(g,h,settings),{hero:h,outcome:{loot:[]},result:{received:new Map()},now:121000,atomic:true});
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
 settle(h,s,120,1);
 const reverted=await runLeijiNativeTrialPreflight({...args(),commit});assert.equal(reverted.action,"rollback");assert.equal(h.equipped.head_top,"a");assert.equal(localLeijiTrial(h,{account},s),null);
});
