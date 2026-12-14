import {test} from "node:test";
import assert from "node:assert/strict";
import {direction,fingerprint} from "../ro-survivors-frontend-2026-12-02/cloud-state.js";
const base = {revision: 6,hash:"A"};
test("first login and missing or reset server never push silently", () => {
  for (const rev of [0,4,6,7]) assert.equal(direction(null,"B",rev,true),"choose");
  for (const rev of [0,4]) assert.equal(direction(base,"B",rev,true),"choose");
  assert.equal(direction(base,"B",6,false),"choose");
});
test("a single changed side wins and two changed sides require a decision", () => {
  assert.equal(direction(base,"A",6,true),"same");
  assert.equal(direction(base,"B",6,true),"upload");
  assert.equal(direction(base,"A",7,true),"download");
  assert.equal(direction(base,"B",7,true),"conflict");
});
test("compare actual progress, ignoring timestamps and localStorage enumeration order", async () => {
  const a = await fingerprint({data:{a:1,b:2},exportedAt:"old"});
  assert.equal(a,await fingerprint({data:{b:2,a:1},exportedAt:"new"}));
  assert.notEqual(a,await fingerprint({data:{a:1,b:3}}));
});
