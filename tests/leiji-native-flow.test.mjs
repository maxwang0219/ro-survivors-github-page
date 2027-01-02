import test from 'node:test';import assert from 'node:assert/strict';
import {unlockLeijiFocus,leijiOwnedFlowKit,leijiNamedSkillModules} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import {makeNativeLeijiFlow} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-native-flow.js';
import {localLeijiHash} from '../ro-survivors-frontend-2026-12-02/standalone-local-learning.js';
const stats={str:40,agi:20,vit:40,int:1,dex:20,luk:1},hero={id:'h',job:'knight',level:99,jobLevel:100,stats,talents:{rightA:5},equipped:{weapon:'w'},inventory:[{uid:'w'}]},account={inventory:hero.inventory,cards:{1:1},jewels:{},kafra:12};
const plan={stage:'ice',skills:['a','buff'],focus:'a',deity:'a',slots5:['A','Buff'],rounds:20,strategy:'safe',profiles:{ice:{skills:['a','buff'],focus:'a',deity:'a',slots5:['A','Buff'],distance:5},other:{focus:'a',skills:['a'],deity:'a'}}};
const inspect=(h,p)=>({account:'aaaaaaaaaaaaaaaa',hero:h.id,build:localLeijiHash([h.stats,h.talents,p.focus,p.deity]),anchor:localLeijiHash([h.stats,h.talents,p.skills,p.slots5,p.focus,p.deity]),context:localLeijiHash([p.skills,p.focus,p.deity]),common:'bbbbbbbbbbbbbbbb',generation:'session',mode:'clear',stage:p.stage,ruleset:'v1',manualOverride:false,locked:false});
const row={ready:true,mode:'clear',focus:'b',deity:'b',skills:['b','buff'],stats:{...stats,str:50},talents:{rightB:5},proof:'native-current-kit-preview-not-combat',requiresAtomicFlowReceipt:true,model:{}};
function fixture(){const native={candidates:function*(){yield {...row,focus:'a',deity:'a',ready:false};yield row},flowSkills:()=>new Map([['a',{deity:true}],['b',{deity:true}],['buff',{starting:true}]]),validate:(h,p)=>h.stats.str<=99&&Object.keys(h.talents).every(id=>id.startsWith('right')),stats:h=>({powerMelee:h.stats.str*10,powerMagic:h.stats.int*10,maxHp:1000,damageReduction:.2}),mods:()=>({}),focusPower:()=> 'powerMelee',skillName:k=>k};return {native,flow:makeNativeLeijiFlow(native)}}
test('complete current-kit same-family flow draft retains unrelated plan/profile, exact account, and restores exact build',async()=>{const {flow}=fixture(),snapshot=inspect(hero,plan);const result=await flow.pick(hero,account,plan,{snapshot,inspect,valid:()=>true});assert.equal(result.completed,true);assert.equal(result.count,2);assert.equal(result.ready,1);assert.equal(result.explorable,1);const c=result.candidate;assert(c);assert.equal(c.proposal.type,'flow');assert.equal(c.proposal.completeFlow,true);assert.equal(c.proposal.model.panel.axis,'powerMelee');assert.equal(c.proposal.model.panel.gain,.25);assert.equal(c.proposal.model.panel.crossFocus,true);assert.deepEqual(c.draft.account,account);assert.equal(c.draft.plan.focus,'b');assert.equal(c.draft.plan.profiles.ice.focus,'b');assert.equal(c.draft.plan.profiles.ice.distance,5);assert.deepEqual(c.draft.plan.profiles.other,plan.profiles.other);assert.equal(c.draft.plan.rounds,20);const back=flow.restore(c.draft.hero,c.draft.account,c.draft.plan,c.restoreRef,{snapshot:c.snapshot,inspect});assert.deepEqual(back.draft.plan,plan);assert.deepEqual(back.draft.hero.stats,hero.stats);assert.deepEqual(back.draft.hero.talents,hero.talents);assert.equal(back.snapshot.anchor,snapshot.anchor);assert.deepEqual(hero.stats,stats);});
test('cross-family, illegal tree, unsafe HP and manual lock stay report-only',async()=>{const f=fixture(),opts={snapshot:inspect(hero,plan),inspect,valid:()=>true};f.native.focusPower=(h,focus)=>focus==='a'?'powerMelee':'powerMagic';assert.equal((await f.flow.pick(hero,account,plan,opts)).candidate,null);f.native.focusPower=()=> 'powerMelee';f.native.stats=h=>({powerMelee:h.stats.str*10,maxHp:h.stats.str===50?900:1000,damageReduction:.2});assert.equal((await f.flow.pick(hero,account,plan,opts)).candidate,null);assert.equal((await f.flow.pick(hero,account,plan,{...opts,locks:{talents:true}})).candidate,null);});
test('flow rollback fails if current plan treatment was manually changed',async()=>{const {flow}=fixture(),c=(await flow.pick(hero,account,plan,{snapshot:inspect(hero,plan),inspect,valid:()=>true})).candidate;const changed={...c.draft.plan,focus:'a'};assert.equal(flow.restore(c.draft.hero,c.draft.account,changed,c.restoreRef,{snapshot:c.snapshot,inspect}),null);});
test('previously rejected flow proposal is excluded from selection',async()=>{const {flow}=fixture();const r=await flow.pick(hero,account,plan,{snapshot:inspect(hero,plan),inspect,valid:()=>true,allowedProposal:()=>false});assert.equal(r.explorable,0);assert.equal(r.candidate,null);});

