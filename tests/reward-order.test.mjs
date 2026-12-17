import assert from "node:assert/strict";
import test from "node:test";
import {rewardGear,rewardJewels,autoSalePrice} from "../ro-survivors-frontend-2026-12-02/reward-order.js";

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
  for (const value of [.17,.18,.16+.01,undefined,NaN,-1,0]) assert.equal(sale([skill(value)]),0);
  assert.equal(sale([skill(.12),skill(.17)]),0);
  assert.equal(sale([{stat:"basic",value:.10}]),0);
  assert.equal(sale([{stat:"str",value:.10}]),0);
  assert.equal(sale([]),0);
  for(const extra of [{safe:true},{owner:"a"},{unid:true},{cards:[4001]},{refine:1}]) {
    assert.equal(sale([skill(.12)],extra),0);
  }
  assert.equal(autoSalePrice({affixes:[skill(.1)]},()=>0),0);
});
