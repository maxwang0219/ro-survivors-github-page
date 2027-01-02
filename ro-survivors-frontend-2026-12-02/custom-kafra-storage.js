// Custom warehouse: location is a sparse per-character index into the one
// account inventory. Do not copy equipment or enforce official slot limits.
export const NATIVE_WAREHOUSE="ro-survivors.warehouse.v1";
export const NATIVE_RESERVE="ro-survivors.reserve.v1";
export const ACCOUNT="ro-survivors.account.v1";

export function planKafraGearMove(stash,heroId,uids,withdraw,{worn=new Set(),eligible=()=>true}={}){
  if(!Array.isArray(uids)||!uids.length||new Set(uids).size!==uids.length||!heroId)return null;
  const inventory=stash.inventory||[], items=new Map(inventory.map(it=>[it.uid,it]));
  const bag=stash.kafraBag||{}, list=bag.byHero?.[heroId]??bag.gear??[];
  const next=new Set(list);
  const foreign=new Set(Object.entries(bag.byHero??{}).filter(([id])=>id!==heroId).flatMap(([,ids])=>Array.isArray(ids)?ids:[]));
  for(const uid of uids){
    const item=items.get(uid);
    if(!item||worn.has(uid)||!eligible(item)||next.has(uid)===withdraw||withdraw&&foreign.has(uid))return null;
  }
  for(const uid of uids)withdraw?next.add(uid):next.delete(uid);
  const nextBag={...bag,byHero:{...bag.byHero,[heroId]:[...next]}};
  delete nextBag.gear;
  return {...stash,kafraBag:nextBag};
}

// Imported v2.17 native backups split real gear objects into three lists.
// Restore into the custom shared inventory in one transaction, without a
// capacity cut, selling gear, changing item fields, or merging distinct UIDs.
export function mergeNativeWarehouseData(data){
  if(!Object.hasOwn(data,NATIVE_WAREHOUSE)&&!Object.hasOwn(data,NATIVE_RESERVE))return data;
  const account=data[ACCOUNT]??{},bag=account.inventory??[];
  const warehouse=data[NATIVE_WAREHOUSE]??[],reserve=data[NATIVE_RESERVE]??[];
  if(![bag,warehouse,reserve].every(Array.isArray))throw Error("Invalid warehouse lists");
  const inventory=[...bag,...warehouse,...reserve],seen=new Set();
  for(const item of inventory){
    if(!item||typeof item.uid!=="string"||!item.uid||seen.has(item.uid))throw Error("重複或無效的倉庫裝備 UID，已取消匯入");
    seen.add(item.uid);
  }
  const next={...data,[ACCOUNT]:{...account,inventory}};
  delete next[NATIVE_WAREHOUSE];delete next[NATIVE_RESERVE];
  return next;
}

// The previous published client may have split local gear before this update.
// Run before the game or cloud listeners can observe a partially restored bag.
export async function restoreSplitBags(storage, prefixes, decode, encode) {
  const before = new Map(), changes = new Map();
  for (const prefix of prefixes) {
    const data = {};
    for (const key of [ACCOUNT,NATIVE_WAREHOUSE,NATIVE_RESERVE]) {
      const raw = storage.getItem(prefix + key);
      before.set(prefix + key,raw);
      if (raw === null) continue;
      data[key] = JSON.parse(decode(key,raw));
      if (key !== ACCOUNT) {
        if (!Array.isArray(data[key])) throw Error("Invalid warehouse list");
        changes.set(prefix + key,null);
      } else if (!data[key] || typeof data[key] !== "object" || Array.isArray(data[key])) {
        throw Error("Invalid account");
      }
    }
    const merged = mergeNativeWarehouseData(data);
    if (data[NATIVE_WAREHOUSE]?.length || data[NATIVE_RESERVE]?.length)
      changes.set(prefix + ACCOUNT,encode(ACCOUNT,JSON.stringify(merged[ACCOUNT])));
  }
  if (changes.size) await storage.replace(changes, () =>
    [...before].every(([key,value]) => storage.getItem(key) === value));
}
