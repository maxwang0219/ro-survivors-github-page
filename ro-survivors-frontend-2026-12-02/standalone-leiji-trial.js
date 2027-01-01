// Reversible trial receipt policy. Native adapters own legal inventory/skill
// validation and atomic commits. This file has no persistence or game effects.
import {decideLeijiTrial,compareLeijiTrial,LEIJI_BRAIN_MIN_RUNS} from "./standalone-leiji-brain.js";
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const hash=x=>typeof x==="string"&&/^[0-9a-f]{16}$/.test(x);
const str=x=>typeof x==="string"&&x.length>0&&x.length<=256;
const id=x=>typeof x==="string"&&/^[\w-]{1,80}$/.test(x)&&!["__proto__","constructor","prototype"].includes(x);
const modes=new Set(["clear","raid","boss"]),types=new Set(["card","gem","equipment","flow","stats","pet"]);
export const LEIJI_TRIAL_MAX=8;
const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
function safeRef(x,depth=0){
  if(depth>8)return false;
  if(x==null||typeof x==="boolean"||typeof x==="number"&&Number.isFinite(x)||typeof x==="string"&&x.length<=256)return true;
  if(Array.isArray(x))return x.length<=128&&x.every(v=>safeRef(v,depth+1));
  return obj(x)&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length<=128&&
    Object.entries(x).every(([k,v])=>str(k)&&!["__proto__","constructor","prototype"].includes(k)&&safeRef(v,depth+1));
}
const validRef=x=>obj(x)&&safeRef(x)&&bytes(x)<=4096;
export function validLeijiSnapshot(s){
  return obj(s)&&hash(s.account)&&id(s.hero)&&hash(s.build)&&hash(s.context)&&hash(s.common)&&hash(s.anchor)&&
    str(s.generation)&&str(s.ruleset)&&str(s.stage)&&modes.has(s.mode)&&(s.mode!=="boss"||str(s.bossKey))&&
    typeof s.manualOverride==="boolean"&&typeof s.locked==="boolean"&&(s.flowLocked===undefined||typeof s.flowLocked==="boolean");
}
const encounterKeys=["account","hero","common","mode","stage","ruleset","bossKey","generation"];
const snapKeys=[...encounterKeys,"build","context","anchor","locked","manualOverride","flowLocked"];
const copySnap=s=>Object.fromEntries(snapKeys.filter(k=>s[k]!==undefined).map(k=>[k,s[k]]));
export const sameLeijiEncounter=(a,b)=>validLeijiSnapshot(a)&&validLeijiSnapshot(b)&&encounterKeys.every(k=>a[k]===b[k]);
export const sameLeijiSnapshot=(a,b)=>sameLeijiEncounter(a,b)&&["build","context","anchor","locked","manualOverride"].every(k=>a[k]===b[k])&&!!a.flowLocked===!!b.flowLocked;
const safeSnapshot=s=>s.locked===false&&s.manualOverride===false;
const differentTreatment=(before,after,type)=>before.build!==after.build||type==="flow"&&before.context!==after.context;
const allowedFlow=(before,after,type)=>!!before.flowLocked===!!after.flowLocked&&(!before.flowLocked||type!=="flow"||before.context===after.context);
function context(s){return {context:s.common,ruleset:s.ruleset,mode:s.mode,stage:s.stage,bossKey:s.bossKey,build:s.build}}
function group(s,samples=[]){return {...context(s),provenance:"native-exact",invalid:false,samples}}
function nativeGroup(g,s){
  return obj(g)&&g.provenance==="native-exact"&&g.invalid===false&&g.context===s.context&&g.ruleset===s.ruleset&&
    g.build===s.build&&g.account===s.account&&g.common===s.common&&g.mode===s.mode&&g.stage===s.stage&&(s.mode!=="boss"||g.bossKey===s.bossKey)&&Array.isArray(g.samples);
}
function compact(r){
  // Keep only verified combat outcome, no raw save, UID or account data.
  const keys=["evidenceRun","win","time","deaths","revives","shield","allyDown","dps","kills","elapsed","loot","lootUnit","shieldSeen","bossKey","bossDamage","squadDamage","unattributed","trial"];
  return Object.fromEntries(keys.filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));
}
const knownProofRow=r=>obj(r)&&hash(r.evidenceRun);
function validReceiptSample(r){
  if(!knownProofRow(r))return false;
  return safeRef(r)&&bytes(r)<=1000;
}
export function validLeijiTrialReceipt(t){
  try{return obj(t)&&hash(t.token)&&str(t.candidateId)&&types.has(t.type)&&["trial","accepted","invalid"].includes(t.status)&&
    validLeijiSnapshot(t.before)&&validLeijiSnapshot(t.after)&&sameLeijiEncounter(t.before,t.after)&&safeSnapshot(t.before)&&safeSnapshot(t.after)&&allowedFlow(t.before,t.after,t.type)&&differentTreatment(t.before,t.after,t.type)&&
    validRef(t.restoreRef)&&Number.isFinite(t.startedAt)&&t.startedAt>0&&
    Array.isArray(t.baseline)&&t.baseline.length===LEIJI_BRAIN_MIN_RUNS&&t.baseline.every(r=>validReceiptSample(r)&&r.trial==null)&&
    Array.isArray(t.samples)&&t.samples.length<=LEIJI_BRAIN_MIN_RUNS&&t.samples.every(r=>validReceiptSample(r)&&r.trial===t.token)&&
    (t.status!=="accepted"||t.samples.length===LEIJI_BRAIN_MIN_RUNS&&Number.isFinite(t.acceptedAt)&&t.acceptedAt>=t.startedAt)&&
    (t.confirmations===undefined||Array.isArray(t.confirmations)&&t.confirmations.length<=LEIJI_BRAIN_MIN_RUNS&&t.confirmations.every(r=>validReceiptSample(r)&&r.trial==null))&&
    new Set([...t.baseline,...t.samples,...(t.confirmations??[])].map(r=>r.evidenceRun)).size===t.baseline.length+t.samples.length+(t.confirmations?.length??0)&&bytes(t)<=16000;
  }catch{return false}
}
export function prepareLeijiTrialReceipt({proposal,before,after,baseline,restoreRef,permission,token,now=Date.now()}={}){
  if(!validLeijiSnapshot(before)||!validLeijiSnapshot(after)||!sameLeijiEncounter(before,after)||!safeSnapshot(before)||!safeSnapshot(after)||
    !differentTreatment(before,after,proposal?.type)||before.build===after.build&&(proposal.beforeContext!==before.context||proposal.afterContext!==after.context)||!allowedFlow(before,after,proposal?.type)||!hash(token)||!validRef(restoreRef)||!nativeGroup(baseline,before)||
    proposal?.beforeBuild!==before.build||proposal?.afterBuild!==after.build)return null;
  const base=baseline.samples.slice(-LEIJI_BRAIN_MIN_RUNS).map(compact);
  if(base.length!==LEIJI_BRAIN_MIN_RUNS||!base.every(validReceiptSample))return null;
  const d=decideLeijiTrial({context:context(before),baseline:group(before,base),candidates:[proposal],
    current:before,permission});
  if(d.action!=="propose"||d.permitted!==true)return null;
  const t={token,candidateId:proposal.id,type:proposal.type,status:"trial",before:copySnap(before),after:copySnap(after),
    restoreRef:structuredClone(restoreRef),startedAt:now,baseline:base,samples:[]};
  return validLeijiTrialReceipt(t)?t:null;
}
export function matchLeijiTrialRun(t,snapshot,build,nativeContext){
  return validLeijiTrialReceipt(t)&&["trial","accepted"].includes(t.status)&&sameLeijiSnapshot(t.after,snapshot)&&
    build===t.after.build&&nativeContext===t.after.context?t.token:null;
}
// The native settlement path must supply both the begun ownership snapshot
// and the observed one; a timestamp or a user-provided group cannot authorize.
export function recordLeijiTrialProof(t,{token,begun,observed,build,nativeContext,row}={}){
  if(!validLeijiTrialReceipt(t)||!["trial","accepted"].includes(t.status)||token!==t.token||!sameLeijiSnapshot(t.after,begun))return t;
  if(!sameLeijiSnapshot(t.after,observed)||build!==t.after.build||nativeContext!==t.after.context||!knownProofRow(row))return {...t,status:"invalid"};
  if(t.baseline.some(r=>r.evidenceRun===row.evidenceRun))return {...t,status:"invalid"};
  if(t.samples.some(r=>r.evidenceRun===row.evidenceRun)||(t.confirmations??[]).some(r=>r.evidenceRun===row.evidenceRun))return t;
  if(t.status==="accepted"){
    // These five fresh native runs are not candidate trials; retain rollback
    // ownership until the accepted kit sustains its measured improvement.
    if(row.trial!=null)return {...t,status:"invalid"};
    const r=compact({...row,trial:undefined});if(!validReceiptSample(r))return {...t,status:"invalid"};
    const confirmations=t.confirmations??[];
    if(confirmations.length>=LEIJI_BRAIN_MIN_RUNS)return t;
    return {...t,confirmations:[...confirmations,r]};
  }
  const r=compact({...row,trial:t.token});if(!validReceiptSample(r))return {...t,status:"invalid"};
  if(t.samples.length>=LEIJI_BRAIN_MIN_RUNS)return t;
  return {...t,samples:[...t.samples,r]};
}
export function compareLeijiTrialReceipt(t,current){
  const hold=reason=>({action:"hold",reason});
  if(!validLeijiTrialReceipt(t)||!validLeijiSnapshot(current)||current.account!==t.after.account||current.hero!==t.after.hero)return hold("receipt-or-scope-unverified");
  if(current.manualOverride||current.locked||!!current.flowLocked!==!!t.after.flowLocked||current.generation!==t.after.generation||current.anchor!==t.after.anchor||current.build!==t.after.build)
    return {action:"release",reason:"manual-or-mounted-anchor-changed"};
  if(!sameLeijiEncounter(current,t.after)||current.context!==t.after.context)return {action:"rollback",reason:"context-drift"};
  if(t.status==="invalid")return {action:"rollback",reason:"candidate-invalid"};
  const r={...context(t.before),type:t.type,token:t.token,candidateId:t.candidateId,beforeBuild:t.before.build,afterBuild:t.after.build,beforeContext:t.before.context,afterContext:t.after.context,generation:t.after.generation,anchor:t.after.anchor,atomicRestore:true};
  if(t.status==="accepted"){
    const confirmations=(t.confirmations??[]).map(x=>({...x,trial:t.token}));
    const d=compareLeijiTrial({context:context(current),baseline:group(t.before,t.baseline),trial:group(t.after,confirmations),receipt:r,current});
    if(d.action==="accept")return {...d,action:"finalize",reason:"accepted-sustained"};
    if(d.action==="hold")return {...d,reason:"accepted-confirming"};
    return d; // deteriorated or no sustained gain -> restore original kit
  }
  return compareLeijiTrial({context:context(current),baseline:group(t.before,t.baseline),trial:group(t.after,t.samples),receipt:r,current});
}
// Rollback after encounter drift cannot demand the *old encounter* hash;
// it must recover precisely the old kit/plan anchor and preserve the current
// account, generation, encounter and locks. Native validation still decides
// legality and conservation before returning a draft.
export function validLeijiRestoration(t,current,restored){
  return validLeijiTrialReceipt(t)&&validLeijiSnapshot(current)&&validLeijiSnapshot(restored)&&safeSnapshot(restored)&&
    sameLeijiEncounter(current,restored)&&restored.account===t.before.account&&restored.hero===t.before.hero&&
    restored.build===t.before.build&&restored.anchor===t.before.anchor;
}
