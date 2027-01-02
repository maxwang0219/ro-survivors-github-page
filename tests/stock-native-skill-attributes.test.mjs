import test from "node:test";
import assert from "node:assert/strict";
import {SKILL_ATTRIBUTES} from "../ro-survivors-frontend-2026-12-02/standalone-skill-attributes-data.js";
import {classifyStockAttributes,stockSkillFormula} from "../ro-survivors-frontend-2026-12-02/skill-attribute-fit.js";
import {stockPreview,planNewStock,stockProtected,referencedStockUids,prepareStockCleanup} from "../ro-survivors-frontend-2026-12-02/smart-warehouse.js";
import {createStatSkillMatcher,statSkillReview} from "../ro-survivors-frontend-2026-12-02/bag-sale.js";
globalThis.document={createElement:()=>({relList:{supports:()=>true},getContext:()=>({})}),addEventListener(){},querySelectorAll:()=>[]};
globalThis.window={addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}})};
globalThis.localStorage={getItem(){return null},setItem(){}};
globalThis.location=new URL("http://localhost/");
const {bg:items,gearRules}=await import("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js");
const native=(item,skill)=>!!items[item.itemId]&&Number.isInteger(item.tier)&&gearRules.pool(item.itemId,undefined,item.tier).some(id=>id===skill||id==="beast_strafe"&&skill==="beast_strafing");
const mk=(uid,itemId,skill,stats,extra={})=>({uid,itemId,tier:4,quality:5,ilvl:72,cards:[],affixes:[...stats.map(stat=>({stat,value:4})),{stat:'cd',value:.04},{stat:'armor',value:1.6},{stat:'skill',skill,value:.2}],...extra});
const opts={legalSkill:native};
test("native source confirms the exact previously omitted acid_terror items; old inventory is preview-only, new ordinary drops sell",()=>{
 const variants=[1528,2527,18893,2115,2292,2367,2419];
 for(const id of variants){
   const bad=mk("new-"+id,id,"acid_terror",["int","dex"]),ok=mk("ok-"+id,id,"acid_terror",["str","agi"]), old={...bad,uid:"old-"+id};
   assert.equal(native(bad,"acid_terror"),true,id);
   assert.equal(classifyStockAttributes(bad,native).status,"wrong_main",id);
   assert.equal(classifyStockAttributes(ok,native).status,"valid",id);
   const preview=stockPreview([old,ok],opts);
   assert.deepEqual(preview.offstats.map(x=>x.item.uid),[old.uid],id);
   const plan=planNewStock([old,bad,ok],new Set([bad.uid,ok.uid]),opts);
   assert.deepEqual([...plan.sellNew],[bad.uid],id);assert.equal(plan.replaceOld.has(old.uid),false);
 }
});
test("actual all 242 formula entries, native 306 equipment registry and every native tier-four skill-tagged pair validated",()=>{
 assert.equal(Object.keys(SKILL_ATTRIBUTES).length,242);
 assert.equal(Object.keys(items).length,306);
 let pairs=0,wrong=0,nonDirect=0,valid=0,advanced=0,unknown=0,alias=0;
 for(const [id,def] of Object.entries(items)){
   for(const skillRaw of gearRules.pool(Number(id),undefined,4)??[]){
     const skill=skillRaw==="beast_strafe"?"beast_strafing":skillRaw;
     if(skillRaw!==skill)alias++;
     pairs++;
     const f=stockSkillFormula(skill),safe=f.primary.length?f.primary.slice(0,f.kind==="either"?1:2):["int","dex"];
     const item=mk("fit",Number(id),skill,safe);
     const got=classifyStockAttributes(item,native);
     assert.equal(native(item,skill),true);
     assert.notEqual(got.status,"wrong_main",id+":"+skill);
     if(got.status==="valid"||got.status==="verified")valid++;
     if(f.kind==="non-direct"){nonDirect++;assert.equal(got.bad,0);}
     if(f.kind==="unknown"){unknown++;assert.equal(got.bad,0)}
     const wrongAxis=["str","int","dex"].filter(s=>!f.primary.includes(s)&&!f.secondary.includes(s));
     if(f.primary.length&&wrongAxis.length){
       const bad=mk("bad",Number(id),skill,wrongAxis.slice(0,2));
       const b=classifyStockAttributes(bad,native);
       if(b.status==="review_advanced_alternative"){advanced++;continue;}
       assert.equal(b.status,"wrong_main",id+":"+skill);
       assert.ok(b.bad);
       wrong++;
     }
   }
 }
 console.log({pairs,valid,wrong,nonDirect,advanced,unknown,alias});
 assert.ok(pairs>1000&&wrong>1000);
 assert.deepEqual(stockSkillFormula("acid_terror").primary,["str"]);
 assert.deepEqual(stockSkillFormula("advanced_acid_bomb").primary,["int","dex"]);
 assert.deepEqual(stockSkillFormula("ruwach").primary,["str","int"]);
 assert.equal(stockSkillFormula("hindsight").kind,"non-direct");
});
test("no-primary both incompatible and utility-only are selected, all other uncertain or protected data remain non-automatic",()=>{
 const wrong=mk("wrong",2527,"acid_terror",["dex","int"]);
 const utility=mk("utility",2527,"acid_terror",["agi","vit"]);
 const mixed=mk("mixed",2527,"acid_terror",["str","dex"]);
 const unknownSkill=mk("unknown-skill",2527,"future_skill",["dex","int"]);
 const unknownPair=mk("unknown-pair",999999,"acid_terror",["dex","int"]);
 const illegalPair=mk("illegal-pair",1528,"sharp_shooting",["str","int"]);
 let hybrid;
 for(const id of Object.keys(items)){
  for(const skill of gearRules.pool(Number(id),undefined,4)??[]){if(stockSkillFormula(skill).kind==="hybrid"){const f=stockSkillFormula(skill);hybrid=mk("hybrid",Number(id),skill,[f.primary[0],"agi"]);break}}
  if(hybrid)break;
 }
 assert.ok(hybrid);
 const protect=[{...wrong,uid:"locked",locked:true},{...wrong,uid:"safe",safe:true},{...wrong,uid:"equipped"},{...wrong,uid:"foreign"},{...wrong,uid:"npc"},{...wrong,uid:"cardLocked",cardLocked:true,cards:[4147]},{...wrong,uid:"gemLocked",gemLocked:true,jewels:["r.acid_terror.4"]}];
 const refined={...wrong,uid:"refined",refine:10},card={...wrong,uid:"card",cards:[4147]},gem={...wrong,uid:"gem",jewels:["r.acid_terror.4"]};
 const rows=[wrong,utility,mixed,hybrid,unknownSkill,unknownPair,illegalPair,refined,card,gem,...protect],snapshot=structuredClone(rows);
 const worn=referencedStockUids({inventory:rows,customLoadouts:{creator:{weapon:"npc"}},kafraBag:{byHero:{other:["foreign"]}}},new Set(["equipped"]));
 const options={...opts,worn,validItem:i=>!!items[i.itemId],validCard:id=>id===4147,validJewel:key=>key==="r.acid_terror.4"};
 const preview=stockPreview(rows,options),plan=planNewStock(rows,new Set(rows.map(r=>r.uid)),options);
 assert.deepEqual([...plan.sellNew].sort(),["utility","wrong"]);assert.equal(plan.replaceOld.size,0);
 assert.deepEqual(preview.offstats.map(x=>x.item.uid).sort(),["card","gem","refined","utility","wrong"]);
 assert.deepEqual(preview.review.map(x=>x.item.uid).sort(),["hybrid","mixed"]);
 assert.equal(preview.protectedOffstats.length,protect.length);
 assert.deepEqual(preview.dataOffstats.map(x=>x.item.uid).sort(),["illegal-pair","unknown-skill"]);
 assert.deepEqual(preview.protectedDataOffstats.map(x=>x.item.uid),["unknown-pair"]);
 assert.deepEqual(rows,snapshot);
 const matcher=createStatSkillMatcher([],null,native);
 assert.equal(matcher(wrong)?.skill,"acid_terror");assert.equal(matcher(utility)?.status,"missing_primary");
 for(const r of [mixed,hybrid,unknownPair,unknownSkill,illegalPair])assert.equal(matcher(r),null,r.uid);
 assert.equal(statSkillReview(mixed,native)?.status,"mixed_primary");assert.equal(statSkillReview(hybrid,native)?.status,"hybrid_partial");
});
test("explicit refined + socketed and lower legal tier cleanup returns every resource, preserves locks, aborts all on invalid quantity/price/stale UID",()=>{
 const bad=mk("old-one",2527,"acid_terror",["int","dex"],{refine:10,cards:[4147,4147],jewels:["r.acid_terror.4","r.acid_terror.4","g.str.4"]});
 const second={...bad,uid:"old-two",cards:[],jewels:[]};
 const lower=mk("lower",2402,"flaming_petals",["str","agi"],{tier:3,quality:5,refine:3,cards:[],jewels:[],affixes:[{stat:"str",value:3},{stat:"agi",value:3},{stat:"cd",value:.03},{stat:"armor",value:1.2},{stat:"skill",skill:"flaming_petals",value:.17}]});
 const locked={...bad,uid:"locked",jewelLocked:true},worn={...bad,uid:"worn"},reserved={...bad,uid:"reserved"};
 const incomplete={...bad,uid:"incomplete",affixes:null,refine:10},unknownId={...bad,uid:"unknown-id",itemId:999999},badSocket={...bad,uid:"bad-socket",jewels:["invalid"]},unknownMetadata={...bad,uid:"metadata",futureCosmeticNote:"harmless"};
 const stash={inventory:[bad,second,lower,locked,worn,reserved,incomplete,unknownId,badSocket,unknownMetadata],cards:{4147:3},jewels:{"r.acid_terror.4":5},kafra:999};
 const options={...opts,worn:new Set(["worn","reserved"]),validItem:i=>!!items[i.itemId],validCard:id=>id===4147,validJewel:key=>["r.acid_terror.4","g.str.4"].includes(key),price:()=>100};
 const p=stockPreview(stash.inventory,options);
 assert.deepEqual(p.offstats.map(r=>r.item.uid).sort(),["lower","metadata","old-one","old-two"]);
 assert.deepEqual(p.dataOffstats.map(r=>r.item.uid),["incomplete"]);
 assert.deepEqual(p.protectedDataOffstats.map(r=>r.item.uid),["unknown-id"]);
 assert.deepEqual(p.protectedOffstats.map(r=>r.item.uid).sort(),["bad-socket","locked","reserved","worn"]);
 const allowed=new Set([...p.offstats,...p.dataOffstats].map(x=>x.item.uid)),ctx={...options,allowed,wrongUids:allowed};
 const before=structuredClone(stash),{stash:after,gain}=prepareStockCleanup(stash,new Set(["old-one","old-two","lower","incomplete"]),ctx);
 assert.equal(gain,400);assert.equal(after.kafra,1399);
 assert.deepEqual(after.cards,{4147:7});assert.deepEqual(after.jewels,{"r.acid_terror.4":9,"g.str.4":2});
 assert.deepEqual(after.inventory.map(x=>x.uid),["locked","worn","reserved","unknown-id","bad-socket","metadata"]);assert.deepEqual(stash,before);
 for(const ids of [["worn"],["locked"],["reserved"],["unknown-id"],["bad-socket"],["missing"]])assert.throws(()=>prepareStockCleanup(stash,new Set(ids),ctx));
 const overflow={...stash,cards:{4147:Number.MAX_SAFE_INTEGER}};assert.throws(()=>prepareStockCleanup(overflow,new Set(["old-one","old-two"]),ctx),/數量異常/);assert.deepEqual(overflow.inventory,stash.inventory);
 assert.throws(()=>prepareStockCleanup(stash,new Set(["old-one","old-two"]),{...ctx,price:i=>i.uid==="old-two"?0:100}),/價格異常/);
 assert.throws(()=>prepareStockCleanup(stash,new Set(["old-one"]),{...ctx,validJewel:()=>false}),/寶石無法驗證/);
 assert.deepEqual(stash,before);
});

