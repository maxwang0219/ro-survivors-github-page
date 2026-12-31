import assert from "node:assert/strict";
import test from "node:test";
import {LOCAL_LEARNING_KEY,LOCAL_LEARNING_MAX,beginLocalLearning,settleLocalLearning,localGemEvidence,
  gemEvidenceContext,localGemTrial,recordGemDecision,hasLocalPending,localPartyConfigKey,setLocalTrialEnabled,localLearningSummary,localLearningEvidence}
  from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {withProfile,isProfileKey} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
const storage=()=>{const m=new Map();return {get length(){return m.size},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const hero=(gem="o.crit.4",slot="head_top",id="gem-test")=>({id,job:"monk",advancedJob:"champion",level:99,jobLevel:100,spec:1,secondarySpec:2,
  stats:{str:99,agi:50,vit:65,int:1,dex:1,luk:1},talents:{"monk.1.x":1},sealedSkills:["other"],pet:null,mount:null,
  inventory:[{uid:"item",itemId:5038,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:"finger_offensive",value:.2}],cards:[4001,4001],jewels:[gem,"b.hp.4"]}],
  equipped:{[slot]:"item"},cards:{}});
const focus="finger_offensive",stage="abbey_03",mode="raid",flow={job:"champion",mode};
const config=localPartyConfigKey(null),ruleset="gem-native-v2",environment='["artifact-off",{},"pet-off"]';
const plan=()=>({stage,skills:[focus,"advanced_zen"],focus,deity:focus,focusCap:30,distance:"auto",rounds:50});
const game=(extra={})=>({stageId:stage,difficulty:{raid:3,pace:1},_m7Q:{round:1,plan:plan()},time:0,player:{dead:false},revivesUsed:0,
  perksMax:{revive:0},perksLeft:{revive:0},raid:{teamShieldMiss:0},kills:500,
  dmgLog:new Map([[focus,new Map([["physical",60000]])]]),...extra});
