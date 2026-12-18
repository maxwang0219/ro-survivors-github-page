import assert from "node:assert/strict";
import test from "node:test";
import {collectGroundLoot,rewardGear,rewardJewels,autoSalePrice,hasHighSkillRoll} from "../ro-survivors-frontend-2026-12-02/reward-order.js";

test("reward equipment uses tier, quality, localized skill and bonus without moving original indices",()=>{
  const item=(skill,value,tier=4,quality=4)=>({tier,quality,affixes:[{stat:"skill",skill,value}]});
  const gear=[
    item("a",.6,3), item("a",.4), item("z",.1), item("z",.2),item("z",.2),
    item("z",.4,4,2),{tier:4,quality:4},{tier:4,quality:4,affixes:[{stat:"basic",value:.7}]},
    {...item("z",.9),unid:true},
  ];
  const original=structuredClone(gear);
  const sorted=rewardGear(gear,id=>id==="a"?"Beta":"Alpha");
  assert.deepEqual(sorted.map(r=>r.index),[3,4,2,1,7,6,8,5,0]);
  for(const r of sorted)assert.equal(r.item,gear[r.index]);
  assert.deepEqual(gear,original);
});

test("jewels group colors by skill inside each quality and keep duplicates",()=>{
  const gem=(color,what,quality=4)=>({color,what,quality});
  const jewels=[gem("r","one",1),gem("g","str"),gem("y","one"),gem("r","two"),gem("r","one"),gem("r","one")];
  const original=structuredClone(jewels);
  assert.deepEqual(rewardJewels(jewels,id=>id,id=>id),[4,5,2,3,1,0].map(i=>original[i]));
  assert.deepEqual(jewels,original);
});

test("auto-sale credits the normal price only below the skill threshold", () => {
  const skill = value => ({stat:"skill",skill:"bash",value});
  const sale = (affixes, extra={}) => autoSalePrice({affixes,...extra}, () => 123);
  assert.equal(sale([skill(.16)]),123);
  assert.equal(sale([skill(.169)]),123);
  assert.equal(sale([skill(.16),skill(.12)]),123);
  for (const value of [.17,.18,.16+.01,.189]) assert.equal(sale([skill(value)]),123);
  assert.equal(sale([skill(.17),skill(.18)]),123);
  for (const value of [.19,.20,.18+.01,undefined,NaN,-1,0]) assert.equal(sale([skill(value)]),0);
  assert.equal(sale([skill(.12),skill(.19)]),0);
  assert.equal(sale([{stat:"basic",value:.10}]),0);
  assert.equal(sale([{stat:"str",value:.10}]),0);
  assert.equal(sale([]),0);
  for(const extra of [{safe:true},{owner:"a"},{unid:true},{cards:[4001]},{refine:1}]) {
    assert.equal(sale([skill(.12)],extra),0);
  }
  assert.equal(autoSalePrice({affixes:[skill(.1)]},()=>0),0);
});

test("solo settlement collects live gear and cards once, retaining distinct copies and leaving other pickups alone",()=>{
  const loot={kind:"loot",ref:2311,quality:5,src:"poring"};
  const card={kind:"card",ref:4001};
  const rest=["egg","zeny","chest","drop","magnet"].map(kind=>({kind}));
  const game={localStageLoot:true,runLoot:[{id:99}],runCards:[4001],pickups:[{...card,dead:true},{...card},{...card},{...loot,dead:true},{...loot},{...loot},...rest],
    collect(drop,options,quiet){assert.equal(quiet,true);if(drop.kind==="card")return this.runCards.push(drop.ref);this.runLoot.push({id:drop.ref,src:drop.src})},
    sweepPickups(){this.pickups=this.pickups.filter(x=>!x.dead)}};
  assert.deepEqual(collectGroundLoot(game),{gear:2,cards:2});
  assert.deepEqual(collectGroundLoot(game),{gear:0,cards:0});
  assert.deepEqual(game.runCards,[4001,4001,4001]);
  assert.deepEqual(game.pickups,rest);
  assert.deepEqual(game.runLoot.map(x=>x.id),[99,2311,2311]);
  assert.equal(game.runLoot[1].src,"poring");
});
test("shared and special settlement modes keep their own pickup rules",()=>{
  for(const flags of [{localStageLoot:false},{coop:{}},{standaloneParty:true},{serverDrops:true},{serverLoot:true},
    {endless:{}},{guildWar:{}},{pvp:true},{wbRun:{}},{script:{worldRun:true}}]){
    const drop={kind:"loot",ref:2311};
    assert.deepEqual(collectGroundLoot({localStageLoot:true,pickups:[drop],runLoot:[],...flags}),{gear:0,cards:0});
    assert.ok(!drop.dead);
  }
});

test("settlement and T4 display agree at every selectable threshold",()=>{
  const roll=value=>({stat:"skill",skill:"bash",value:value/100});
  for(let threshold=15;threshold<=20;threshold++){
    for(let n=10;n<=20;n++){
      const item={affixes:[roll(10),roll(n)]};
      assert.equal(autoSalePrice(item,()=>125,threshold),n<threshold?125:0);
      assert.equal(hasHighSkillRoll(item,threshold),n>=threshold);
      assert.equal(autoSalePrice({...item,safe:true},()=>125,threshold),0);
      assert.equal(autoSalePrice({...item,unid:true},()=>125,threshold),0);
    }
  }
  for(const invalid of [14,21,19.5,"20",null,NaN])
    assert.equal(autoSalePrice({affixes:[roll(10)]},()=>125,invalid),0);
});
