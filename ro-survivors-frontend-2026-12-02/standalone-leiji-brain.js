// Pure LeiJi policy. Native adapters own provenance, permissions, inventory,
// persistence and atomic execution. Nothing here reads storage or mutates a hero.
export const LEIJI_BRAIN_MIN_RUNS=5;
export const LEIJI_BRAIN_MIN_GAIN=.02;
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.length>0&&v.length<=256;
const number=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const bool=v=>v===true||v===false;
const modes=new Set(["clear","raid","boss"]);
const types=new Set(["card","gem","equipment","flow","stats","pet"]);
const safety=["failures","deaths","revives","shield","allyDown"];
const metrics=["dps","killsPerHour","lootPerHour","bossDps","clearTime"];
const ready=c=>obj(c)&&text(c.context)&&text(c.ruleset)&&text(c.stage)&&modes.has(c.mode)&&
  (c.mode!=="boss"||text(c.bossKey));
const matching=(a,b)=>ready(a)&&ready(b)&&["context","ruleset","mode","stage"].every(k=>a[k]===b[k])&&
  (a.mode!=="boss"||a.bossKey===b.bossKey);
const idOf=r=>text(r.runId)?r.runId:text(r.evidenceRun)?r.evidenceRun:null;
const sameBuild=(a,b)=>text(a)&&a===b;
const mean=a=>a.reduce((s,n)=>s+n,0)/a.length;
const median=a=>{if(!a.length)return null;const b=a.slice().sort((x,y)=>x-y),i=b.length>>1;return b.length%2?b[i]:(b[i-1]+b[i])/2};
const total=(a,key)=>a.reduce((s,r)=>s+r[key],0);
const positive=v=>number(v)&&v>0;
const nullable=(r,k,validator)=>r[k]===undefined||r[k]===null||validator(r[k]);

