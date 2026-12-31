import assert from "node:assert/strict";
import test from "node:test";
import {planKafraGearMove,mergeNativeWarehouseData,ACCOUNT,NATIVE_WAREHOUSE,NATIVE_RESERVE} from "../ro-survivors-frontend-2026-12-02/custom-kafra-storage.js";
const item=i=>({uid:"gear"+i,itemId:1219,quality:5,tier:4,refine:10,cards:[4144,4331,null,null],jewels:["g.str.4","g.str.4"],affixes:[{stat:"skill",skill:"venom_knife",value:.2}],safe:i%2===0,locked:i%3===0});
test("custom warehouse keeps >10k gear objects, cards, gems, materials, and per-character location indices",()=>{
 const inventory=Array.from({length:10025},(_,i)=>item(i));
 const stash={inventory,cards:{4144:55},jewels:{"g.str.4":100},materials:{1:500},kafra:1000,kafraBag:{byHero:{h1:["gear2"],h2:["gear5"]},cards:{4144:2}}};
 const copy=structuredClone(stash);
 const ids=inventory.slice(100,7000).map(x=>x.uid),move=planKafraGearMove(stash,"h1",ids,true,{worn:new Set(["gear0"])});
 assert.equal(move.inventory,inventory);assert.deepEqual(move.kafraBag.byHero.h2,["gear5"]);assert.deepEqual(move.kafraBag.cards,{4144:2});
 assert.equal(move.kafraBag.byHero.h1.length,ids.length+1);assert.deepEqual(stash,copy);
 const back=planKafraGearMove(move,"h1",ids,false);assert.deepEqual(back,stash);
 assert.equal(planKafraGearMove(stash,"h1",["gear0"],true,{worn:new Set(["gear0"])}),null);
 assert.equal(planKafraGearMove(stash,"h1",["gear4","missing"],true),null);
 assert.equal(planKafraGearMove(stash,"h1",["gear4","gear4"],true),null);
 assert.equal(planKafraGearMove(stash,"h1",["gear5"],true,{eligible:()=>false}),null);
 assert.equal(planKafraGearMove(stash,"h1",["gear2"],true),null);
 assert.deepEqual(stash,copy);
});
test("native v2.17 deposit and reserve import is lossless, no capacity sale or mutation",()=>{
 const inventory=Array.from({length:1000},(_,i)=>item(i));
 const warehouse=Array.from({length:5000},(_,i)=>item(i+1000));
 const reserve=Array.from({length:4000},(_,i)=>item(i+6000));
 const data={[ACCOUNT]:{inventory,cards:{4144:7},kafra:300,kafraBag:{byHero:{hero:["gear2"]}}},[NATIVE_WAREHOUSE]:warehouse,[NATIVE_RESERVE]:reserve};
 const before=structuredClone(data),merged=mergeNativeWarehouseData(data);
 assert.equal(merged[ACCOUNT].inventory.length,10000);assert.deepEqual(merged[ACCOUNT].inventory,[...inventory,...warehouse,...reserve]);
 assert.deepEqual(merged[ACCOUNT].kafraBag,data[ACCOUNT].kafraBag);assert.equal(merged[ACCOUNT].kafra,300);
 assert.equal(Object.hasOwn(merged,NATIVE_WAREHOUSE),false);assert.equal(Object.hasOwn(merged,NATIVE_RESERVE),false);
 assert.deepEqual(data,before);assert.equal(mergeNativeWarehouseData(merged),merged);
 assert.throws(()=>mergeNativeWarehouseData({...data,[NATIVE_RESERVE]:[inventory[0]]}),/UID/);
 assert.deepEqual(data,before);
});

