// A mounted trial is not a sale or consumption grant. Its exact rollback
// resources remain reserved until the local, durable receipt is cleared.
import {localLeijiTrial} from './standalone-local-learning.js';
const safeKey=x=>typeof x==="string"&&x.length>0&&x.length<=256&&!["__proto__","constructor","prototype"].includes(x);
export function leijiRollbackReservations(heroes,account,storage,{exceptHero=null,readReceipt=localLeijiTrial}={}){
  const gear=new Set(),cards=Object.create(null),jewels=Object.create(null);
  if(typeof account!=="string"||!/^[0-9a-f]{16}$/.test(account))return {gear:[],cards:{},jewels:{}};
  for(const h of heroes??[]){
    if(!h?.id||h.id===exceptHero)continue;
    const t=readReceipt(h,{account},storage);
    if(!t||t.after?.account!==account||t.after?.hero!==h.id)continue;
    const refs=t.restoreRef?.changes;
    if(!Array.isArray(refs))continue;
    for(const r of refs){
      if(r?.kind==="gear"&&safeKey(r.prior))gear.add(r.prior);
      if((r?.kind==="card"||r?.kind==="gem")&&r.prior!=null&&safeKey(String(r.prior))){
        if(safeKey(r.uid))gear.add(r.uid);
        const stock=r.kind==="card"?cards:jewels,k=String(r.prior);stock[k]=(stock[k]??0)+1;
      }
    }
  }
  return {gear:[...gear].sort(),cards:{...cards},jewels:{...jewels}};
}