// Sample rows must be explicitly identified by a native durable settlement.
// A group adapter may supply a synthetic identifier only when it can prove
// distinct settlements (legacy timestamp, stage total or mixed hash alone is not proof).
function valid(r,ctx){
  return obj(r)&&text(idOf(r))&&(r.win===0||r.win===1||bool(r.win))&&positive(r.time)&&
    ["deaths","revives","shield","allyDown"].every(k=>count(r[k]))&&
    nullable(r,"dps",number)&&nullable(r,"kills",count)&&nullable(r,"elapsed",positive)&&
    nullable(r,"loot",number)&&nullable(r,"lootUnit",text)&&nullable(r,"shieldSeen",count)&&
    (r.shieldSeen==null||r.shield<=r.shieldSeen)&&
    (ctx.mode!=="boss"||(r.bossKey===ctx.bossKey&&number(r.bossDamage)&&number(r.squadDamage)&&number(r.unattributed)&&
      r.unattributed<=r.bossDamage));
}
function rows(group,ctx,build,token){
  if(!ready(ctx)||!obj(group)||group.provenance!=="native-exact"||group.invalid!==false||
    !matching(group,ctx)||!sameBuild(group.build,build)||!Array.isArray(group.samples))
    return {reason:"context-or-provenance",rows:[]};
  const rs=group.samples;
  if(rs.some(r=>!valid(r,ctx))||new Set(rs.map(idOf)).size!==rs.length)
    return {reason:"unknown-or-duplicate",rows:[]};
  if(token===null&&rs.some(r=>r.trial!=null)||token!==null&&rs.some(r=>r.trial!==token))
    return {reason:"trial-provenance",rows:[]};
  return {reason:null,rows:rs.slice(-LEIJI_BRAIN_MIN_RUNS)};
}
const observed=(rs,key,validate=number)=>rs.every(r=>validate(r[key]));
const rate=(rs,key,time)=>observed(rs,key)&&observed(rs,time,positive)?3600*total(rs,key)/total(rs,time):null;
export function summarizeLeijiBattlefield(rs,ctx){
  if(!ready(ctx)||!Array.isArray(rs)||!rs.length||rs.some(r=>!valid(r,ctx)))return null;
  const won=rs.filter(r=>r.win===true||r.win===1);
  const lootUnit=rs.every(r=>text(r.lootUnit)&&r.lootUnit===rs[0].lootUnit)?rs[0].lootUnit:null;
  const shieldSeen=observed(rs,"shieldSeen",count)?total(rs,"shieldSeen"):null;
  const boss=ctx.mode==="boss";
  return {n:rs.length,wins:won.length,failures:rs.length-won.length,
    deaths:total(rs,"deaths"),revives:total(rs,"revives"),shield:total(rs,"shield"),allyDown:total(rs,"allyDown"),
    clearTime:won.length===rs.length?median(won.map(r=>r.time)):null,
    dps:!boss&&observed(rs,"dps")?median(rs.map(r=>r.dps)):null,
    killsPerHour:!boss?rate(rs,"kills","elapsed"):null,
    lootPerHour:lootUnit?rate(rs,"loot","elapsed"):null,lootUnit,
    shieldSeen,shieldSuccess:shieldSeen>0?1-total(rs,"shield")/shieldSeen:null,
    bossDps:boss?median(rs.map(r=>r.bossDamage/r.time)):null,
    squadBossDps:boss?median(rs.map(r=>r.squadDamage/r.time)):null,
    unattributedBossDamage:boss?total(rs,"unattributed"):null,
    gameTime:median(rs.map(r=>r.time)),elapsed:observed(rs,"elapsed",positive)?total(rs,"elapsed"):null};
}
export function diagnoseLeijiBattlefield({context,baseline}={}){
  const proof=rows(baseline,context,context?.build,null),m=summarizeLeijiBattlefield(proof.rows,context);
  if(proof.reason||!m||m.n<LEIJI_BRAIN_MIN_RUNS)return {status:"collect",reason:proof.reason||"insufficient-baseline",metrics:m,issues:[]};
  const issues=[];
  if(m.shield>0)issues.push("shield-failure");
  if(m.deaths>0||m.revives>0)issues.push("player-survival");
  if(m.allyDown>0)issues.push("team-survival");
  if(m.failures>0)issues.push("clear-failure");
  // Low output/range/casting/etc cannot be diagnosed from DPS alone.
  if(!issues.length)issues.push("stable-optimize");
  return {status:"ready",reason:null,metrics:m,issues};
}
function modelGain(c,key){const v=c?.model?.gain?.[key];return typeof v==="number"&&Number.isFinite(v)?v:null}
function candidateEligible(c,current){
  return obj(c)&&text(c.id)&&types.has(c.type)&&text(c.beforeBuild)&&text(c.afterBuild)&&
    (c.beforeBuild!==c.afterBuild||c.type==="flow"&&c.beforeContext===current?.context&&text(c.afterContext)&&c.beforeContext!==c.afterContext)&&sameBuild(current?.build,c.beforeBuild)&&
    c.legal===true&&c.owned===true&&c.unlocked===true&&c.noSpend===true&&c.atomicRestore===true&&
    c.manualProtected===false&&["native-model","native-panel"].includes(c.model?.provenance)&&text(c.model.ruleset)&&
    Number.isSafeInteger(c.changes)&&c.changes>0&&(c.type==="flow"?c.completeFlow===true:c.changes===1||c.type==="equipment"&&c.atomicPair===true&&c.changes===2&&Array.isArray(c.slots)&&JSON.stringify([...c.slots].sort())===JSON.stringify(["shield","weapon"]));
}
// Panel data is not combat evidence. It may nominate one reversible
// experiment after a five-run baseline; acceptance remains actual 5+5 only.
const nativePanelAxes=new Set(["statSkillProxy","powerMelee","powerMagic","powerRanged","powerHybrid","powerKick","atk","matk","critChance","critMult","haste","castHaste","area","damageMult","focusMod:dmg","focusMod:cd","focusMod:area","focusMod:pierce","focusMod:reach","focusMod:splashR"]);
function rankedPanel(c,m,mode){
  const p=c.model.panel,q=p?.safety,finite=v=>typeof v==="number"&&Number.isFinite(v);
  const skillExploration=c.type==="flow"&&(p?.crossFocus===true||p?.crossModule===true||p?.namedComparison===true&&p?.completeOwnedKit===true)&&p?.skillExploration===true&&m.failures===0&&m.deaths===0&&m.revives===0&&m.shield===0;
  const crossFamilySafe=skillExploration&&c.completeFlow===true&&p?.crossFamilySafe===true&&p?.sameFamily===false&&p.axis==="skillExploration"&&p.gain===0;
  if(c.type==="flow"&&!(c.completeFlow===true&&(p?.sameFamily===true||crossFamilySafe))||mode==="boss"&&p?.bossVerified!==true||!p||!q||!finite(p.gain)||p.gain<(skillExploration?0:c.type==="equipment"&&c.changes===1&&p.primaryFitVerified===true?Number.EPSILON:c.type==="pet"?.01:.03)||!(c.type==="pet"&&p.petVerified===true?finite(q.ehp)&&q.ehp>=-.005&&finite(q.hp)&&q.hp>=-.10&&finite(q.dr)&&q.dr>=-.05:["hp","ehp","dr"].every(k=>finite(q[k])&&q[k]>=-.005)))return null;
  if(c.type==="pet"&&p.petVerified!==true)return null;
  if(c.type==="stats"&&(p.statVerified!==true||!["hp","ehp","dr","flee","regen","crit"].every(k=>finite(q[k])&&q[k]>=-1e-9)))return null;
  // Team downs (or shield misses) alone are not evidence of the player\u0027s own survival deficit. Test a safety-preserving offensive hypothesis; actual trial comparison still rejects worse team or shield outcomes.
  const survival=m.deaths>0||m.revives>0||m.failures>0;
  if(survival&&p.axis!=="panelEhp"&&(!nativePanelAxes.has(p.axis)||!["hp","ehp","dr"].every(k=>finite(q[k])&&q[k]>=-1e-9)))return null;
  if(!survival&&!nativePanelAxes.has(p.axis)&&!crossFamilySafe&&!(skillExploration&&p.completeOwnedKit===true&&p.axis==="skillExploration"&&p.gain===0))return null;
  return {priority:survival?[Number(p.axis==="panelEhp"),Math.min(1,p.gain)]:[Math.min(1,p.gain)],score:0};
}
function ranked(c,m,mode){
  if(c.model.provenance==="native-panel")return rankedPanel(c,m,mode);
  const g=k=>modelGain(c,k),score=k=>Math.min(1,Math.max(-1,g(k)??0));
  // Positive normalized model gain always means improvement: fewer deaths,
  // shield misses, failed clears, lower clear time, or higher throughput.
  if(safety.some(k=>g(k)!==null&&g(k)<0))return null;
  const risks=safety.filter(k=>m[k]>0);
  if(risks.length){
    const priority=risks.map(k=>score(k));
    if(!priority.some(v=>v>0))return null;
    return {priority,score:0};
  }
  // A stable baseline may test one measured/modelled gain, but cannot use
  // a raw panel-only DPS projection as a reason to trade away known safety.
  const order=mode==="boss"?["bossDps","clearTime","lootPerHour"]:["lootPerHour","killsPerHour","clearTime","dps"];
  const scores=order.map(k=>m[k]!==null?score(k):0);
  if(!scores.some(v=>v>=LEIJI_BRAIN_MIN_GAIN)||scores.some(v=>v<-.02))return null;
  return {priority:scores,score:0};
}
function sortRank(a,b){for(let i=0;i<Math.max(a.rank.priority.length,b.rank.priority.length);i++){
  const delta=(b.rank.priority[i]??0)-(a.rank.priority[i]??0);if(delta)return delta;
}return a.c.id<b.c.id?-1:a.c.id>b.c.id?1:0}
function authorised(permission,current){
  return obj(permission)&&permission.autonomous===true&&permission.safeBoundary===true&&permission.allowTrials===true&&
    text(permission.generation)&&permission.generation===current?.generation&&current?.manualOverride===false;
}
// Receipt requires a native atomic executor's attestation. Candidate key and
// both exact native build hashes are immutable for that experiment. Context
// excludes the treatment itself, not unrelated changes; the adapter MUST
// include all other conditions and keep complete exact before/after hashes.
function receiptValid(r){
  return obj(r)&&ready(r)&&text(r.token)&&text(r.candidateId)&&text(r.beforeBuild)&&text(r.afterBuild)&&
    (r.beforeBuild!==r.afterBuild||r.type==="flow"&&text(r.beforeContext)&&text(r.afterContext)&&r.beforeContext!==r.afterContext)&&text(r.generation)&&text(r.anchor)&&r.atomicRestore===true;
}
const result=(action,reason,extra={})=>({action,reason,...extra});
function relative(a,b,low=false){
  if(a===null||b===null||!number(a)||!number(b))return null;
  if(a===0)return b===0?0:low?-1:null;
  return low?(a-b)/a:(b-a)/a;
}
export function compareLeijiTrial({context,baseline,trial,receipt,current}={}){
  if(!receiptValid(receipt))return result("hold","receipt-unverified");
  // Never override explicit manual/locked edits, even on a bad experiment.
  if(current?.manualOverride!==false||current?.generation!==receipt.generation||
    current?.locked!==false||current?.anchor!==receipt.anchor||!sameBuild(current?.build,receipt.afterBuild))
    return result("release","manual-or-mounted-anchor-changed");
  if(!matching(context,receipt))return result("rollback","context-drift");
  const a=rows(baseline,context,receipt.beforeBuild,null),b=rows(trial,context,receipt.afterBuild,receipt.token);
  if(a.reason||a.rows.length<LEIJI_BRAIN_MIN_RUNS)return result("rollback","baseline-lost");
  // A not-yet-created group is legitimately awaiting the first durable sample.
  if(trial==null)return result("hold","collect-candidate");
  if(b.reason)return result("rollback","candidate-invalid");
  if(a.rows.some(r=>b.rows.some(t=>idOf(t)===idOf(r))))return result("rollback","sample-reused");
  const A=summarizeLeijiBattlefield(a.rows,context),B=summarizeLeijiBattlefield(b.rows,context);
  if(!B)return result("hold","collect-candidate",{baseline:A});
  // Immediate rollback when candidate totals already exceed *all five*
  // baseline runs; otherwise wait for equal sample sizes.
  const worse=safety.filter(k=>B[k]>A[k]);
  if(worse.length)return result("rollback","safety-deterioration",{baseline:A,trial:B,worse});
  if(B.n<LEIJI_BRAIN_MIN_RUNS)return result("hold","collect-candidate",{baseline:A,trial:B});
  const safetyBetter=safety.filter(k=>B[k]<A[k]);
  const order=context.mode==="boss"?["bossDps","clearTime","lootPerHour"]:["lootPerHour","killsPerHour","clearTime","dps"];
  const changes=Object.fromEntries(order.map(k=>[k,k==="lootPerHour"&&A.lootUnit!==B.lootUnit?null:relative(A[k],B[k],k==="clearTime")]));
  // Safety improvement may justify a throughput trade-off on an unsafe
  // baseline. Never accept a pure performance gain at the cost of a worse
  // observed objective. Missing optional metrics remain unknown.
  if(safetyBetter.length)return result("accept","safety-improvement",{baseline:A,trial:B,safetyBetter,changes});
  if(order.some(k=>A[k]!==null&&B[k]===null)||A.lootPerHour!==null&&A.lootUnit!==B.lootUnit)return result("rollback","performance-evidence-lost",{baseline:A,trial:B,changes});
  if(changes[order[0]]===null&&context.mode==="boss")return result("rollback","boss-performance-unknown",{baseline:A,trial:B,changes});
  if(Object.values(changes).some(v=>v!==null&&v<-.02))return result("rollback","performance-deterioration",{baseline:A,trial:B,changes});
  if(!Object.values(changes).some(v=>v!==null&&v>=LEIJI_BRAIN_MIN_GAIN))return result("rollback","no-measurable-gain",{baseline:A,trial:B,changes});
  return result("accept","measured-improvement",{baseline:A,trial:B,changes});
}
export function decideLeijiTrial({context,baseline,candidates=[],activeTrial=null,trial=null,current,permission}={}){
  const diagnosis=diagnoseLeijiBattlefield({context,baseline});
  const decision=activeTrial?compareLeijiTrial({context,baseline,trial,receipt:activeTrial,current}):null;
  if(decision){
    // Release means only the local receipt, never write gear.
    if(decision.action==="release")return {...decision,diagnosis,permitted:false};
    return {...decision,diagnosis,permitted:decision.action!=="hold"&&authorised(permission,current)};
  }
  if(diagnosis.status!=="ready")return {...result("hold",diagnosis.reason),diagnosis,permitted:false};
  if(!sameBuild(context?.build,current?.build)||current?.manualOverride!==false||current?.locked!==false)
    return {...result("hold","current-build-or-lock"),diagnosis,permitted:false};
  const eligible=(Array.isArray(candidates)?candidates:[]).filter(c=>candidateEligible(c,current)&&c.model.ruleset===context.ruleset&&c.model.context===context.context)
    .map(c=>({c,rank:ranked(c,diagnosis.metrics,context.mode)})).filter(x=>x.rank).sort(sortRank);
  if(!eligible.length)return {...result("hold","no-verified-modelled-candidate"),diagnosis,permitted:false};
  const c=eligible[0].c;
  return {...result("propose","one-candidate"),candidate:c,diagnosis,permitted:authorised(permission,current)};
}

