import {keepStrictGear} from "./reward-order.js";
import {canonicalStockSkill,exactVerifiedStock,requiredVerifiedCopies,verifiedStockRows} from "./verified-stock.js";
const coreStats=new Set(["str","agi","vit","int","dex","luk"]);
const byItem=new Map();
for(const [,row] of verifiedStockRows()){
  if(!Array.isArray(row.primary)||!row.primary.length)continue;
  const profile={main:new Set(row.primary),sub:new Set(row.secondary??[])};
  for(const piece of Object.values(row.gear??{})){if(!piece?.id||!piece.affix)continue;const key=piece.id+":"+canonicalStockSkill(piece.affix);if(!byItem.has(key))byItem.set(key,[]);byItem.get(key).push(profile)}
}
export function attributeFit(item){
  const attrs=(item.affixes??[]).filter(a=>coreStats.has(a.stat)),skills=(item.affixes??[]).filter(a=>a.stat==="skill"&&a.skill);
  const verified=exactVerifiedStock(item);
  const profiles=skills.flatMap(a=>{const id=canonicalStockSkill(a.skill);return byItem.get(item.itemId+":"+id)??[]});
  if(!profiles.length)return {known:verified,bad:0,weight:0,verified};
  let best=null;
  for(const p of profiles){const bad=verified?0:attrs.filter(a=>!p.main.has(a.stat)&&!p.sub.has(a.stat)).length,
    weight=attrs.reduce((n,a)=>n+a.value*(p.main.has(a.stat)?4:p.sub.has(a.stat)?2:0),0);
    if(!best||bad<best.bad||bad===best.bad&&weight>best.weight)best={known:true,bad,weight,verified}}
  return best;
}
import {BAG_LIMIT,WAREHOUSE_LIMIT} from "./kafra-storage.js";
export const ACCOUNT_GEAR_LIMIT=BAG_LIMIT+WAREHOUSE_LIMIT;
const known=new Set(["uid","itemId","tier","quality","affixes","ilvl","src","isNew","refine","cards","jewels","safe","owner","unid","locked","cardLocked","socketLocked","jewelLocked"]);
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
  return !!(worn.has(item.uid)||item.safe||item.owner||item.refine>0||item.locked||item.cardLocked||item.socketLocked||item.jewelLocked||
    item.unid||item.cards?.some(Boolean)||item.jewels?.some(Boolean)||explicit(item)||!stockKey(item));
}
function values(item){const out={};for(const a of item.affixes){const k=skillKey(a);out[k]=(out[k]||0)+a.value}return out}
function score(item){return item.affixes.reduce((n,a)=>n+(a.stat==="skill"?0:weights[a.stat]*a.value),0)}
function higher(a,b){const x=attributeFit(a),y=attributeFit(b);
  return Number(y.verified)-Number(x.verified)||x.known&&y.known&&(x.bad-y.bad||y.weight-x.weight)||score(b)-score(a)||(b.ilvl??0)-(a.ilvl??0)||String(a.uid).localeCompare(String(b.uid))}