const context=(g=game(),e=environment,c=config,r=ruleset)=>gemEvidenceContext(g,{environment:e,config:c,ruleset:r});
const scope=(g=game(),e=environment,c=config,r=ruleset)=>({mode,stage,focus,deity:focus,context:context(g,e,c,r)});
function run(h,s,{g=game(),e=environment,observed=e,c=config,r=ruleset,legacy=false,won=true,beforeSettle}={}){
  beginLocalLearning(g,h,flow,{storage:s,environment:"legacy-card",...(legacy?{}:{gemEnvironment:e}),config:c,ruleset:r});
  g.time=600;beforeSettle?.(g,h);
  settleLocalLearning(g,h,won,{managed:()=>false},{storage:s,...(legacy?{}:{gemEnvironment:observed})});
  assert.equal(settleLocalLearning(g,h,won,{managed:()=>false},{storage:s}),null);
}
const learn5=(h,s,g=()=>game())=>{for(let n=0;n<5;n++)run(h,s,{g:g()})};
const put=(h,key)=>{h.inventory[0].jewels[0]=key};
const move=(h,base,key,action="start",g=game())=>({gemAction:action,slot:Object.keys(h.equipped)[0],i:0,base,key,mode,stage,focus,deity:focus,context:context(g)});
test("only new exact context native evidence authorizes five sample baseline, legacy data cannot",()=>{
 const h=hero(),s=storage();
 for(let i=0;i<6;i++)run(h,s,{legacy:true});
 assert.deepEqual(localGemEvidence(h,scope(),s),[]);
 put(h,"o.critDmg.4");assert.equal(recordGemDecision(h,move(h,"o.crit.4","o.critDmg.4"),s),false);
 put(h,"o.crit.4");learn5(h,s);
 assert.equal(localGemEvidence(h,scope(),s)[0].samples.length,5);
 for(const g of [game({difficulty:{raid:2,pace:1}}),game({difficulty:{raid:3,pace:2}}),game({_m7Q:{plan:{...plan(),focusCap:20}}}),game({_m7Q:{plan:{...plan(),distance:"ranged"}}})])
   assert.deepEqual(localGemEvidence(h,scope(g),s),[]);
 assert.deepEqual(localGemEvidence(h,scope(game(),"different environment"),s),[]);
 assert.deepEqual(localGemEvidence(h,scope(game(),environment,localPartyConfigKey({enabled:true,count:2})),s),[]);
 assert.deepEqual(localGemEvidence(h,scope(game(),environment,config,"new-rules"),s),[]);
 for(const change of [x=>x.level--,x=>x.stats.str--,x=>x.talents["monk.1.x"]++,x=>x.pet="pet",x=>x.mount="mount",x=>x.sealedSkills.push("changed"),x=>x.inventory[0].affixes[0].value=.19,x=>x.inventory[0].cards[1]=4441,x=>x.inventory[0].jewels[1]="b.dr.4"]){
   const c=structuredClone(h);change(c);assert.deepEqual(localGemEvidence(c,scope(),s),[]);
 }
 assert.equal(context(game({difficulty:{raid:3}})),null);
 assert.equal(context(game({difficulty:{pace:1}})),null);
 assert.equal(context(game(),""),null);
 assert.equal(context(game(),environment,""),null);
 assert.equal(context(game(),environment,config,""),null);
});
test("all gem colors can start a one-gem device receipt, only exact native evidence can accept; accepted receipt reversible",()=>{
 const cases=[["head_top","o.crit.4","o.critDmg.4"],["armor","b.hp.4","b.dr.4"],["shoes","g.str.4","g.agi.4"],["weapon","r.finger_offensive.4","g.str.4"],["acc1","y.finger_offensive.haste.4","y.finger_offensive.area.4"]];
 for(const [slot,base,candidate] of cases){
  const h=hero(base,slot),s=storage();learn5(h,s);
  // Historic candidate runs from before our actual auto receipt cannot count.
  put(h,candidate);learn5(h,s);
  const start=move(h,base,candidate);assert.equal(recordGemDecision(h,start,s),true,slot);
  let marker=localGemTrial(h,{focus,deity:focus},s);assert.equal(marker.status,"trial");assert.equal(marker.base,base);assert.equal(marker.key,candidate);assert.equal(hasLocalPending(h.id,s),true);
  assert.equal(recordGemDecision(h,{...start,gemAction:"accept"},s),false);
  for(let n=0;n<4;n++)run(h,s,{beforeSettle:g=>g.dmgLog.set(focus,new Map([["physical",66000]]))});
  assert.equal(recordGemDecision(h,{...start,gemAction:"accept"},s),false,"four samples not enough");
  run(h,s,{beforeSettle:g=>g.dmgLog.set(focus,new Map([["physical",66000]]))});
  assert.equal(localGemEvidence(h,scope(),s)[0].samples.filter(x=>x.trial===marker.token).length,5);
  assert.equal(recordGemDecision(h,{...start,gemAction:"accept"},s),true);
  marker=localGemTrial(h,{focus,deity:focus},s);assert.equal(marker.status,"accepted");
  assert.equal(recordGemDecision(h,{...start,gemAction:"start"},s),false);
  // Context switch retains ownership marker; rollback requires same actual socket.
  assert.notEqual(context(game({difficulty:{raid:2,pace:1}})),marker.context);
  put(h,base);assert.equal(recordGemDecision(h,{...start,gemAction:"rollback",key:base},s),true);
  assert.equal(localGemTrial(h,{focus,deity:focus},s),null);assert.equal(hasLocalPending(h.id,s),false);
 }
});
test("incomplete/unknown outcomes, manual changes and locks never accept or authorize unrelated rollback",()=>{
 const h=hero(),s=storage();learn5(h,s);
 put(h,"o.critDmg.4");const start=move(h,"o.crit.4","o.critDmg.4");
 assert.equal(recordGemDecision(h,start,s),true);
 for(let n=0;n<3;n++)run(h,s,{beforeSettle:g=>{g.raid.teamShieldMiss=1}});
 assert.equal(recordGemDecision(h,{...start,gemAction:"accept"},s),false);
 run(h,s,{beforeSettle:g=>{delete g.kills}});
 assert.equal(localGemEvidence(h,scope(),s)[0].invalid,true);
 assert.equal(localGemEvidence(h,scope(),s)[0].samples.length,0);
 const locked=structuredClone(h);locked.inventory[0].jewelLocked=true;
 assert.equal(localGemTrial(locked,{focus,deity:focus},s),null);
 put(locked,"o.crit.4");assert.equal(recordGemDecision(locked,{...start,gemAction:"rollback",key:"o.crit.4"},s),false);
 const manual=structuredClone(h);manual.inventory[0].jewels[1]="b.dr.4";
 assert.equal(localGemTrial(manual,{focus,deity:focus},s),null);
 put(manual,"o.crit.4");assert.equal(recordGemDecision(manual,{...start,gemAction:"rollback",key:"o.crit.4"},s),false);
 assert.equal(localGemTrial(h,{focus,deity:focus},s)?.status,"trial");
 put(h,"o.crit.4");assert.equal(recordGemDecision(h,{...start,gemAction:"rollback",key:"o.crit.4"},s),true);
});
test("resolved squad kit, roles, stance and ally down state are exact; missing member falls invalidates proof",()=>{
 const h=hero(),s=storage(),team=()=>({selfTank:false,members:[{job:"champion",role:"attack",stance:false,falls:0,build:{kit:"raid",skill:focus,deity:focus,ids:[focus],c:hero("o.crit.4","head_top","teammate")}}]});
 const teamConfig=localPartyConfigKey({enabled:true,count:2,members:[{job:"champion",role:"attack"}]});
 const g=()=>game({soloSquad:team()});
 for(let n=0;n<5;n++)run(h,s,{g:g(),c:teamConfig});
 const opts=scope(g(),environment,teamConfig,ruleset);
 assert.equal(localGemEvidence(h,opts,s)[0].samples.length,5);
 for(const change of [t=>t.selfTank=true,t=>t.members[0].role="heal",t=>t.members[0].stance=true,t=>t.members[0].build.c.stats.vit++,t=>t.members[0].build.kit="boss"]){
  const other=team();change(other);
  assert.notEqual(context(game({soloSquad:other}),environment,teamConfig,ruleset),opts.context);
 }
 const unknown=team();delete unknown.members[0].build;
 assert.equal(context(game({soloSquad:unknown}),environment,teamConfig,ruleset),null);
 run(h,s,{g:g(),c:teamConfig,beforeSettle:w=>{delete w.soloSquad.members[0].falls}});
 assert.equal(localGemEvidence(h,opts,s)[0].invalid,true);
});
test("device-only cap preserves active receipts and blocks simultaneous card trial writes",()=>{
 const h=hero(),s=storage();learn5(h,s);put(h,"o.critDmg.4");
 assert.equal(recordGemDecision(h,move(h,"o.crit.4","o.critDmg.4"),s),true);
 setLocalTrialEnabled(h.id,true,s);
 let cardChoices=0;
 for(let i=0;i<3;i++){
   const g=game();beginLocalLearning(g,h,flow,{storage:s,environment:"card",gemEnvironment:environment,config,ruleset});
   g.time=600;settleLocalLearning(g,h,true,{managed:()=>true,choose:()=>{cardChoices++;return null}},{storage:s,gemEnvironment:environment});
 }
 assert.equal(cardChoices,0);
 for(let i=0;i<150;i++){const x=hero("o.crit.4","head_top","other"+i);for(let j=0;j<3;j++)run(x,s)}
 assert.ok(new TextEncoder().encode(s.getItem(LOCAL_LEARNING_KEY)).length<=LOCAL_LEARNING_MAX);
 assert.ok(localGemTrial(h,{focus,deity:focus},s));assert.ok(!isProfileKey(LOCAL_LEARNING_KEY));
 const save={data:{"ro-survivors.characters.v1":[{id:h.id}]}};
 assert.equal(JSON.stringify(withProfile(save,s)).includes(LOCAL_LEARNING_KEY),false);
 assert.equal(JSON.stringify(withProfile(save,s)).includes("gemTrials"),false);
 assert.ok(localLearningSummary(h.id,s).gemTrial);
});