test("unidentified items have a visible protection reason and are never selected or sold before identification",()=>{
 const unknown=mk("unidentified",2527,"acid_terror",["int","dex"],{unid:true,affixes:[]}), identified=mk("identified",2527,"acid_terror",["int","dex"]);
 const stash={inventory:[unknown,identified],cards:{},jewels:{},kafra:100};
 const ctx={...opts,validItem:i=>!!items[i.itemId],price:()=>10,validCard:()=>true,validJewel:()=>true};
 const p=stockPreview(stash.inventory,ctx);
 assert.deepEqual(p.offstats.map(x=>x.item.uid),["identified"]);
 assert.equal(p.dataOffstats.length,0);
 assert.deepEqual(p.protectedDataOffstats.map(x=>[x.item.uid,x.reason]),[["unidentified","未鑑定，請先鑑定後再整理"]]);
 assert.deepEqual([...planNewStock(stash.inventory,new Set(["unidentified","identified"]),ctx).sellNew],["identified"]);
 const before=structuredClone(stash),allowed=new Set(["identified"]);
 assert.throws(()=>prepareStockCleanup(stash,new Set(["unidentified"]),{...ctx,allowed,wrongUids:allowed}));
 // Defence in depth: an inconsistent allow-list still cannot sell unidentified gear.
 const forged=new Set(["unidentified"]);
 assert.throws(()=>prepareStockCleanup(stash,forged,{...ctx,allowed:forged,wrongUids:forged}),/未鑑定裝備/);
 assert.deepEqual(stash,before);
});