export function dominates(a,b){
  if(stockKey(a)!==stockKey(b)||!stockKey(a)||(a.ilvl??0)<(b.ilvl??0))return false;
  const av=values(a),bv=values(b);
  return Object.entries(bv).every(([k,v])=>(av[k]??0)>=v);
}
const strictlyDominates=(a,b)=>dominates(a,b)&&!dominates(b,a);
function groups(items,options){const result=new Map(),seen=new Set();
  for(const item of items){if(seen.has(item.uid))throw Error("Duplicate equipment UID");seen.add(item.uid);
    if(stockProtected(item,options.worn,options.explicit))continue;
    const key=stockKey(item);if(!result.has(key))result.set(key,[]);result.get(key).push(item)}
  return result;
}
const optionsFor=(opts={})=>({worn:opts.worn??new Set(),explicit:opts.explicit??(()=>false),limit:opts.limit??(()=>2)});
export function stockPreview(items,opts){
  const options=optionsFor(opts),keep=[],excess=[],tradeoffs=[],offstats=[];
  for(const list of groups(items,options).values()){
    list.sort(higher);const cap=options.limit(list[0])===4?4:2,chosen=[],exact=new Map();
    for(const item of list.filter(x=>!attributeFit(x).bad)){
      const key=exactStockKey(item),copies=key&&exact.get(key)||[],required=Math.max(1,requiredVerifiedCopies(item));
      if(copies.length>=required){excess.push({item,alternatives:copies.map(x=>x.uid),attributes:attributeFit(item),safe:true,exact:true});continue}
      if(key)exact.set(key,[...copies,item]);chosen.push(item);
    }
    // Every distinct exact tested roll is kept, even above the ordinary spare cap.
    const top=chosen.filter((item,index)=>index<cap||exactVerifiedStock(item));
    const keepIds=new Set(top.map(item=>item.uid));
    for(const item of list.filter(x=>attributeFit(x).bad))offstats.push({item,attributes:attributeFit(item),alternatives:top.map(x=>x.uid),safe:false,offstat:true});
    keep.push(...top);
    for(const item of chosen.filter(x=>!keepIds.has(x.uid))){
      const entry={item,alternatives:top.map(x=>x.uid),attributes:attributeFit(item),safe:top.some(x=>strictlyDominates(x,item))};
      (entry.safe?excess:tradeoffs).push(entry);
    }
  }
  return {keep,excess,tradeoffs,offstats,total:items.length,protected:items.length-keep.length-excess.length-tradeoffs.length-offstats.length};
}
// Only reject dominated new gear or replace one dominated unprotected old item.
// Never bulk-delete old surplus during normal settlement.
export function planNewStock(items,newUids,opts){
  const options=optionsFor(opts),sellNew=new Set(),replaceOld=new Set();
  for(const list of groups(items,options).values()){
    const cap=options.limit(list[0])===4?4:2,old=list.filter(x=>!newUids.has(x.uid)).sort(higher);
    const remove=item=>newUids.has(item.uid)?sellNew.add(item.uid):replaceOld.add(item.uid);
    for(const item of list.filter(x=>newUids.has(x.uid)).sort(higher)){
      const fit=attributeFit(item);
      if(fit.bad){sellNew.add(item.uid);continue}
      const key=exactStockKey(item),copies=key?old.filter(x=>exactStockKey(x)===key):[],required=Math.max(1,requiredVerifiedCopies(item));
      const duplicate=copies.length>=required?copies.at(-1):null;
      if(duplicate){
        if((item.ilvl??0)>(duplicate.ilvl??0)){
          remove(duplicate);old.splice(old.indexOf(duplicate),1,item);old.sort(higher);
        }else sellNew.add(item.uid);
        continue;
      }
      // Verified combinations need a spare of the actual full-roll variant;
      // a better numeric score cannot substitute a different tested roll.
      if(fit.verified||old.length<cap){old.push(item);old.sort(higher);continue}
      if(old.some(x=>strictlyDominates(x,item))){sellNew.add(item.uid);continue}
      const worst=[...old].reverse().find(x=>!exactVerifiedStock(x)&&strictlyDominates(item,x));
      if(worst){remove(worst);old.splice(old.indexOf(worst),1,item);old.sort(higher)}
      // Distinct non-dominated rolls are not disposable just because their
      // heuristic rank is lower. Preserve the potential LeiJi trial option.
      else{old.push(item);old.sort(higher)}
    }
  }
  // When the official cap is reached, custom storage's existing overflow/
  // official reserve mechanism keeps unique potential candidates visible.
  // No capacity-only sale: the owner can review and explicitly clean up.
  const worn=opts?.actualWorn??new Set();
  const used=items.filter(i=>!worn.has(i.uid)&&!sellNew.has(i.uid)&&!replaceOld.has(i.uid)).length;
  return {sellNew,replaceOld,heldOverflow:opts?.capacity===true?Math.max(0,used-ACCOUNT_GEAR_LIMIT):0};
}
export function sharedStorageCounts(stash,worn=new Set()){
  const bagIds=new Set([...(stash.kafraBag?.gear??[]),...Object.values(stash.kafraBag?.byHero??{}).flat()]);
  const counts={worn:0,bag:0,warehouse:0,total:0,overflow:0};
  for(const item of stash.inventory??[]){if(worn.has(item.uid)){counts.worn++;continue}
    counts.total++;if(bagIds.has(item.uid))counts.bag++;else counts.warehouse++}
  counts.overflow=Math.max(0,counts.total-ACCOUNT_GEAR_LIMIT);
  return counts;
}
export function canCarryForJob(item,{eligible,skills}){
  if(!eligible(item))return false;
  const ids=(item.affixes??[]).filter(a=>a.stat==="skill"&&a.skill).map(a=>a.skill);
  return !ids.length||ids.some(id=>skills.has(id));
}
export function referencedStockUids(stash,worn=new Set()){
  const known=new Set((stash.inventory??[]).map(i=>i.uid)),protectedUids=new Set(worn);
  const walk=value=>{if(typeof value==="string"){if(known.has(value))protectedUids.add(value)}
    else if(value&&typeof value==="object")for(const child of Object.values(value))walk(child)};
  walk(stash.customLoadouts);walk(stash.kafraBag?.byHero);return protectedUids;
}