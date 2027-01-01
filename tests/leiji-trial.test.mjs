import assert from "node:assert/strict";
import test from "node:test";
import {LOCAL_LEARNING_KEY,LOCAL_LEARNING_MAX,localBrainEvidence,localPartyConfigKey,gemEvidenceContext,leijiCommonEncounterContext,localLeijiHash,exactGemBuild,beginLocalLearning,settleLocalLearning,beginLocalLeijiTrial,localLeijiTrial,localLeijiRejected,localLeijiHistory,localLeijiRecommendation,recordLocalLeijiTrialOutcome,compareLocalLeijiTrial,clearLocalLeijiTrial,hasLocalPending,localLearningEvidence,recordGemDecision} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const account="1111111111111111",beforeAnchor="3333333333333333",afterAnchor="4444444444444444";
const stage="abbey_03",mode="raid",ruleset="native-trial",config=localPartyConfigKey(null),environment='["no-artifact",{},"no-pet"]';
const hero=()=>({id:"trial-hero",job:"monk",advancedJob:"champion",level:99,jobLevel:100,spec:1,secondarySpec:2,
 stats:{str:99,agi:50,vit:65,int:1,dex:1,luk:1},talents:{"monk.1.x":1},sealedSkills:[],pet:null,mount:null,choice:0,
 inventory:[{uid:"item",itemId:5038,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:"finger_offensive",value:.2}],cards:[4001,4001],jewels:["o.crit.4","b.hp.4"]}],
 equipped:{head_top:"item"},cards:{}});
const plan=h=>({stage,skills:[h.choice?"advanced_palm_strike":"finger_offensive","advanced_zen"],focus:h.choice?"advanced_palm_strike":"finger_offensive",deity:h.choice?"advanced_palm_strike":"finger_offensive",focusCap:30,distance:"auto",rounds:50});
const game=(h,extra={})=>({stageId:stage,difficulty:{raid:3,pace:1},_m7Q:{round:1,plan:plan(h)},time:0,player:{dead:false},revivesUsed:0,perksMax:{revive:0},perksLeft:{revive:0},raid:{teamShieldMiss:0},kills:500,
 dmgLog:new Map([[plan(h).focus,new Map([["physical",60000]])]]),...extra});
const commonFor=h=>leijiCommonEncounterContext(game(h),{environment,config,ruleset});
const common=commonFor(hero());
const inspect=h=>({account,hero:h.id,common:h.common??commonFor(h),anchor:h.choice?afterAnchor:beforeAnchor,mode,stage,ruleset,generation:h.generation??"g1",manualOverride:!!h.manual,locked:!!h.locked,build:exactGemBuild(h,plan(h).focus,plan(h).deity),context:gemEvidenceContext(game(h),{environment,config,ruleset})});
const draftProof=(draft,restoreRef={choice:0})=>({draft,snapshot:inspect(draft),restoreRef,legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true});
const candidate=h=>{const d=structuredClone(h);d.choice=1;d.inventory[0].jewels[0]="o.critDmg.4";return d};
const adapter={inspect,prepare:h=>draftProof(candidate(h)),restore:(h,r)=>{h.choice=r.choice;h.inventory[0].jewels[0]="o.crit.4";return draftProof(h)}};
const permission={autonomous:true,safeBoundary:true,allowTrials:true,generation:"g1"};
const opts=(s,more={})=>({storage:s,atomic:true,account,adapter,permission,...more});
const proposal=h=>({id:"flow-alternative",type:"flow",changes:2,completeFlow:true,beforeBuild:inspect(h).build,afterBuild:inspect(candidate(h)).build,
 legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,model:{provenance:"native-model",context:common,ruleset,gain:{dps:.2}}});
