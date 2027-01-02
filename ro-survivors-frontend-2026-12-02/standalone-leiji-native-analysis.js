// Native battle analysis bridge. A scan is local, in memory, and cancellable.
// Output is a diagnostic report, never permission or a claimed combat result.
import {createNativeCatalogueDefinitions} from './standalone-leiji-native-catalog.js';
import {createLeijiNativeEvaluator,verifiedRefinementPair} from './standalone-leiji-native-evaluator.js';
import {compareFlowMainStats,compareFlowSecondaryStats} from './standalone-loadout-manager.js';
import {createLeijiAnalysisRuntime} from './standalone-leiji-autonomy.js';
import {gemEvidenceContext,leijiCommonEncounterContext,localMvpTrainingContext,exactGemBuild,localBrainEvidence,localLeijiHash,leijiRejectionScope,leijiRejectedInScope} from './standalone-local-learning.js';
const number=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>number(x)&&x>0;
const canonical=x=>x===null||typeof x!=="object"?JSON.stringify(x):Array.isArray(x)?`[${x.map(canonical).join(",")}]`:`{${Object.keys(x).sort().map(k=>`${JSON.stringify(k)}:${canonical(x[k])}`).join(",")}}`;
const hash16=x=>typeof x==='string'&&/^[0-9a-f]{16}$/.test(x);
const statKeys=['atk','matk','powerMelee','powerRanged','powerMagic','powerHybrid','maxHp','damageReduction','flee','critChance','critMult','haste','castHaste','regen','regen5','regenPct5','area','damageMult'];
const modKeys=['dmg','cd','area','duration','pierce','reach','splashR'];
export function nativeLeijiPanel(stats,mods,focus){
  const result={};for(const k of statKeys)if(number(stats?.[k]))result[k]=stats[k];
  if(number(stats?.powerMelee)&&number(stats?.powerMagic))result.powerKick=Math.max(stats.powerMelee,stats.powerMagic);
  const m=mods?.[focus];result.focusMods={};for(const k of modKeys)if(number(m?.[k]))result.focusMods[k]=m[k];
  if(positive(stats?.maxHp)&&number(stats?.damageReduction)&&stats.damageReduction>=0&&stats.damageReduction<1)result.panelEhp=stats.maxHp/(1-stats.damageReduction);
  result.unknown=['runtime-level-deity-artifact-buffs','enemy-race-size-element-shield','conditional-card-weapon-procs','real-cast-hit-coverage-and-movement'];
  return result;
}
function gain(a,b){return positive(a)&&number(b)?(b-a)/a:null}
export function nativeLeijiPanelProjection(before,after,{diagnosis,focusPower}={}){
  const metrics={};
  for(const k of [...statKeys,'panelEhp','powerKick']){const v=gain(before?.[k],after?.[k]);if(v!==null&&number(v))metrics[k]=v}
  for(const k of modKeys){const a=before?.focusMods?.[k],b=after?.focusMods?.[k];if(number(a)&&number(b)&&a>=0&&b>=0)metrics['focusMod:'+k]=(1+b)/(1+a)-1;}
  // Rank by observed issue only when a native panel axis describes it.
  // Do not invent a weighted DPS/clear-rate or compare physical/magic powers.
  const survival=diagnosis?.issues?.some(x=>['player-survival','clear-failure'].includes(x));
  const axisOrder=[focusPower,'focusMod:dmg','focusMod:cd','haste','castHaste','focusMod:area','area','damageMult'].filter(Boolean);
  // A safer offensive kit can shorten dangerous exposure even when EHP is unchanged.
  // Prefer measurable EHP gains; permit no-survival-loss offense as a trial, never as a claimed win.
  const metric=survival&&number(metrics.panelEhp)&&metrics.panelEhp>=.03?'panelEhp':axisOrder.filter(k=>number(metrics[k])).sort((a,b)=>metrics[b]-metrics[a])[0]??null;
  const safety={hp:gain(before?.maxHp,after?.maxHp),ehp:gain(before?.panelEhp,after?.panelEhp),dr:number(before?.damageReduction)&&number(after?.damageReduction)?after.damageReduction-before.damageReduction:null};
  const value=metric?metrics[metric]:null;
  const trialEligible=number(value)&&value>=.03&&Object.values(safety).every(v=>number(v)&&v>=-1e-9);
  return {gain:value,metric,metrics,safety,trialEligible};
}
// Same native item and legal affix: skill > primary > secondary > refine.
// Safety/panel validation remains independent; no GS score reverses this order.
export function verifiedStatRollOrder(before,next,focus,primary,secondary=[],wavePower=null,rankSkill=null){
  if(!before||!next||!Array.isArray(primary)||!primary.length||before.tier!==4||next.tier!==4||before.quality!==5||next.quality!==5)return null;
  const roll=(i,k)=>i.affixes?.filter(x=>x.stat===k).reduce((n,x)=>n+(Number(x.value)||0),0)??0;
  const skill=i=>rankSkill?rankSkill(i):i.affixes?.some(x=>x.stat==="skill"&&x.skill===focus&&x.value>=.2)?0:1;
  const a=skill(before),b=skill(next);if(!number(a)||!number(b))return null;
  if(a!==b)return a-b;
  if(a!==0||roll(before,"cd")<.04||roll(next,"cd")<.04)return null;
  const spec={primaryStats:primary,secondaryStats:secondary,wavePower};
  return -(compareFlowMainStats(next,before,spec)||compareFlowSecondaryStats(next,before,spec));
}
export function verifiedPrimaryFit(before,next,focus,primary,refinable,secondary=[],wavePower=null,rankSkill=null){
  const order=verifiedStatRollOrder(before,next,focus,primary,secondary,wavePower,rankSkill);
  if(before?.itemId!==next?.itemId||!(order>0)||!verifiedRefinementPair(before,next,refinable))return false;
  const roll=i=>i.affixes?.filter(x=>x.stat==="cd").reduce((n,x)=>n+(Number(x.value)||0),0)??0;
  return roll(next)>=roll(before);
}
export function nativeLeijiPrimaryProjection(before,after,{focusPower,diagnosis,fit=false,orderedDowngrade=false}={}){
  const p=nativeLeijiPanelProjection(before,after,{diagnosis,focusPower});
  if(orderedDowngrade)return {...p,trialEligible:false};
  if(fit&&Object.values(p.safety).every(v=>number(v)&&v>=-1e-9)){
    const axis=number(p.metrics[focusPower])&&p.metrics[focusPower]>0?focusPower:number(p.metrics.panelEhp)&&p.metrics.panelEhp>0?"panelEhp":p.metric;
    if(axis&&number(p.metrics[axis])&&p.metrics[axis]>0)return {...p,metric:axis,gain:p.metrics[axis],trialEligible:true,primaryFitVerified:true};
  }
  return p
}
export function nativeLeijiPanelCandidateId(before,after,row){return localLeijiHash(['native-panel',before,after,row.kind,row.kind==='pair'?row.changes.map(x=>[x.slot,x.id,x.uid??null]):[row.slot,row.id,row.hole??null]])}
export function createNativeLeijiAnalysis(native){
  const runtime=createLeijiAnalysisRuntime();let active=null,completedSignature=null;
  const definitions=createNativeCatalogueDefinitions(native);
  function cancel(reason){active=null;if(reason!=="settlement")completedSignature=null;runtime.cancel(reason)}
  function evaluatorFor(hero,account,plan,ruleset,withFingerprint=false){return createLeijiNativeEvaluator({definitions,items:native.items,cards:native.cards,account,version:ruleset,heroId:hero.id,job:native.job?.(hero),
    allowedSlots:native.allowedSlots,usable:native.usable,equip:native.equip,compound:native.compound,parseGem:native.parseJewel,canUseGem:native.canUseGem,colorFits:native.colorFits,jewelHoles:native.jewelHoles,twoHand:native.twoHand,
    stats:h=>nativeLeijiPanel(native.stats(h),native.mods(h),plan.focus),flowSkills:native.flowSkills,selectedSkills:plan.skills,focus:plan.focus,deity:plan.deity,
    blockedUids:new Set(native.blockedUids?.(hero,account)??[]),socketBlockedUids:new Set(native.socketBlockedUids?.(hero,account)??[]),reservedUids:new Set(native.reservedUids?.(hero,account)??[]),wornOther:new Set(native.wornOther?.(hero,account)??[]),reservedStock:native.reservedStock?.(hero,account)??{},sniperBow:native.sniperBow,refinable:native.refinable,...(withFingerprint?{fingerprint:h=>exactGemBuild(h,plan.focus,plan.deity)}:{}),transferEligible:(h,old,next)=>fitFor(h,old,next,plan)})}
  const fitIndexes=new WeakMap();
  function rollArgs(hero,plan){
    const spec=native.focusAttributes?.(hero,plan)??{};
    return [plan.focus,spec.primaryStats??native.focusPrimary?.(hero,plan.focus),spec.secondaryStats??[],spec.wavePower??null,native.rankSkill?(i=>native.rankSkill(hero,i,plan)):null]
  }
  function fitFor(hero,old,next,plan){
    const [focus,primary,secondary,power,rank]=rollArgs(hero,plan);
    return verifiedPrimaryFit(old,next,focus,primary,native.refinable,secondary,power,rank);
  }
  function gearOrder(hero,row,plan){
    if(row?.kind==="pair")return {fit:false,downgrade:row.changes?.some(c=>gearOrder(hero,c,plan).downgrade)===true};
    if(row?.kind!=="gear")return {fit:false,downgrade:false};
    const list=hero.inventory;if(!Array.isArray(list))return {fit:false,downgrade:false};
    let index=fitIndexes.get(list);if(!index){index=new Map(list.map(i=>[i.uid,i]));fitIndexes.set(list,index)}
    const prior=index.get(hero.equipped?.[row.slot]),next=index.get(row.uid);
    const [focus,primary,secondary,power,rank]=rollArgs(hero,plan);
    const order=verifiedStatRollOrder(prior,next,focus,primary,secondary,power,rank);
    // Do not let a model or GS outvote known main/secondary roll downgrade.
    // Same rank is still subject to native refinability and normal safety.
    const compliant=i=>i?.tier===4&&i?.quality===5&&(rank?rank(i)===0:i.affixes?.some(x=>x.stat==="skill"&&x.skill===focus&&x.value>=.2))&&i.affixes?.some(x=>x.stat==="cd"&&x.value>=.04);
    return {fit:fitFor(hero,prior,next,plan),downgrade:order<0||compliant(prior)&&!compliant(next)||prior?.refine===10&&next?.refine!==10&&native.refinable?.(next?.itemId)===true};
  }
  function projectionFor(before,after,hero,row,plan,diagnosis){
    const order=gearOrder(hero,row,plan);
    return nativeLeijiPrimaryProjection(before,after,{focusPower:native.focusPower?.(hero,plan.focus),diagnosis,fit:order.fit,orderedDowngrade:order.downgrade});
  }
  function prepareTrial(raw,hero,account,{game,snapshot,inspect}={}){
    try{
      const plan=game?._m7Q?.plan,ctx=raw?.context,pair=raw?.row?.kind==='pair',pairOK=pair&&raw.row.changes?.length===2&&raw.row.changes.every(x=>x.kind==='gear'&&!x.unchanged&&['weapon','shield'].includes(x.slot))&&new Set(raw.row.changes.map(x=>x.slot)).size===2;
      if(!plan||!snapshot||!ctx||typeof inspect!=='function'||(pair&&!pairOK)||snapshot.manualOverride||snapshot.locked||
        !['gear','card','gem','pair'].includes(raw?.row?.kind)||!['account','generation','stage','mode','ruleset','build','context','common'].every(k=>snapshot[k]===ctx[k]))return null;
      const current={...hero,inventory:account.inventory},catalog=evaluatorFor(current,account,plan,snapshot.ruleset);
      const prepared=catalog.draftTrial(current,account,raw.row);if(!prepared.ok)return null;
      const next=prepared.draft.hero,after=inspect(next);if(!after||after.build===snapshot.build)return null;
      // Prove the exact inverse before the trial can start. If a prior item or
      // socket cannot be legally restored, this candidate stays report-only.
      const back=evaluatorFor(next,prepared.draft.account,plan,snapshot.ruleset).restoreTrial(next,prepared.draft.account,prepared.restoreRef);
      if(!back.ok||canonical(back.draft.account)!==canonical(account)||canonical(back.draft.hero.equipped)!==canonical(current.equipped)||inspect(back.draft.hero)?.build!==snapshot.build)return null;
      const beforePanel=catalog.baseline(current),afterPanel=catalog.baseline(next),projection=projectionFor(beforePanel,afterPanel,current,raw.row,plan,raw.diagnosis);
      // Recompute the nominated axis from actual fresh draft and original.
      const gain=projection.metrics[raw.metric],safety=projection.safety;
      if(!projection.trialEligible||!number(gain)||gain<(projection.primaryFitVerified?Number.EPSILON:.03)||!Object.values(safety).every(v=>number(v)&&v>=-1e-9))return null;
      const proposal={id:nativeLeijiPanelCandidateId(snapshot.build,after.build,raw.row),type:pair||raw.row.kind==='gear'?'equipment':raw.row.kind,beforeBuild:snapshot.build,afterBuild:after.build,legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,changes:pair?2:1,...(pair?{atomicPair:true,slots:['weapon','shield']}:{}),
        model:{provenance:'native-panel',ruleset:snapshot.ruleset,context:snapshot.common,panel:{axis:raw.metric,gain,safety,...(projection.primaryFitVerified?{primaryFitVerified:true}:{}),...(snapshot.mode==="boss"?{bossVerified:true}:{})}}};
      return {proposal,draft:prepared.draft,snapshot:after,restoreRef:{changes:prepared.restoreRef},legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true};
    }catch{return null}
  }
  function restoreTrial(hero,account,restoreRef,{game,inspect,ruleset}={}){
    try{const plan=game?._m7Q?.plan;if(!plan||typeof inspect!=='function')return null;const cur={...hero,inventory:account.inventory},r=evaluatorFor(cur,account,plan,ruleset).restoreTrial(cur,account,restoreRef);if(!r.ok)return null;const snapshot=inspect(r.draft.hero);if(!snapshot)return null;return {draft:r.draft,snapshot,restoreRef,legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true}}catch{return null}
  }
  async function start(game,hero,{environment,config,ruleset,accountScope,generation,manualOverride=false,locked=false,flowLocked=false,flowCandidates,valid=()=>false}={}){
    if(valid()!==true||!game?._m7Q?.plan||game.standaloneParty||game.coop||game.serverDrops||game.isStory||game.glastStory||!hero?.id)return {status:'cancelled',reason:'not-eligible-native-battle'};
    const local=game.wbRun?.localMvp?localMvpTrainingContext(game,{environment,config,ruleset}):null;
    if(game.wbRun?.localMvp&&!local)return {status:'incomplete',completed:false,reason:'native-local-mvp-context-incomplete'};
    const stage=local?.stage??game.stageId,plan=game._m7Q.plan,mode=local?'boss':game.raid?'raid':'clear',context=local?.context??gemEvidenceContext(game,{environment,config,ruleset}),common=local?.common??leijiCommonEncounterContext(game,{environment,config,ruleset});
    // Incomplete resolved encounter cannot masquerade as evidence. Catalogue
    // analysis may still run only when native explicit exact context exists.
    if(!hash16(context)||!hash16(common))return {status:'incomplete',completed:false,reason:'native-encounter-context-incomplete'};
    const account=native.readAccount?.();if(!Array.isArray(account?.inventory))return {status:'incomplete',completed:false,reason:'account-snapshot-unavailable'};
    const snapshot=structuredClone({...hero,inventory:account.inventory}),stock={inventory:snapshot.inventory,cards:structuredClone(account.cards??{}),jewels:structuredClone(account.jewels??{})};
    const build=exactGemBuild(snapshot,plan.focus,plan.deity);if(!hash16(build))return {status:'incomplete',completed:false,reason:'native-build-incomplete'};
    const ctx={mode,stage,...(local?{bossKey:local.bossKey}:{}),context,common,ruleset,build,account:accountScope,generation,manualOverride,locked,flowLocked};
    const found=hash16(accountScope)?localBrainEvidence(snapshot,{mode,stage,bossKey:local?.bossKey,focus:plan.focus,deity:plan.deity,context,ruleset,build,account:accountScope,common,includeProtected:true},native.storage)?.[0]??null:null;
    const baseline=found?{...found,samples:found.samples.slice(-5)}:null;
    const risk=baseline?.samples?.map(r=>[r.win,r.deaths,r.revives,r.allyDown,r.shield])??[];
    const rejectionRows=leijiRejectionScope(snapshot,{...ctx,hero:snapshot.id},native.storage),signature=localLeijiHash(["scan-v2",ctx,stock.inventory,stock.cards,stock.jewels,risk,rejectionRows]);
    if(signature&&completedSignature===signature){const prior=runtime.snapshot();if(prior?.completed)return runtime.refreshDiagnosis(ctx,baseline)}
    const task={};active=task;
    const live=()=>active===task&&valid()===true;
    const catalog=evaluatorFor(snapshot,stock,plan,ruleset,true);
    const focusPower=native.focusPower?.(snapshot,plan.focus);
    try{const report=await runtime.analyze({hero:snapshot,catalog,context:ctx,baseline,valid:live,flowCandidates,batchSize:native.batchSize??24,maxBatchSize:native.maxBatchSize??native.batchSize??24,sliceMs:native.sliceMs??0,yieldTask:native.yieldTask,
      scanSignature:signature,scanScope:localLeijiHash(ctx),allowedCandidate:r=>!r.afterBuild||!leijiRejectedInScope(rejectionRows,{...ctx,hero:snapshot.id},{id:nativeLeijiPanelCandidateId(build,r.afterBuild,r.row),afterBuild:r.afterBuild,afterContext:context}),modelGain:(before,after,row,diagnosis)=>projectionFor(before,after,snapshot,row,plan,diagnosis)});if(active===task&&report.completed)completedSignature=signature;return report}
    finally{if(active===task)active=null}
  }
  return Object.freeze({start,cancel,snapshot:runtime.snapshot,candidate:runtime.candidate,candidates:runtime.candidates,prepareTrial,restoreTrial});
}