test("native starter data is not a defect; malformed socket shapes remain blocked and cannot disable unrelated loot analysis",()=>{
 const starter={uid:"starter",itemId:1101,cards:[],owner:"hero"};
 const cards=mk("malformed-cards",2527,"acid_terror",["str","agi"],{cards:"invalid"});
 const jewels=mk("malformed-jewels",2527,"acid_terror",["int","dex"],{jewels:{invalid:true}});
 const newWrong=mk("new-wrong",2527,"acid_terror",["int","dex"]);
 const stash={inventory:[starter,cards,jewels,newWrong],cards:{},jewels:{},kafra:100};
 const ctx={...opts,validItem:i=>!!items[i.itemId],price:()=>10,validCard:()=>true,validJewel:()=>true};
 const p=stockPreview(stash.inventory,ctx);
 assert.deepEqual(p.offstats.map(x=>x.item.uid),["new-wrong"]);
 assert.deepEqual(p.protectedDataOffstats.map(x=>x.item.uid),["malformed-cards","malformed-jewels"]);
 assert.equal(p.dataOffstats.length,0);
 assert.deepEqual([...planNewStock(stash.inventory,new Set(stash.inventory.map(x=>x.uid)),ctx).sellNew],["new-wrong"]);
 for(const item of [cards,jewels]){
   const ids=new Set([item.uid]);
   assert.throws(()=>prepareStockCleanup(stash,ids,{...ctx,allowed:ids,wrongUids:ids}),/鑲嵌資料結構異常/);
 }
});
