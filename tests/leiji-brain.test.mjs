import test from "node:test";
import assert from "node:assert/strict";
import {diagnoseLeijiBattlefield,decideLeijiTrial,compareLeijiTrial,summarizeLeijiBattlefield,selectLeijiTrialFamily} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-brain.js";
const context={context:"condition-hash",ruleset:"503a4dc4",mode:"raid",stage:"abbey_03",build:"build-A"};
const current={build:"build-A",generation:"g1",manualOverride:false,locked:false};
const permission={autonomous:true,safeBoundary:true,allowTrials:true,generation:"g1"};
const row=(i,over={})=>({runId:"a"+i,win:1,time:600,dps:100,kills:600,elapsed:120,loot:20,lootUnit:"t4-count",deaths:0,revives:0,shield:0,allyDown:0,...over});
const group=(ctx=context,build=ctx.build,over={},n=5)=>({...ctx,build,provenance:"native-exact",invalid:false,samples:Array.from({length:n},(_,i)=>row(i,over))});
const candidate=(over={})=>({id:"g1",type:"gem",beforeBuild:"build-A",afterBuild:"build-B",legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,changes:1,model:{provenance:"native-model",ruleset:context.ruleset,context:context.context,gain:{killsPerHour:.1}},...over});
const receipt={...context,token:"receipt1",candidateId:"g1",beforeBuild:"build-A",afterBuild:"build-B",generation:"g1",anchor:"owned-socket-B",atomicRestore:true};
const mounted={...current,build:"build-B",anchor:receipt.anchor};
const trialGroup=(over={},n=5,ctx=context)=>{const g=group(ctx,"build-B",{trial:receipt.token,...over},n);g.samples.forEach((r,i)=>r.runId="b"+i);return g};
const decide=(override={})=>decideLeijiTrial({context,baseline:group(),candidates:[candidate()],current,permission,...override});
const compare=(over={})=>compareLeijiTrial({context,baseline:group(),trial:trialGroup(),receipt,current:mounted,...over});
test("native exact five and permission both needed; proposal is separate from execution",()=>{
  const d=decide();assert.equal(d.action,"propose");assert.equal(d.permitted,true);
  assert.equal(decide({permission:{...permission,safeBoundary:false}}).permitted,false);
  assert.equal(decide({permission:{...permission,autonomous:false}}).permitted,false);
  assert.equal(decide({permission:{...permission,generation:"g2"}}).permitted,false);
  assert.equal(decide({baseline:group(context,"build-A",{},4)}).action,"hold");
  assert.equal(decide({baseline:{...group(),provenance:"legacy"}}).action,"hold");
});
test("unknown deaths, allies, shield, duplicate rows and stale ruleset cannot license a trial",()=>{
  for(const field of ["deaths","allyDown","shield","revives","win","time"])assert.equal(decide({baseline:group(context,"build-A",{[field]:undefined})}).action,"hold",field);
  const g=group();g.samples[1].runId=g.samples[0].runId;
  assert.equal(decide({baseline:g}).action,"hold");
  assert.equal(decide({baseline:{...group(),ruleset:"older"}}).action,"hold");
  assert.equal(decide({baseline:{...group(),invalid:true}}).action,"hold");
});
test("unavailable/locked/spending/unsupported and multi-item treatments never rank",()=>{
  for(const o of [{legal:false},{owned:false},{unlocked:false},{noSpend:false},{atomicRestore:false},{manualProtected:true},{changes:2},{type:"flow",completeFlow:false},{model:{provenance:"guess",ruleset:context.ruleset,context:context.context,gain:{dps:10}}}])
    assert.equal(decide({candidates:[candidate(o)]}).action,"hold");
  assert.equal(decide({candidates:[candidate({type:"flow",changes:9,completeFlow:true})]}).action,"propose");
  assert.equal(decide({candidates:[candidate({model:{...candidate().model,context:"other"}})]}).action,"hold");
});
test("observed survival failure overrides modeled DPS chase",()=>{
  const g=group(context,"build-A",{deaths:1,shield:1});
  const safety=candidate({id:"safety",model:{...candidate().model,gain:{deaths:.1,shield:.2}}});
  assert.equal(decide({baseline:g}).action,"hold");
  assert.equal(decide({baseline:g,candidates:[candidate(),safety]}).candidate.id,"safety");
  assert.deepEqual(diagnoseLeijiBattlefield({context,baseline:g}).issues,["shield-failure","player-survival"]);
});
test("one candidate, no mutation, deterministic ordering and loot per hour uses actual elapsed",()=>{
  const candidates=[candidate({id:"z"}),candidate({id:"a"})];
  const copy=structuredClone(candidates);assert.equal(decide({candidates}).candidate.id,"a");assert.deepEqual(candidates,copy);
  const m=summarizeLeijiBattlefield(group().samples,context);
  assert.equal(m.lootPerHour,600);assert.equal(m.killsPerHour,18000);assert.equal(m.shieldSuccess,null);
  assert.equal(summarizeLeijiBattlefield(group(context,"build-A",{elapsed:undefined}).samples,context).lootPerHour,null);
});
test("five plus five confirms gain, neutral trial rolls back, unknown loss does not authorize",()=>{
  assert.equal(compare({trial:trialGroup({dps:120},4)}).action,"hold");
  assert.equal(compare({trial:trialGroup({dps:120})}).action,"accept");
  assert.equal(compare().reason,"no-measurable-gain");
  assert.equal(compare({trial:trialGroup({dps:120,loot:undefined})}).reason,"performance-evidence-lost");
  assert.equal(compare({trial:trialGroup({dps:120,lootUnit:"different"})}).reason,"performance-evidence-lost");
  assert.equal(compare({trial:trialGroup({dps:120,elapsed:150})}).reason,"performance-deterioration");
  assert.equal(compare({trial:trialGroup({dps:100,deaths:1},1)}).reason,"safety-deterioration");
  assert.equal(compare({baseline:group(context,"build-A",{deaths:1}),trial:trialGroup({dps:70})}).reason,"safety-improvement");
});
test("receipt protects mounted manual changes, locks and exact contextual rollback",()=>{
  assert.equal(compare({context:{...context,stage:"abyss"}}).reason,"context-drift");
  assert.equal(compare({current:{...mounted,anchor:"changed"}}).action,"release");
  assert.equal(compare({current:{...mounted,locked:true}}).action,"release");
  assert.equal(compare({current:{...mounted,generation:"new"}}).action,"release");
  assert.equal(compare({current:{...mounted,manualOverride:true}}).action,"release");
  assert.equal(compare({receipt:{...receipt,atomicRestore:false}}).action,"hold");
  assert.equal(compare({trial:trialGroup({trial:"wrong"})}).reason,"candidate-invalid");
  assert.equal(compare({trial:null}).reason,"collect-candidate");
  assert.equal(compare({baseline:null}).reason,"baseline-lost");
  const t=trialGroup();t.samples[0].runId="a0";
  assert.equal(compare({trial:t}).reason,"sample-reused");
  const d=decide({activeTrial:receipt,trial:trialGroup({deaths:1}),current:mounted,permission:{...permission,safeBoundary:false}});
  assert.equal(d.action,"rollback");assert.equal(d.permitted,false);
});
test("boss requires real boss identity and player-only damage; team or ordinary DPS cannot fake improvement",()=>{
  const ctx={...context,mode:"boss",stage:"local-mvp:maya",bossKey:"maya"};
  const b=group(ctx,"build-A",{bossKey:"maya",bossDamage:1000,squadDamage:1000,unattributed:0});
  const d=diagnoseLeijiBattlefield({context:ctx,baseline:b});
  assert.equal(d.metrics.bossDps,1000/600);assert.equal(d.metrics.dps,null);
  assert.equal(diagnoseLeijiBattlefield({context:ctx,baseline:group(ctx,"build-A",{bossKey:"phreeoni",bossDamage:1000,squadDamage:1000,unattributed:0})}).status,"collect");
  const r={...receipt,...ctx};
  const t=trialGroup({bossKey:"maya",bossDamage:1000,squadDamage:9000,unattributed:0,dps:100000},5,ctx);
  assert.equal(compareLeijiTrial({context:ctx,baseline:b,trial:t,receipt:r,current:mounted}).reason,"no-measurable-gain");
  t.samples.forEach(x=>x.bossDamage=1200);
  assert.equal(compareLeijiTrial({context:ctx,baseline:b,trial:t,receipt:r,current:mounted}).reason,"measured-improvement");
});

