import test from "node:test";
import assert from "node:assert/strict";
import {createLeijiAuthority,LEIJI_AUTHORITY_MODES as M,LEIJI_AUTHORITY_PHASES as P} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-authority.js";
const ctx={accountId:"account-1",heroId:"hero-1",stageId:"abbey_03",runEpoch:1};
const gear={kind:"equipment",slot:"head_top",uid:"owned"},move={kind:"move",direction:"safe"};
const legal=()=>({nativeLegal:true,irreversible:false,spend:0});
const safe=()=>({...legal(),safeBoundary:true,unlocked:true,owned:true,stockAvailable:true,reversible:true,settled:true});
const settled=()=>({...legal(),settled:true,sameAuthorizedTask:true});
const maint=(extra={})=>()=>({nativeLegal:true,safeBoundary:true,unlocked:true,owned:true,stockAvailable:true,protected:false,cash:false,budgetVerified:true,irreversible:true,costs:{kafra:20,dust:2},balances:{kafra:100,dust:30},units:1,settled:true,...extra});
const policy={enabled:true,operations:["refine"],maxActions:2,allowIrreversible:true,budget:{kafra:40,dust:4},reserve:{kafra:30,dust:10}};
function start(source="leiji",opts){const a=createLeijiAuthority();assert.equal(a.start(source,ctx,opts),true);return a}

