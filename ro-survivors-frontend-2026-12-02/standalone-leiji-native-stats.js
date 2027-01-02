// Native reversible stat trial adapter. No inventory/resource/plan mutation;
// actual authority and atomic storage remain in the existing generic bridge.
import {optimizeLeijiStats,legalLeijiStats,leijiStatLimits,LEIJI_STATS} from "./standalone-leiji-stats.js";
import {sameLeijiEncounter,validLeijiSnapshot} from "./standalone-leiji-trial.js";
import {localLeijiHash} from "./standalone-local-learning.js";
const same=(a,b)=>LEIJI_STATS.every(k=>a?.[k]===b?.[k]);
const clone=s=>Object.fromEntries(LEIJI_STATS.map(k=>[k,s[k]]));
const lockedSignature=locks=>localLeijiHash(LEIJI_STATS.map(k=>[k,locks?.[k]?.kind??null,locks?.[k]?.value??null]));
const sameContext=(a,b)=>sameLeijiEncounter(a,b)&&a.context===b.context&&a.mode===b.mode;
export function makeNativeLeijiStatProvider(native){
  function preview(hero,plan,{baseline,environment,locks=native.locks?.(hero)??{},maxEvaluations}={}){
    try{
      const probe=native.probe(hero,plan,environment);
      if(typeof probe!=="function")return {status:"hold",reason:"native-stat-probe-unavailable",eligible:false};
      return optimizeLeijiStats({hero,plan,rules:native.rules,evaluate:probe,baseline,locks,maxEvaluations});
    }catch{return {status:"hold",reason:"native-stat-probe-failed",eligible:false}}
  }
  function pick(hero,account,plan,{snapshot,inspect,baseline,environment,locks=native.locks?.(hero)??{},maxEvaluations}={}){
    const report=preview(hero,plan,{baseline,environment,locks,maxEvaluations});
    const unavailable=reason=>({report:{...report,eligible:false,reason},candidate:null});
    if(!validLeijiSnapshot(snapshot)||snapshot.manualOverride||snapshot.locked||typeof inspect!=="function")return unavailable("player-locked-or-snapshot-unverified");
    if(!report.eligible||!legalLeijiStats(native.rules,hero.level,report.stats)||!native.validatePlan(hero,plan))return {report,candidate:null};
    const original=clone(hero.stats),afterStats=clone(report.stats);
    const draft={...structuredClone(hero),stats:afterStats};
    if(!native.validatePlan(draft,plan))return unavailable("native-skill-plan-incompatible");
    const after=inspect(draft);
    if(!validLeijiSnapshot(after)||after.manualOverride||after.locked||after.build===snapshot.build||!sameContext(snapshot,after))return unavailable("native-exact-inverse-unverified");
    const inverse={...structuredClone(draft),stats:original};
    if(inspect(inverse)?.build!==snapshot.build||!native.validatePlan(inverse,plan))return unavailable("native-exact-inverse-unverified");
    const proposal={id:localLeijiHash(["native-six-stat-v1",snapshot.build,after.build,original,afterStats]),type:"stats",changes:1,
      beforeBuild:snapshot.build,afterBuild:after.build,legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,
      model:{provenance:"native-panel",ruleset:snapshot.ruleset,context:snapshot.common,panel:{axis:report.axis,gain:report.gain,safety:report.safety,statVerified:true,...(snapshot.mode==="boss"?{bossVerified:true}:{})}}};
    return {report,candidate:{proposal,draft:{hero:draft,account:structuredClone(account)},snapshot:after,
      restoreRef:{kind:"stats",before:original,after:afterStats,locks:lockedSignature(locks)},legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true}};
  }
  function restore(hero,account,plan,ref,{inspect,locks=native.locks?.(hero)??{}}={}){
    if(ref?.kind!=="stats"||typeof inspect!=="function"||ref.locks!==lockedSignature(locks)||!same(hero.stats,ref.after))return null;
    const limits=leijiStatLimits(native.rules,hero.level,hero.stats,locks);
    if(!limits?.allows(ref.before))return null;
    const draft={...structuredClone(hero),stats:clone(ref.before)};
    if(!native.validatePlan(draft,plan))return null;
    const snapshot=inspect(draft);if(!validLeijiSnapshot(snapshot)||snapshot.manualOverride||snapshot.locked)return null;
    return {draft:{hero:draft,account:structuredClone(account)},snapshot,restoreRef:ref,legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true};
  }
  return Object.freeze({preview,pick,restore});
}