function run(h,s,{trial=false,dps=100,deaths=0,observe=true,retry=true}={}){
 const g=game(h);beginLocalLearning(g,h,{job:"champion",mode},{storage:s,gemEnvironment:environment,config,ruleset,autonomousTrial:inspect(h)});
 g.time=600;g.dmgLog.set(plan(h).focus,new Map([["physical",dps*600]]));g.revivesUsed=deaths;
 const settle=()=>settleLocalLearning(g,h,true,{managed:()=>false},{storage:s,deferDone:true,gemEnvironment:environment,nativeOutcome:{provenance:"native-atomic-settlement",elapsed:120,loot:1,lootUnit:"retained-t4",...(observe?{autonomousTrial:inspect(h)}:{})}});
 settle();if(retry)settle();return g;
}
function prepare(h,s){
 for(let i=0;i<5;i++)run(h,s);
 const before=structuredClone(h),started=beginLocalLeijiTrial(h,proposal(h),opts(s));
 assert.ok(started);assert.deepEqual(h,before,"no mutation before native commit");assert.notEqual(started.receipt.before.context,started.receipt.after.context);
 assert.equal(hasLocalPending(h.id,s),true);return started.draft;
}
test("five native baseline and five candidate rows across changed flow context; duplicate settlement never counts twice",()=>{
 const h=hero(),s=storage(),c=prepare(h,s);
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"collect-candidate");
 for(let i=0;i<4;i++)run(c,s,{trial:true,dps:120});
 assert.equal(localLeijiTrial(c,{account},s).samples.length,4);assert.equal(compareLocalLeijiTrial(c,inspect(c),s).action,"hold");
 const g=run(c,s,{trial:true,dps:120});
 assert.equal(recordLocalLeijiTrialOutcome(g,c,inspect(c),opts(s)),true);
 assert.equal(localLeijiTrial(c,{account},s).samples.length,5);
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).action,"accept");
 const accepted=clearLocalLeijiTrial(c,opts(s));assert.equal(accepted.decision.action,"accept");assert.equal(accepted.draft,null);
 assert.equal(localLeijiTrial(c,{account},s).status,"accepted");
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"accepted-confirming");
 for(let i=0;i<4;i++)run(c,s,{trial:true,dps:120});
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"accepted-confirming");
 assert.equal(localLeijiTrial(c,{account},s).confirmations.length,4);
 const confirmation=run(c,s,{trial:true,dps:120});
 assert.equal(recordLocalLeijiTrialOutcome(confirmation,c,inspect(c),opts(s)),true);
 assert.equal(localLeijiTrial(c,{account},s).confirmations.length,5);
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).action,"finalize");
 assert.equal(clearLocalLeijiTrial(c,opts(s)).decision.action,"finalize");
 assert.equal(localLeijiTrial(c,{account},s),null);
 assert.equal(c.choice,1);
 assert.ok(!JSON.stringify(localLearningEvidence(c.id,s)).includes(account),"account scope not exported");
 assert.ok(new TextEncoder().encode(s.getItem(LOCAL_LEARNING_KEY)).length<=LOCAL_LEARNING_MAX);
});
test("deterioration requires verified atomic rollback draft; drift restores old kit while preserving encounter; manual override never writes",()=>{
 const h=hero(),s=storage(),c=prepare(h,s);
 run(c,s,{trial:true,dps:120,deaths:1});
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).action,"rollback");
 assert.equal(clearLocalLeijiTrial(c,opts(s,{adapter:{...adapter,restore:()=>null}})),null);
 assert.ok(localLeijiTrial(c,{account},s));assert.equal(c.choice,1);
 c.common="5555555555555555";assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"context-drift");
 const restored=clearLocalLeijiTrial(c,opts(s));
 assert.equal(restored.decision.action,"rollback");assert.equal(restored.draft.choice,0);assert.equal(restored.draft.common,c.common);assert.equal(c.choice,1);
 assert.equal(localLeijiTrial(c,{account},s),null);
 const a=hero(),s2=storage(),b=prepare(a,s2);b.manual=true;
 const release=clearLocalLeijiTrial(b,opts(s2));assert.equal(release.decision.action,"release");assert.equal(release.draft,null);assert.equal(b.choice,1);
});
test("unavailable or unscoped receipts, unproven rollback, incorrect observations and legacy overlap fail closed",()=>{
 const h=hero(),s=storage();
 for(let i=0;i<4;i++)run(h,s);
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s)),null);run(h,s);
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s,{atomic:false})),null);
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s,{account:"9999999999999999"})),null);
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s,{adapter:{...adapter,prepare:x=>({...draftProof(candidate(x)),conservation:false})}})),null);
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s,{adapter:{...adapter,prepare:x=>draftProof(candidate(x),{oversized:Array(128).fill("x".repeat(256))})}})),null);
 const c=beginLocalLeijiTrial(h,proposal(h),opts(s)).draft;
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s)),null);
 assert.equal(localLeijiTrial(c,{account:"9999999999999999"},s),null);
 run(c,s,{trial:true,observe:false});assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"candidate-invalid");
 assert.equal(clearLocalLeijiTrial(c,opts(s,{permission:{...permission,safeBoundary:false}})),null);
 assert.ok(localLeijiTrial(c,{account},s));
});