/** Resolve viable major changes first. Fine-tuning is deferred until no
 * eligible major candidate remains; completed receipts prevent retest loops. */
export function selectLeijiTrialFamily(options,recent=[],metrics){
  const priority=["equipment","flow","card","gem","stats","pet"];
  const major=type=>type==="equipment"||type==="flow";
  const lastMajor=recent.findIndex(r=>major(r.type)&&r.outcome==="accepted");
  const age=p=>{const type=p?.proposal?.type,history=!major(type)&&lastMajor>=0?recent.slice(0,lastMajor):recent;const i=history.findIndex(r=>r.type===type&&r.outcome!=="released");return i<0?999:i};
  const eligible=(options??[]).filter(p=>priority.includes(p?.proposal?.type));
  const primary=eligible.filter(p=>major(p.proposal.type));
  const secondary=eligible.filter(p=>["card","gem"].includes(p.proposal.type));
  const risk=metrics&&(metrics.failures>0||metrics.deaths>0||metrics.revives>0);
  const pool=primary.length?primary:secondary.length?secondary:eligible;
  // Major families must not be indefinitely starved by easier defensive
  // stats/pet trials; only compare safety-preserving candidates (already
  // verified through receipt validation by the caller).
  const defensive=risk?pool.filter(p=>p.proposal.model.panel?.axis==="panelEhp"):[];
  return (defensive.length?defensive:pool).sort((a,b)=>age(b)-age(a)||priority.indexOf(a.proposal.type)-priority.indexOf(b.proposal.type))[0]??null;
}