test('manual selected skills do not forbid a talent-only candidate; the original skill order and profile are unchanged',async()=>{
 const f=fixture(),lockedPlan={...plan},lockedInspect=(h,p)=>({...inspect(h,p),flowLocked:true});
 const opts={snapshot:lockedInspect(hero,lockedPlan),inspect:lockedInspect,valid:()=>true,locks:{flow:true}};
 assert.equal((await f.flow.pick(hero,account,lockedPlan,opts)).candidate,null,"different skill set is still protected");
 f.native.candidates=function*(){yield {...row,focus:plan.focus,deity:plan.deity,skills:plan.skills.slice(),stats:{...stats},talents:{rightA:10}}};
 f.native.stats=h=>({powerMelee:400+(h.talents.rightA??0)*20,maxHp:1000,damageReduction:.2});
 const c=(await f.flow.pick(hero,account,lockedPlan,opts)).candidate;
 assert.ok(c);assert.deepEqual(c.draft.plan,lockedPlan);assert.deepEqual(c.draft.hero.stats,stats);assert.deepEqual(c.draft.hero.talents,{rightA:10});
 const old=f.flow.restore(c.draft.hero,c.draft.account,c.draft.plan,c.restoreRef,{snapshot:c.snapshot,inspect:lockedInspect});
 assert.deepEqual(old.draft.hero.talents,hero.talents);assert.deepEqual(old.draft.plan,lockedPlan);
});

test("new focus with equal native power may start a safe trial on a stable baseline",async()=>{
 const {native,flow}=fixture();
 native.candidates=function*(){yield {...row,stats:{...stats},talents:{rightB:5}}};
 const opts={snapshot:inspect(hero,plan),inspect,valid:()=>true};
 assert.equal((await flow.pick(hero,account,plan,opts)).candidate,null);
 const diagnosis={status:"ready",metrics:{failures:0,deaths:0,revives:0,shield:0},issues:["stable-optimize"]};
 const r=await flow.pick(hero,account,plan,{...opts,diagnosis});
 assert.equal(r.candidate?.proposal.model.panel.skillExploration,true);
 assert.equal(r.candidate?.proposal.model.panel.gain,0);
 assert.equal(r.candidate?.draft.plan.focus,"b");
 assert.equal((await flow.pick(hero,account,plan,{...opts,diagnosis:{...diagnosis,metrics:{...diagnosis.metrics,deaths:1}}})).candidate,null);
});

