import test from "node:test";import assert from "node:assert/strict";
import {createLeijiAnalysisRuntime} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-autonomy.js";
const row=(kind,id)=>({kind,id,name:id,slot:"armor",legal:true,owned:true,locked:false});
const model=(kind,id)=>({row:row(kind,id),status:"partial",before:{score:1},after:{score:2},unknown:["native-combat-required"]});
const fake={async scan(hero,o){await o.onBatch([model("gear","armor1"),model("card","card1"),{row:{...row("gem","unknown"),legal:null},status:"unknown"}]);return {aborted:false}},*pairs(){yield {kind:"pair",changes:[row("gear","a"),row("gear","b")],legal:true,owned:true,locked:false}},evaluate(){return {row:{kind:"pair",changes:[row("gear","a"),row("gear","b")],legal:true,owned:true},status:"modelled",before:{score:1},after:{score:3}}}};
test("complete catalogue diagnostic is model-only, no mutation, flows separately",async()=>{
 const rt=createLeijiAnalysisRuntime(),hero={id:"hero"},r=await rt.analyze({hero,catalog:fake,context:{},pairSlots:[["weapon","shield"]],valid:()=>true,modelGain:(a,b)=>b.score-a.score,flowCandidates:function*(){yield {focus:"bash",ready:false,reason:"needs-rebuild"}},yieldTask:async()=>{}});
 assert.equal(r.completed,true);assert.equal(r.counts.gear.count,1);assert.equal(r.counts.card.partial,1);assert.equal(r.counts.gem.unknown,1);assert.equal(r.counts.pair.modelled,1);assert.equal(r.flows[0].ready,false);assert.equal(r.top[0].kind,"pair");assert.deepEqual(hero,{id:"hero"});
});
test("player revocation aborts candidate analysis and never publishes incomplete stale result",async()=>{
 const rt=createLeijiAnalysisRuntime();let valid=true;
 const slow={...fake,async scan(h,o){await o.onBatch([model("gear","a")]);valid=false;await o.onBatch([model("gear","b")]);return {aborted:o.signal.aborted}}};
 const r=await rt.analyze({hero:{},catalog:slow,valid:()=>valid,context:{}});assert.equal(r.status,"cancelled");assert.equal(rt.snapshot(),null);
});

test("large gear catalogue cannot crowd every card and gem out of the eligible shortlist",async()=>{
 const rt=createLeijiAnalysisRuntime();
 const catalog={async scan(h,o){o.onBatch([...Array.from({length:35},(_,i)=>model("gear","g"+i)),model("card","c1"),model("gem","j1")]);return {aborted:false}}};
 const r=await rt.analyze({hero:{},catalog,context:{},pairSlots:[],valid:()=>true,modelGain:(a,b,row)=>({gain:row.kind==="gear"?.4:.05,metric:"powerMelee",trialEligible:true}),yieldTask:async()=>{}});
 assert.equal(r.completed,true);const choices=rt.candidates();assert.ok(choices.some(x=>x.row.kind==="card"));assert.ok(choices.some(x=>x.row.kind==="gem"));assert.ok(choices.length<=40);
});
