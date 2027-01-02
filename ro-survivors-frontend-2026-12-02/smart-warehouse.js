import {keepStrictGear} from "./reward-order.js";
import {exactVerifiedStock,requiredVerifiedCopies} from "./verified-stock.js";
import {classifyStockAttributes} from "./skill-attribute-fit.js";
export function attributeFit(item,legalSkill=null){return classifyStockAttributes(item,legalSkill)}
import {BAG_LIMIT,WAREHOUSE_LIMIT,isStarterGear,usesBagSlot} from "./kafra-storage.js";
export const ACCOUNT_GEAR_LIMIT=BAG_LIMIT+WAREHOUSE_LIMIT;
const known=new Set(["uid","itemId","tier","quality","affixes","ilvl","src","isNew","refine","cards","jewels","safe","owner","unid","locked","cardLocked","socketLocked","jewelLocked","gemLocked"]);
const weights={cd:500,flee:240,dodge:240,crit:300,pierce:260,area:90,spd:90,str:2,int:2,dex:2,agi:2,luk:2,vit:2,armor:1,hp:.05,discovery:30,basic:500};
const skillKey=a=>a.stat==="skill"?"skill:"+a.skill:a.stat;
export function stockKey(item){
  if(!keepStrictGear(item)||typeof item.uid!=="string"||!item.uid||!Number.isSafeInteger(item.itemId)||
      Object.keys(item).some(k=>!known.has(k))||!Array.isArray(item.cards)||
      !item.affixes.every(a=>a&&typeof a.stat==="string"&&Number.isFinite(a.value)&&a.value>=0&&
        (a.stat==="skill"?typeof a.skill==="string"&&a.skill:Object.hasOwn(weights,a.stat))))return null;
  const rolls=item.affixes.filter(a=>a.stat==="skill").map(a=>[a.skill,a.value]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||a[1]-b[1]);
  // Star variants are native item IDs; source and socket configuration matter too.
  return JSON.stringify([item.itemId,item.src??"",item.cards.length,item.jewels?.length??0,rolls]);
}
export function exactStockKey(item){
  const group=stockKey(item);if(!group)return null;
  // Full rolls, sorted independently of original roll order. The higher item
  // level wins; a different item ID/star, source, skill or socket profile does not merge.
  if(item.affixes.some(a=>a.skill!=null&&typeof a.skill!=="string"||Object.keys(a).some(k=>!["stat","skill","value"].includes(k))))return null;
  const affixes=item.affixes.map(a=>[a.stat,a.skill??"",a.value]).sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1])||a[2]-b[2]);
  return JSON.stringify([group,affixes]);
}
export function stockProtected(item,worn,explicit=()=>false){
  return !!(isStarterGear(item)||worn.has(item.uid)||item.safe||item.owner||item.refine>0||item.locked||item.cardLocked||item.socketLocked||item.jewelLocked||item.gemLocked||
    item.unid||!Array.isArray(item.cards)||item.cards.some(Boolean)||item.jewels!=null&&(!Array.isArray(item.jewels)||item.jewels.some(Boolean))||explicit(item)||!stockKey(item));
}
function values(item){const out={};for(const a of item.affixes){const k=skillKey(a);out[k]=(out[k]||0)+a.value}return out}
function score(item){return item.affixes.reduce((n,a)=>n+(a.stat==="skill"?0:weights[a.stat]*a.value),0)}
function higher(a,b,options){const x=options.fit(a),y=options.fit(b);
  return Number(y.verified)-Number(x.verified)||x.known&&y.known&&(x.bad-y.bad||y.weight-x.weight)||score(b)-score(a)||(b.ilvl??0)-(a.ilvl??0)||String(a.uid).localeCompare(String(b.uid))}