test("native talent unlock holds player lock, uses native prerequisites, and leaves source tree untouched",()=>{
 const h={job:"knight",jobLevel:5,spec:0,talents:{old:2},inventory:[]};
 const reg={old:{id:"old",job:"knight",branch:0,row:0,col:0,maxRank:2},base:{id:"base",job:"knight",branch:1,row:0,col:0,maxRank:2},learn:{id:"learn",job:"knight",branch:1,row:1,col:0,maxRank:1,learn:"bash",req:"base"}};
 const allowed=(t,job,level,ranks,sel)=>sel.includes(t.branch)&&(ranks[t.id]||0)<t.maxRank&&(!t.req||(ranks[t.req]||0)===reg[t.req].maxRank);
 const ctx={talentsRegistry:reg,skillRegistry:{bash:{kind:"weapon",tags:["physical","melee"]}},lineage:()=>["knight"],specializationLimit:()=>1,talentSelection:(d,s)=>s,activeAdvancedTalents:()=>new Set(),canRankTalent:allowed,validateTalents:(entries,job,level,sel)=>Object.fromEntries(entries.filter(([id])=>sel.includes(reg[id].branch))),flowSkills:h=>new Map(h.talents.learn?[["bash",{deity:true}]]:[])};
 assert.equal(unlockLeijiFocus(ctx,h,"bash","clear",true),null);
 const result=unlockLeijiFocus(ctx,h,"bash","clear");
 assert.equal(result?.spec,1);assert.equal(result?.talents.learn,1);assert.equal(result?.talents.base,2);
 assert.deepEqual(h.talents,{old:2});assert.equal(h.spec,0);
});
test("complete owned skill kit replaces incompatible affixes and preserves protected and foreign gear",()=>{
 const item=(uid,skill)=>({uid,itemId:1,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill,value:.2}],cards:[1],jewels:[]});
 const old=item("old","bash"),alt=item("alt","bowling_bash"),h={id:"h",job:"knight",equipped:{weapon:"old"},inventory:[old,alt]};
 const ctx={itemsRegistry:{1:{slot:"weapon",wtype:"sword"}},gearRules:{pool:()=>["bash","bowling_bash"]},equipItem:(d,u,k)=>{d.equipped[k]=u;return true}};
 const out=leijiOwnedFlowKit(ctx,h,h,["bowling_bash"],"bowling_bash");assert.equal(out?.equipped.weapon,"alt");assert.equal(h.equipped.weapon,"old");
 assert.equal(leijiOwnedFlowKit({...ctx,gearProtected:(h,i)=>i.uid==="alt"},h,h,["bowling_bash"],"bowling_bash"),null);
 const safe={...h,inventory:[{...old,safe:true},alt]},before=structuredClone(safe);assert.equal(leijiOwnedFlowKit(ctx,safe,safe,["bowling_bash"],"bowling_bash")?.equipped.weapon,"alt");assert.deepEqual(safe,before,"sale protection is not an equip lock");
 assert.equal(leijiOwnedFlowKit(ctx,{...h,inventory:[{...old,locked:true},alt]},h,["bowling_bash"],"bowling_bash"),null);
});
test("cross-main-attribute exploration requires complete owned kit and stable evidence, with exact tree and gear rollback",async()=>{
 const {native,flow}=fixture(),h={...hero,spec:0,inventory:[{uid:"w"},{uid:"w2"}]},stock={...account,inventory:h.inventory};
 const inspectFull=(h,p)=>({...inspect(h,p),build:localLeijiHash([h.stats,h.talents,h.spec,h.secondarySpec,h.equipped,p.focus,p.deity]),anchor:localLeijiHash([h.stats,h.talents,h.spec,h.secondarySpec,h.equipped,p.skills,p.slots5,p.focus,p.deity])});
 native.focusPower=(h,id)=>id==="a"?"powerMelee":"powerMagic";native.validateEquipment=h=>Object.values(h.equipped).every(uid=>h.inventory.some(i=>i.uid===uid));
 native.candidates=function*(){yield {...row,specs:[1],equipped:{weapon:"w2"},completeOwnedKit:true}};
 const diagnosis={status:"ready",metrics:{failures:0,deaths:0,revives:0,shield:0},issues:["stable-optimize"]};
 const opts={snapshot:inspectFull(h,plan),inspect:inspectFull,valid:()=>true,diagnosis};
 const r=await flow.pick(h,stock,plan,opts),c=r.candidate;assert(c);assert.equal(c.proposal.model.panel.crossFamilySafe,true);assert.equal(c.proposal.model.panel.gain,0);assert.equal(c.draft.hero.spec,1);assert.equal(c.draft.hero.equipped.weapon,"w2");assert.deepEqual(c.draft.account,stock);
 const back=flow.restore(c.draft.hero,c.draft.account,c.draft.plan,c.restoreRef,{snapshot:c.snapshot,inspect:inspectFull});assert.equal(back.draft.hero.spec,0);assert.equal(back.draft.hero.equipped.weapon,"w");assert.deepEqual(back.draft.plan,plan);
 assert.equal((await flow.pick(h,stock,plan,{...opts,diagnosis:{...diagnosis,metrics:{...diagnosis.metrics,deaths:1}}})).candidate,null);
});

test("same-focus support skill modules are a distinct reversible native experiment",async()=>{
 const {native,flow}=fixture();
 native.flowSkills=()=>new Map([["a",{deity:true}],["buff",{starting:true}],["other",{}]]);
 const support={...row,focus:"a",deity:"a",skills:["a","buff","other"],stats:{...stats},talents:{...hero.talents},completeOwnedKit:true,source:"player"};
 native.candidates=function*(){yield support};
 const diagnosis={status:"ready",metrics:{failures:0,deaths:0,revives:0,shield:0},issues:["stable-optimize"]};
 const result=await flow.pick(hero,account,plan,{snapshot:inspect(hero,plan),inspect,valid:()=>true,diagnosis});
 const c=result.candidate;assert(c);assert.equal(c.proposal.beforeBuild,c.proposal.afterBuild);assert.notEqual(c.proposal.beforeContext,c.proposal.afterContext);
 assert.deepEqual(c.draft.plan.skills,support.skills);assert.equal(c.proposal.model.panel.crossModule,true);assert.equal(c.source,"player");
 assert.deepEqual(flow.restore(c.draft.hero,c.draft.account,c.draft.plan,c.restoreRef,{snapshot:c.snapshot,inspect}).draft.plan,plan);
});
test("NPC and player recommendations remain distinct named source modules",()=>{
 const h={job:"knight",level:99,jobLevel:100,spec:1,secondarySpec:2,talents:{}},p={stage:"prontera",playerRecommendations:{prontera:{skills:["bash","endure"],focus:"bash",deity:"bash"}}};
 const rows=leijiNamedSkillModules({},h,"clear",p);
 assert.ok(rows.some(x=>x.source==="npc"));assert.ok(rows.some(x=>x.source==="player"&&x.focus==="bash"));
 assert.deepEqual(p.playerRecommendations.prontera.skills,["bash","endure"]);
});
test("named NPC and player candidates get a turn before generated panel leaders",async()=>{
 const {native,flow}=fixture();
 native.flowSkills=()=>new Map([["a",{deity:true}],["b",{deity:true}],["buff",{starting:true}],["c",{deity:true}]]);
 native.candidates=function*(){yield {...row,source:"generated",stats:{...stats,str:90}};yield {...row,source:"npc",focus:"c",deity:"c",skills:["c","buff"],stats:{...stats,str:45},completeOwnedKit:true}};
 const r=await flow.pick(hero,account,plan,{snapshot:inspect(hero,plan),inspect,valid:()=>true});
 assert.equal(r.candidate?.source,"npc");assert.equal(r.candidate?.draft.plan.focus,"c");
 const next=await flow.pick(hero,account,plan,{snapshot:inspect(hero,plan),inspect,valid:()=>true,allowedProposal:p=>p.afterContext!==r.candidate.proposal.afterContext});
 assert.equal(next.candidate?.source,"generated");
});