test("neutral offensive trials are not accepted after five; blue defensive benefit needs explicit modeled improvement",()=>{
 for(const [slot,base,candidate,defensiveBenefit,expected] of [
   ["head_top","o.crit.4","o.critDmg.4",undefined,false],
   ["armor","b.hp.4","b.dr.4",undefined,false],
   ["armor","b.hp.4","b.dr.4",.02,true]
 ]){
   const h=hero(base,slot),s=storage();learn5(h,s);put(h,candidate);
   const start={...move(h,base,candidate),defensiveBenefit};
   assert.equal(recordGemDecision(h,start,s),true);
   for(let i=0;i<5;i++)run(h,s);
   assert.equal(recordGemDecision(h,{...start,gemAction:"accept"},s),expected);
 }
});

test("actual entry releases only invalidated receipt after a deliberate manual socket change",()=>{
 const h=hero(),s=storage();learn5(h,s);put(h,"o.critDmg.4");
 assert.equal(recordGemDecision(h,move(h,"o.crit.4","o.critDmg.4"),s),true);
 // A context switch alone never removes the mounted receipt; it can be rolled back.
 const switched=game({difficulty:{raid:2,pace:1}});
 beginLocalLearning(switched,h,flow,{storage:s,environment:"card",gemEnvironment:environment,config,ruleset});
 assert.equal(localGemTrial(h,{focus,deity:focus},s)?.status,"trial");
 // Actual manual socket replacement revokes the automatic receipt without undoing the jewel.
 put(h,"o.cd.4");const changed=structuredClone(h);
 run(h,s);assert.deepEqual(h,changed);assert.equal(hasLocalPending(h.id,s),false);
 assert.equal(localGemTrial(h,{focus,deity:focus},s),null);
});
test("unknown or changed settlement environment resets exact gem proof without erasing card history",()=>{
 const h=hero(),s=storage();learn5(h,s);
 assert.equal(localGemEvidence(h,scope(),s)[0].samples.length,5);
 run(h,s,{observed:"artifact expired"});
 assert.equal(localGemEvidence(h,scope(),s)[0].invalid,true);
 assert.equal(localGemEvidence(h,scope(),s)[0].samples.length,0);
 learn5(h,s);run(h,s,{observed:null});
 assert.equal(localGemEvidence(h,scope(),s)[0].invalid,true);
 assert.ok(localLearningSummary(h.id,s).groups[0].n>0);
});

