import test from "node:test";
import assert from "node:assert/strict";
import {cardCategories, statusSources, rank, protectedGear, saleMatches, saleRule, passes, overflow, makeTools} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
const item={tier:4,quality:5,affixes:[{stat:"skill",skill:"bash",value:.16},{stat:"str",value:4},{stat:"cd",value:.04}]};
test("quick selection intersects filters and never includes high or protected rolls",()=>{
  assert.equal(passes(item,["str","cd"]),true);
  assert.equal(passes(item,["str","cd","vit"]),false);
  const match=i=>saleMatches(i,"5","4",17);
  assert.ok(match(item));
  for(const patch of [{quality:4},{tier:3},{refine:1},{safe:true},{owner:"abc"},{jewels:["r"]},{cards:[4001]},{unid:true},{affixes:[]}]){
    assert.equal(match({...item,...patch}),false);
  }
  for(const [value,badge] of [[.17,""],[.18,""],[.19,"⭐"],[.2,"👑"]]){
    const high={...item,affixes:[...item.affixes,{stat:"skill",skill:"other",value}]};
    assert.equal(rank(high),badge);
    assert.equal(match(high),false);
    assert.equal(protectedGear(high),value===.2);
  }
});
test("status warnings use permanent caps",()=>{
  assert.equal(overflow({critChance:.99,flee:.49}).length,0);
  assert.equal(overflow({critChance:1,flee:.5,damageReduction:.61}).length,3);
});
test("loot frequencies count runs and track sold drops without duplicating a stage",()=>{
  const store=new Map();
  globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  try{
    store.set("ro.custom.tools.v1.targets",JSON.stringify(["g7","c8"]));
    const tools=makeTools({gearName:String,card:String});
    const game={stageId:"test",runCards:[8],runLoot:[{id:7},{id:7}]};
    assert.deepEqual(tools.finish(game,{id:"a"},true,11),["7","8"]);
    tools.finish({...game,runCards:[]},{id:"a"},false,0);
    const value=JSON.parse(store.get("ro.custom.tools.v1.runs.a")).test;
    assert.deepEqual(value,{n:2,win:1,hits:{g7:2,c8:1},gear:4,card:1,points:11});
  }finally{delete globalThis.localStorage}
});

test("status sources split equipment, talents, socket bonuses and pets without changing the hero",()=>{
  const hero={stats:{vit:4},pet:"poring",talents:{hp:5},equipped:{armor:"a"},
    inventory:[{uid:"a",refine:3,cards:[7],jewels:[11]},{uid:"spare",refine:100}]};
  const before=structuredClone(hero);
  const rows=statusSources(hero,{
    base:()=>({vit:1}),pierce:()=>0,
    stats:c=>{
      const a=c.inventory.find(x=>x.uid===c.equipped.armor);
      return {maxHp:100+(c.stats.vit-1)*2+(a?10+a.refine+(a.cards[0]||0)+(a.jewels[0]||0):0)+
        (c.talents.hp||0)+(c.pet?13:0),flee:Math.min(.5,(a?.refine||0)*.15+(c.pet ? .3 : 0))};
    }
  });
  assert.deepEqual(rows("HP"),[["基礎與職業","100"],["點數","+6"],["裝備","+10"],["精煉","+3"],["天賦","+5"],["卡片","+7"],["寶石","+11"],["寵物","+13"]]);
  assert.deepEqual(rows("Flee"),[["精煉","+45%"],["寵物","+5%"]]);
  assert.deepEqual(hero,before);
});
test("crown protection is limited to T4 relics and legendary sockets lock any quality",()=>{
  const full={...item,affixes:[{stat:"skill",skill:"bash",value:.2}]};
  const gold={...full,quality:4};
  assert.equal(protectedGear(full),true);
  assert.equal(protectedGear(gold),false);
  assert.equal(saleMatches(gold,"4","4",0),true);
  const plain={...item,quality:3,affixes:[{stat:"str",value:4}]};
  const unid={...item,quality:2,unid:true,affixes:[]};
  assert.equal(saleMatches(plain,"3","4",17),false);
  assert.equal(saleMatches(plain,"3","4",17,{noSkill:true}),true);
  assert.equal(saleMatches(unid,"2","4",17),false);
  assert.equal(saleMatches(unid,"2","4",17,{unid:true}),true);
  assert.equal(protectedGear({...full,tier:3}),false);
  assert.equal(protectedGear({...gold,refine:1}),true);
  assert.equal(protectedGear({...gold,safe:true}),true);
  for(const q of [0,1,2,3,4]){
    for(const key of ["r.firebolt.","y.fire_wall.area."]){
      assert.equal(protectedGear({...gold,jewels:[null,"r.firebolt.0",key+q]}),q===4);
    }
  }
  const noCd={...gold,affixes:[{stat:"skill",skill:"bash",value:.18},{stat:"str",value:4}]};
  const hasCd={...gold,affixes:[{stat:"skill",skill:"bash",value:.18},{stat:"cd",value:.04}]};
  assert.equal(saleRule(noCd,"weapon",false,new Set(["bash"]),15,{pair:["cd"],requirePair:true}),-1);
  assert.equal(saleRule(hasCd,"weapon",false,new Set(["bash"]),15,{pair:["cd"],requirePair:true}),0);
  assert.equal(passes({...gold,cards:[null],jewels:[]},["no_card","no_jewel"]),true);
  assert.equal(passes({...gold,cards:[4001],jewels:[]},["no_card"]),false);
  assert.equal(passes({...gold,cards:[4001],jewels:["r.bash.1"]},["has_card","has_jewel"]),true);
  const lkGear={tier:4,quality:3,itemId:1466,affixes:[{stat:"skill",skill:"pierce",value:.2}],cards:[null],jewels:[]};
  assert.equal(protectedGear(lkGear),true);
  assert.equal(saleRule(lkGear,"weapon",false,new Set(["pierce"]),15,{pair:["cd"],requirePair:true}),0);
  const lowLkGear={...lkGear,affixes:[{stat:"skill",skill:"pierce",value:.15}]};
  assert.equal(protectedGear(lowLkGear),false);
});

