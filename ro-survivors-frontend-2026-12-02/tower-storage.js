import { gzipSync, gunzipSync } from "./vendor/fflate-0.8.2/esm/browser.js";

// Only the browser's working copy uses this encoding. Portable saves, history,
// cloud hashes, and the game itself always see the original inventory arrays.
const roster = "ro-survivors.characters.v1";
const prefix = "ro-tower-gzip-v1:";
const decoder = new TextDecoder("utf-8", {fatal:true});

function unpack(value) {
  const bytes = Uint8Array.from(atob(value.slice(prefix.length)), c => c.charCodeAt(0));
  const size = new DataView(bytes.buffer).getUint32(bytes.length - 4, true);
  if (size > 32 * 1024 * 1024) throw Error("Oversized tower snapshot");
  const items = JSON.parse(decoder.decode(gunzipSync(bytes, {out:new Uint8Array(size)})));
  if (!Array.isArray(items)) throw Error("Invalid tower snapshot");
  return items;
}

export function encodeLocal(key, raw) {
  if (key !== roster || raw.length < 250000) return raw;
  const heroes = JSON.parse(raw);
  for (const hero of heroes) {
    const snapshot = hero.standaloneTower?.session?.char;
    if (!Array.isArray(snapshot?.inventory)) continue;
    const json = JSON.stringify(snapshot.inventory);
    if (json.length < 50000) continue;
    const bytes = gzipSync(new TextEncoder().encode(json), {level:1, mtime:0});
    let binary = "";
    for (let i = 0; i < bytes.length; i += 16384) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    }
    const encoded = prefix + btoa(binary);
    if (encoded.length < json.length && JSON.stringify(unpack(encoded)) === json) {
      snapshot.inventory = encoded;
    }
  }
  return JSON.stringify(heroes);
}

export function decodeLocal(key, raw) {
  if (key !== roster || !raw?.includes(prefix)) return raw;
  const heroes = JSON.parse(raw);
  for (const hero of heroes) {
    const snapshot = hero.standaloneTower?.session?.char;
    const value = snapshot?.inventory;
    if (typeof value === "string" && value.startsWith(prefix)) snapshot.inventory = unpack(value);
  }
  return JSON.stringify(heroes);
}