test("same five skills and focus but different trees are not merged as one named recommendation",()=>{
 const h={job:"knight",level:99,jobLevel:100,spec:1,secondarySpec:2,talents:{}};
 const npc=leijiNamedSkillModules({},h,"clear",{stage:"prontera"}).find(x=>x.source==="npc");
 const p={stage:"prontera",playerRecommendations:{prontera:{skills:npc.skills.slice(),focus:npc.focus,deity:npc.deity,talents:{different:1},specs:[0,1]}}};
 const named=leijiNamedSkillModules({},h,"clear",p);
 assert.ok(named.some(x=>x.source==="npc"));assert.ok(named.some(x=>x.source==="player"&&x.talents.different===1&&x.specs[0]===0));
});

test("same skills with two different named talent treatments can be experimentally compared even at panel parity",async()=>{
 const {native,flow}=fixture();native.stats=()=>({powerMelee:400,maxHp:1000,damageReduction:.2});
 native.candidates=function*(){yield {...row,focus:"a",deity:"a",skills:["a","buff"],stats:{...stats},talents:{rightB:5},completeOwnedKit:true,source:"player"}};
 const diagnosis={status:"ready",metrics:{failures:0,deaths:0,revives:0,shield:0},issues:["stable-optimize"]};
 const r=await flow.pick(hero,account,plan,{snapshot:inspect(hero,plan),inspect,valid:()=>true,diagnosis});
 assert(r.candidate);assert.equal(r.candidate.proposal.model.panel.namedComparison,true);assert.equal(r.candidate.proposal.model.panel.gain,0);
});

