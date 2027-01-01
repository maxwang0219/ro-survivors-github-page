// Optional sync of confirmed NPC recommendations; game saves, raw telemetry and
// rollback state are independent. The authenticated backend must be enabled explicitly.
import {portableLeijiRecommendations,importLeijiRecommendations,leijiAdviceIdentity,localLeijiHash} from "./standalone-local-learning.js";
export const LEIJI_ADVICE_SYNC_KEY="ro.device.ai-recommendations.sync.v1";
const minPoll=5*60*1000,maxDailyDownloads=24,validScope=s=>s&&/^[0-9a-f]{16}$/.test(s.account)&&Array.isArray(s.heroes);
const validRevision=n=>Number.isSafeInteger(n)&&n>=0;
const rosterKey=s=>JSON.stringify([...new Set(s.heroes)].sort());
export const LEIJI_ADVICE_MANUAL_EVENT="ro-leiji-advice-sync-request";
// Distinct from game backup. The caller may only request sync, never specify an owner.
export function requestManualLeijiAdviceSync(target=globalThis.window){
  return new Promise(resolve=>{
    const detail={handled:false,complete:resolve};
    if(target)target.dispatchEvent(new CustomEvent(LEIJI_ADVICE_MANUAL_EVENT,{detail}));
    if(!detail.handled)resolve({status:"unavailable"});
  });
}
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export function createLeijiAdviceSync({request,scope,storage=globalThis.localStorage,now=Date.now,active=()=>true}={}){
  let running=false,lastAttempt=null;
  function state(account){
    try{const s=JSON.parse(storage.getItem(LEIJI_ADVICE_SYNC_KEY)||"null");if(s?.account===account&&validRevision(s.revision)&&s.seen&&typeof s.seen==="object")return s}catch{}
    return {account,revision:0,seen:{}};
  }
  async function sync({force=false}={}){
    const initial=scope?.();if(running)return {status:"busy"};if(!active()||!validScope(initial)||!initial.heroes.length)return {status:"idle"};
    const account=initial.account,s=state(account),timestamp=now(),day=new Date(timestamp).toISOString().slice(0,10);
    const downloads=s.day===day&&Number.isSafeInteger(s.downloads)?s.downloads:0;
    if(downloads>=maxDailyDownloads||s.pauseDay===day)return {status:"daily-budget"};
    if(!force&&lastAttempt?.account===account&&timestamp-lastAttempt.at<minPoll)return {status:"throttled"};
    let rows;try{rows=portableLeijiRecommendations(account,initial.heroes,storage)}catch{return {status:"local-error"}}
    const stamp=row=>[leijiAdviceIdentity(row),localLeijiHash(canonical(row))];
    const before=new Map(rows.map(stamp)),roster=rosterKey(initial);
    // A device may have only a partial roster when it first acknowledges a revision.
    // A changed roster or missing cached acknowledgement needs a bounded full refetch.
    const known=s.roster!==roster||Object.keys(s.seen).some(id=>!before.has(id))?0:s.revision;
    const dirty=rows.filter(row=>{const [id,h]=stamp(row);return s.seen[id]!==h});
    running=true;lastAttempt={account,at:timestamp};
    try{
      const out=await request({known,upload:dirty});
      const current=scope?.();if(!active()||!validScope(current)||current.account!==account)return {status:"changed-account"};
      if(out?.paused===true&&out.revision===known&&out.rows===null){storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify({...s,pauseDay:day}));return {status:"daily-budget"};}
      if(!validRevision(out?.revision)||out.revision<s.revision||!(out.rows===null||Array.isArray(out.rows)))return {status:"invalid"};
      // A newer revision must return its merged archive; missing data never marks it complete.
      if(out.revision!==known&&!Array.isArray(out.rows))return {status:"invalid"};
      if(Array.isArray(out.rows)&&!importLeijiRecommendations(account,current.heroes,out.rows,storage))return {status:"invalid"};
      const seen={...s.seen};for(const row of [...dirty,...(out.rows??[])]){const [id,h]=stamp(row);seen[id]=h}
      // Keep acknowledgements only for currently held or transmitted rows. Never mark
      // records created while the RPC was in flight as already synced.
      const after=new Map(portableLeijiRecommendations(account,current.heroes,storage).map(stamp));
      const currentIds=new Set(after.keys());
      const received=(out.rows??[]).map(stamp).filter(([id,h])=>after.get(id)===h&&before.get(id)!==h).length;
      const next={account,revision:out.revision,roster:Array.isArray(out.rows)?rosterKey(current):roster,day,downloads:downloads+(Array.isArray(out.rows)?1:0),seen:Object.fromEntries(Object.entries(seen).filter(([id])=>currentIds.has(id)).slice(0,128))};
      storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify(next));return {status:"ok",sent:dirty.length,received,revision:out.revision};
    }catch{return {status:"unavailable"}}finally{running=false}
  }
  return {sync};
}