test("duplicate selection ranks skill before score and skips sockets, locked and reserved items",async()=>{
  const {duplicates}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
  const items=[.17,.19,.18,.17,.18,.15].map((value,uid)=>({...item,uid:String(uid),itemId:2311,cards:[null],affixes:[{stat:"skill",skill:"bash",value}]}));
  items[3].safe=true;items[4].jewels=["g.str.1"];
  const rows=duplicates(items,1,new Set(["5"]),i=>i.uid==="0"?100:0);
  assert.deepEqual(rows.map(i=>i.uid),["2","0"]);
});
test("switching sockets conserves gems and cards and rejects incomplete requests",async()=>{
  const {fitPlan}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
  const gear={armor:"a"},i={uid:"a",itemId:2311,cards:[1],jewels:["g.str.1"]};
  const stash={inventory:[i],cards:{2:1},jewels:{"g.vit.2":1}},rules={holes:()=>1,card:()=>true,gem:()=>true};
  const request=[{...i,cards:[2],jewels:["g.vit.2"]}];
  const result=fitPlan(stash,gear,request,rules);
  assert.deepEqual(result.cards,{1:1});assert.deepEqual(result.jewels,{"g.str.1":1});
  assert.deepEqual(fitPlan(result,gear,[i],rules),stash);
  assert.throws(()=>fitPlan({...stash,jewels:{}},gear,request,rules));
  assert.deepEqual(stash.inventory[0].cards,[1]);
});

test("card category uses monster rank, including event drops and shared cards",()=>{
  const ranks=cardCategories({poring:4001,ice_titan:4417,garm:4324,common:4324,duplicate:4324},
    {ice_titan:{boss:"mini"},garm:{boss:"mvp"},duplicate:{boss:"mini"}});
  assert.equal(ranks.get(4001)??0,0);
  assert.equal(ranks.get(4417),1);
  for(const id of [4324,94147,94148])assert.equal(ranks.get(id),2);
});

test("drop alerts match the skill and the selected raw percentage on the same affix",async()=>{
  const {watchedRolls}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
  const rule={gear:true,skills:["bash","bolt"],pcts:[18,20]};
  const item={affixes:[{stat:"skill",skill:"bash",value:.19},{stat:"skill",skill:"other",value:.20},{stat:"vit",value:.18}]};
  assert.deepEqual(watchedRolls(item,rule),[]);
  item.affixes.push({stat:"skill",skill:"bolt",value:.18},{stat:"skill",skill:"bash",value:.2});
  assert.equal(watchedRolls(item,rule).length,2);
  assert.equal(watchedRolls(item,{...rule,skills:[]}).length,3);
  assert.deepEqual(watchedRolls({...item,unid:true},rule),[]);
  assert.deepEqual(watchedRolls(item,{...rule,gear:false}),[]);
});

test("relic-only settlement filters lower tiers before optional keep rules",async()=>{
 const {saleRule,SELL_BELOW_RELIC}=await import("../ro-survivors-frontend-2026-12-02/play-tools.js");
 const rule=(item,r={t4Only:true})=>saleRule(item,"armor",false,new Set(["bash"]),19,r);
 for(let tier=1;tier<=4;tier++)for(let quality=0;quality<=5;quality++){
   const item={tier,quality,itemId:1,affixes:[]};
   assert.equal(rule(item),tier===4&&quality===5?19:SELL_BELOW_RELIC);
   assert.equal(rule(item,{}),19);
 }
 const gear={tier:4,quality:4,itemId:1,affixes:[{stat:"skill",skill:"bash",value:.20}]};
 assert.equal(rule(gear,{t4Only:true,items:[1],perfect:true}),SELL_BELOW_RELIC);
 assert.equal(rule({...gear,quality:5}),0);
 for(const extra of [{unid:true},{safe:true},{owner:"a"},{refine:5},{cards:[4001]},{jewels:["g.str.4"]}])
   assert.equal(rule({...gear,...extra}),0);
});