import {prepareLeijiCandidate} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-preparation.js';
import {leijiPreparationDemand} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import {createLeijiAuthority} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-authority.js';
function prepFixture(){
  const a={inventory:[{uid:"w",itemId:10,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:"old",value:.2},{stat:"cd",value:.04}],cards:[1,1],jewels:["r.old.4","r.old.4"]},{uid:"spare",itemId:10,tier:4,quality:5,refine:8,affixes:[{stat:"skill",skill:"ordinary",value:.2},{stat:"cd",value:.04}],cards:[3,null],jewels:["r.old.4",null]}],cards:{1:1},jewels:{"r.advanced_new.4":1},materials:{ore:20},kafra:500,dust:100,unlocks:["unchanged"]};
  const state={hero:{id:"h",equipped:{weapon:"w",shield:"w2"}},account:a,characters:[],rollback:{cards:{1:1},jewels:{},gear:[]}};
  const slots=[{slot:"weapon",id:10,affix:"ordinary",cards:[1,1],gems:["r.advanced_new.4","r.advanced_new.4"],uid:"spare"},{slot:"shield",id:10,affix:"ordinary",cards:[1,1],gems:["r.advanced_new.4","r.advanced_new.4"],uid:null}];
  const request={focus:"advanced_new",skills:["ordinary","advanced_new"],slots};
  let calls=0;
  const adapter={valid:()=>true,slotLegal:(s,r)=>r.affix==="ordinary",itemLegal:()=>true,protected:()=>false,refinable:()=>true,cardLegal:()=>true,cardUnique:()=>false,gemLegal:()=>true,issue:()=>({uid:"issued"+(++calls),itemId:10,tier:4,quality:5,refine:0,affixes:[{stat:"skill",skill:"ordinary",value:.2},{stat:"cd",value:.04}],cards:[null,null]}),
  refine:(d,i,n)=>{if(d.account.materials.ore<=0)return false;d.account.materials.ore--;i.refine=n;return true},
  cardSet:(d,i,j,id)=>{if(i.cards[j])d.account.cards[i.cards[j]]=(d.account.cards[i.cards[j]]??0)+1;if(id){if(!d.account.cards[id])return false;d.account.cards[id]--;}i.cards[j]=id;return true},
  craft:(d,key)=>{if(d.account.dust<1||d.account.kafra<5)return false;d.account.dust--;d.account.kafra-=5;d.account.jewels[key]=(d.account.jewels[key]??0)+1;return true}};
  return {state,request,adapter};
}
test("owner candidate preparation consumes only native costs, supplies shortage, uses distinct dual hands, and conserves worn kit and released jewels",()=>{
 const {state,request,adapter}=prepFixture(),before=structuredClone(state),r=prepareLeijiCandidate(state,request,adapter);
 assert.equal(r.ok,true,r.reason);assert.deepEqual(state,before);assert.equal(r.report.gear,1);assert.equal(r.report.refined,12);assert.equal(r.report.cards,4);assert.equal(r.report.crafts,3);assert.equal(r.draft.account.cards[1],1);assert.equal(r.draft.account.cards[3],1);assert.equal(r.draft.account.jewels["r.old.4"],1);assert.equal(r.costs.dust,3);assert.equal(r.costs.kafra,15);assert.equal(r.costs["material:ore"],12);assert.deepEqual(r.draft.account.inventory[0],state.account.inventory[0]);assert.deepEqual(r.draft.hero,state.hero);assert.equal(new Set(r.chosen).size,2);
 const again=prepareLeijiCandidate(r.draft,request,adapter);assert.equal(again.ok,true,again.reason);assert.equal(again.report.gear,0);assert.equal(again.report.cards,0);assert.equal(again.report.crafts,0);assert.equal(again.report.refined,0);
});
test("candidate prep is atomic on material shortage, illegal affix, full account or revoked authority",()=>{
 for(const change of [f=>{f.state.account.materials.ore=0},f=>{f.state.account.dust=0},f=>{f.request.slots[0].affix="illegal"},f=>{f.adapter.storageCount=()=>6000},f=>{f.adapter.valid=()=>false}]){
   const f=prepFixture();change(f);const before=structuredClone(f.state);assert.equal(prepareLeijiCandidate(f.state,f.request,f.adapter).ok,false);assert.deepEqual(f.state,before);
 }
});
test("advanced candidate can demand only compatible ordinary +20% affix; complete matching dual equipment selected exactly twice",()=>{
 const {state,request}=prepFixture(),h={...state.hero,job:"assassin",inventory:state.account.inventory};h.inventory=[...h.inventory,{...h.inventory[0],uid:"w2"}];h.equipped={weapon:"w",shield:"w2"}; // two slots require distinct stock
 const ctx={itemsRegistry:{10:{slot:"weapon",wtype:"dagger"}},gearRules:{pool:()=>["ordinary"]},skillRegistry:{ordinary:{tags:["physical"]},advanced_new:{tags:["physical"]}},cardsRegistry:{},preparationRefinable:()=>true,preparationCardHoles:()=>2,preparationGemLegal:()=>true,preparationItemLegal:()=>true,skillJewels:{lookup:()=>({dmg:true})}};
 const spec={skill:"advanced_new",skillIds:request.skills,primaryStats:["str"],secondaryStats:["vit"]};
 const r=leijiPreparationDemand(ctx,h,h,request.skills,request.focus,spec,"clear",{gear:{weapon:{id:10,cards:[1,1],jewels:["r.advanced_new.4","r.advanced_new.4"]},shield:{id:10,cards:[1,1],jewels:["r.advanced_new.4","r.advanced_new.4"]}}});
 assert(r.preparation);assert(r.preparation.slots.every(s=>s.affix==="ordinary"));assert.equal(r.preparation.slots.filter(s=>s.uid==="spare").length,1);
 assert.equal(leijiPreparationDemand(ctx,h,h,["advanced_new"],request.focus,spec,"clear").reason,"candidate-no-legal-20-percent-affix");
});
test("separate preparation authorization is owner opt in, safe boundary only, virtual budget checked",()=>{
 const c={accountId:"a",heroId:"h",stageId:"s",runEpoch:1},action={kind:"prepare",operation:"candidate-kit",quantity:1},guard=()=>({nativeLegal:true,safeBoundary:true,unlocked:true,owned:true,stockAvailable:true,protected:false,cash:false,budgetVerified:true,irreversible:true,units:1,costs:{dust:2},balances:{dust:3}});
 const a=createLeijiAuthority();assert(a.start("leiji",c));assert.equal(a.issue(c,action,guard),null);a.takeover();
 assert(a.start("leiji",c,{maintenance:{prepare:{enabled:true,operations:["candidate-kit"],maxActions:1,allowIrreversible:true,budget:{dust:3},reserve:{dust:0}}}}));
 const token=a.issue(c,action,guard);assert(token);assert(a.consume(token,c,action,guard));assert(a.validate(token,c,action,guard));a.retire(token);assert.equal(a.issue(c,action,guard),null);assert(a.advance("battle",c));assert.equal(a.issue(c,action,guard),null);
});

