/*
 * Local-only side effects staged with settlement. Neither key travels in the
 * portable native metadata records; the artifact profile already has its
 * existing cloud format and the learning store remains device-only.
 */
const artifact="ro-survivors.artifact-exchange.v1";
const learning="ro.device.ai-learning.v1";
const permitted=key=>key===learning||key===artifact||
  /^ro-survivors\.slot\.v1:(?:guest|[^:]+:[^:]+):ro-survivors\.artifact-exchange\.v1$/.test(key);
// Before and after can each contain a full 96-KiB learning store; JSON
// escaping can approximately double their serialized size. This temporary
// local-only envelope is never exported or uploaded.
const maxBytes=512*1024;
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
    rows.some(row=>!row||!permitted(row.key)||!(row.before===null||typeof row.before==="string")||typeof row.after!=="string")||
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
}
