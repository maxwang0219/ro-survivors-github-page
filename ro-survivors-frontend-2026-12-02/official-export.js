import {BAG_LIMIT,WAREHOUSE_LIMIT,isStarterGear} from "./kafra-storage.js";
import {ACCOUNT,NATIVE_WAREHOUSE,NATIVE_RESERVE,mergeNativeWarehouseData} from "./custom-kafra-storage.js";
// Keep official placement and every UID, even above capacity (legacy reserve).
export function splitOfficialInventory(data){
  if(!data[ACCOUNT])return data;
  const account0=data[ACCOUNT];
  if(!account0.kafraBag&&(Object.hasOwn(data,NATIVE_WAREHOUSE)||Object.hasOwn(data,NATIVE_RESERVE)))return data;
  const merged=mergeNativeWarehouseData(data),account=merged[ACCOUNT];
  const worn=new Set((merged["ro-survivors.characters.v1"]??[]).flatMap(c=>Object.values(c.equipped??{})).filter(Boolean));
  const bagIds=new Set([...(account.kafraBag?.gear??[]),...Object.values(account.kafraBag?.byHero??{}).flat()]);
  const gear=account.inventory??[],seen=new Set();
  for(const item of gear){if(!item?.uid||seen.has(item.uid))throw Error("Duplicate equipment UID");seen.add(item.uid)}
  const carried=[],warehouse=[],reserve=[],other=[];
  for(const item of gear){if(worn.has(item.uid)||isStarterGear(item))carried.push(item);else other.push(item)}
  let bag=0;
  const pending=[];
  for(const item of other){if((!account.kafraBag||bagIds.has(item.uid))&&bag<BAG_LIMIT){carried.push(item);bag++}else pending.push(item)}
  for(const item of pending){if(warehouse.length<WAREHOUSE_LIMIT)warehouse.push(item);
    else if(bag<BAG_LIMIT){carried.push(item);bag++}else reserve.push(item)}
  const {kafraBag,customLoadouts,...nativeAccount}=account;
  const next={...merged,[ACCOUNT]:{...nativeAccount,inventory:carried}};
  if(warehouse.length)next[NATIVE_WAREHOUSE]=warehouse;
  if(reserve.length)next[NATIVE_RESERVE]=reserve;
  return next;
}
// Build a separate portable file. Never mutate live, history or cloud data.
export function officialExport(save) {
  const key = "ro-survivors.characters.v1";
  const heroes = save.data[key].map(hero => {
    const tower = hero.standaloneTower;
    const session = tower?.session;
    if (session?.status !== "finished" || session.checkpoint != null ||
        !Array.isArray(session.char?.inventory)) return hero;
    const char = {...session.char, inventory:[]};
    return {...hero, standaloneTower:{...tower, session:{...session, char}}};
  });
  const {customV1,cloudHash,sourceDevice,...portable}=save;
  const data=splitOfficialInventory({...save.data,[key]:heroes});
  for(const name of Object.keys(data)){
    if(!name.startsWith("ro-survivors.run.v1."))continue;
    const {leiji,soloSquad,...run}=data[name];
    // Only the three standard battle speeds are available in the official client.
    if([4,5].includes(run.difficulty?.pace)){
      run.difficulty={...run.difficulty,pace:3};
    }
    data[name]=run;
  }
  return {...portable,data};
}
