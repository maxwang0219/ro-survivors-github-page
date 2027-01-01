// Device-memory-only authority for AI actions. It does not save, equip, spend,
// or invoke a native action; the caller owns every final native transaction.
// A token is a private, single-use permission receipt, not a persisted setting.
const modes=Object.freeze({manual:"manual",npc:"npc-preparation",leiji:"leiji",paused:"paused",resolving:"resolving"});
const phases=Object.freeze({idle:"idle",preflight:"preflight",battle:"battle",settlement:"settlement"});
export const LEIJI_AUTHORITY_MODES=modes;
export const LEIJI_AUTHORITY_PHASES=phases;
const loadoutActions=new Set(["equipment","card","gem","stats","talents","skills","deity","party","seals","pet"]);
const tacticalActions=new Set(["move","target","cast","native-skill","native-choice","retreat"]);
const maintenanceActions=new Map([["refine",new Set(["refine"])],["craft",new Set(["gem"])],["warehouse",new Set(["move","sort","sell"])],["prepare",new Set(["candidate-kit"])]]);
const identity=(x)=>typeof x==="string"&&x.length>0&&x.length<=160||Number.isSafeInteger(x)&&x>=0;
function readContext(value){
  try{if(!value||typeof value!=="object")return null;const copy={};
    for(const key of ["accountId","heroId","stageId","runEpoch"]){const d=Object.getOwnPropertyDescriptor(value,key);if(!d||!("value" in d)||!identity(d.value))return null;copy[key]=d.value}
    return Object.freeze(copy);
  }catch{return null}
}
const sameContext=(a,b)=>!!a&&!!b&&a.accountId===b.accountId&&a.heroId===b.heroId&&a.stageId===b.stageId&&a.runEpoch===b.runEpoch;
// Encode immutable JSON-like action data without allowing functions, accessors,
// cyclic objects, an implicit resource spend, or oversized receipt payloads.
function encode(value,depth=0,seen=new Set()){
  if(value===null||typeof value==="boolean"||typeof value==="string"&&value.length<=1024||typeof value==="number"&&Number.isFinite(value))return value;
  if(depth>6||!value||typeof value!=="object"||seen.has(value))throw Error("invalid action");
  seen.add(value);let copy;
  if(Array.isArray(value)){
    if(value.length>64||Object.keys(value).length!==value.length)throw Error("invalid action array");
    copy=[];for(let i=0;i<value.length;i++){const d=Object.getOwnPropertyDescriptor(value,String(i));if(!d||!("value" in d))throw Error("invalid action property");copy.push(encode(d.value,depth+1,seen))}
  }else{
    if(![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error("invalid action object");
    copy=Object.create(null);const keys=Object.keys(value).sort();if(keys.length>64||Reflect.ownKeys(value).length!==keys.length)throw Error("invalid action keys");
    for(const k of keys){const d=Object.getOwnPropertyDescriptor(value,k);if(!d||!("value" in d)||k.length>80||["__proto__","prototype","constructor"].includes(k))throw Error("invalid action property");copy[k]=encode(d.value,depth+1,seen)}
  }
  seen.delete(value);return Object.freeze(copy);
}
function actionKey(action){
  try{const copy=encode(action);if(!copy||typeof copy.kind!=="string")return null;const key=JSON.stringify(copy);return key.length<=8192?{copy,key}:null}catch{return null}
}
function proofAllowed(guard,record,phase,mode,context,maintenance){
  // Native callback must be synchronous and freshly re-read at both issue and
  // consumption. Missing, thrown, async, or incomplete proof is a denial.
  if(typeof guard!=="function")return null;
  try{const p=guard(Object.freeze({action:record.copy,phase,mode,context}));
  if(!p||p.nativeLegal!==true)return null;
  const kind=record.copy.kind,policy=maintenance?.[kind];
  if(maintenanceActions.has(kind)){
    const units=record.copy.quantity??1;
    if(!Number.isSafeInteger(units)||units<1||p.units!==units||!policy||!policy.operations.includes(record.copy.operation)||policy.used+units>policy.maxActions||
       p.safeBoundary!==true||p.unlocked!==true||p.owned!==true||p.stockAvailable!==true||p.protected!==false||p.cash!==false||p.budgetVerified!==true||
       phase===phases.settlement&&p.settled!==true||typeof p.irreversible!=="boolean"||
       (p.irreversible||record.copy.operation==="sell")&&!policy.allowIrreversible)return null;
    if((kind==="refine"||kind==="craft"||kind==="prepare"||record.copy.operation==="sell")&&p.irreversible!==true)return null;
    const costs=resourceMap(p.costs),balances=resourceMap(p.balances);if(!costs||!balances||((kind==="refine"||kind==="craft")&&!Object.keys(costs).length))return null;
    for(const [k,n] of Object.entries(costs))if(!Object.hasOwn(policy.budget,k)||!Object.hasOwn(balances,k)||
      n>policy.budget[k]-(policy.spent[k]||0)||balances[k]-n<policy.reserve[k])return null;
    return {costs,units,key:JSON.stringify([units,costs])};
  }
  if(p.irreversible!==false||p.spend!==0)return null;
  if(loadoutActions.has(record.copy.kind)){
    if(p.safeBoundary!==true||p.unlocked!==true||p.owned!==true||p.stockAvailable!==true||p.reversible!==true)return null;
    if(phase===phases.settlement&&p.settled!==true)return null;
  }
  return {costs:null,key:""};
  }catch{return null}
}
// Maintenance is explicitly opt-in per action and bounded for this one
// authority session. Resources are virtual in-game integer counts; real-money
// or unspecified currencies are never authorized. No automatic refund on a
// failed native commit; consuming permission conservatively spends its budget.
const resourceKey=k=>typeof k==="string"&&k.length>0&&k.length<=80&&/^[\w.:-]+$/.test(k)&&!/(cash|usd|credit|paid|real.?money|payment)/i.test(k)&&!["__proto__","constructor","prototype"].includes(k);
function resourceMap(value){
  try{if(!value||typeof value!=="object"||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))return null;
    const out=Object.create(null),keys=Object.keys(value).sort();if(keys.length>64||Reflect.ownKeys(value).length!==keys.length)return null;
    for(const k of keys){const d=Object.getOwnPropertyDescriptor(value,k);if(!resourceKey(k)||!d||!("value" in d)||!Number.isSafeInteger(d.value)||d.value<0)return null;out[k]=d.value}return out;
  }catch{return null}
}
function maintenancePolicy(input){
  const result=Object.create(null);if(input==null)return result;
  try{if(!input||typeof input!=="object"||Array.isArray(input))return null;
    for(const [kind,p] of Object.entries(input)){
      if(!maintenanceActions.has(kind)||!p||p.enabled!==true||!Array.isArray(p.operations)||!p.operations.length||new Set(p.operations).size!==p.operations.length||p.operations.some(op=>!maintenanceActions.get(kind).has(op))||
        !Number.isSafeInteger(p.maxActions)||p.maxActions<1||p.maxActions>1000||typeof p.allowIrreversible!=="boolean")return null;
      const budget=resourceMap(p.budget),reserve=resourceMap(p.reserve);if(!budget||!reserve||JSON.stringify(Object.keys(budget))!==JSON.stringify(Object.keys(reserve)))return null;
      if(p.operations.includes("sell")&&!p.allowIrreversible)return null;
      result[kind]={operations:Object.freeze(p.operations.slice()),maxActions:p.maxActions,allowIrreversible:p.allowIrreversible,budget,reserve,spent:Object.create(null),used:0};
    }
    return result;
  }catch{return null}
}
export function createLeijiAuthority(){
  let mode=modes.manual,phase=phases.idle,context=null,generation=0,pending=new WeakMap(),grants=new WeakMap(),activeMutation=null,reason=null,maintenance=Object.create(null),pausedFrom=null,authorizedStages=new Set(),refreshedEpoch=null;
  const revoke=()=>{generation++;pending=new WeakMap();grants=new WeakMap();activeMutation=null};
  const snapshot=()=>Object.freeze({mode,phase,context,generation,reason,authorizedStages:Object.freeze([...authorizedStages]),maintenance:Object.freeze(Object.fromEntries(Object.entries(maintenance).map(([k,p])=>[k,Object.freeze({remainingActions:p.maxActions-p.used,remainingBudget:Object.freeze(Object.fromEntries(Object.entries(p.budget).map(([id,n])=>[id,n-(p.spent[id]||0)])))})])))});
  const stop=(next,why)=>{revoke();mode=next;phase=phases.idle;reason=why;return snapshot()};
  const drift=()=>{stop(modes.paused,"context-drift");context=null;maintenance=Object.create(null);authorizedStages=new Set();pausedFrom=null;return false};
  const exact=value=>{const c=readContext(value);return sameContext(c,context)||drift()};
  const transition=(next,nextPhase)=>{revoke();mode=next;phase=nextPhase;reason=null;return true};
  function start(source,value,options={}){
    if(!options||typeof options!=="object"||Array.isArray(options))return false;
    const {maintenance:policyOptions,stages}=options;
    // Starting or switching actors is a deliberate new user authorization.
    // Reject implicit replacement of any active/settling authority.
    if(mode!==modes.manual||phase!==phases.idle)return false;
    const c=readContext(value);if(!c||!["npc","leiji"].includes(source))return false;
    const policy=maintenancePolicy(policyOptions);if(!policy||source!=="leiji"&&Object.keys(policy).length)return false;
    const selected=stages??[c.stageId];if(!Array.isArray(selected)||!selected.length||selected.length>128||selected.some(x=>!identity(x))||!selected.includes(c.stageId))return false;
    context=c;maintenance=policy;authorizedStages=new Set(selected);pausedFrom=null;refreshedEpoch=null;return transition(source==="npc"?modes.npc:modes.leiji,phases.preflight);
  }
  function advance(next,value,guard){
    if(![modes.npc,modes.leiji,modes.resolving].includes(mode))return false;
    if(!exact(value))return false;
    if(mode===modes.npc&&phase===phases.preflight&&next===phases.idle){takeover();return true}
    if(mode===modes.leiji&&phase===phases.preflight&&next===phases.battle)return transition(modes.leiji,phases.battle);
    if(mode===modes.leiji&&phase===phases.battle&&next===phases.settlement)return transition(modes.resolving,phases.settlement);
    if(mode===modes.resolving&&phase===phases.settlement&&next===phases.preflight){
      if(!settledBoundary(guard,context))return false;return transition(modes.leiji,phases.preflight);
    }
    if(mode===modes.resolving&&phase===phases.settlement&&next===phases.idle){takeover();return true}
    return false;
  }
  function settledBoundary(guard,next){
    if(typeof guard!=="function")return false;const at=generation;let p;
    try{p=guard(Object.freeze({context,next}));return at===generation&&!!p&&p.nativeLegal===true&&p.settled===true&&p.sameAuthorizedTask===true&&p.irreversible===false&&p.spend===0;}catch{return false}
  }
  function nextRun(value,nextValue,guard){
    if(mode!==modes.resolving||phase!==phases.settlement||!exact(value))return false;
    const next=readContext(nextValue);if(!next||next.accountId!==context.accountId||next.heroId!==context.heroId||next.runEpoch===context.runEpoch||!authorizedStages.has(next.stageId)||!settledBoundary(guard,next))return false;
    context=next;return transition(modes.leiji,phases.preflight);
  }
  // User opted in at task start. Re-read only the same operation policy
  // once at a new preflight, using actual new in-game stock; never grant a
  // different kind, real-money operation, or a mid-battle refresh.
  function refreshMaintenance(value,input,guard){
    if(mode!==modes.leiji||phase!==phases.preflight||!exact(value)||refreshedEpoch===context.runEpoch||activeMutation||typeof guard!=="function")return false;
    const next=maintenancePolicy(input);if(!next||Object.keys(next).length!==Object.keys(maintenance).length)return false;
    for(const [kind,p] of Object.entries(next)){const prior=maintenance[kind];if(!prior||p.allowIrreversible!==prior.allowIrreversible||JSON.stringify(p.operations)!==JSON.stringify(prior.operations))return false}
    const at=generation;
    try{const proof=guard(Object.freeze({context}));if(at!==generation||!proof||proof.nativeLegal!==true||proof.safeBoundary!==true||proof.sameAuthorizedTask!==true||proof.irreversible!==false||proof.spend!==0)return false}catch{return false}
    maintenance=next;refreshedEpoch=context.runEpoch;revoke();return true;
  }
  function pause(value){
    if(![modes.leiji,modes.npc,modes.resolving].includes(mode))return false;
    if(!exact(value))return false;
    pausedFrom={mode,phase};stop(modes.paused,"paused");return true;
  }
  function resume(value){if(mode!==modes.paused||!pausedFrom||!exact(value))return false;const prior=pausedFrom;pausedFrom=null;return transition(prior.mode,prior.phase)}
  function takeover(){stop(modes.manual,"manual-takeover");context=null;maintenance=Object.create(null);authorizedStages=new Set();pausedFrom=null;return true}
  function activeFor(record){
    const kind=record.copy.kind;
    return loadoutActions.has(kind)&&((mode===modes.npc||mode===modes.leiji)&&phase===phases.preflight||mode===modes.resolving&&phase===phases.settlement)||
      tacticalActions.has(kind)&&mode===modes.leiji&&phase===phases.battle||
      maintenanceActions.has(kind)&&!!maintenance[kind]&&(mode===modes.leiji&&phase===phases.preflight||kind!=="prepare"&&mode===modes.resolving&&phase===phases.settlement);
  }
  function issue(value,action,guard){
    if(![modes.npc,modes.leiji,modes.resolving].includes(mode)||!exact(value))return null;
    const record=actionKey(action);if(!record||!activeFor(record))return null;
    const at=generation,proof=proofAllowed(guard,record,phase,mode,context,maintenance);if(!proof||at!==generation)return null;
    const token=Object.freeze(Object.create(null));pending.set(token,{generation,record,proof});return token;
  }
  function consume(token,value,action,guard){
    if(![modes.npc,modes.leiji,modes.resolving].includes(mode)||!exact(value))return false;
    if(!token||typeof token!=="object")return false;
    const found=pending.get(token);if(!found)return false;
    pending.delete(token); // even a failed native recheck consumes permission
    const record=actionKey(action);
    if(found.generation!==generation||!record||record.key!==found.record.key||!activeFor(record))return false;
    const mutating=loadoutActions.has(record.copy.kind)||maintenanceActions.has(record.copy.kind);if(mutating&&activeMutation)return false;
    const at=generation,proof=proofAllowed(guard,record,phase,mode,context,maintenance);if(!proof||at!==generation||proof.key!==found.proof.key||mutating&&activeMutation)return false;
    const policy=maintenance[record.copy.kind];if(policy){policy.used+=proof.units;for(const [k,n] of Object.entries(proof.costs))policy.spent[k]=(policy.spent[k]||0)+n;}
    grants.set(token,{generation,record,proof});if(mutating)activeMutation=token;return true;
  }
  // Revalidate an already consumed grant at each asynchronous native CAS
  // guard. This is not permission to consume a second time; retire at commit.
  function validate(token,value,action,guard){
    if(![modes.npc,modes.leiji,modes.resolving].includes(mode)||!exact(value)||!token||typeof token!=="object")return false;
    const grant=grants.get(token);if(!grant)return false;
    const record=actionKey(action);if(grant.generation!==generation||!record||record.key!==grant.record.key||!activeFor(record)){retire(token);return false}
    const policy=maintenance[record.copy.kind];let authorized=maintenance;
    if(policy){const spent={...policy.spent};for(const [k,n] of Object.entries(grant.proof.costs))spent[k]-=n;authorized={...maintenance,[record.copy.kind]:{...policy,spent,used:policy.used-grant.proof.units}}}
    const at=generation,proof=proofAllowed(guard,record,phase,mode,context,authorized);
    if(!proof||at!==generation||grants.get(token)!==grant||proof.key!==grant.proof.key){retire(token);return false}
    return true;
  }
  function retire(token){if(!token||typeof token!=="object")return false;if(activeMutation===token)activeMutation=null;return pending.delete(token)||grants.delete(token)}
  return Object.freeze({snapshot,start,advance,nextRun,refreshMaintenance,pause,resume,takeover,issue,consume,validate,retire});
}
