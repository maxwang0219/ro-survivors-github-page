import {checkProfile} from "./cloud-profile.js";
// A different account or a browser with no baseline must choose a direction first.
export function direction(base, localHash, remoteRevision, hasCharacters) {
  if (!base) return "choose";
  if (remoteRevision < base.revision || remoteRevision === 0) return "choose";
  const dirty = base.hash !== localHash;
  if (remoteRevision !== base.revision) return dirty ? "conflict" : "download";
  return !dirty ? "same" : hasCharacters ? "upload" : "choose";
}

export async function fingerprint(save) {
  const data = Object.fromEntries(Object.entries(save.data).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0));
  checkProfile(save);
  const bytes = new TextEncoder().encode(JSON.stringify(save.customV1 ? [data,save.customV1] : data));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

// Portable data is unchanged. Cloud-only metadata stays outside save.data.
export const intervals = [0,1,3,5,10,20,50];
export function backupInterval(value) {
  return intervals.includes(value) ? value : 10;
}
export function progress(save) {
  return save.data["ro-survivors.characters.v1"].map(c => ({
    id:c.id, level:c.level??1, runs:c.record?.runs??0, kills:c.record?.totalKills??0
  }));
}
export function regression(previous,save) {
  const current=new Map(progress(save).map(x=>[x.id,x]));
  for(const old of previous??[]){
    const now=current.get(old.id);
    if(!now) return "角色數量或身分有變動";
    if(now.level<old.level || now.runs<old.runs || now.kills<old.kills) return "角色等級、累計場次或擊殺數倒退";
  }
  return "";
}
export function inspectProgress(save) {
  const heroes=progress(save),account=save.data["ro-survivors.account.v1"];
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  if(!heroes.length||heroes.some(c=>!c.id||!natural(c.level)||!c.level||!natural(c.runs)||!natural(c.kills)))
    throw Error("角色資料異常");
  if(!account||!Array.isArray(account.inventory))throw Error("共用背包不完整");
  if(![account.kafra??0,account.dust??0,...Object.values(account.cards??{}),...Object.values(account.jewels??{}),...Object.values(account.materials??{})].every(natural))
    throw Error("點數或物品數量異常");
  const ids=new Set();
  for(const item of account.inventory){
    if(!item.uid||ids.has(item.uid))throw Error("裝備編號重複或遺失");
    ids.add(item.uid);
  }
  for(const c of save.data["ro-survivors.characters.v1"]){
    if(Object.values(c.equipped??{}).some(id=>id&&!ids.has(id)))throw Error("穿戴中的裝備不在背包");
  }
}
export async function checkedCloud(text,check){
  const save=check(text);
  if(Object.hasOwn(save,"customV1")&&!save.cloudHash)throw Error("自訂備份缺少校驗碼");
  inspectProgress(save);
  if(Object.hasOwn(save,"cloudHash")&&save.cloudHash!==await fingerprint(save))throw Error("備份校驗碼不符");
  return save;
}
export async function encodeCloud(save,check,device){
  inspectProgress(save);
  const hash=await fingerprint(save);
  const payload=JSON.stringify({...save,sourceDevice:device,cloudHash:hash});
  const size=new Blob([payload]).size;
  if(size>16777216)throw Error("備份超過 16 MiB");
  check(payload);
  return {payload,hash,size};
}
