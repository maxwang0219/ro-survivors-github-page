// Native LeiJi evidence and preflight adapter. Native caller owns account,
// authority, actual game snapshot and atomic save/CAS implementation.
import {exactGemBuild,gemEvidenceContext,leijiCommonEncounterContext,localMvpTrainingContext,localLeijiHash,localLeijiTrial,beginLocalLeijiTrial,compareLocalLeijiTrial,clearLocalLeijiTrial} from "./standalone-local-learning.js";
import {validLeijiSnapshot,sameLeijiSnapshot} from "./standalone-leiji-trial.js";
const nonempty=x=>typeof x==="string"&&x.length>0;
const hash=x=>typeof x==="string"&&/^[0-9a-f]{16}$/.test(x);
const count=x=>Number.isSafeInteger(x)&&x>=0;
// Per-item protection is not a global stop: only malformed/foreign/reserved mounted items block the whole kit.
// A protected-slot signature invalidates a receipt if the player changes protection during a trial.
export function nativeLeijiProtection(hero,reserved=new Set()){
  if(!hero?.equipped||!Array.isArray(hero.inventory)||!(reserved instanceof Set))return {locked:true,protection:null,protectedCount:0};
  const items=new Map(hero.inventory.map(i=>[i.uid,i])),slots=[];let locked=false;
  for(const [slot,uid] of Object.entries(hero.equipped).sort(([a],[b])=>a.localeCompare(b))){
    if(!uid)continue;const i=items.get(uid);
    if(!i||i.owner&&i.owner!==hero.id||reserved.has(uid)){locked=true;continue}
    const flags=[!!i.safe,!!i.locked,!!i.cardLocked,!!(i.jewelLocked||i.gemLocked),!!i.socketLocked];
    if(flags.some(Boolean))slots.push([slot,uid,...flags]);
  }
  return {locked,protection:slots.length?localLeijiHash(["protected-slots-v1",slots]):null,protectedCount:slots.length};
}
// Picking or editing a starting plan is not a lock. Only a separately
// selected explicit control can constrain skill experiments.
export function nativeLeijiFlowLock(session,record){
  return session?.plan?.lockSkills===true;
}
export function nativeLeijiBattleSnapshot(game,hero,{account,generation,mode,environment,config,ruleset,authorized,manualOverride,locked,flowLocked=false,protection=null}={}){
  if(authorized!==true||!hero?.id||!hash(account)||!nonempty(generation)||!["clear","raid","boss"].includes(mode)||
    typeof manualOverride!=="boolean"||typeof locked!=="boolean"||typeof flowLocked!=="boolean"||protection!==null&&!hash(protection))return null;
  const plan=game?._m7Q?.plan,local=mode==="boss"?localMvpTrainingContext(game,{environment,config,ruleset}):null;
  if(mode==="boss"&&!local||mode!=="boss"&&game?.wbRun?.localMvp)return null;
  const context=local?.context??gemEvidenceContext(game,{environment,config,ruleset});
  const common=local?.common??leijiCommonEncounterContext(game,{environment,config,ruleset});
  const build=exactGemBuild(hero,plan?.focus,plan?.deity);
  if(!context||!common||!build)return null;
  const anchor=localLeijiHash(["native-kit-v1",build,plan.skills,plan.slots5??null,plan.focus,plan.deity,...(protection?[protection]:[]),...(flowLocked?["manual-skill-plan-v1"]:[])]);
  const snapshot={account,hero:hero.id,build,context,common,anchor,generation,mode,stage:local?.stage??game.stageId,...(local?{bossKey:local.bossKey}:{}),ruleset,manualOverride,locked,...(flowLocked?{flowLocked:true}:{})};
  return validLeijiSnapshot(snapshot)?snapshot:null;
}
// The receipt is attested only by the *atomic settlement* path. Loot is
// retained T4 gear from the actual settlement's received map, not RNG,
// predicted drops, or raw dropped inventory. Unknown values are absent.
export function nativeLeijiSettlementOutcome(game,snapshot,{hero,outcome,result,now,atomic,parseJewel}={}){
  if(atomic!==true||!game||game.state!=="over"||!game._m7Q||game.coop||game.standaloneParty||game.serverDrops||game.isStory||game.glastStory)
    return undefined;
  const out={provenance:"native-atomic-settlement"};
  if(validLeijiSnapshot(snapshot))out.autonomousTrial=snapshot;
  if(Number.isFinite(now)&&Number.isFinite(game.teamStarted)&&game.teamStarted>0&&now>game.teamStarted){
    const elapsed=(now-game.teamStarted)/1000;if(elapsed<=86400)out.elapsed=elapsed;
  }
  if(Array.isArray(outcome?.loot)&&result?.received instanceof Map&&Array.isArray(hero?.inventory)){
    const byUid=new Map(hero.inventory.map(item=>[item.uid,item]));
    let n=0,known=true;const seen=new Set();
    for(const [index,uid] of result.received){
      const drop=outcome.loot[index],item=byUid.get(uid);
      if(!count(index)||!drop||!item||seen.has(uid)||item.itemId!==drop.id||!count(item.tier)||drop.tier!==item.tier){known=false;break}
      seen.add(uid);if(item.tier===4)n++;
    }
    if(known){
      out.loot=n;out.lootUnit="retained-t4-gear";
      // Native settlement adds every card and only actual green jewel drops.
      // Without the complete arrays/parser, keep the narrower attested metric.
      if(Array.isArray(outcome.cards)&&Array.isArray(outcome.jewels)&&typeof parseJewel==="function"&&outcome.cards.every(id=>Number.isSafeInteger(Number(id))&&Number(id)>0)){
        const counts=new Map();for(const id of outcome.cards)counts.set(String(id),(counts.get(String(id))??0)+1);
        const cardKnown=[...counts].every(([id,amount])=>Number.isSafeInteger(hero.cards?.[id])&&hero.cards[id]>=amount);
        const gems=outcome.jewels.map(key=>parseJewel(key));
        if(cardKnown&&gems.every(Boolean)){out.loot=n+outcome.cards.length+gems.filter(g=>g.color==="g").length;out.lootUnit="retained-t4-gear+cards+green-jewels"}
      }
    }
  }
  // Native raid currently records misses but not total shield exposures.
  // Do not infer exposures from misses or number of stages.
  return out;
}
const verifiedAuthority=(permission,current)=>permission?.autonomous===true&&permission.safeBoundary===true&&permission.generation===current?.generation;
const blocked=reason=>({ok:false,action:"hold",reason});
/**
 * Generic preflight collaboration. No shared writes occur here. Caller
 * supplies a fresh settlement-effects overlay and commit CAS that atomically
 * stages the hero/stash/plan and the local effect receipt in its durable
 * outbox. Never use an ordinary beginLoadout without that outbox.
 *
 * commit({draft,receipt,decision,effects,validate}) must re-read authority,
 * native account, inventory, plan and source revision under CAS, then return
 * true only after the durable outbox and character commit. Failed CAS must
 * discard the overlay; no fallback direct localStorage write.
 */
