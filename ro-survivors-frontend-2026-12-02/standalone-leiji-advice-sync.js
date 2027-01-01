// Optional sync of confirmed NPC recommendations; game saves, raw telemetry and
// rollback state are independent. The authenticated backend must be enabled explicitly.
import {portableLeijiRecommendations,importLeijiRecommendations,leijiAdviceIdentity,localLeijiHash} from "./standalone-local-learning.js";
export const LEIJI_ADVICE_SYNC_KEY="ro.device.ai-recommendations.sync.v1";
const minPoll=5*60*1000,maxDailyDownloads=24,validScope=s=>s&&/^[0-9a-f]{16}$/.test(s.account)&&Array.isArray(s.heroes);
const validRevision=n=>Number.isSafeInteger(n)&&n>=0;
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export function createLeijiAdviceSync({request,scope,storage=globalThis.localStorage,now=Date.now,active=()=>true}={}){
  let running=false,lastAttempt=null;
  function state(account){
    try{const s=JSON.parse(storage.getItem(LEIJI_ADVICE_SYNC_KEY)||"null");if(s?.account===account&&validRevision(s.revision)&&s.seen&&typeof s.seen==="object")return s}catch{}
    return {account,revision:0,seen:{}};
  }
  async function sync({force=false}={}){
    const initial=scope?.();if(running||!active()||!validScope(initial)||!initial.heroes.length)return {status:"idle"};
    const account=initial.account,s=state(account),timestamp=now(),day=new Date(timestamp).toISOString().slice(0,10);
    const downloads=s.day===day&&Number.isSafeInteger(s.downloads)?s.downloads:0;
    if(downloads>=maxDailyDownloads||s.pauseDay===day)return {status:"daily-budget"};
    if(!force&&lastAttempt?.account===account&&timestamp-lastAttempt.at<minPoll)return {status:"throttled"};
    let rows;try{rows=portableLeijiRecommendations(account,initial.heroes,storage)}catch{return {status:"local-error"}}
    const stamp=row=>[leijiAdviceIdentity(row),localLeijiHash(canonical(row))];
    const dirty=rows.filter(row=>{const [id,h]=stamp(row);return s.seen[id]!==h});
    running=true;lastAttempt={account,at:timestamp};
    try{
      const out=await request({known:s.revision,upload:dirty});
      const current=scope?.();if(!active()||!validScope(current)||current.account!==account)return {status:"changed-account"};
      if(out?.paused===true&&out.revision===s.revision&&out.rows===null){storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify({...s,pauseDay:day}));return {status:"daily-budget"};}
      if(!validRevision(out?.revision)||out.revision<s.revision||!(out.rows===null||Array.isArray(out.rows)))return {status:"invalid"};
      // A newer revision must return its merged archive; missing data never marks it complete.
      if(out.revision!==s.revision&&!Array.isArray(out.rows))return {status:"invalid"};
      if(Array.isArray(out.rows)&&!importLeijiRecommendations(account,current.heroes,out.rows,storage))return {status:"invalid"};
      const seen={...s.seen};for(const row of [...dirty,...(out.rows??[])]){const [id,h]=stamp(row);seen[id]=h}
      // Keep acknowledgements only for currently held or transmitted rows. Never mark
      // records created while the RPC was in flight as already synced.
      const currentIds=new Set(portableLeijiRecommendations(account,current.heroes,storage).map(leijiAdviceIdentity));
      const next={account,revision:out.revision,day,downloads:downloads+(Array.isArray(out.rows)?1:0),seen:Object.fromEntries(Object.entries(seen).filter(([id])=>currentIds.has(id)).slice(0,128))};
      storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify(next));return {status:"ok",sent:dirty.length,received:out.rows?.length??0,revision:out.revision};
    }catch{return {status:"unavailable"}}finally{running=false}
  }
  return {sync};
}