test("honestly labelled native panel nominates one reversible trial, never proves an outcome",()=>{
  const p=(axis="powerMelee",gain=.05,safe={hp:0,ehp:0,dr:0})=>candidate({model:{provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis,gain,safety:safe}}});
  assert.equal(decide({candidates:[p()]}).action,"propose");
  assert.equal(decide({baseline:group(context,"build-A",{},4),candidates:[p()]}).action,"hold");
  assert.equal(decide({candidates:[p("powerMelee",.20,{hp:0,ehp:-.1,dr:0})]}).action,"hold");
  assert.equal(decide({candidates:[p("powerMelee",.2,{hp:0,ehp:0})]}).action,"hold");
  assert.equal(decide({candidates:[p("actualDps",.5)]}).action,"hold");
  assert.equal(decide({baseline:group(context,"build-A",{deaths:1}),candidates:[p()]}).action,"propose");
  assert.equal(decide({baseline:group(context,"build-A",{deaths:1}),candidates:[p("powerMelee",.2,{hp:-.001,ehp:0,dr:0})]}).action,"hold");
  assert.equal(decide({baseline:group(context,"build-A",{deaths:1}),candidates:[{...p(),id:"offense"},{...p("panelEhp",.1,{hp:.08,ehp:.1,dr:0}),id:"survival"}]}).candidate.id,"survival");
  assert.equal(decide({baseline:group(context,"build-A",{deaths:1}),candidates:[p("panelEhp",.10,{hp:.08,ehp:.1,dr:0})]}).action,"propose");
  assert.equal(compare({trial:trialGroup({deaths:1},1)}).action,"rollback");
  assert.equal(compare({trial:trialGroup({dps:120},4)}).action,"hold");
  assert.equal(compare({trial:trialGroup({dps:120})}).action,"accept");
});