test("generic receipt refuses mixed account baselines, prior legacy receipt and storage quota failure",()=>{
 const h=hero(),s=storage();
 for(let i=0;i<5;i++)run(h,s,{observe:false});
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s)),null,"native rows without scope cannot authorize generic trial");
 for(let i=0;i<5;i++)run(h,s);
 const c=candidate(h);
 const move={gemAction:"start",slot:"head_top",i:0,base:"o.crit.4",key:"o.critDmg.4",mode,stage,focus:plan(h).focus,deity:plan(h).deity,context:inspect(h).context};
 // Existing gem receipt is independently established on its actual socket
 // without changing the flow plan. Generic receipt cannot coexist.
 const g=structuredClone(h);g.inventory[0].jewels[0]="o.critDmg.4";
 assert.equal(recordGemDecision(g,move,s),true);
 assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s)),null);
 const s2=storage();for(let i=0;i<5;i++)run(h,s2);
 const fail={getItem:s2.getItem,setItem:()=>{throw Error("QuotaExceeded")}};
 const before=structuredClone(h);assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(fail)),null);assert.deepEqual(h,before);
 const started=beginLocalLeijiTrial(h,proposal(h),opts(s2));assert.ok(started);
 assert.equal(recordGemDecision(started.draft,move,s2),false);
});

