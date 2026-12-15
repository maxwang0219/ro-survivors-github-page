import assert from "node:assert/strict";
import test from "node:test";
import {rewardGear,rewardJewels} from "../ro-survivors-frontend-2026-12-02/reward-order.js";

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