test("manual selected-character export includes exact gem proof without raw receipt, IDs or mutations",()=>{
  const h=hero("o.crit.4","head_top","private-hero"),s=storage();
  learn5(h,s);put(h,"o.critDmg.4");assert.equal(recordGemDecision(h,move(h,"o.crit.4","o.critDmg.4"),s),true);
  run(h,s);learn5(hero("o.crit.4","head_top","other-private-hero"),s);
  const before=s.getItem(LOCAL_LEARNING_KEY),raw=JSON.parse(before),out=localLearningEvidence(h.id,s),serialized=JSON.stringify(out);
  assert.equal(out.gemEvidenceVersion,2);assert.equal(out.gemGroups.length,2);assert.equal(out.gemTrial.trialGroup,out.gemGroups.flatMap(g=>g.samples).find(r=>r.trialGroup).trialGroup);
  assert.equal(out.gemGroups.find(g=>g.samples.length===5).samples.every(x=>x.allyDown===0),true);
  for(const secret of [h.id,"other-private-hero",raw.gemTrials[h.id].token])assert.ok(!serialized.includes(secret));
  assert.ok(!Object.hasOwn(out.gemTrial,"uid"));assert.ok(!Object.hasOwn(out.gemTrial,"token"));assert.ok(out.gemGroups.every(g=>!Object.hasOwn(g,"id")));assert.equal(s.getItem(LOCAL_LEARNING_KEY),before);
  assert.deepEqual(localLearningEvidence("absent",s).gemGroups,[]);
});
