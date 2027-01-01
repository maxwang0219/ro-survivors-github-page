import test from "node:test";import assert from "node:assert/strict";
import {executeLeijiMaintenance} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-maintenance-runtime.js";
test("craft repeats native results until required quantity, lower grade retained",async()=>{
 let state={legend:0,lower:0,materials:10},grants=0,retired=0,attempts=0;
 const results=[false,false,true,false,true];
 const planner={plan(s,r){return s.legend>=r.quantity||!s.materials?{ok:false}:{ok:true,kind:"craft",request:r}},materialize(s){const success=results[attempts++];return {ok:true,draft:{legend:s.legend+Number(success),lower:s.lower+Number(!success),materials:s.materials-1},receipt:{kind:"craft",legendary:success}}}};
 const r=await executeLeijiMaintenance({read:()=>structuredClone(state),planner,requests:()=>[{kind:"craft",quantity:2}],policy:{},authorize:()=>{grants++;return {active:()=>true,retire:()=>retired++}},commit:async(s,d)=>{state=d;return true},valid:()=>true,yieldTask:async()=>{}});
 assert.equal(r.ok,true);assert.equal(r.summary.craftAttempts,5);assert.equal(state.legend,2);assert.equal(state.lower,3);assert.equal(state.materials,5);assert.equal(grants,retired);
});
test("authority revoked after a craft returns before any new attempt; no partial commit",async()=>{
 let state={n:0},active=true,retired=0;
 const planner={plan:()=>({ok:true,kind:"craft"}),materialize:()=>({ok:true,draft:{n:1},receipt:{kind:"craft",legendary:false}})};
 const r=await executeLeijiMaintenance({read:()=>state,planner,requests:()=>[{kind:"craft"}],policy:{},authorize:()=>({active:()=>active,retire:()=>retired++}),commit:async(s,d)=>{state=d;active=false;return true},valid:()=>active,yieldTask:async()=>{}});
 assert.equal(r.ok,false);assert.equal(r.reason,"player-control-revoked");assert.equal(state.n,1);assert.equal(retired,1);
});


test("denied spend never blocks a separate owned-gem action and stale grants retire",async()=>{
 let state={filled:false},retired=0;
 const r=await executeLeijiMaintenance({read:()=>state,planner:{plan(s,q){return q.kind==="craft"||!s.filled?{ok:true,kind:q.kind}:{ok:false}},materialize(){return {ok:true,draft:{filled:true},receipt:{kind:"gem"}}}},requests:()=>[{kind:"craft"},{kind:"gem"}],policy:{},
   authorize(p){return {active:()=>p.kind==="gem",retire:()=>retired++}},commit:async(s,d)=>{state=d;return true},valid:()=>true,yieldTask:async()=>{}});
 assert.equal(r.ok,true);assert.equal(state.filled,true);assert.equal(r.summary.actions,1);assert.equal(retired,3);
});
