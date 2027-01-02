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
export function createLeijiAdviceSync({request,scope,storage=globalThis.localStorage,now=Date.now,active=()=>true,locks=globalThis.navigator?.locks}={}){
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
    const stillActive=()=>{const current=scope?.();return active()&&validScope(current)&&current.account===account?current:null};
    const validReply=(out,asked)=>validRevision(out?.revision)&&out.revision>=s.revision&&
      (out.rows===null||Array.isArray(out.rows))&&(out.revision===asked||Array.isArray(out.rows));
    try{
      let asked=known,out=await request({known,upload:dirty});
      if(!stillActive())return {status:"changed-account"};
      // A stale upload may lose to an already-current remote winner. Such a
      // no-op reply contains no rows, so it cannot acknowledge the local
      // candidate's content. Fetch the canonical archive once before marking
      // it synced; this also resolves exact-time/build collisions.
      if(dirty.length&&out?.paused!==true&&validReply(out,asked)&&out.rows===null&&out.revision>0){
        asked=0;out=await request({known:asked,upload:[]});
        if(!stillActive())return {status:"changed-account"};
      }
      const apply=()=>{
        const current=stillActive();if(!current)return {status:"changed-account"};
        // Another tab of this browser may finish a newer sync while this one
        // waits for its response. Re-read the shared marker before changing
        // anything and never overwrite the newer acknowledgement.
        const latest=state(account),responseDay=new Date(now()).toISOString().slice(0,10);
        const used=Math.max(latest.day===responseDay&&Number.isSafeInteger(latest.downloads)?latest.downloads:0,
          s.day===responseDay&&Number.isSafeInteger(s.downloads)?s.downloads:0);
        if(out?.paused===true&&out.revision===asked&&out.rows===null){
          storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify({...latest,pauseDay:responseDay}));return {status:"daily-budget"};}
        if(!validReply(out,asked))return {status:"invalid"};
        if(dirty.length&&out.rows===null)return {status:"invalid"};
        const receivedArchive=Array.isArray(out.rows);
        if(out.revision<latest.revision){
          // Transport already consumed the response budget, even when its
          // result is discarded. Retain newer revision, roster and hashes.
          if(receivedArchive)storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify({...latest,day:responseDay,downloads:used+1}));
          return {status:"stale-response"};
        }
        if(receivedArchive&&!importLeijiRecommendations(account,current.heroes,out.rows,storage))return {status:"invalid"};
        // With a canonical full reply, a dirty row omitted by the bounded
        // server archive was considered but not retained. Acknowledge that
        // attempted payload to avoid re-uploading pruned history forever;
        // rows returned by the server take precedence for shared identities.
        const seen={...latest.seen};for(const row of [...dirty,...(out.rows??[])]){const [id,h]=stamp(row);seen[id]=h}
        // Keep acknowledgements only for currently held or transmitted rows.
        // A concurrent locally generated newer result stays dirty until the
        // server returns its exact canonical content.
        const after=new Map(portableLeijiRecommendations(account,current.heroes,storage).map(stamp));
        const currentIds=new Set(after.keys());
        const received=(out.rows??[]).map(stamp).filter(([id,h])=>after.get(id)===h&&before.get(id)!==h).length;
        const next={account,revision:out.revision,roster:receivedArchive?rosterKey(current):latest.roster??roster,day:responseDay,downloads:used+Number(receivedArchive),...(latest.pauseDay===responseDay?{pauseDay:responseDay}:{}),seen:Object.fromEntries(Object.entries(seen).filter(([id])=>currentIds.has(id)).slice(0,128))};
        storage.setItem(LEIJI_ADVICE_SYNC_KEY,JSON.stringify(next));return {status:"ok",sent:dirty.length,received,revision:out.revision};
      };
      // Web Locks serialize local acknowledgement/import across tabs when
      // available. Older browsers still use the latest-marker check above;
      // the authoritative cross-device merge is always serialized server-side.
      return locks?.request?await locks.request("ro-leiji-advice-local-apply",apply):apply();
    }catch{return {status:"unavailable"}}finally{running=false}
  }
  return {sync};
}