test("same-affix worn equipment acquires only loose legendary gems and cards, never another copy",()=>{
 const f=prepFixture(),w=f.state.account.inventory[0];w.affixes[0].skill="ordinary";f.state.hero.equipped={weapon:"w"};f.request.slots=[{...f.request.slots[0],uid:"w",reuseWorn:true}];f.adapter.canReuseWorn=()=>true;
 const before=structuredClone(f.state),r=prepareLeijiCandidate(f.state,f.request,f.adapter);assert.equal(r.ok,true,r.reason);assert.equal(r.report.gear,0);assert.equal(r.report.cards,0);assert.equal(r.report.refined,0);assert.equal(r.report.crafts,1);assert.deepEqual(r.draft.account.inventory,before.account.inventory);assert.equal(r.draft.account.jewels["r.advanced_new.4"],2);assert.deepEqual(f.state,before);
});
test("full flow socket swap keeps same affix gear UID and restores exact card/gem inventory",async()=>{
 const f=fixture(),h={...hero,inventory:[{uid:"w",cards:[1],jewels:["r.a.4"]}],cards:{2:1}},stock={...account,inventory:h.inventory,cards:h.cards,jewels:{"r.b.4":1}};
 const inspect=(h,p)=>({...fSnapshot(h,p),build:localLeijiHash([h.stats,h.talents,p.focus,h.inventory]),anchor:localLeijiHash([h.stats,h.talents,p.focus,h.inventory])}),fSnapshot=(h,p)=>({account:"aaaaaaaaaaaaaaaa",hero:h.id,build:"aaaaaaaaaaaaaaaa",anchor:"aaaaaaaaaaaaaaaa",context:localLeijiHash([p.skills,p.focus,p.deity]),common:"bbbbbbbbbbbbbbbb",generation:"session",mode:"clear",stage:p.stage,ruleset:"v1",manualOverride:false,locked:false});
 f.native.candidates=function*(){yield {...row,completeOwnedKit:true,equipped:{weapon:"w"},socketChanges:[{kind:"card",uid:"w",index:0,prior:1,next:2},{kind:"gem",uid:"w",index:0,prior:"r.a.4",next:"r.b.4"}]}};
 f.native.validateSocket=()=>true;f.native.validateEquipment=()=>true;
 const before=structuredClone(stock),r=await f.flow.pick(h,stock,plan,{snapshot:inspect(h,plan),inspect,valid:()=>true});const c=r.candidate;assert(c);assert.equal(c.draft.hero.equipped.weapon,"w");assert.deepEqual(c.draft.hero.inventory[0].cards,[2]);assert.deepEqual(c.draft.account.cards,{1:1});assert.deepEqual(c.draft.account.jewels,{"r.a.4":1});
 const back=f.flow.restore(c.draft.hero,c.draft.account,c.draft.plan,c.restoreRef,{snapshot:c.snapshot,inspect});assert(back);assert.deepEqual(back.draft.account,before);assert.deepEqual(back.draft.hero.inventory,h.inventory);assert.deepEqual(stock,before);
});

