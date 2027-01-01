import test from "node:test";import assert from "node:assert/strict";import {leijiGemDemand,draftLeijiGemFill} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-gem-demand.js";
const parse=k=>typeof k==="string"?{color:k[0],what:k.split(".")[1],quality:+k.at(-1)}:null;
const hero={id:"h",equipped:{weapon:"w",armor:"a",shoes:"s"},inventory:[{uid:"w",jewels:["r.other.4","r.bash.3"]},{uid:"a",jewels:["b.hp.4",null]},{uid:"s",locked:true,jewels:[null,null]}]};
const config={hero,plan:{skills:["bash"]},desired:(slot)=>slot==="weapon"?["r.bash.4","r.bash.4"]:["b.dr.4","b.hp.4"],parse,legal:()=>true,holes:()=>2,protectedItem:i=>i.locked};
test("only needed logical gems, keep compatible legendary and locked items",()=>{
 const d=leijiGemDemand(config);assert.equal(d.holes.length,3);assert.deepEqual(d.craft,[{kind:"craft",key:"r.bash.4",quantity:2},{kind:"craft",key:"b.hp.4",quantity:1}]);
});
test("isolated gem fill conserves stock and previous gem, never changes source",()=>{
 const account={inventory:structuredClone(hero.inventory),jewels:{"r.bash.4":1}};
 const r=leijiGemDemand(config).holes[0],draft=draftLeijiGemFill(hero,account,r,{...config});
 assert.equal(draft.hero.inventory[0].jewels[0],"r.bash.4");assert.deepEqual(draft.account.jewels,{"r.other.4":1});assert.equal(hero.inventory[0].jewels[0],"r.other.4");
 assert.equal(draftLeijiGemFill(hero,account,{...r,prior:"different"},config),null);
});