export function dominates(a,b){
  if(stockKey(a)!==stockKey(b)||!stockKey(a)||(a.ilvl??0)<(b.ilvl??0))return false;
  const av=values(a),bv=values(b);
  return Object.entries(bv).every(([k,v])=>(av[k]??0)>=v);
}
const strictlyDominates=(a,b)=>dominates(a,b)&&!dominates(b,a);
function groups(items,options){const result=new Map(),seen=new Set();
  for(const item of items){if(seen.has(item.uid))throw Error("Duplicate equipment UID");seen.add(item.uid);
    if(stockProtected(item,options.worn,options.explicit)||options.fit(item).missing===true||stockDataIssue(item,options))continue;
    const key=stockKey(item);if(!result.has(key))result.set(key,[]);result.get(key).push(item)}
  return result;
}
const optionsFor=(opts={})=>{
  const cache=new WeakMap();
  const fit=item=>{if(!cache.has(item))cache.set(item,attributeFit(item,opts.legalSkill));return cache.get(item)};
  return {worn:opts.worn??new Set(),explicit:opts.explicit??(()=>false),limit:opts.limit??(()=>2),validCard:opts.validCard??(()=>false),validJewel:opts.validJewel??(()=>false),validItem:opts.validItem??(item=>Number.isSafeInteger(item?.itemId)&&item.itemId>0),price:opts.price??null,fit};
};
// Dedicated missing-primary cleanup uses native-safe item data independently
// of the Tier4/+20 stock grouping rule. Refinement and embedded cards/jewels
// are not protection by themselves; the owner explicitly confirms this sale,
// and each valid socket resource is returned in the same atomic save.
const validAffixData=a=>a&&typeof a.stat==="string"&&Number.isFinite(a.value)&&a.value>=0&&
  (a.stat==="skill"?typeof a.skill==="string"&&a.skill:Object.hasOwn(weights,a.stat));