test("queued skill preparation has precedence over team and ordinary maintenance",async()=>{const fs=await import("node:fs/promises");const main=await fs.readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");assert(main.includes("const teamTrialHold=genericHold||!!trialTask?.prepareCandidate"));assert(main.includes("preparedThisRound?{ok:true}:await runNativeLeijiMaintenance"));assert(main.includes("skipLegacy:!!existing||changed||!!task.prepareCandidate"));});

test("whole candidate kit returns eligible spare sockets before dispatch or craft and never consumes protected stock",()=>{
 const f=prepFixture(),base=f.state.account.inventory[1],aff=[{stat:"skill",skill:"ordinary",value:.2},{stat:"cd",value:.04}];
 const make=(uid,card,gem)=>({uid,itemId:10,tier:4,quality:5,refine:10,affixes:structuredClone(aff),cards:[card,5],jewels:[gem,"g.str.4"]});
 const left=make("left",1,"r.x.4"),right=make("right",2,"r.y.4"),worn=make("w",9,"r.z.4"),protectedGear=make("locked",8,"r.q.4");
 f.state.hero.equipped={weapon:"w"};f.state.account={...f.state.account,inventory:[worn,left,right,protectedGear],cards:{},jewels:{},materials:{},dust:0,kafra:0};f.state.rollback={cards:{},jewels:{},gear:["locked"]};f.adapter.protected=(s,i)=>i.uid==="locked";
 f.request.slots=[{slot:"weapon",id:10,affix:"ordinary",uid:"left",cards:[2,5],gems:["r.y.4","g.str.4"]},{slot:"shield",id:10,affix:"ordinary",uid:"right",cards:[1,5],gems:["r.x.4","g.str.4"]}];
 const before=structuredClone(f.state),r=prepareLeijiCandidate(f.state,f.request,f.adapter);assert(r.ok,r.reason);assert.equal(r.report.gear,0);assert.equal(r.report.cards,0);assert.equal(r.report.crafts,0);assert.equal(r.costs.dust,0);assert.equal(r.costs.kafra,0);assert.deepEqual(r.draft.account.inventory[0],worn);assert.deepEqual(r.draft.account.inventory[3],protectedGear);assert.deepEqual(r.draft.account.inventory[1].cards,[2,5]);assert.deepEqual(r.draft.account.inventory[1].jewels,["r.y.4","g.str.4"]);assert.deepEqual(r.draft.account.inventory[2].cards,[1,5]);assert.deepEqual(r.draft.account.inventory[2].jewels,["r.x.4","g.str.4"]);assert.deepEqual(f.state,before);
});

test("native flow trials can vary deity without changing focus or the full selected skill list",async()=>{
  const {native,flow}=fixture(),kit={...plan,skills:["a","b","buff"],slots5:["A","B","Buff"]};
  native.candidates=function*(){yield {...row,focus:"a",deity:"b",skills:kit.skills.slice(),stats:{...hero.stats},talents:{...hero.talents},completeOwnedKit:true}};
  const diagnosis={status:"ready",metrics:{failures:0,deaths:0,revives:0,shield:0},issues:["stable-optimize"]};
  const res=await flow.pick(hero,account,kit,{snapshot:inspect(hero,kit),inspect,valid:()=>true,diagnosis});
  assert.ok(res.candidate);assert.equal(res.candidate.draft.plan.focus,"a");assert.equal(res.candidate.draft.plan.deity,"b");assert.deepEqual(res.candidate.draft.plan.skills,kit.skills);
  const inverse=flow.restore(res.candidate.draft.hero,res.candidate.draft.account,res.candidate.draft.plan,res.candidate.restoreRef,{snapshot:res.candidate.snapshot,inspect});
  assert.equal(inverse.draft.plan.deity,"a");
});

test("LeiJi complete same-ID +20/CD4 kit prefers actual main rolls, moves intact safe item only",()=>{
 const item=(uid,stat)=>({uid,itemId:10,tier:4,quality:5,refine:10,affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"cd",value:.04},{stat,value:4}],cards:[1],jewels:["r.acid_terror.4"]});
 const old={...item("old","int"),safe:true},next=item("better","str"),h={id:"h",job:"alchemist",equipped:{weapon:"old"},inventory:[old,next]};
 const ctx={itemsRegistry:{10:{slot:"weapon",wtype:"mace"}},skillRegistry:{acid_terror:{tags:["physical","melee"]}},gearRules:{pool:()=>["acid_terror"]},equipItem:(d,u,k)=>{d.equipped[k]=u;return true}};
 const original=structuredClone(h),r=leijiOwnedFlowKit(ctx,h,h,["acid_terror"],"acid_terror");
 assert.equal(r.equipped.weapon,"better");assert.deepEqual(h,original);
 assert.equal(leijiOwnedFlowKit({...ctx,gearProtected:(hero,i)=>i.uid==="better"},h,h,["acid_terror"],"acid_terror").equipped.weapon,"old");
 const lock={...h,inventory:[{...old,locked:true},next]};assert.equal(leijiOwnedFlowKit(ctx,lock,lock,["acid_terror"],"acid_terror").equipped.weapon,"old");
});
test("LeiJi preparation chooses correct-main spare ahead of fully mounted wrong-main safe old, never mutates safe sockets",()=>{
 const old={uid:"w",itemId:10,tier:4,quality:5,refine:10,safe:true,affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"cd",value:.04},{stat:"int",value:4},{stat:"dex",value:4}],cards:[1,1],jewels:["r.acid_terror.4","r.acid_terror.4"]};
 const next={...structuredClone(old),uid:"better",safe:false,affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"cd",value:.04},{stat:"str",value:4},{stat:"vit",value:4}],cards:[null,null],jewels:[null,null]};
 const h={id:"h",job:"alchemist",inventory:[old,next],equipped:{weapon:"w"}};
 const ctx={itemsRegistry:{10:{slot:"weapon",wtype:"mace"}},gearRules:{pool:()=>["acid_terror"]},skillRegistry:{acid_terror:{tags:["physical","melee"]}},cardsRegistry:{},preparationRefinable:()=>true,preparationCardHoles:()=>2,preparationGemLegal:()=>true,preparationItemLegal:()=>true,preparationStocks:{cards:{1:2},jewels:{"r.acid_terror.4":2}},skillJewels:{lookup:()=>({dmg:true})}};
 const spec={skill:"acid_terror",skillIds:["acid_terror"],primaryStats:["str"],secondaryStats:["vit"]},ref={gear:{weapon:{id:10,cards:[1,1],jewels:["r.acid_terror.4","r.acid_terror.4"]}}};
 const before=structuredClone(h),d=leijiPreparationDemand(ctx,h,h,["acid_terror"],"acid_terror",spec,"raid",ref);
 assert.equal(d.preparation.slots[0].uid,"better");assert.equal(d.preparation.slots[0].reuseWorn,false);assert.deepEqual(h,before);
 const protectedCtx={...ctx,gearProtected:(h,i)=>i.uid==="better"},keep=leijiPreparationDemand(protectedCtx,h,h,["acid_terror"],"acid_terror",spec,"raid",ref);assert.equal(keep.kit.equipped.weapon,"w");assert.deepEqual(h,before);
});
test("flow diagnosis reports each rejected source without exposing character or gear identity",async()=>{
 const {native,flow}=fixture();
 native.candidates=function*(){yield {...row,source:"npc",ready:false,unchanged:true};yield {...row,source:"npc-alternative",ready:false,reason:"owned-kit-rebuild-required"};yield {...row,source:"generated"}};
 native.stats=h=>({powerMelee:h.stats.str*10,maxHp:h.stats.str===50?900:1000,damageReduction:.2});
 const opts={snapshot:inspect(hero,plan),inspect,valid:()=>true},r=await flow.pick(hero,account,plan,opts);
 assert.equal(r.count,3);assert.equal(r.explorable,0);assert.equal(r.sources.npc.reasons["unchanged-treatment"],1);assert.equal(r.sources["npc-alternative"].reasons["owned-kit-rebuild-required"],1);assert.equal(r.sources.generated.reasons["native-safety-loss-or-unknown"],1);
 assert.equal(Object.values(r.reasons).reduce((a,b)=>a+b,0),3);
 native.stats=h=>({powerMelee:h.stats.str*10,maxHp:1000,damageReduction:.2});
 const x=await flow.pick(hero,account,plan,{...opts,allowedProposal:()=>false});assert.equal(x.sources.generated.reasons["previously-rejected"],1);assert.equal(x.explorable,0);
});

