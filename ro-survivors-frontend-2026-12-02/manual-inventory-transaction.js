import {isStarterGear} from "./kafra-storage.js";
// Manual confirmation may waive soft rarity/score/refine/favorite rules, but
// must never invalidate another hero's or an active trial's exact assets.
export function manualInventoryProtection(stash,heroId,{worn=new Map(),rollback={gear:[]},explicit=()=>false}={}){
  const reserved=new Set([...rollback.gear??[]]);
  for(const [id,uids] of Object.entries(stash.kafraBag?.byHero??{})){
    if(id!==heroId&&Array.isArray(uids))for(const uid of uids)reserved.add(uid);
  }
  const collect=value=>{if(typeof value==="string")reserved.add(value);else if(value&&typeof value==="object")for(const child of Object.values(value))collect(child)};
  collect(stash.customLoadouts);
  return item=>!item||isStarterGear(item)||!!(item.owner||item.locked||item.cardLocked||item.socketLocked||item.jewelLocked||item.gemLocked||item.unid||
    worn.has(item.uid)||reserved.has(item.uid)||explicit(item)||!Array.isArray(item.cards)||item.jewels!=null&&!Array.isArray(item.jewels));
}
// All validation and resource accounting happen on an isolated draft; the
// caller saves account+roster revision atomically before showing any success.
export function prepareManualDisposition(source,uids,cardSales,{blocked,price,cardPrice,validItem,validCard,validJewel,rollback={},discard=false}={}){
  const result=structuredClone(source),selected=new Set(),sold=[],cards={...result.cards},jewels={...result.jewels};let gain=0;
  const add=(map,key)=>{const n=map[key]??0;if(!Number.isSafeInteger(n)||n<0||n>=Number.MAX_SAFE_INTEGER)throw Error("卡片／寶石數量異常，未變更。");map[key]=n+1};
  const credit=n=>{if(!Number.isSafeInteger(n)||n<=0||!Number.isSafeInteger(gain+n))throw Error("價格異常，未變更。");gain+=n};
  for(const item of result.inventory){
    if(!uids.has(item.uid))continue;
    if(selected.has(item.uid)||!validItem(item)||blocked(item))throw Error("裝備已變動或受保護，未變更。");
    selected.add(item.uid);
    if(!discard)credit(price(item));
    for(const id of item.cards){if(id==null||id===0)continue;if(!Number.isSafeInteger(id)||id<=0||!validCard(id))throw Error("卡片資料無法驗證，未變更。");add(cards,id)}
    for(const key of item.jewels??[]){if(key==null||key==="")continue;if(typeof key!=="string"||!validJewel(key))throw Error("寶石資料無法驗證，未變更。");add(jewels,key)}
    sold.push({...item,cards:item.cards.map(()=>null),jewels:[]});
  }
  if(selected.size!==uids.size)throw Error("裝備已變動，未變更。");
  for(const [id,qty] of cardSales){
    const count=cards[id]??0,reserved=rollback.cards?.[id]??0;
    if(discard||!validCard(id)||!Number.isSafeInteger(count)||!Number.isSafeInteger(qty)||qty<=0||qty>count-reserved)throw Error("卡片數量已變動或為雷基保留，未變更。");
    credit(cardPrice(id)*qty);cards[id]-=qty;if(!cards[id])delete cards[id];
  }
  if(!Number.isSafeInteger(result.kafra)||result.kafra<0||!Number.isSafeInteger(result.kafra+gain))throw Error("點數異常，未變更。");
  result.inventory=result.inventory.filter(item=>!uids.has(item.uid));result.cards=cards;result.jewels=jewels;result.kafra+=gain;
  return {stash:result,gain,sold};
}