function stockDataIssue(item,options){
  try{if(options.validItem(item)!==true)return "原生裝備ID不存在／資料未能識別"}catch{return "原生裝備ID無法驗證"}
  if(isStarterGear(item))return null; // native starters intentionally have no tier/affixes
  if(item.unid)return "裝備未鑑定";
  if(!Array.isArray(item.cards)||item.jewels!=null&&!Array.isArray(item.jewels))return "鑲嵌資料結構不完整";
  if(!Array.isArray(item.affixes)||!item.affixes.every(validAffixData))return "缺失或未知技能／屬性詞條";
  if(!Number.isInteger(item.tier)||item.tier<1||item.tier>4||!Number.isInteger(item.quality)||item.quality<0||item.quality>5)return "階級或品質資料不完整";
  if(["unknown_pair","unknown"].includes(options.fit(item).status)&&item.affixes.some(a=>a?.stat==="skill"))return "技能詞條或原生合法技能池待確認";
  return null;
}
function manualStockProtection(item,options){
  if(isStarterGear(item))return "初始裝備不占格，保留原所有者";
  if(item.unid)return "未鑑定，請先鑑定後再整理";
  if(options.worn.has(item.uid))return "已穿戴、角色背包／配裝預留或回滾保護";
  if(item.safe||item.owner||item.locked||item.cardLocked||item.socketLocked||item.jewelLocked||item.gemLocked||options.explicit(item))
    return "明示保護、鎖定、收藏或角色所有權";
  if(typeof item.uid!=="string"||!item.uid||!Number.isSafeInteger(item.itemId)||!Array.isArray(item.cards)||
    item.jewels!=null&&!Array.isArray(item.jewels))return "裝備必要識別或鑲嵌資料不足，須修復";
  try{
    if(options.validItem(item)!==true)return "原生裝備ID無法驗證";
    if(item.cards.some(card=>card!=null&&card!==0&&(!Number.isSafeInteger(card)||card<=0||options.validCard(card)!==true))||
      item.jewels?.some(key=>key!=null&&key!==""&&(typeof key!=="string"||options.validJewel(key)!==true)))
      return "卡片或寶石原生資料無法驗證";
    if(options.price){const price=options.price(item);if(!Number.isSafeInteger(price)||price<=0)return "裝備出售價格無法驗證";}
  }catch{return "原生裝備、鑲嵌或價格無法驗證"}
  return null;
}
function wrongStockRows(items,options){
  const offstats=[],protectedOffstats=[],dataOffstats=[],protectedDataOffstats=[];
  for(const item of items){
    const fit=options.fit(item),dataIssue=stockDataIssue(item,options);
    if(fit.missing!==true&&!dataIssue)continue;
    const reason=manualStockProtection(item,options);
    const row={item,attributes:fit,alternatives:[],safe:false,offstat:!dataIssue,dataIssue,refined:(item.refine??0)>0,
      returnedCards:Array.isArray(item.cards)?item.cards.filter(Boolean).length:0,returnedJewels:Array.isArray(item.jewels)?item.jewels.filter(Boolean).length:0,
      blocked:!!reason,reason:reason??(dataIssue||"原生直接傷害技能缺少全部主屬")};
    (dataIssue?(reason?protectedDataOffstats:dataOffstats):(reason?protectedOffstats:offstats)).push(row);
  }
  return {offstats,protectedOffstats,dataOffstats,protectedDataOffstats};
}
// Materialize an explicitly selected cleanup in an isolated draft. Never
// change the original stash; malformed resource counts or price abort all.
export function prepareStockCleanup(stash,uids,{allowed,wrongUids,price,validCard,validJewel}){
  if(!(uids instanceof Set)||!uids.size||[...uids].some(uid=>!allowed.has(uid)))throw Error("保留條件已變動，未出售任何裝備。");
  const next=structuredClone(stash),seen=new Set(),cards={...next.cards},jewels={...next.jewels};
  let gain=0;
  const add=(map,key)=>{
    const old=map[key]??0;
    if(!Number.isSafeInteger(old)||old<0||old>=Number.MAX_SAFE_INTEGER)throw Error("卡片／寶石數量異常，未出售。");
    map[key]=old+1;
  };
  for(const item of next.inventory){
    if(!uids.has(item.uid))continue;
    if(isStarterGear(item))throw Error("初始裝備受保護，未出售。");
    if(!Array.isArray(item.cards)||item.jewels!=null&&!Array.isArray(item.jewels))throw Error("鑲嵌資料結構異常，未出售。");
    if(item.unid)throw Error("未鑑定裝備，未出售。");
    if(seen.has(item.uid))throw Error("重複裝備資料，未出售。");seen.add(item.uid);
    const coins=price(item);
    if(!Number.isSafeInteger(coins)||coins<=0||!Number.isSafeInteger(gain+coins))throw Error("裝備價格異常，未出售。");
    gain+=coins;
    // Only this dedicated confirmed missing-primary route may return socket
    // resources. Ordinary exact duplicate/tradeoff filters remain unchanged.
    if(wrongUids.has(item.uid)){
      for(const id of item.cards??[]){if(id==null||id===0)continue;if(validCard(id)!==true)throw Error("卡片無法驗證，未出售。");add(cards,id)}
      for(const key of item.jewels??[]){if(key==null||key==="")continue;if(validJewel(key)!==true)throw Error("寶石無法驗證，未出售。");add(jewels,key)}
    }else if(item.cards?.some(Boolean)||item.jewels?.some(Boolean))throw Error("一般整理不出售已鑲嵌裝備。");
  }
  if(seen.size!==uids.size||!Number.isSafeInteger(next.kafra)||next.kafra<0||!Number.isSafeInteger(next.kafra+gain))throw Error("庫存或點數異常，未出售。");
  next.inventory=next.inventory.filter(i=>!uids.has(i.uid));next.kafra+=gain;next.cards=cards;next.jewels=jewels;
  return {stash:next,gain};
}
export function stockPreview(items,opts){
  const options=optionsFor(opts),keep=[],excess=[],tradeoffs=[],review=[];
  const {offstats,protectedOffstats,dataOffstats,protectedDataOffstats}=wrongStockRows(items,options);
  for(const list of groups(items,options).values()){
    list.sort((a,b)=>higher(a,b,options));const cap=options.limit(list[0])===4?4:2,chosen=[],exact=new Map();
    for(const item of list){const fit=options.fit(item);if(["mixed_primary","hybrid_partial","conditional_hp","review_advanced_alternative"].includes(fit.status))review.push({item,attributes:fit});}
    for(const item of list){
      const key=exactStockKey(item),copies=key&&exact.get(key)||[],required=Math.max(1,requiredVerifiedCopies(item));
      if(copies.length>=required){excess.push({item,alternatives:copies.map(x=>x.uid),attributes:options.fit(item),safe:true,exact:true});continue}
      if(key)exact.set(key,[...copies,item]);chosen.push(item);
    }
    // Every distinct exact tested roll is kept, even above the ordinary spare cap.
    const top=chosen.filter((item,index)=>index<cap||exactVerifiedStock(item));
    const keepIds=new Set(top.map(item=>item.uid));
    keep.push(...top);
    for(const item of chosen.filter(x=>!keepIds.has(x.uid))){
      const entry={item,alternatives:top.map(x=>x.uid),attributes:options.fit(item),safe:top.some(x=>strictlyDominates(x,item))};
      (entry.safe?excess:tradeoffs).push(entry);
    }
  }
  return {keep,excess,tradeoffs,offstats,review,protectedOffstats,dataOffstats,protectedDataOffstats,total:items.length,protected:items.length-keep.length-excess.length-tradeoffs.length-offstats.length-dataOffstats.length};
}
// Only reject dominated new gear or replace one dominated unprotected old item.
// Never bulk-delete old surplus during normal settlement.
export function planNewStock(items,newUids,opts){
  const options=optionsFor(opts),sellNew=new Set(),replaceOld=new Set();
  for(const item of items)if(newUids.has(item.uid)&&options.fit(item).missing===true&&!stockDataIssue(item,options)&&!stockProtected(item,options.worn,options.explicit))sellNew.add(item.uid);
  for(const list of groups(items,options).values()){
    const cap=options.limit(list[0])===4?4:2,old=list.filter(x=>!newUids.has(x.uid)).sort((a,b)=>higher(a,b,options));
    const remove=item=>newUids.has(item.uid)?sellNew.add(item.uid):replaceOld.add(item.uid);
    for(const item of list.filter(x=>newUids.has(x.uid)).sort((a,b)=>higher(a,b,options))){
      const fit=options.fit(item);
      if(fit.missing===true){sellNew.add(item.uid);continue}
      const key=exactStockKey(item),copies=key?old.filter(x=>exactStockKey(x)===key):[],required=Math.max(1,requiredVerifiedCopies(item));
      const duplicate=copies.length>=required?copies.at(-1):null;
      if(duplicate){
        if((item.ilvl??0)>(duplicate.ilvl??0)){
          remove(duplicate);old.splice(old.indexOf(duplicate),1,item);old.sort((a,b)=>higher(a,b,options));
        }else sellNew.add(item.uid);
        continue;
      }
      // Verified combinations need a spare of the actual full-roll variant;
      // a better numeric score cannot substitute a different tested roll.
      if(fit.verified||old.length<cap){old.push(item);old.sort((a,b)=>higher(a,b,options));continue}
      if(old.some(x=>strictlyDominates(x,item))){sellNew.add(item.uid);continue}
      const worst=[...old].reverse().find(x=>!exactVerifiedStock(x)&&strictlyDominates(item,x));
      if(worst){remove(worst);old.splice(old.indexOf(worst),1,item);old.sort((a,b)=>higher(a,b,options))}
      // Distinct non-dominated rolls are not disposable just because their
      // heuristic rank is lower. Preserve the potential LeiJi trial option.
      else{old.push(item);old.sort((a,b)=>higher(a,b,options))}
    }
  }
  // When the official cap is reached, custom storage's existing overflow/
  // official reserve mechanism keeps unique potential candidates visible.
  // No capacity-only sale: the owner can review and explicitly clean up.
  const worn=opts?.actualWorn??new Set();
  const used=items.filter(i=>usesBagSlot(i,worn)&&!sellNew.has(i.uid)&&!replaceOld.has(i.uid)).length;
  return {sellNew,replaceOld,heldOverflow:opts?.capacity===true?Math.max(0,used-ACCOUNT_GEAR_LIMIT):0};
}
export function sharedStorageCounts(stash,worn=new Set()){
  const bagIds=new Set([...(stash.kafraBag?.gear??[]),...Object.values(stash.kafraBag?.byHero??{}).flat()]);
  const counts={worn:0,bag:0,warehouse:0,total:0,overflow:0};
  for(const item of stash.inventory??[]){if(worn.has(item.uid)){counts.worn++;continue}
    if(!usesBagSlot(item,worn))continue;
    counts.total++;if(bagIds.has(item.uid))counts.bag++;else counts.warehouse++}
  counts.overflow=Math.max(0,counts.total-ACCOUNT_GEAR_LIMIT);
  return counts;
}
// A native equip swap is only a location change, even when retiring a
// shield or second weapon increases the *loose* count at the official cap.
// Do not apply the issuance cap to the same physical inventory. Route excess
// references from the current character's personal bag to the existing vault
// (and, if necessary, the lossless official export reserve); preserve other
// characters' lists and every item UID.
export function fitLoadoutCapacity(before,after,beforeWorn,afterWorn,heroId){
  const uidSet=stash=>{
    if(!Array.isArray(stash?.inventory))return null;
    const ids=new Set();
    for(const i of stash.inventory){
      if(typeof i?.uid!=="string"||!i.uid||ids.has(i.uid))return null;
      ids.add(i.uid);
    }
    return ids;
  };
  const oldIds=uidSet(before),newIds=uidSet(after);
  if(!oldIds||!newIds||[...afterWorn].some(uid=>uid&&!newIds.has(uid)))return null;
  const old=sharedStorageCounts(before,beforeWorn),next=sharedStorageCounts(after,afterWorn);
  const totalCap=Math.max(ACCOUNT_GEAR_LIMIT,old.total),bagCap=Math.max(BAG_LIMIT,old.bag);
  if(next.total<=totalCap&&next.bag<=bagCap)return after;
  // Keep the exact previously enforced limits for any transaction that
  // issues/removes a physical item. Existing stock must be identical by UID.
  if(oldIds.size!==newIds.size||[...newIds].some(uid=>!oldIds.has(uid)))return null;
  if(next.bag<=bagCap)return after; // the existing reserve retains loose overflow

  const bag=structuredClone(after.kafraBag??{}),own=bag.byHero?.[heroId];
  const previousOwn=new Set(before.kafraBag?.byHero?.[heroId]??before.kafraBag?.gear??[]);
  const others=new Set(Object.entries(bag.byHero??{}).filter(([id])=>id!==heroId).flatMap(([,uids])=>Array.isArray(uids)?uids:[]));
  const legacy=new Set(Array.isArray(bag.gear)?bag.gear:[]);
  let excess=next.bag-bagCap;
  const afterItems=new Map(after.inventory.map(item=>[item.uid,item]));
  const eligible=uid=>afterItems.has(uid)&&usesBagSlot(afterItems.get(uid),afterWorn)&&!others.has(uid);
  // Keep previously carried non-worn stock when possible. Drop optional new
  // reservations first, then newly retired gear (formerly free worn slots),
  // then any remaining current-character locations if necessary.
  if(Array.isArray(own)){
    const candidates=[...new Set(own)].filter(uid=>eligible(uid)&&(!legacy.has(uid)||beforeWorn.has(uid)));
    const priority=uid=>!previousOwn.has(uid)?0:beforeWorn.has(uid)?1:2;
    candidates.sort((a,b)=>priority(a)-priority(b));
    const remove=new Set();
    for(const uid of candidates){
      if(excess<=0)break;
      remove.add(uid);legacy.delete(uid);excess--;
    }
    if(remove.size){
      bag.byHero[heroId]=own.filter(uid=>!remove.has(uid));
      if(Array.isArray(bag.gear)){bag.gear=bag.gear.filter(uid=>!remove.has(uid));if(!bag.gear.length)delete bag.gear;}
    }
    if(!bag.byHero[heroId].length)delete bag.byHero[heroId];
  }
  // Legacy shared bag data is not a personal reservation list. Only route
  // items newly retired in this very equip operation, never unrelated gear.
  if(excess>0&&Array.isArray(bag.gear)){
    const claimed=new Set(Object.values(bag.byHero??{}).flatMap(uids=>Array.isArray(uids)?uids:[]));
    const remove=new Set();
    for(const uid of legacy){if(excess<=0)break;if(eligible(uid)&&beforeWorn.has(uid)&&!claimed.has(uid)){remove.add(uid);excess--;}}
    bag.gear=bag.gear.filter(uid=>!remove.has(uid));
    if(!bag.gear.length)delete bag.gear;
  }
  if(excess>0)return null; // cannot safely reduce another hero's bag usage
  if(bag.byHero&&!Object.keys(bag.byHero).length)delete bag.byHero;
  const result={...after};
  if(Object.keys(bag).length)result.kafraBag=bag;else delete result.kafraBag;
  return sharedStorageCounts(result,afterWorn).bag<=bagCap?result:null;
}
export function canCarryForJob(item,{eligible,skills}){
  if(!eligible(item))return false;
  if(item.affixes!=null&&!Array.isArray(item.affixes))return false;
  const ids=(item.affixes??[]).filter(a=>a?.stat==="skill"&&a.skill).map(a=>a.skill);
  return !ids.length||ids.some(id=>skills.has(id));
}
export function referencedStockUids(stash,worn=new Set()){
  const known=new Set((stash.inventory??[]).map(i=>i.uid)),protectedUids=new Set(worn);
  const walk=value=>{if(typeof value==="string"){if(known.has(value))protectedUids.add(value)}
    else if(value&&typeof value==="object")for(const child of Object.values(value))walk(child)};
  walk(stash.customLoadouts);walk(stash.kafraBag?.byHero);return protectedUids;
}