import {stockPreview,planNewStock,stockKey,attributeFit,sharedStorageCounts,canCarryForJob,referencedStockUids} from "../ro-survivors-frontend-2026-12-02/smart-warehouse.js";
import {splitOfficialInventory} from "../ro-survivors-frontend-2026-12-02/official-export.js";
const drop=(uid,extra={},stat=4)=>({uid,itemId:1813,tier:4,quality:5,ilvl:60,cards:[null,null,null,null],affixes:[{stat:"skill",skill:"finger_offensive",value:.2},{stat:"str",value:stat},{stat:"cd",value:.04}],...extra});
test("smart stock keeps exact item/skill/star ID, primary and secondary stats, explicit protections, and independent UIDs",()=>{
 const high=[drop("a",{},8),drop("b",{},7),drop("c",{},6),drop("d",{},5)];
 const off=drop("off",{affixes:[{stat:"skill",skill:"finger_offensive",value:.2},{stat:"int",value:4}]});
 const unknown=drop("unknown",{affixes:[{stat:"skill",skill:"future_skill",value:.2},{stat:"int",value:4}]});
 const p=[...high,off,unknown,drop("locked",{safe:true}),drop("refined",{refine:10}),drop("socketed",{jewels:["g.str.4"]}),drop("worn"),drop("saved"),drop("star",{itemId:1814})];
 const before=structuredClone(p),result=stockPreview(p,{worn:new Set(["worn"]),explicit:i=>i.uid==="saved"});
 assert.equal(attributeFit(off).bad,1);assert.equal(attributeFit(unknown).known,false);
 assert.deepEqual(result.excess.map(x=>x.item.uid),["c","d"]);
 assert.deepEqual(result.offstats.map(x=>x.item.uid),["off"]);
 assert.ok(result.keep.some(i=>i.uid==="star"));assert.ok(result.keep.some(i=>i.uid==="unknown"));
 assert.equal(result.protected,5);assert.deepEqual(p,before);
 assert.notEqual(stockKey(high[0]),stockKey(p.at(-1)));
 assert.equal(stockPreview(high,{limit:()=>4}).excess.length,0);
});
test("smart new loot sells mismatched or weaker new items; replaces at most one old equivalent and never protected items",()=>{
 const items=[drop("a",{},4),drop("b",{},5),drop("locked",{safe:true},1),drop("better",{},7),drop("worse",{},2),drop("off",{affixes:[{stat:"skill",skill:"finger_offensive",value:.2},{stat:"int",value:4}]})];
 const p=planNewStock(items,new Set(["better","worse","off"]));
 assert.deepEqual([...p.replaceOld],["a"]);assert.deepEqual([...p.sellNew].sort(),["off","worse"]);assert.equal(items.length,6);
 const legacy=Array.from({length:6001},(_,i)=>drop("protected-"+i,{refine:10}));
 const full=planNewStock([...legacy,drop("new")],new Set(["new"]),{capacity:true,actualWorn:new Set(),allNewUids:new Set(["new"])});
 assert.deepEqual([...full.sellNew],["new"]);assert.equal(full.replaceOld.size,0);
});
test("shared account counts duplicate bag references once; class bag accepts only permitted skills; explicit preset UID stays protected",()=>{
 const stash={inventory:[drop("one"),drop("two"),drop("three")],kafraBag:{byHero:{h1:["one"],h2:["one","two"]}},customLoadouts:{champion:[{equipped:{weapon:"two"}}]}};
 assert.deepEqual(sharedStorageCounts(stash,new Set(["three"])),{worn:1,bag:2,warehouse:0,total:2,overflow:0});
 assert.equal(canCarryForJob(stash.inventory[0],{eligible:()=>true,skills:new Set(["finger_offensive"])}),true);
 assert.equal(canCarryForJob(stash.inventory[0],{eligible:()=>true,skills:new Set(["venom_knife"])}),false);
 assert.equal(canCarryForJob(stash.inventory[0],{eligible:()=>false,skills:new Set(["finger_offensive"])}),false);
 assert.deepEqual([...referencedStockUids(stash,new Set(["three"]))],["three","two"]);
});
test("official export splits 1,000 bag and 5,000 warehouse, worn exempt, overflow in native reserve; reimport preserves all gear",()=>{
 const inventory=Array.from({length:7029},(_,i)=>drop("gear"+i,{safe:i%9===0}));
 const worn=["gear0","gear1"],data={[ACCOUNT]:{inventory,cards:{4144:9},jewels:{"g.str.4":3},kafra:400,kafraBag:{byHero:{a:["gear2"]}}},"ro-survivors.characters.v1":[{id:"a",equipped:{weapon:worn[0]}},{id:"b",equipped:{weapon:worn[1]}}]};
 const before=structuredClone(data),native=splitOfficialInventory(data);
 assert.equal(native[ACCOUNT].inventory.length,1002);assert.equal(native[NATIVE_WAREHOUSE].length,5000);assert.equal(native[NATIVE_RESERVE].length,1027);
 assert.deepEqual(native[ACCOUNT].cards,data[ACCOUNT].cards);assert.deepEqual(native[ACCOUNT].jewels,data[ACCOUNT].jewels);assert.equal(native[ACCOUNT].kafra,400);
 assert.deepEqual(splitOfficialInventory(native),native);
 const back=mergeNativeWarehouseData(native);
 const byUid=a=>a.sort((x,y)=>x.uid.localeCompare(y.uid));
 assert.deepEqual(byUid(back[ACCOUNT].inventory.slice()),byUid(inventory.slice()));assert.deepEqual(data,before);
});
test("identical full rolls never consume multiple spare slots, regardless of dual/accessory quota or affix order",()=>{
 const a=drop("a",{},8),b=drop("b",{affixes:a.affixes.slice().reverse()},8),c=drop("c",{},7),d=drop("d",{safe:true},8);
 const better={...a,uid:"best-level",ilvl:80},different={...a,uid:"different-source",src:"other"};
 const p=stockPreview([a,b,c,d,better,different],{limit:()=>4});
 assert.deepEqual(p.excess.map(x=>x.item.uid).sort(),["a","b"]);assert.ok(p.excess.every(x=>x.exact));
 assert.deepEqual(p.keep.map(i=>i.uid).sort(),["best-level","c","different-source"]);assert.equal(p.protected,1);
 const next=planNewStock([a,b,c,d],new Set(["b"]),{limit:()=>4});
 assert.deepEqual([...next.sellNew],["b"]);assert.equal(next.replaceOld.size,0);
 const upgrade=planNewStock([a,better,d],new Set(["best-level"]),{limit:()=>4});
 assert.deepEqual([...upgrade.replaceOld],["a"]);assert.equal(upgrade.sellNew.size,0);
});