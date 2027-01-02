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

import {stockPreview,planNewStock,stockKey,exactStockKey,attributeFit,sharedStorageCounts,canCarryForJob,referencedStockUids} from "../ro-survivors-frontend-2026-12-02/smart-warehouse.js";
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
 assert.ok(result.dataOffstats.some(i=>i.item.uid==="star"));assert.ok(result.dataOffstats.some(i=>i.item.uid==="unknown"));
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
 assert.equal(full.sellNew.size,0);assert.equal(full.replaceOld.size,0);assert.equal(full.heldOverflow,2);
});
test("shared account counts duplicate bag references once; class bag accepts only permitted skills; explicit preset UID stays protected",()=>{
 const stash={inventory:[drop("one"),drop("two"),drop("three")],kafraBag:{byHero:{h1:["one"],h2:["one","two"]}},customLoadouts:{champion:[{equipped:{weapon:"two"}}]}};
 assert.deepEqual(sharedStorageCounts(stash,new Set(["three"])),{worn:1,bag:2,warehouse:0,total:2,overflow:0});
 assert.equal(canCarryForJob(stash.inventory[0],{eligible:()=>true,skills:new Set(["finger_offensive"])}),true);
 assert.equal(canCarryForJob(stash.inventory[0],{eligible:()=>true,skills:new Set(["venom_knife"])}),false);
 assert.equal(canCarryForJob(stash.inventory[0],{eligible:()=>false,skills:new Set(["finger_offensive"])}),false);
 assert.deepEqual([...referencedStockUids(stash,new Set(["three"]))],["three","two","one"]);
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

import {verifiedStockRows,exactVerifiedStock,requiredVerifiedCopies} from "../ro-survivors-frontend-2026-12-02/verified-stock.js";
import {createStatSkillMatcher} from "../ro-survivors-frontend-2026-12-02/bag-sale.js";
import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
import {loadoutProtected,protectedGear,saleRule} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {keepStrictGear} from "../ro-survivors-frontend-2026-12-02/reward-order.js";
const exactFixture=(uid,piece,extra={})=>({uid,itemId:piece.id,tier:4,quality:5,ilvl:60,cards:piece.cards.map(()=>null),
  affixes:[...piece.roll.map(a=>({...a})),piece.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:piece.affix,value:.2}],...extra});
test("all 89 verified full kits including Knight variants are protected by exact item, skill and full roll; no false-positive mismatch or ordinary cleanup",()=>{
 const references=verifiedStockRows(),matcher=createStatSkillMatcher(LOADOUT_JOBS),items=[];
 assert.equal(references.length,89);assert.equal(new Set(references.map(([key])=>key.split("/")[0])).size,17);
 for(const [key,row] of references)for(const [slot,piece] of Object.entries(row.gear)){
   const item=exactFixture(key+"/"+slot,piece);items.push(item);
   assert.equal(exactVerifiedStock(item),true,item.uid);
   assert.equal(!!matcher(item),attributeFit(item).missing===true,item.uid);
   assert.equal(loadoutProtected(item),true,item.uid);
   assert.equal(protectedGear(item),true,item.uid);
   assert.equal(saleRule(item,slot,true,new Set(),20,{foreign:true,requirePair:true,pair:["hp"]}),0,item.uid);
   assert.equal(attributeFit(item).known,true,item.uid);
   assert.equal(attributeFit(item).bad,0,item.uid);
   assert.equal(keepStrictGear(item),true,item.uid);
 }
 assert.equal(items.length,870);
 const snapshot=structuredClone(items),preview=stockPreview(items);
 const obsolete=items.filter(x=>attributeFit(x).missing===true);
 assert.equal(preview.offstats.length,obsolete.length);assert.equal(preview.tradeoffs.length,0);
 assert.ok(preview.excess.every(row=>row.safe&&row.exact));
 const expected=new Map();
 for(const item of items.filter(x=>!attributeFit(x).missing)){
   const k=exactStockKey(item);expected.set(k,Math.min((expected.get(k)??0)+1,Math.max(1,requiredVerifiedCopies(item))));
 }
 assert.equal(preview.keep.length,[...expected.values()].reduce((a,b)=>a+b,0));
 const plan=planNewStock(items,new Set(items.map(x=>x.uid)),{capacity:true});
 assert.equal(plan.replaceOld.size,0);assert.equal(items.length-plan.sellNew.size,preview.keep.length);
 assert.deepEqual(items,snapshot);
});
test("exact reference recognition does not exempt another item ID, incomplete roll, different skill or near-but-lower real roll",()=>{
 const piece=verifiedStockRows().find(([key])=>key==="clown/clear")[1].gear.weapon;
 const item=exactFixture("candidate",piece);
 assert.equal(exactVerifiedStock(item),true);
 assert.equal(exactVerifiedStock({...item,affixes:item.affixes.slice().reverse()}),true);
 assert.equal(exactVerifiedStock({...item,itemId:999999}),false);
 assert.equal(exactVerifiedStock({...item,affixes:item.affixes.slice(1)}),false);
 assert.equal(exactVerifiedStock({...item,affixes:item.affixes.map(a=>a.stat==="skill"?{...a,skill:"future_skill"}:a)}),false);
 assert.equal(exactVerifiedStock({...item,affixes:item.affixes.map(a=>a.stat==="skill"?{...a,value:.1999}:a)}),false);
 assert.equal(exactVerifiedStock({...item,tier:3}),false);
 assert.equal(exactVerifiedStock({...item,unid:true}),false);
});
test("new non-dominated variants and unknown future skills survive quota and full account; only confirmed equivalent duplicate or proven dominance sold",()=>{
 const piece=verifiedStockRows().find(([key])=>key==="champion/clear")[1].gear.weapon;
 const base=[{stat:"skill",skill:"finger_offensive",value:.2},{stat:"str",value:4},{stat:"agi",value:4}];
 const make=(uid,rest,extra={})=>drop(uid,{affixes:[...base,...rest],...extra});
 const first=make("fast",[{stat:"cd",value:.04},{stat:"crit",value:.04}]);
 const second=make("ranged",[{stat:"area",value:.04},{stat:"crit",value:.04}]);
 const third=make("durable",[{stat:"flee",value:.04},{stat:"armor",value:1.6}]);
 const exact=exactFixture("reference",piece);
 assert.equal(exactVerifiedStock(exact),true);
 // All of these use native core/offense/defense rolls but support different
 // combat situations; heuristic ranking isn't a proof of superiority.
 const before=[first,second,third,exact];
 const plan=planNewStock(before,new Set(["durable","reference"]));
 assert.equal(plan.sellNew.size,0);assert.equal(plan.replaceOld.size,0);
 const preview=stockPreview(before);
 assert.equal(preview.excess.length,0);assert.equal(preview.offstats.length,0);
 assert.ok(preview.keep.some(x=>x.uid==="reference"));
 const repeat={...third,uid:"repeat",affixes:third.affixes.slice().reverse()};
 assert.deepEqual([...planNewStock([...before,repeat],new Set(["repeat"])).sellNew],["repeat"]);
 const weaker=make("weak",[{stat:"cd",value:.02},{stat:"crit",value:.04}]);
 assert.deepEqual([...planNewStock([...before,weaker],new Set(["weak"])).sellNew],["weak"]);
 const upgradedReference={...exact,uid:"new-reference",ilvl:70};
 const replace=planNewStock([...before,upgradedReference],new Set(["new-reference"]));
 assert.deepEqual([...replace.replaceOld],["reference"]);assert.equal(replace.sellNew.size,0);
 const future=drop("future",{affixes:[{stat:"skill",skill:"unseen_future_skill",value:.2},{stat:"int",value:4}]});
 const legacy=Array.from({length:6000},(_,i)=>drop("reserve"+i,{refine:10}));
 const futureItem=drop("future-item",{itemId:999999,affixes:[{stat:"skill",skill:"finger_offensive",value:.2},{stat:"int",value:4}]});
 assert.equal(attributeFit(futureItem).known,false,"unknown item+known skill is not enough to prove a stat mismatch");
 const full=planNewStock([...legacy,...before,future,futureItem],new Set(["durable","reference","future","future-item"]),{capacity:true});
 assert.equal(full.sellNew.size,0);assert.equal(full.replaceOld.size,0);assert.equal(full.heldOverflow,6);
});
test("personal bag, explicit lock variants, and equipped/refined/socketed gear are never stock-cleanup candidates",()=>{
 const rows=[drop("other-bag"),drop("bag-current"),drop("preset"),drop("worn"),drop("locked",{locked:true}),drop("cardlocked",{cardLocked:true}),drop("jewelLocked",{jewelLocked:true}),drop("socketlocked",{socketLocked:true}),drop("refined",{refine:1}),drop("socketed",{cards:[4115]}),drop("gemmed",{jewels:["g.str.4"]})];
 const stash={inventory:rows,kafraBag:{byHero:{first:["bag-current"],second:["other-bag"]}},customLoadouts:{champion:[{weapon:"preset"}]}};
 const worn=referencedStockUids(stash,new Set(["worn"]));
 const preview=stockPreview(rows,{worn});
 assert.equal(preview.protected,rows.length);assert.equal(preview.excess.length,0);
 const plan=planNewStock(rows,new Set(rows.map(i=>i.uid)),{capacity:true,worn});
 assert.equal(plan.sellNew.size+plan.replaceOld.size,0);
 for(const x of rows.slice(4,9)){
   assert.equal(protectedGear(x),true,x.uid);
   assert.equal(saleRule(x,"weapon",true,new Set(),20,{foreign:true}),0,x.uid);
 }
});


test("paired exact verified rolls retain the actual simultaneous accessory and dual-weapon count, not redundant third copies",()=>{
 for(const [key,slot] of [["champion/clear","acc1"],["assassin_cross/clear","weapon"]]){
   const gear=verifiedStockRows().find(([k])=>k===key)[1].gear[slot];
   const first=exactFixture("pair-a",gear),second={...first,uid:"pair-b"},third={...first,uid:"pair-c"};
   assert.equal(requiredVerifiedCopies(first),2,key);
   const preview=stockPreview([first,second,third]);
   assert.deepEqual(preview.keep.map(x=>x.uid),["pair-a","pair-b"]);
   assert.deepEqual(preview.excess.map(x=>x.item.uid),["pair-c"]);
   assert.equal(planNewStock([first,second],new Set(["pair-b"])).sellNew.size,0);
   assert.deepEqual([...planNewStock([first,second,third],new Set(["pair-c"])).sellNew],["pair-c"]);
   const better={...third,ilvl:70};
   assert.deepEqual([...planNewStock([first,second,better],new Set(["pair-c"])).replaceOld],["pair-b"]);
 }
});


import {fitLoadoutCapacity} from "../ro-survivors-frontend-2026-12-02/smart-warehouse.js";
const fullSwapFixture=(extra=0)=>{
 const inventory=[drop("sword",{itemId:1138}),drop("shield",{itemId:2110}),drop("spear",{itemId:1477}),
  ...Array.from({length:5999+extra},(_,i)=>drop("stock"+i,{refine:10}))];
 const bagFiller=inventory.slice(3,1002+extra).map(i=>i.uid);
 const before={inventory,cards:{4144:7},jewels:{"g.str.4":9},kafra:999,
   kafraBag:{byHero:{first:["sword","shield","spear",...bagFiller.slice(0,998+extra)],other:[bagFiller.at(-1)]},cards:{4144:2}}};
 return {before,wornA:new Set(["sword","shield"]),wornB:new Set(["spear"])};
};
test("full 6000 loose/1000 carried: pure sword+shield to two-hand and back retains all UIDs, routes current gear only, official reserve roundtrip",()=>{
 const {before,wornA,wornB}=fullSwapFixture();
 const snapshot=structuredClone(before);
 assert.deepEqual(sharedStorageCounts(before,wornA),{worn:2,bag:1000,warehouse:5000,total:6000,overflow:0});
 const proposed=structuredClone(before);
 assert.equal(sharedStorageCounts(proposed,wornB).bag,1001);
 const swapped=fitLoadoutCapacity(before,proposed,wornA,wornB,"first");
 assert.ok(swapped);
 assert.deepEqual(sharedStorageCounts(swapped,wornB),{worn:1,bag:1000,warehouse:5001,total:6001,overflow:1});
 assert.deepEqual(swapped.inventory,before.inventory);assert.deepEqual(swapped.kafraBag.byHero.other,before.kafraBag.byHero.other);
 assert.deepEqual(swapped.kafraBag.cards,before.kafraBag.cards);assert.deepEqual(swapped.cards,before.cards);assert.deepEqual(swapped.jewels,before.jewels);assert.equal(swapped.kafra,before.kafra);
 assert.deepEqual(before,snapshot);assert.deepEqual(proposed,snapshot,"planner must not mutate draft input");
 const data={[ACCOUNT]:swapped,"ro-survivors.characters.v1":[{id:"first",equipped:{weapon:"spear"}},{id:"other",equipped:{}}]};
 const official=splitOfficialInventory(data),merged=mergeNativeWarehouseData(official);
 assert.equal(official[NATIVE_RESERVE].length,1);
 assert.deepEqual(merged[ACCOUNT].inventory.map(x=>x.uid).sort(),before.inventory.map(x=>x.uid).sort());
 const back=fitLoadoutCapacity(swapped,structuredClone(swapped),wornB,wornA,"first");
 assert.ok(back);assert.equal(sharedStorageCounts(back,wornA).total,6000);
 assert.deepEqual(back.inventory,before.inventory);
 assert.deepEqual(back.kafraBag.byHero.other,before.kafraBag.byHero.other);
});
test("overcap existing stock may switch without new UID; newly issued gear keeps original capacity rejection",()=>{
 const {before,wornA,wornB}=fullSwapFixture(3);
 assert.equal(sharedStorageCounts(before,wornA).total,6003);assert.equal(sharedStorageCounts(before,wornA).bag,1003);
 const swapped=fitLoadoutCapacity(before,structuredClone(before),wornA,wornB,"first");
 assert.ok(swapped);assert.equal(sharedStorageCounts(swapped,wornB).total,6004);assert.equal(sharedStorageCounts(swapped,wornB).bag,1003);
 const issued={...structuredClone(before),inventory:[...before.inventory,drop("issued-new",{itemId:1477})]};
 assert.equal(fitLoadoutCapacity(before,issued,wornA,new Set(["issued-new"]),"first"),null);
 const duplicate={...structuredClone(before),inventory:[...before.inventory,structuredClone(before.inventory[0])]};
 assert.equal(fitLoadoutCapacity(before,duplicate,wornA,wornB,"first"),null);
 const low={inventory:before.inventory.slice(0,4)};
 const enough={inventory:[...low.inventory,drop("allowed-new")]};
 assert.equal(fitLoadoutCapacity(low,enough,wornA,wornA,"first"),enough,"new issuance within original limits is unchanged");
});
test("full bag reservation change prefers old carried stock, cannot route another hero's references, handles mixed legacy retired refs",()=>{
 const {before,wornA}=fullSwapFixture(),newlyAssigned="stock2000";
 const proposed=structuredClone(before);proposed.kafraBag.byHero.first.push(newlyAssigned);
 const fit=fitLoadoutCapacity(before,proposed,wornA,wornA,"first");
 assert.ok(fit);assert.deepEqual(fit.kafraBag,before.kafraBag);assert.deepEqual(fit.inventory,before.inventory);
 const legacy=structuredClone(before);legacy.kafraBag.gear=["sword","shield"];
 const swapped=fitLoadoutCapacity(legacy,structuredClone(legacy),wornA,new Set(["spear"]),"first");
 assert.ok(swapped);assert.equal(sharedStorageCounts(swapped,new Set(["spear"])).bag,1000);
 assert.deepEqual(swapped.kafraBag.byHero.other,legacy.kafraBag.byHero.other);
 // Only unrelated foreign references caused the overflow; current hero has
 // no eligible location to route. Do not alter any other character's list.
 const foreignOnly={inventory:before.inventory,kafraBag:{byHero:{other:before.inventory.slice(3,1003).map(x=>x.uid)}}};
 const foreignProposed=structuredClone(foreignOnly);foreignProposed.kafraBag.byHero.other.push("stock3000");
 assert.equal(fitLoadoutCapacity(foreignOnly,foreignProposed,wornA,wornA,"first"),null);
});

test("V2.18 starter gear uses zero shared slots and cannot be sold by custom wrong-primary/unknown-data cleanup",()=>{
 const {before,wornA,wornB}=fullSwapFixture();
 const starters=[{uid:"starter-a",itemId:1101,owner:"first",cards:[],affixes:[]},
   {uid:"starter-b",itemId:1701,owner:"other",cards:[],affixes:[]},
   {uid:"starter-legacy",itemId:2301,cards:[],affixes:[]}];
 before.inventory.push(...starters);
 before.kafraBag.byHero.first.push("starter-a","starter-legacy");
 before.kafraBag.byHero.other.push("starter-b");
 assert.deepEqual(sharedStorageCounts(before,wornA),{worn:2,bag:1000,warehouse:5000,total:6000,overflow:0});
 const draft=structuredClone(before);
 // Optional starter index precedes the retiring shield: the capacity planner
 // must not decrement ordinary usage by routing a zero-cost starter.
 draft.kafraBag.byHero.first.unshift("starter-a");
 const swapped=fitLoadoutCapacity(before,draft,wornA,wornB,"first");
 assert.ok(swapped);
 assert.deepEqual(sharedStorageCounts(swapped,wornB),{worn:1,bag:1000,warehouse:5001,total:6001,overflow:1});
 assert.ok(swapped.kafraBag.byHero.first.includes("starter-a"));
 assert.ok(swapped.kafraBag.byHero.first.includes("starter-legacy"));
 assert.deepEqual(swapped.kafraBag.byHero.other,before.kafraBag.byHero.other);
 assert.deepEqual(swapped.inventory,before.inventory);
 const preview=stockPreview(starters);
 assert.equal(preview.dataOffstats.length,0);
 assert.ok(preview.protectedDataOffstats.every(x=>x.reason.includes("初始裝備")));
 const plan=planNewStock(starters,new Set(starters.map(x=>x.uid)),{capacity:true});
 assert.equal(plan.heldOverflow,0);assert.equal(plan.sellNew.size,0);assert.equal(plan.replaceOld.size,0);
});
