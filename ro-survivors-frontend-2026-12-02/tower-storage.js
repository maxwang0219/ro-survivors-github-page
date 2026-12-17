import { gzipSync, gunzipSync } from "./vendor/fflate-0.8.2/esm/browser.js";

// Only the browser's working copy uses this encoding. Portable saves, history,
// cloud hashes, and the game itself always see the original inventory arrays.
const roster = "ro-survivors.characters.v1";
const account = "ro-survivors.account.v1";
const inventoryTag = "roInventoryGzipV1";
const prefix = "ro-tower-gzip-v1:";
const decoder = new TextDecoder("utf-8", {fatal:true});

function unpack(value) {
  const bytes = Uint8Array.from(atob(value.slice(prefix.length)), c => c.charCodeAt(0));
  const size = new DataView(bytes.buffer).getUint32(bytes.length - 4, true);
  if (size > 32 * 1024 * 1024) throw Error("Oversized tower snapshot");
  const plain = gunzipSync(bytes, {out:new Uint8Array(size)});
  let crc = -1;
  for (const byte of plain) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  if (plain.length !== size || (~crc >>> 0) !== new DataView(bytes.buffer).getUint32(bytes.length - 8, true)) {
    throw Error("Damaged inventory");
  }
  const items = JSON.parse(decoder.decode(plain));
  if (!Array.isArray(items)) throw Error("Invalid tower snapshot");
  return items;
}

const crcTable = Uint32Array.from({length:256}, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});

// Keep one immutable string pair per key. Always compare the actual storage
// string, including after another tab changes it or a restore rolls back.
const recent = new Map();
export function encodeLocal(key, raw) {
  if ((key !== roster && key !== account) || raw.length < 250000) return raw;
  if (recent.get(key)?.raw === raw) return recent.get(key).packed;
  const data = JSON.parse(raw);
  const targets = key === account ? [data] : data.map(hero => hero.standaloneTower?.session?.char);
  let changed = false;
  for (const snapshot of targets) {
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
      snapshot.inventory = key === account ? {[inventoryTag]:encoded} : encoded;
      changed = true;
    }
  }
  if (!changed) return raw;
  const packed = JSON.stringify(data);
  recent.set(key, {raw, packed});
  return packed;
}

export function decodeLocal(key, raw) {
  if ((key !== roster && key !== account) || !raw) return raw;
  if (recent.get(key)?.packed === raw) return recent.get(key).raw;
  if (!raw.includes(key === account ? inventoryTag : prefix)) return raw;
  const data = JSON.parse(raw);
  for (const snapshot of key === account ? [data] : data.map(hero => hero.standaloneTower?.session?.char)) {
    const value = key === account ? snapshot?.inventory?.[inventoryTag] : snapshot?.inventory;
    if (typeof value === "string" && value.startsWith(prefix)) snapshot.inventory = unpack(value);
  }
  const decoded = JSON.stringify(data);
  recent.set(key, {raw:decoded, packed:raw});
  return decoded;
}