test("common context excludes only treatment skill selection, preserves all unrelated policy, exact resolved team and native restrictions",()=>{
 const h=hero(),g=game(h),settings={environment,config,ruleset};
 const baseline=leijiCommonEncounterContext(g,settings);
 assert.match(baseline,/^[0-9a-f]{16}$/);assert.equal(localLeijiHash(["a",1]),localLeijiHash(["a",1]));assert.notEqual(localLeijiHash(["a",1]),localLeijiHash(["a",2]));
 assert.equal(leijiCommonEncounterContext(game(candidate(h)),settings),baseline);
 const counted=game(h);counted._m7Q.plan.fails=3;assert.equal(leijiCommonEncounterContext(counted,settings),baseline);counted._m7Q.plan.losses=3;assert.notEqual(leijiCommonEncounterContext(counted,settings),baseline);
 assert.notEqual(gemEvidenceContext(game(candidate(h)),settings),gemEvidenceContext(g,settings));
 const contextual=(policy,extra={})=>game(h,{_m7Q:{round:1,plan:{...plan(h),...policy}},...extra});
 for(const policy of [{focusCap:31},{distance:"melee"},{rounds:40},{route:[{id:stage,n:4}]},{minutes:20},{losses:2},{quantity:5},{until:"tomorrow"},{targets:["mob"]},{autoRevive:true},{chest:"all"},{skipGreedyLoot:true},{budget:3},{remaining:[stage]},{sealedSkills:["some-skill"]}]){
  assert.notEqual(leijiCommonEncounterContext(contextual(policy),settings),baseline,Object.keys(policy)[0]);
 }
 assert.notEqual(leijiCommonEncounterContext(game(h,{difficulty:{raid:3,pace:1,raidTank:true}}),settings),baseline);
 assert.notEqual(leijiCommonEncounterContext(g,{...settings,environment:"different"}),baseline);
 assert.notEqual(leijiCommonEncounterContext(g,{...settings,ruleset:"other"}),baseline);
 const a=contextual({profiles:{[stage]:{skills:["a"],focus:"a",deity:"a",strategy:"safe"},other:{skills:["b"],focus:"b"}}});
 const b=contextual({profiles:{other:{focus:"b",skills:["b"]},[stage]:{strategy:"safe",deity:"c",focus:"c",skills:["c"]}}});
 assert.equal(leijiCommonEncounterContext(a,settings),leijiCommonEncounterContext(b,settings));
 b._m7Q.plan.profiles.other.skills=["c"];assert.notEqual(leijiCommonEncounterContext(a,settings),leijiCommonEncounterContext(b,settings));
 for(const flag of ["coop","standaloneParty","isStory","glastStory","serverDrops"])assert.equal(leijiCommonEncounterContext(game(h,{[flag]:true}),settings),null);
 assert.equal(leijiCommonEncounterContext(contextual({unknown:new Map()}),settings),null);
});
test("actual common context drift at settlement cannot be masked by stale adapter snapshot",()=>{
 const h=hero(),s=storage(),c=prepare(h,s),g=game(c),snap=inspect(c);
 beginLocalLearning(g,c,{job:"champion",mode},{storage:s,gemEnvironment:environment,config,ruleset,autonomousTrial:snap});
 g.time=600;g._m7Q.plan.rounds=10;
 settleLocalLearning(g,c,true,{managed:()=>false},{storage:s,deferDone:true,gemEnvironment:environment,nativeOutcome:{provenance:"native-atomic-settlement",autonomousTrial:snap}});
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"candidate-invalid");
});

test("accepted kit remains reversible during confirmation and neutral or degraded outcomes never finalize",()=>{
 const h=hero(),s=storage(),c=prepare(h,s);
 for(let i=0;i<5;i++)run(c,s,{trial:true,dps:120});
 assert.equal(clearLocalLeijiTrial(c,opts(s)).decision.action,"accept");
 run(c,s,{trial:true,dps:120,deaths:1});
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).reason,"safety-deterioration");
 assert.equal(clearLocalLeijiTrial(c,opts(s)).draft.choice,0);
 const h2=hero(),s2=storage(),c2=prepare(h2,s2);
 for(let i=0;i<5;i++)run(c2,s2,{trial:true,dps:120});
 assert.equal(clearLocalLeijiTrial(c2,opts(s2)).decision.action,"accept");
 for(let i=0;i<5;i++)run(c2,s2,{trial:true,dps:100});
 assert.equal(compareLocalLeijiTrial(c2,inspect(c2),s2).reason,"no-measurable-gain");
 assert.equal(clearLocalLeijiTrial(c2,opts(s2)).draft.choice,0);
});

test("confirmed worse experiment is locally remembered, not repeated on identical build/encounter",()=>{
 const h=hero(),s=storage(),c=prepare(h,s);run(c,s,{trial:true,deaths:1});const restored=clearLocalLeijiTrial(c,opts(s));assert.equal(restored.decision.reason,"safety-deterioration");
 assert.equal(localLeijiRejected(h,inspect(h),proposal(h),s),true);assert.equal(beginLocalLeijiTrial(h,proposal(h),opts(s)),null);
 assert.equal(localLeijiRejected(h,{...inspect(h),common:"9999999999999999"},proposal(h),s),false);
 assert.equal(localLeijiHistory(h,account,s)[0].outcome,"rejected");
 assert.equal(localLeijiHistory(h,"9999999999999999",s).length,0);
});

