import test from "node:test";import assert from "node:assert/strict";
import {leijiRollbackReservations} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-reservations.js";
test("rollback resources are reserved by exact local receipt, including paired gear and duplicate loose stock",()=>{
  const account="aaaaaaaaaaaaaaaa",other="bbbbbbbbbbbbbbbb",heroes=["A","B","C","D","E"].map(id=>({id}));
  const receipt=(hero,changes,scope=account)=>({after:{hero,account:scope},restoreRef:{changes}});
  const rows={A:receipt("A",[{kind:"gear",prior:"old-main",next:"new-main"},{kind:"gear",prior:"old-shield",next:null}]),B:receipt("B",[{kind:"gem",uid:"socket-a",prior:"r.skill.4",next:"g.str.4"}]),C:receipt("C",[{kind:"gem",uid:"socket-b",prior:"r.skill.4",next:"g.agi.4"},{kind:"card",uid:"socket-b",prior:4144,next:4145}]),D:receipt("D",[{kind:"gear",prior:"unrelated"}],other)};
  const readReceipt=h=>rows[h.id],all=leijiRollbackReservations(heroes,account,null,{readReceipt});
  assert.deepEqual(all,{gear:["old-main","old-shield","socket-a","socket-b"],cards:{"4144":1},jewels:{"r.skill.4":2}});
  assert.equal(leijiRollbackReservations(heroes,account,null,{readReceipt,exceptHero:"B"}).jewels["r.skill.4"],1);
  delete rows.A;assert.ok(!leijiRollbackReservations(heroes,account,null,{readReceipt}).gear.includes("old-main"));
});
