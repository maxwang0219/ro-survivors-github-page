/*
 * Local-only side effects staged with settlement. Neither key travels in the
 * portable native metadata records; the artifact profile already has its
 * existing cloud format and the learning store remains device-only.
 */
const artifact="ro-survivors.artifact-exchange.v1";
const learning="ro.device.ai-learning.v1";
const recommendations="ro.device.ai-recommendations.v1";
const planKey=key=>typeof key==="string"&&/^leiji\.plan\.v1\.[A-Za-z0-9_-]{1,80}$/.test(key);
const permitted=key=>key===learning||key===recommendations||key===artifact||planKey(key)||
  /^ro-survivors\.slot\.v1:(?:guest|[^:]+:[^:]+):ro-survivors\.artifact-exchange\.v1$/.test(key);

const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const skill=x=>typeof x==="string"&&/^[A-Za-z0-9_@.-]{1,80}$/.test(x);
const canonical=x=>x===null||typeof x!=="object"?JSON.stringify(x):Array.isArray(x)?JSON.stringify(x.map(canonical)):JSON.stringify(Object.keys(x).sort().map(k=>[k,canonical(x[k])]));
const fields=["skills","focus","deity","slots5"];
function legalPlan(p){
  return plain(p)&&Array.isArray(p.skills)&&p.skills.length>=1&&p.skills.length<=5&&new Set(p.skills).size===p.skills.length&&p.skills.every(skill)&&p.skills.includes(p.focus)&&p.skills.includes(p.deity)&&
    (p.slots5===undefined||Array.isArray(p.slots5)&&p.slots5.length<=5&&p.slots5.every(x=>typeof x==="string"&&x.length<=128));
}
function validatePlanEffect(row){
  if(typeof row.before!=="string"||row.before.length>32768||row.after.length>32768)return false;
  try{
    const before=JSON.parse(row.before),after=JSON.parse(row.after);if(!legalPlan(before)||!legalPlan(after)||before.stage!==after.stage)return false;
    // Only the selected skill treatment may change. Never rewrite the user's
    // movement, budget, route, settings, difficulty or other stage profiles.
    const stage=before.stage,untouched=p=>{
      const q={...p};for(const k of fields)delete q[k];
      if(plain(q.profiles)&&typeof stage==="string"&&plain(q.profiles[stage])){
        const profiles={...q.profiles},profile={...profiles[stage]};for(const k of fields)delete profile[k];
        if(Object.keys(profile).length)profiles[stage]=profile;else delete profiles[stage];
        if(Object.keys(profiles).length)q.profiles=profiles;else delete q.profiles;
      }
      return canonical(q);
    };
    if(untouched(before)!==untouched(after))return false;
    if(plain(after.profiles?.[stage])){
      const profile=after.profiles[stage];
      if(fields.some(k=>Object.hasOwn(profile,k)&&canonical(profile[k])!==canonical(after[k])))return false;
    }
    return true;
  }catch{return false}
}

// Before and after can each contain a full 512-KiB recommendation archive
// and 96-KiB rolling learning store; escaping may double their size. This temporary
// local-only envelope is never exported or uploaded.
const maxBytes=2560*1024;
const recommendationsMax=512*1024;
const bytes=value=>new TextEncoder().encode(value).length;
export function settlementEffects(storage){
  const changes=new Map();
  return {
    getItem(key){return changes.has(key)?changes.get(key).after:storage.getItem(key)},
    setItem(key,value){
      if(!permitted(key))throw Error("Unexpected local settlement effect");
      const previous=changes.get(key);
      changes.set(key,{key,before:previous?previous.before:storage.getItem(key),after:String(value)});
    },
    entries(){
      const rows=[...changes.values()].filter(row=>row.before!==row.after);
      validateSettlementEffects(rows);
      return rows;
    }
  };
}
export function validateSettlementEffects(rows){
  if(!Array.isArray(rows)||rows.length>2||new Set(rows.map(row=>row?.key)).size!==rows.length||
    rows.some(row=>!row||!permitted(row.key)||!(row.before===null||typeof row.before==="string")||typeof row.after!=="string"||planKey(row.key)&&!validatePlanEffect(row))||
    rows.some(row=>row.key===recommendations)&&(rows.some(row=>row.key!==recommendations&&row.key!==learning)||rows.some(row=>row.key===recommendations&&(bytes(row.before??"")>recommendationsMax||bytes(row.after)>recommendationsMax)))||
    rows.filter(row=>planKey(row.key)).length>1||rows.some(row=>planKey(row.key))&&rows.some(row=>row.key!==learning&&!planKey(row.key))||
    new TextEncoder().encode(JSON.stringify(rows)).length>maxBytes)
    throw Error("Invalid settlement effects");
  return rows;
}
export function effectsStillCurrent(rows,storage){
  return validateSettlementEffects(rows).every(row=>storage.getItem(row.key)===row.before);
}
export function replaySettlementEffects(rows,storage){
  validateSettlementEffects(rows);
  // Check every key before changing one. A late external edit is a conflict,
  // not permission to overwrite it. Retrying partial completion is idempotent.
  for(const {key,before,after} of rows){
    const value=storage.getItem(key);
    if(value!==before&&value!==after)throw Error("Local settlement effect changed in another tab");
  }
  for(const {key,after} of rows){
    if(storage.getItem(key)===after)continue;
    storage.setItem(key,after);
    if(storage.getItem(key)!==after)throw Error("Local settlement effect did not persist");
  }
  if(rows.some(row=>row.key===recommendations))globalThis.window?.dispatchEvent?.(new Event("ro-leiji-advice-confirmed"));
}