test("persisted stat receipt on new authority is released explicitly unaccepted, never overwriting current allocation",()=>{
 const h=hero(),s=storage(),c=prepare(h,s),d=JSON.parse(s.getItem(LOCAL_LEARNING_KEY));d.autonomousTrials[h.id].type="stats";s.setItem(LOCAL_LEARNING_KEY,JSON.stringify(d));
 // A new process/authority reads the same durable local receipt, not a memory-only cache.
 assert.equal(localLeijiTrial(c,{account},s).type,"stats");
 c.generation="new-authority";const before=structuredClone(c.stats);
 const result=clearLocalLeijiTrial(c,opts(s,{permission:{...permission,generation:c.generation}}));
 assert.equal(result.decision.action,"release");assert.equal(result.draft,null);assert.deepEqual(c.stats,before);
 assert.equal(localLeijiTrial(c,{account},s),null);assert.equal(localLeijiHistory(c,account,s)[0].outcome,"released");
});
test("pet treatment has exact context but a shared encounter; unrelated environment remains different",()=>{
 const g=game(hero()),a=JSON.stringify([null,{revive:1},"garm",{intimacy:1000,acc:false},[]]),b=JSON.stringify([null,{revive:1},"incantation_samurai",{intimacy:1000,acc:false},[]]);
 const args=environment=>({environment,config,ruleset});
 assert.notEqual(gemEvidenceContext(g,args(a)),gemEvidenceContext(g,args(b)));
 assert.equal(leijiCommonEncounterContext(g,args(a)),leijiCommonEncounterContext(g,args(b)));
 assert.notEqual(leijiCommonEncounterContext(g,args(a)),leijiCommonEncounterContext(g,args(JSON.stringify([null,{revive:2},"garm",{intimacy:1000,acc:false},[]]))));
 assert.notEqual(exactGemBuild(hero(),plan(hero()).focus,plan(hero()).deity),exactGemBuild({...hero(),pet:"garm"},plan(hero()).focus,plan(hero()).deity));
});

test("NPC challenger loses five real-path settlements; original player's kit confirms five more and becomes the NPC winner",()=>{
 const h=hero(),s=storage();for(let i=0;i<5;i++)run(h,s,{dps:120});
 const ref={choice:0,kind:"flow",stage,stats:h.stats,talents:h.talents,prior:{top:plan(h)},next:{top:plan(candidate(h))},comparison:{baselineSource:"player",candidateSource:"npc",candidateNpcExact:true}};
 const a={...adapter,prepare:x=>draftProof(candidate(x),ref)};
 const started=beginLocalLeijiTrial(h,proposal(h),opts(s,{adapter:a}));assert(started);let c=started.draft;
 for(let i=0;i<5;i++)run(c,s,{dps:70});
 assert.equal(compareLocalLeijiTrial(c,inspect(c),s).action,"rollback");
 const restored=clearLocalLeijiTrial(c,opts(s,{adapter:a}));assert.equal(restored.decision.action,"rollback");c=restored.draft;assert.equal(c.choice,0);
 const pending=localLeijiTrial(c,{account},s);assert.equal(pending.status,"accepted");assert.equal(pending.restoreRef.comparison.reverse,true);assert.equal(pending.restoreRef.comparison.baselineSource,"npc");
 for(let i=0;i<5;i++)run(c,s,{dps:120});
 const result=clearLocalLeijiTrial(c,opts(s,{adapter:a,feedback:{plan:plan(c),difficulty:{raid:3},config}}));assert.equal(result?.decision.action,"finalize");
 const row=localLeijiRecommendation(c,{account,mode,stage,ruleset,difficulty:3,teamConfig:config},s);
 assert.equal(row?.focus,"finger_offensive");assert.equal(row?.baseline.source,"npc");assert.equal(row?.baseline.npcExact,"yes");assert.equal(row?.confirmed.runs,10);
});