export async function runLeijiNativeTrialPreflight({hero,account,storage,permission,adapter,makeOverlay,commit,active,readCurrent,candidate,feedback}={}){
  if(!hero?.id||!hash(account)||typeof active!=="function"||typeof adapter?.inspect!=="function"||
    typeof makeOverlay!=="function"||typeof commit!=="function"||typeof readCurrent!=="function"||!storage)return blocked("native-adapter-unavailable");
  try{
    if(!active())return blocked("authority-stale");
    const current=adapter.inspect(structuredClone(hero));
    if(!validLeijiSnapshot(current)||current.account!==account||current.hero!==hero.id)return blocked("snapshot-unverified");
    if(!verifiedAuthority(permission,current))return blocked("authority-stale");
    const existing=localLeijiTrial(hero,{account},storage);
    const decision=existing?compareLocalLeijiTrial(hero,current,storage):null;
    if(existing&&decision?.action==="hold")return {ok:true,action:"hold",reason:decision.reason,receipt:existing};
    if(!existing&&!candidate)return {ok:true,action:"hold",reason:"no-candidate"};
    // Locks or manual override forbid starts/gear rollback; a release only
    // clears its own local receipt, preserving manually mounted gear.
    if(!existing&&(current.locked||current.manualOverride))return blocked("manual-or-locked");
    const overlay=makeOverlay(storage);
    if(!overlay||overlay===storage||typeof overlay.entries!=="function")return blocked("atomic-overlay-unavailable");
    const options={storage:overlay,atomic:true,account,adapter,permission,feedback};
    let staged,action;
    if(existing){
      staged=clearLocalLeijiTrial(hero,options);
      action=staged?.decision.action;
    }else{
      if(permission.allowTrials!==true)return blocked("trials-disabled");
      staged=beginLocalLeijiTrial(hero,candidate,options);
      action="start";
    }
    if(!staged)return blocked("native-proof-unavailable");
    if(action==="hold")return {ok:true,action,reason:staged.decision.reason};
    const effects=overlay.entries();
    if(!Array.isArray(effects)||!effects.length)return blocked("atomic-effect-unavailable");
    const validate=()=>{
      try{return active()&&verifiedAuthority(permission,current)&&sameLeijiSnapshot(adapter.inspect(structuredClone(readCurrent())),current)}
      catch{return false}
    };
    if(!validate())return blocked("authority-stale");
    const committed=await commit({draft:staged.draft??null,receipt:staged.receipt??null,decision:staged.decision??{action},effects,validate});
    if(committed!==true)return blocked("cas-failed");
    return {ok:true,action,reason:staged.decision?.reason??"candidate-staged"};
  }catch{return blocked("native-preflight-error")}
}
