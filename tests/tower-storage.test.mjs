import assert from "node:assert/strict";
import {test} from "node:test";
import {encodeLocal, decodeLocal} from "../ro-survivors-frontend-2026-12-02/tower-storage.js";

const key = "ro-survivors.characters.v1";

test("large tower snapshots round trip exactly without altering shared items", () => {
  const inventory = Array.from({length:5000}, (_, uid) => ({uid, itemId:123, affixes:["STR", "test", uid]}));
  const raw = JSON.stringify(["active", "finished", "suspended"].map(status =>
    ({standaloneTower:{session:{status, char:{inventory}}}})));
  const packed = encodeLocal(key, raw);
  assert.ok(packed.length < raw.length / 2);
  assert.equal(decodeLocal(key, packed), raw);
  assert.equal(decodeLocal(key, raw), raw);
  assert.equal(encodeLocal("ro-survivors.account.v1", raw), raw);
  assert.equal(decodeLocal(key, null), null);
  assert.equal(encodeLocal(key, "[]"), "[]");
});