test("manual authority is inert; explicit NPC preparation cannot perform tactical or maintenance work",()=>{
 const a=createLeijiAuthority();assert.deepEqual(a.snapshot().mode,M.manual);assert.equal(a.issue(ctx,gear,safe),null);assert.equal(a.start("npc",ctx,{maintenance:{refine:policy}}),false);
 assert.equal(a.start("npc",ctx),true);assert.equal(a.snapshot().phase,P.preflight);assert.equal(a.start("leiji",ctx),false);assert.equal(a.issue(ctx,move,legal),null);assert.equal(a.advance(P.battle,ctx),false);
 const t=a.issue(ctx,gear,safe);assert.ok(t);assert.equal(a.consume(t,ctx,gear,safe),true);assert.equal(a.validate(t,ctx,gear,safe),true);assert.equal(a.advance(P.idle,ctx),true);assert.equal(a.validate(t,ctx,gear,safe),false);assert.equal(a.snapshot().mode,M.manual);
});
test("preflight, battle and settlement are distinct; phase transition revokes pending and consumed grants",()=>{
 const a=start(),old=a.issue(ctx,gear,safe);assert.ok(old);assert.equal(a.consume(old,ctx,gear,safe),true);assert.equal(a.issue(ctx,move,legal),null);
 assert.equal(a.advance(P.battle,ctx),true);assert.equal(a.validate(old,ctx,gear,safe),false);assert.equal(a.issue(ctx,gear,safe),null);
 const tactical=a.issue(ctx,move,legal);assert.ok(tactical);assert.equal(a.consume(tactical,ctx,move,legal),true);assert.equal(a.consume(tactical,ctx,move,legal),false);
 assert.equal(a.advance(P.settlement,ctx),true);assert.equal(a.snapshot().mode,M.resolving);assert.equal(a.validate(tactical,ctx,move,legal),false);assert.equal(a.issue(ctx,gear,()=>({...safe(),settled:false})),null);
 const change=a.issue(ctx,gear,safe);assert.ok(change);assert.equal(a.advance(P.preflight,ctx),false);assert.equal(a.advance(P.preflight,ctx,settled),true);assert.equal(a.consume(change,ctx,gear,safe),false);
});
test("pause and resume preserve actor but revoke every stale token; manual takeover clears authority",()=>{
 const a=start(),t=a.issue(ctx,gear,safe);assert.equal(a.pause(ctx),true);assert.equal(a.snapshot().mode,M.paused);assert.equal(a.consume(t,ctx,gear,safe),false);assert.equal(a.resume(ctx),true);assert.equal(a.snapshot().phase,P.preflight);assert.equal(a.consume(t,ctx,gear,safe),false);
 const grant=a.issue(ctx,gear,safe);assert.equal(a.consume(grant,ctx,gear,safe),true);assert.equal(a.takeover(),true);assert.equal(a.validate(grant,ctx,gear,safe),false);assert.equal(a.snapshot().context,null);
});
test("account, hero, stage and run mismatch each fail closed and disallow automatic resume",()=>{
 for(const k of Object.keys(ctx)){const a=start(),t=a.issue(ctx,gear,safe),wrong={...ctx,[k]:"other"};assert.equal(a.consume(t,wrong,gear,safe),false);assert.equal(a.snapshot().mode,M.paused);assert.equal(a.snapshot().reason,"context-drift");assert.equal(a.resume(ctx),false);assert.equal(a.consume(t,ctx,gear,safe),false)}
});
test("route transitions require explicit authorized stages, new run epoch, same owner and settled proof",()=>{
 const a=start("leiji",{stages:[ctx.stageId,"abyss_03"]});const transition=()=>{assert.equal(a.advance(P.battle,ctx),true);assert.equal(a.advance(P.settlement,ctx),true)};transition();const t=a.issue(ctx,gear,safe);
 const next={...ctx,stageId:"abyss_03",runEpoch:2};for(const bad of [{...next,accountId:"other"},{...next,heroId:"other"},{...next,stageId:"unknown"},{...next,runEpoch:1}])assert.equal(a.nextRun(ctx,bad,settled),false);
 assert.equal(a.nextRun(ctx,next,()=>({...settled(),settled:false})),false);assert.equal(a.nextRun(ctx,next,settled),true);assert.deepEqual(a.snapshot().context,next);assert.equal(a.consume(t,next,gear,safe),false);assert.ok(a.issue(next,gear,safe));
 const b=createLeijiAuthority();assert.equal(b.start("leiji",ctx,{stages:["other"]}),false);
});
test("receipts are exact, single-use, unforgeable, and native CAS may revalidate until retired",()=>{
 const a=start(),b=start(),action={slot:"head_top",kind:"equipment",uid:"owned"},t=a.issue(ctx,action,safe);assert.ok(t);assert.equal(b.consume(t,ctx,action,safe),false);assert.equal(a.consume({...t},ctx,action,safe),false);
 assert.equal(a.consume(t,ctx,gear,safe),true);assert.equal(a.validate(t,ctx,gear,safe),true);assert.equal(a.validate(t,ctx,gear,safe),true);assert.equal(a.consume(t,ctx,gear,safe),false);
 const second=a.issue(ctx,{...gear,uid:"new"},safe);assert.equal(a.consume(second,ctx,{...gear,uid:"new"},safe),false);assert.equal(a.retire(t),true);assert.equal(a.validate(t,ctx,gear,safe),false);
 const corrected=a.issue(ctx,gear,safe);assert.equal(a.consume(corrected,ctx,{...gear,uid:"wrong"},safe),false);assert.equal(a.consume(corrected,ctx,gear,safe),false);
});
test("every bounded loadout change rechecks current native rules, locks, stock and durable boundary",()=>{
 for(const k of ["nativeLegal","safeBoundary","unlocked","owned","stockAvailable","reversible"]){const a=start(),t=a.issue(ctx,gear,safe);assert.equal(a.consume(t,ctx,gear,()=>({...safe(),[k]:false})),false);assert.equal(a.consume(t,ctx,gear,safe),false)}
 const a=start(),t=a.issue(ctx,gear,safe);assert.equal(a.consume(t,ctx,gear,safe),true);assert.equal(a.validate(t,ctx,gear,()=>({...safe(),stockAvailable:false})),false);assert.equal(a.validate(t,ctx,gear,safe),false);
 for(const guard of [null,{},async()=>safe(),()=>{throw Error("native unavailable")},()=>({...safe(),spend:1}),()=>({...safe(),irreversible:true})])assert.equal(a.issue(ctx,gear,guard),null);
});
test("forbidden spend and unknown actions fail closed in every phase; payload cannot be executable",()=>{
 const a=start();for(const kind of ["sell","refine","craft","buy","delete","publish","cloud-write","unknown"])assert.equal(a.issue(ctx,{kind},safe),null);
 const cycle={...gear};cycle.self=cycle;assert.equal(a.issue(ctx,cycle,safe),null);let touched=false;const malicious={kind:"equipment"};Object.defineProperty(malicious,"uid",{enumerable:true,get(){touched=true;return "owned"}});assert.equal(a.issue(ctx,malicious,safe),null);assert.equal(touched,false);
 assert.equal(a.advance(P.battle,ctx),true);assert.equal(a.issue(ctx,{kind:"sell"},legal),null);assert.equal(a.issue(ctx,move,()=>({...legal(),spend:1})),null);
});
test("reentrant takeover from native guard cannot create or retain permission",()=>{
 const a=start();assert.equal(a.issue(ctx,gear,()=>{a.takeover();return safe()}),null);assert.equal(a.snapshot().mode,M.manual);
 assert.equal(a.start("leiji",ctx),true);const t=a.issue(ctx,gear,safe);assert.equal(a.consume(t,ctx,gear,()=>{a.pause(ctx);return safe()}),false);
});
test("explicit virtual maintenance budget, reserves and exact costs are enforced again at commit",()=>{
 const a=start("leiji",{maintenance:{refine:policy}}),act={kind:"refine",operation:"refine",uid:"own"};
 for(const invalid of [{protected:true},{cash:true},{unlocked:false},{owned:false},{budgetVerified:false},{irreversible:false},{balances:{kafra:49,dust:30}},{costs:{cash:1}},{costs:{kafra:41,dust:2}},{units:2}])assert.equal(a.issue(ctx,act,maint(invalid)),null);
 const first=a.issue(ctx,act,maint());assert.ok(first);assert.equal(a.consume(first,ctx,act,maint({costs:{kafra:21,dust:2}})),false);assert.equal(a.consume(first,ctx,act,maint()),false);
 for(let i=0;i<2;i++){const t=a.issue(ctx,act,maint());assert.ok(t);assert.equal(a.consume(t,ctx,act,maint()),true);assert.equal(a.validate(t,ctx,act,maint()),true);assert.equal(a.retire(t),true)}
 assert.equal(a.snapshot().maintenance.refine.remainingActions,0);assert.deepEqual(a.snapshot().maintenance.refine.remainingBudget,{dust:0,kafra:0});assert.equal(a.issue(ctx,act,maint()),null);
 assert.equal(a.issue(ctx,{kind:"craft",operation:"gem"},maint()),null);assert.equal(a.takeover(),true);assert.deepEqual(a.snapshot().maintenance,{});
});
test("maintenance is never implicitly enabled, cannot operate mid-battle, and batch units cannot bypass caps",()=>{
 const a=start("leiji",{maintenance:{warehouse:{enabled:true,operations:["move","sort"],maxActions:3,allowIrreversible:false,budget:{},reserve:{}}}}),op={kind:"warehouse",operation:"move",quantity:2,uids:["a","b"]};
 const zero=maint({irreversible:false,costs:{},balances:{},units:2});assert.equal(a.issue(ctx,{...op,operation:"sell"},zero),null);const t=a.issue(ctx,op,zero);assert.ok(t);assert.equal(a.consume(t,ctx,op,zero),true);assert.equal(a.retire(t),true);assert.equal(a.issue(ctx,op,zero),null);
 assert.equal(a.advance(P.battle,ctx),true);assert.equal(a.issue(ctx,{kind:"warehouse",operation:"sort"},maint({irreversible:false,costs:{},balances:{},units:1})),null);
 assert.equal(a.advance(P.settlement,ctx),true);const sort={kind:"warehouse",operation:"sort"};assert.equal(a.issue(ctx,sort,maint({irreversible:false,costs:{},balances:{},units:1,settled:false})),null);assert.ok(a.issue(ctx,sort,maint({irreversible:false,costs:{},balances:{},units:1})));
});
test("maintenance authorization cannot include real money or sale without exact irreversible opt-in",()=>{
 const a=createLeijiAuthority();assert.equal(a.start("leiji",ctx,{maintenance:{refine:{...policy,budget:{cash:1},reserve:{cash:0}}}}),false);
 assert.equal(a.start("leiji",ctx,{maintenance:{warehouse:{enabled:true,operations:["sell"],maxActions:1,allowIrreversible:false,budget:{},reserve:{}}}}),false);
 const b=start("leiji",{maintenance:{warehouse:{enabled:true,operations:["sell"],maxActions:1,allowIrreversible:true,budget:{},reserve:{}}}}),sale={kind:"warehouse",operation:"sell",quantity:1,uids:["reviewed"]};
 const valid=maint({costs:{},balances:{},units:1});assert.equal(b.issue(ctx,sale,maint({protected:true,costs:{},balances:{}})),null);assert.equal(b.issue(ctx,sale,maint({irreversible:false,costs:{},balances:{}})),null);const t=b.issue(ctx,sale,valid);assert.ok(t);assert.equal(b.consume(t,ctx,sale,valid),true);assert.equal(b.retire(t),true);assert.equal(b.issue(ctx,sale,valid),null);
});

