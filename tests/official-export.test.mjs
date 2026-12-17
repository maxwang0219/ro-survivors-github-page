import assert from "node:assert/strict";
import {test} from "node:test";
import {officialExport} from "../ro-survivors-frontend-2026-12-02/official-export.js";

test("official export only omits finished, non-resumable tower inventory copies", () => {
  const key = "ro-survivors.characters.v1";
  const inventory = [{uid:"shared"}];
  const heroes = ["finished","suspended","active","finished"].map((status,i) => ({
    id:i, standaloneTower:{bestScore:100, session:{
      status, char:{inventory, level:15}, checkpoint:i===3 ? {wave:3} : null
    }}
  }));
  const save = {data:{[key]:heroes, "ro-survivors.account.v1":{inventory}, other:42}};
  const original = structuredClone(save);
  const result = officialExport(save);
  assert.deepEqual(save, original);
  original.data[key][0].standaloneTower.session.char.inventory = [];
  assert.deepEqual(result, original);
});
