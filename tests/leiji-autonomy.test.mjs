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

test("settlement resume advances native scan phases without recounting delivered rows",async()=>{
 const rt=createLeijiAnalysisRuntime(),seen=[];let calls=0,cancel=true;
 const cat={async scan(h,o){for(let i=o.offset??0;i<6;i++){if(o.signal.aborted)return {aborted:true};const id=o.slots[0]+":"+o.kinds[0]+":"+i;seen.push(id);await o.onBatch([model(o.kinds[0],id)]);if(cancel&&++calls===2){rt.cancel("settlement");return {aborted:true}}}return {aborted:false}}};
 const opt={hero:{},catalog:cat,context:{},scanSignature:"exact",scanScope:"same",pairSlots:[],valid:()=>true};
 for(let n=0;n<20;n++){calls=0;await rt.analyze(opt);}
 cancel=false;const done=await rt.analyze(opt);assert.equal(done.completed,true);assert.equal(seen.length,180);assert.equal(new Set(seen).size,180);assert.equal(done.counts.card.count,60);assert.equal(done.counts.gem.count,60);
 rt.cancel();assert.equal(rt.snapshot(),null);
});
test("rejected top candidates cannot starve lower still eligible candidates",async()=>{
 const rt=createLeijiAnalysisRuntime(),catalog={async scan(h,o){await o.onBatch(Array.from({length:50},(_,i)=>model("gear",String(i))));return {aborted:false}}};
 await rt.analyze({hero:{},catalog,context:{},pairSlots:[],valid:()=>true,allowedCandidate:r=>Number(r.row.id)>=24,modelGain:()=>({gain:.1,trialEligible:true}),yieldTask:async()=>{}});
 assert(rt.candidates().length);assert(rt.candidates().every(r=>Number(r.row.id)>=24));
});

test("changed stock rotates first phase but discards stale report and candidate rows",async()=>{
 const rt=createLeijiAnalysisRuntime(),firsts=[];
 const c={async scan(h,o){firsts.push(o.kinds[0]);await o.onBatch([model(o.kinds[0],h.id)]);rt.cancel("settlement");return {aborted:true}}};
 const opt={catalog:c,context:{},scanScope:"same-machine",pairSlots:[],valid:()=>true,modelGain:()=>({gain:.1,trialEligible:true})};
 for(let n=0;n<3;n++)await rt.analyze({...opt,hero:{id:String(n)},scanSignature:String(n)});
 assert.deepEqual(firsts,["gear","card","gem"]);assert.equal(rt.snapshot().counts.gear.count,0);assert.equal(rt.snapshot().counts.card.count,0);assert.equal(rt.snapshot().counts.gem.count,1);assert(rt.candidates().every(c=>c.row.id==="2"));
});

test("pair prep that repeatedly gets cancelled before first result does not block second pair",async()=>{
 const rt=createLeijiAnalysisRuntime(),pairSeen=[];let stall=true;
 const c={async scan(){return {aborted:false}},async scanPairs(h,o){const key=o.slots.join("+");pairSeen.push(key);if(stall&&key==="weapon+shield"){rt.cancel("settlement");return {aborted:true}}await o.onBatch([{row:{kind:"pair",changes:[row("gear","a"),row("gear","b")],legal:true,owned:true},status:"modelled",before:{score:1},after:{score:2}}]);return {aborted:false,count:1}}};
 const opt={catalog:c,hero:{},context:{},scanSignature:"exact",scanScope:"same",valid:()=>true};
 await rt.analyze(opt);await rt.analyze(opt);assert(pairSeen.includes("acc1+acc2"));stall=false;
 const final=await rt.analyze(opt);assert.equal(final.completed,true);assert.equal(final.counts.pair.count,2);
});