test("exact atomic weapon pair and complete same-family flow can nominate reversible exploration",()=>{
 const model={provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis:"powerMelee",gain:.1,safety:{hp:0,ehp:0,dr:0},sameFamily:true}};
 assert.equal(decide({candidates:[candidate({type:"equipment",changes:2,atomicPair:true,slots:["weapon","shield"],model})]}).action,"propose");
 assert.equal(decide({candidates:[candidate({type:"equipment",changes:2,atomicPair:true,slots:["weapon","armor"],model})]}).action,"hold");
 assert.equal(decide({candidates:[candidate({type:"flow",changes:3,completeFlow:true,model})]}).action,"propose");
 assert.equal(decide({candidates:[candidate({type:"flow",changes:3,completeFlow:true,model:{...model,panel:{...model.panel,sameFamily:false}}})]}).action,"hold");
});

test("pet hypotheses require same encounter, attestation and sufficient verified gain",()=>{
 const pet=candidate({type:"pet",model:{provenance:"native-panel",context:context.context,ruleset:context.ruleset,panel:{axis:"statSkillProxy",gain:.015,safety:{hp:0,ehp:0,dr:0},petVerified:true}}});
 assert.equal(decide({candidates:[pet]}).action,"propose");
 assert.equal(decide({candidates:[{...pet,model:{...pet.model,context:"other"}}]}).action,"hold");
 assert.equal(decide({candidates:[{...pet,model:{...pet.model,panel:{...pet.model.panel,petVerified:false}}}]}).action,"hold");
});

test("team-only risk may test safe output; the five-plus-five gate still rejects worse downings or shield misses",()=>{
 const base=group(context,"build-A",{allyDown:3});
 const p=candidate({model:{provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis:"powerMelee",gain:.08,safety:{hp:0,ehp:0,dr:0}}}});
 assert.deepEqual(diagnoseLeijiBattlefield({context,baseline:base}).issues,["team-survival"]);
 assert.equal(decide({baseline:base,candidates:[p]}).action,"propose");
 assert.equal(decide({baseline:group(context,"build-A",{allyDown:3,deaths:1}),candidates:[p]}).action,"propose");
 assert.equal(compare({baseline:base,trial:trialGroup({allyDown:2,dps:120})}).action,"accept");
 assert.equal(compare({baseline:base,trial:trialGroup({allyDown:4,dps:120})}).action,"rollback");
 assert.equal(compare({baseline:base,trial:trialGroup({allyDown:2,dps:120,shield:1})}).action,"rollback");
 assert.equal(compare({baseline:base,trial:trialGroup({allyDown:2,dps:120,deaths:1})}).action,"rollback");
});