import {leijiPrimaryRefinementDemand} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import {prepareLeijiPrimaryRefinement} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-preparation.js';
test("primary repair discovers all owned wrong-main +10 slots vs +0 correct, refines exact spares only",()=>{
 const make=(uid,id,stat,refine,slot)=>({uid,itemId:id,tier:4,quality:5,refine,safe:slot==="old",affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"cd",value:.04},{stat,value:4}],cards:[slot==="old"?42:null],jewels:[slot==="old"?"g.str.4":null,null]});
 const equipped={},inventory=[],defs={};
 for(const [n,slot] of ["weapon","shield","head_top","head_mid","head_low","armor","cloak","shoes","acc1","acc2"].entries()){
   const id=1055+n,old=make("old"+n,id,"int",10,"old"),fresh=make("better"+n,id,"str",0,"spare");
   inventory.push(old,fresh);equipped[slot]=old.uid;defs[id]={slot,wtype:slot==="weapon"?"mace":undefined};
 }
 const hero={id:"h",job:"alchemist",equipped,inventory,talents:{x:1}};
 const ctx={ownerPreparation:true,itemsRegistry:defs,gearRules:{pool:()=>["acid_terror"]},skillRegistry:{acid_terror:{tags:["physical","melee"]}},preparationRefinable:()=>true};
 const plan={focus:"acid_terror",skills:["acid_terror"]};
 const before=structuredClone(hero),request=leijiPrimaryRefinementDemand(ctx,hero,plan,"clear");
 assert.equal(request?.slots.length,10);assert.deepEqual(request.slots.map(s=>s.uid),inventory.filter(i=>i.refine===0).map(i=>i.uid));assert.deepEqual(hero,before);
 const state={hero:{...hero,inventory:undefined},account:{inventory,cards:{42:10},jewels:{"g.str.4":10},materials:{ore:100},kafra:1,dust:1}},original=structuredClone(state);
 const adapter={valid:()=>true,protected:()=>false,repairLegal:()=>true,refinable:()=>true,refine:(d,i,n)=>{if(!(d.account.materials.ore>0))return false;d.account.materials.ore--;i.refine=n;return true}};
 const r=prepareLeijiPrimaryRefinement(state,request,adapter);
 assert.equal(r.ok,true,r.reason);assert.equal(r.report.refined,100);assert.equal(r.report.gear,0);assert.equal(r.costs["material:ore"],100);
 assert.deepEqual(r.draft.hero,state.hero);assert.deepEqual(r.draft.account.cards,state.account.cards);assert.deepEqual(r.draft.account.jewels,state.account.jewels);assert.deepEqual(r.draft.account.inventory.map(i=>({...i,refine:0})),inventory.map(i=>({...i,refine:0})));assert.deepEqual(state,original);
 assert.equal(prepareLeijiPrimaryRefinement(state,request,{...adapter,protected:(s,i)=>i.uid==="better5"}).ok,false);
 assert.equal(prepareLeijiPrimaryRefinement({...state,account:{...state.account,inventory:inventory.filter(i=>i.uid!=="better0")}},request,adapter).ok,false);
 assert.equal(prepareLeijiPrimaryRefinement({...state,account:{...state.account,materials:{ore:99}}},request,adapter).ok,false);
 const locked={...hero,inventory:inventory.map(i=>i.uid==="better0"?{...i,locked:true}:i.uid==="better1"?{...i,owner:"other"}:i)};
 assert.equal(leijiPrimaryRefinementDemand(ctx,locked,plan,"clear").slots.length,8);
 assert.equal(leijiPrimaryRefinementDemand({...ctx,ownerPreparation:false},hero,plan,"clear"),null);
});

test("stale owned candidate UID cannot silently dispatch another item",()=>{
 const f=prepFixture();f.request.slots[0].uid="missing-exact-uid";const before=structuredClone(f.state);const r=prepareLeijiCandidate(f.state,f.request,f.adapter);assert.equal(r.ok,false);assert.equal(r.reason,"candidate-context-changed");assert.deepEqual(f.state,before);
});