test("malformed context and throwing proof properties fail closed; reentrant retire denies CAS",()=>{
 const a=createLeijiAuthority();assert.equal(a.start("leiji",ctx,null),false);let read=false;const bad={...ctx};Object.defineProperty(bad,"heroId",{get(){read=true;throw Error("accessor")}});assert.equal(a.start("leiji",bad),false);assert.equal(read,false);assert.equal(a.start("leiji",ctx),true);
 const throwing=()=>Object.defineProperty({},"nativeLegal",{get(){throw Error("proof invalid")}});assert.equal(a.issue(ctx,gear,throwing),null);const t=a.issue(ctx,gear,safe);assert.equal(a.consume(t,ctx,gear,safe),true);assert.equal(a.validate(t,ctx,gear,()=>{a.retire(t);return safe()}),false);assert.equal(a.validate(t,ctx,gear,safe),false);
});

test("explicit maintenance can refresh actual virtual stock once per new preflight, never add operation",()=>{
 const a=start("leiji",{maintenance:{refine:policy}}),guard=()=>({...legal(),safeBoundary:true,sameAuthorizedTask:true}),newPolicy={...policy,maxActions:10,budget:{kafra:200,dust:20}};
 assert.equal(a.refreshMaintenance(ctx,{refine:newPolicy,craft:{...newPolicy,operations:["gem"]}},guard),false);
 assert.equal(a.refreshMaintenance(ctx,{refine:newPolicy},guard),true);
 assert.equal(a.refreshMaintenance(ctx,{refine:newPolicy},guard),false);
 assert.equal(a.snapshot().maintenance.refine.remainingActions,10);
 assert.equal(a.advance(P.battle,ctx),true);assert.equal(a.refreshMaintenance(ctx,{refine:newPolicy},guard),false);
 assert.equal(a.advance(P.settlement,ctx),true);const next={...ctx,runEpoch:2};assert.equal(a.nextRun(ctx,next,settled),true);
 assert.equal(a.refreshMaintenance(next,{refine:newPolicy},guard),true);a.takeover();assert.equal(a.refreshMaintenance(next,{refine:newPolicy},guard),false);
});
