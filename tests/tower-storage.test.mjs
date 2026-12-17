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
const stash = "ro-survivors.account.v1";
test("a fresh page recovers a large shared stash and detects damaged gzip", async () => {
  const inventory = Array.from({length:6500}, (_, uid) => ({uid, itemId:9, affixes:["STR", "VIT", uid]}));
  const raw = JSON.stringify({inventory, cards:{31:5}, kafra:234, jewels:[1]});
  const packed = encodeLocal(stash, raw);
  assert.ok(packed.length < raw.length / 2);
  const fresh = await import("../ro-survivors-frontend-2026-12-02/tower-storage.js?fresh");
  assert.equal(fresh.decodeLocal(stash, packed), raw);
  const data = JSON.parse(packed);
  const bytes = Buffer.from(data.inventory.roInventoryGzipV1.split(":")[1], "base64");
  bytes[bytes.length - 8] ^= 1;
  data.inventory.roInventoryGzipV1 = "ro-tower-gzip-v1:" + bytes.toString("base64");
  assert.throws(() => fresh.decodeLocal(stash, JSON.stringify(data)), /Damaged/);
  assert.equal(fresh.decodeLocal(stash, raw), raw);
  assert.equal(fresh.decodeLocal(stash, packed), raw);
});
