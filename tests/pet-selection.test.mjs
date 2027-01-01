import test from "node:test";
import assert from "node:assert/strict";
import {PET_REFERENCE,PET_NAMES,rankNativePets,petTrialChoices} from "../ro-survivors-frontend-2026-12-02/standalone-pet-selection.js";
import "../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js";
test("all verified profiles, including hand variants, have audited legal reference pets",()=>{
 const profiles={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
 assert.equal(Object.keys(PET_REFERENCE).length,Object.keys(profiles).length);
 assert.equal(Object.keys(PET_NAMES).length,37);
 for(const [key,p] of Object.entries(profiles)){const r=PET_REFERENCE[key]; assert.ok(r,key);assert.equal(r.focus,p.focus);for(const id of [r.first,r.output,r.survival,r.movement])assert.ok(PET_NAMES[id],key+id);}
});
const panel=(output=100,hp=100,dr=0,regen=5,move=1)=>({output,hp,ehp:hp/(1-dr),dr,flee:.4,regen,move});
const fixture={hero:{pet:"old"},plan:{focus:"a"},catalog:[{id:"old"},{id:"safety"},{id:"dps"},{id:"unknown"},{id:"unowned"},{id:"bad",acc:null}],owned:{old:{intimacy:1000},safety:{intimacy:910},dps:{intimacy:1000},unknown:{intimacy:1000},bad:{intimacy:1000,acc:true}},probe:h=>h.pet==="old"?panel(101):h.pet==="safety"?panel(102,108,.03,7):h.pet==="dps"?panel(106,100,0,5):h.pet==="unknown"?null:panel()};
test("actual ownership and usable native effects; unknown probe and invalid accessory skipped",()=>{
 const r=rankNativePets({...fixture,mode:"raid"});assert.deepEqual(r.rows.map(x=>x.id),["dps","safety","old"]);
 assert.equal(r.chosen.id,"dps");assert.equal(petTrialChoices(r,"old",{deaths:0,revives:0,allyDown:0,failures:0},"raid")[0].row.id,"dps");
 assert.equal(petTrialChoices(r,"old",{deaths:1,revives:0,allyDown:0,failures:0},"raid")[0].row.id,"safety");
 assert.deepEqual(petTrialChoices(r,"dps",{deaths:0,revives:0,allyDown:0,failures:0},"raid"),[]);
});
test("no owned or model unavailable is a nonblocking hold",()=>{assert.equal(rankNativePets({...fixture,owned:{},mode:"clear"}).chosen,null);assert.equal(rankNativePets({...fixture,probe:()=>null}),null);assert.deepEqual(petTrialChoices(null,"old",{},"clear"),[])});

test("team-only downings do not force personal EHP pet when a safety-preserving output pet exists",()=>{
 const r=rankNativePets({...fixture,mode:"raid"});
 assert.equal(petTrialChoices(r,"old",{deaths:0,revives:0,allyDown:3,failures:0},"raid")[0].row.id,"dps");
 assert.equal(petTrialChoices(r,"old",{deaths:1,revives:0,allyDown:3,failures:0},"raid")[0].row.id,"safety");
});
