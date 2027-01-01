// Reversible complete current-kit flow preview. Native caller owns actual
// candidates, exact snapshot inspection, authority and atomic local outbox.
// No inventory, save, plan or NPC state is mutated by this module.
import {nativeLeijiPanel,nativeLeijiPanelProjection} from './standalone-leiji-native-analysis.js';
import {sameLeijiEncounter,validLeijiSnapshot} from './standalone-leiji-trial.js';
import {localLeijiHash} from './standalone-local-learning.js';
const fields=['skills','focus','deity','slots5'],attrs=['str','agi','vit','int','dex','luk'];
const clone=x=>structuredClone(x), own=(x,k)=>Object.hasOwn(x??{},k);
const canonical=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?`[${x.map(canonical).join(',')}]`:`{${Object.keys(x).sort().map(k=>`${JSON.stringify(k)}:${canonical(x[k])}`).join(',')}}`;
const eq=(a,b)=>canonical(a)===canonical(b);
const number=x=>typeof x==='number'&&Number.isFinite(x);
const safeRanks=x=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.entries(x).every(([k,v])=>k.length<=256&&!['__proto__','constructor','prototype'].includes(k)&&Number.isSafeInteger(v)&&v>=0);
const completeStats=x=>safeRanks(x)&&Object.keys(x).length===6&&attrs.every(k=>Number.isSafeInteger(x[k])&&x[k]>=1);
const validKit=x=>Array.isArray(x?.skills)&&x.skills.length>0&&x.skills.length<=5&&new Set(x.skills).size===x.skills.length&&x.skills.every(k=>typeof k==='string'&&k.length>0&&k.length<=128)&&x.skills.includes(x.focus)&&x.skills.includes(x.deity)&&(!own(x,'slots5')||Array.isArray(x.slots5)&&x.slots5.length===x.skills.length&&x.slots5.every(k=>typeof k==='string'&&k.length<=256));
function treatment(obj){return Object.fromEntries(fields.filter(k=>own(obj,k)).map(k=>[k,clone(obj[k])]));}
function capturePlan(plan,stage){return {top:treatment(plan),profile:plan.profiles&&own(plan.profiles,stage)?treatment(plan.profiles[stage]):null};}
function setTreatment(obj,values){const next={...obj};for(const k of fields)delete next[k];return Object.assign(next,clone(values));}
function mountPlan(plan,stage,values){
  const next=setTreatment(plan,values.top);
  if(values.profile!==null){if(!plan.profiles||!own(plan.profiles,stage))return null;next.profiles={...plan.profiles,[stage]:setTreatment(plan.profiles[stage],values.profile)};}
  else if(plan.profiles&&own(plan.profiles,stage))return null;
  return next;
}
function unchangedNonTreatment(before,after,stage){return eq(mountPlan(before,stage,capturePlan(after,stage)),after)}
function sameInventory(a,b){return eq(a.inventory,b.inventory)&&eq(a.equipped,b.equipped)}
function safeSnapshot(s){return validLeijiSnapshot(s)&&!s.manualOverride&&!s.locked&&['clear','raid'].includes(s.mode)}
function validRow(r){return r?.ready===true&&r.unchanged!==true&&r.proof==='native-current-kit-preview-not-combat'&&r.requiresAtomicFlowReceipt===true&&validKit(r)&&completeStats(r.stats)&&safeRanks(r.talents)&&!(r.unmatched??[]).length;}
export function makeNativeLeijiFlow(native){
  const panel=(hero,focus)=>nativeLeijiPanel(native.stats(hero),native.mods?.(hero),focus);
  function validate(hero,plan,mode){
    const active=native.flowSkills?.(hero);if(!(active instanceof Map)||!validKit(plan)||plan.skills.some(k=>(hero.sealedSkills??[]).includes(k))||!plan.skills.every(k=>active.has(k))||!active.get(plan.deity)?.deity||[...active].some(([id,row])=>row.starting&&!plan.skills.includes(id)))return false;
    return native.validate?.(hero,plan,mode)===true;
  }
  function restore(hero,account,plan,restoreRef,{inspect,snapshot}={}){
    try{
      if(!safeSnapshot(snapshot)||restoreRef?.kind!=='flow'||restoreRef.stage!==snapshot.stage||typeof inspect!=='function'||!completeStats(restoreRef.stats)||!safeRanks(restoreRef.talents)||!eq(capturePlan(plan,snapshot.stage),restoreRef.next))return null;
      const nextPlan=mountPlan(plan,snapshot.stage,restoreRef.prior);if(!nextPlan||!unchangedNonTreatment(plan,nextPlan,snapshot.stage))return null;
      const draft={...clone(hero),inventory:clone(account.inventory),stats:clone(restoreRef.stats),talents:clone(restoreRef.talents)};
      if(!validate(draft,nextPlan,snapshot.mode))return null;
      const after=inspect(draft,nextPlan);if(!safeSnapshot(after)||!sameLeijiEncounter(snapshot,after))return null;
      return {draft:{hero:draft,account:clone(account),plan:nextPlan},snapshot:after,restoreRef:clone(restoreRef),legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true};
    }catch{return null}
  }
  function stage(hero,account,plan,row,{snapshot,inspect,diagnosis,locks={}}={}){
    try{
      if(!safeSnapshot(snapshot)||typeof inspect!=='function'||!validRow(row)||locks.talents||row.mode!==snapshot.mode||plan.stage!==snapshot.stage)return null;
      const original={...clone(hero),inventory:clone(account.inventory)};
      const old=inspect(original,plan);if(!safeSnapshot(old)||!sameLeijiEncounter(snapshot,old)||old.build!==snapshot.build||old.anchor!==snapshot.anchor)return null;
      const lockedFlow=locks.flow===true||snapshot.flowLocked===true;
      if(lockedFlow&&(!eq(row.skills,plan.skills)||row.focus!==plan.focus||row.deity!==plan.deity||!eq(row.stats,original.stats)))return null;
      const next={skills:row.skills.slice(),focus:row.focus,deity:row.deity,slots5:row.skills.map(k=>String(native.skillName?.(k)??k))};
      const prior=capturePlan(plan,snapshot.stage),target=lockedFlow?prior:{top:next,profile:prior.profile===null?null:next},nextPlan=mountPlan(plan,snapshot.stage,target);
      if(!nextPlan||!unchangedNonTreatment(plan,nextPlan,snapshot.stage))return null;
      const draft={...clone(original),stats:clone(row.stats),talents:clone(row.talents)};
      if(!sameInventory(original,draft)||!validate(draft,nextPlan,snapshot.mode))return null;
      const after=inspect(draft,nextPlan);if(!safeSnapshot(after)||!sameLeijiEncounter(snapshot,after)||after.build===snapshot.build)return null;
      const priorPower=native.focusPower?.(original,plan.focus),nextPower=native.focusPower?.(draft,nextPlan.focus);
      // Cross-family skill changes cannot compare raw attack power. Different
      // skills in the same family still are not comparable combat DPS; only
      // one unchanged native panel axis can nominate an exploration.
      if(typeof priorPower!=='string'||priorPower!==nextPower||!['powerMelee','powerMagic','powerRanged','powerHybrid','powerKick'].includes(priorPower))return null;
      const projection=nativeLeijiPanelProjection(panel(original,plan.focus),panel(draft,nextPlan.focus),{diagnosis,focusPower:priorPower});
      const survival=diagnosis?.issues?.some(k=>['player-survival','clear-failure'].includes(k));
      const axis=survival&&projection.metric==='panelEhp'?'panelEhp':plan.focus===nextPlan.focus?projection.metric:priorPower,gain=projection.metrics[axis],safety=projection.safety;
      const crossFocus=plan.focus!==nextPlan.focus;
      const stable=diagnosis?.status==="ready"&&diagnosis.metrics?.failures===0&&diagnosis.metrics?.deaths===0&&diagnosis.metrics?.revives===0&&diagnosis.metrics?.shield===0;
      const explore=crossFocus&&stable&&gain>=0;
      if(!number(gain)||gain<(explore?0:.03)||!Object.values(safety).every(v=>number(v)&&v>=-1e-9))return null;
      const restoreRef={kind:'flow',stage:snapshot.stage,stats:clone(original.stats),talents:clone(original.talents),prior,next:capturePlan(nextPlan,snapshot.stage)};
      if(new TextEncoder().encode(JSON.stringify(restoreRef)).length>4096)return null;
      const inverse=restore(draft,account,nextPlan,restoreRef,{inspect,snapshot:after});
      if(!inverse||inverse.snapshot.build!==snapshot.build||inverse.snapshot.anchor!==snapshot.anchor||!eq(inverse.draft.plan,plan)||!eq(inverse.draft.account,account)||!eq(inverse.draft.hero.stats,original.stats)||!eq(inverse.draft.hero.talents,original.talents))return null;
      const proposal={id:localLeijiHash(['native-panel-flow',snapshot.build,after.build]),type:'flow',beforeBuild:snapshot.build,afterBuild:after.build,legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,changes:1+Number(!eq(original.stats,draft.stats))+Number(!eq(original.talents,draft.talents)),completeFlow:true,
        model:{provenance:'native-panel',ruleset:snapshot.ruleset,context:snapshot.common,panel:{axis,gain,safety,sameFamily:true,crossFocus,skillExploration:explore}}};
      return {proposal,draft:{hero:draft,account:clone(account),plan:nextPlan},snapshot:after,restoreRef,legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true,exploration:true};
    }catch{return null}
  }
  async function pick(hero,account,plan,opts={}){
    const valid=opts.valid??(()=>false),yieldTask=opts.yieldTask??(()=>Promise.resolve());let best=null,count=0,ready=0,explorable=0;const reasons={};
    try{if(valid()!==true)return {candidate:null,count,ready,explorable,completed:false};
      for(const row of native.candidates(hero,opts.snapshot.mode,plan,opts.locks??{})){
        if(valid()!==true)return {candidate:null,count,ready,explorable,completed:false};count++;
        if(!validRow(row)){if(row?.reason)reasons[row.reason]=(reasons[row.reason]??0)+1;}
        else{ready++;const p=stage(hero,account,plan,row,opts);if(p&&(!opts.allowedProposal||opts.allowedProposal(p.proposal)===true)){explorable++;const a=p.proposal.model.panel,b=best?.proposal.model.panel;if(!best||Number(a.crossFocus)>Number(b.crossFocus)||a.crossFocus===b.crossFocus&&a.gain>b.gain)best=p}}
        await yieldTask();
      }
      return {candidate:valid()===true?best:null,count,ready,explorable,reasons,completed:valid()===true};
    }catch{return {candidate:null,count,ready,explorable,completed:false}}
  }
  return Object.freeze({pick,restore});
}
