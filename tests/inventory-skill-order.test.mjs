import test from "node:test";
import assert from "node:assert/strict";
import { skillOrder } from "../ro-survivors-frontend-2026-12-02/inventory-skill-order.js";

test("sort skill groups by localized name, then bonus and score, with basic and plain items last", () => {
  const item = (uid, skill, value, score=0) => ({uid, score, affixes:[{stat:"str",value:5},{stat:"skill",skill,value}]});
  const items = [{uid:"plain"}, {uid:"basic",affixes:[{stat:"basic",value:1}]},
    item("b","first",.7),item("small","second",.2),item("low","second",.4),item("high","second",.4,3)];
  const groups = skillOrder(items, id => ({first:"Beta",second:"Alpha",basic:"Basic"})[id], (a,b)=>b.score-a.score);
  assert.deepEqual(items.map(i=>i.uid), ["high","low","small","b","basic","plain"]);
  assert.equal(groups.get("high").name, "Alpha");
  assert.equal(groups.get("b").name,"Beta");
});