test("equipment and skills are evaluated before fine-tuning stats and pets",()=>{
  const make=(type,axis="powerMelee")=>({proposal:{type,model:{panel:{axis}}}});
  const equip=make("equipment"),flow=make("flow"),card=make("card"),gem=make("gem"),stats=make("stats","panelEhp"),pet=make("pet","panelEhp");
  const all=[stats,pet,gem,card,flow,equip];
  const risk={deaths:1,revives:0,failures:0};
  assert.equal(selectLeijiTrialFamily(all,[],risk),equip);
  assert.equal(selectLeijiTrialFamily(all,[{type:"equipment",outcome:"rejected"}],risk),flow);
  assert.equal(selectLeijiTrialFamily([flow,stats,pet],[],risk),flow);
  assert.equal(selectLeijiTrialFamily([stats,pet],[],risk),stats);
  assert.equal(selectLeijiTrialFamily(all,[{type:"pet",outcome:"accepted"},{type:"stats",outcome:"accepted"}],risk),equip);
  assert.equal(selectLeijiTrialFamily(all,[{type:"flow",outcome:"accepted"},{type:"equipment",outcome:"accepted"}],risk),equip,"do not tune minor families while a viable major candidate remains");
  assert.equal(selectLeijiTrialFamily([card,gem,stats,pet],[{type:"flow",outcome:"accepted"},{type:"stats",outcome:"accepted"},{type:"pet",outcome:"accepted"}],{}),card);
  assert.equal(selectLeijiTrialFamily([stats,pet],[{type:"flow",outcome:"accepted"},{type:"stats",outcome:"accepted"},{type:"pet",outcome:"accepted"}],{}),stats);
  assert.equal(selectLeijiTrialFamily([],[],risk),null);
});
test("same-family skill exploration may test equal safe native power only with five stable battles",()=>{
  const c=candidate({type:"flow",changes:1,completeFlow:true,model:{provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis:"powerMelee",gain:0,sameFamily:true,crossFocus:true,skillExploration:true,safety:{hp:0,ehp:0,dr:0}}}});
  assert.equal(decide({candidates:[c]}).action,"propose");
  assert.equal(decide({candidates:[c],baseline:group(context,"build-A",{deaths:1})}).action,"hold");
  assert.equal(decide({candidates:[{...c,model:{...c.model,panel:{...c.model.panel,skillExploration:false}}}]}).action,"hold");
  assert.equal(decide({candidates:[{...c,model:{...c.model,panel:{...c.model.panel,gain:-.001}}}]}).action,"hold");
  assert.equal(compare().reason,"no-measurable-gain");
});

test("complete cross-family exploration earns no invented power gain and needs stable native evidence",()=>{
 const c=candidate({type:"flow",changes:4,completeFlow:true,model:{provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis:"skillExploration",gain:0,sameFamily:false,crossFocus:true,skillExploration:true,crossFamilySafe:true,safety:{hp:0,ehp:0,dr:0}}}});
 assert.equal(decide({candidates:[c]}).action,"propose");
 assert.equal(decide({candidates:[c],baseline:group(context,"build-A",{deaths:1})}).action,"hold");
 assert.equal(decide({candidates:[{...c,model:{...c.model,panel:{...c.model.panel,crossFamilySafe:false}}}]}).action,"hold");
});

test("same gear and focus but different skill module is legal only with exact distinct contexts",()=>{
 const c=candidate({type:"flow",completeFlow:true,beforeBuild:"build-A",afterBuild:"build-A",beforeContext:"old-module",afterContext:"new-module",model:{provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis:"skillExploration",gain:0,sameFamily:true,crossModule:true,skillExploration:true,completeOwnedKit:true,safety:{hp:0,ehp:0,dr:0}}}});
 assert.equal(decide({current:{...current,context:"old-module"},candidates:[c]}).action,"propose");
 assert.equal(decide({current:{...current,context:"old-module"},candidates:[{...c,afterContext:"old-module"}]}).action,"hold");
 assert.equal(decide({current:{...current,context:"mismatch"},candidates:[c]}).action,"hold");
});

test("small positive verified primary-fit equipment hypothesis requires native exact evidence, no safety loss and real validation",()=>{
 const model={provenance:"native-panel",ruleset:context.ruleset,context:context.context,panel:{axis:"powerMelee",gain:.01,safety:{hp:0,ehp:0,dr:0},primaryFitVerified:true}};
 const c=candidate({type:"equipment",model});
 assert.equal(decide({candidates:[c]}).action,"propose");assert.equal(decide({candidates:[{...c,model:{...model,panel:{...model.panel,primaryFitVerified:false}}}]}).action,"hold");
 assert.equal(decide({candidates:[c],baseline:group(context,"build-A",{},4)}).action,"hold");
 assert.equal(compare().action,"rollback");
});