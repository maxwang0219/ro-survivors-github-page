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
function sameInventory(a,b){return eq(a.inventory,b.inventory)}
// Socket edits are reversible inventory movements, never dispatch or craft.
function applySocketChanges(native,draft,stock,changes,reverse=false){
  const seen=new Set();
  for(const raw of reverse?[...changes].reverse():changes){
    if(!["card","gem"].includes(raw.kind))continue;
    const c=reverse?{...raw,prior:raw.next,next:raw.prior}:raw;
    const i=draft.inventory.find(x=>x.uid===c.uid),field=c.kind==="card"?"cards":"jewels",key=c.uid+"/"+field+"/"+c.index;
    if(!i||seen.has(key)||!Number.isInteger(c.index)||c.index<0||c.index>=i[field]?.length||i[field][c.index]!==c.prior||i.safe||i.locked||i.cardLocked&&field==="cards"||(i.jewelLocked||i.gemLocked)&&field==="jewels"||i.socketLocked||i.owner&&i.owner!==draft.id||!Object.values(draft.equipped).includes(i.uid)||native.validateSocket?.(draft,i,c)!==true)return false;
    seen.add(key);
    const loose=stock[field]??=(Object.create(null));
    if(c.next!=null&&!(loose[c.next]>0))return false;
    if(c.prior!=null)loose[c.prior]=(loose[c.prior]??0)+1;
    if(c.next!=null&&--loose[c.next]===0)delete loose[c.next];
    i[field][c.index]=c.next;
  }
  if(seen.size){stock.inventory=draft.inventory;draft.cards=stock.cards;}
  return true;
}
const specs=h=>[h.spec,h.secondarySpec].filter(Number.isInteger);
const validSpecs=x=>Array.isArray(x)&&x.length<=2&&new Set(x).size===x.length&&x.every(v=>Number.isInteger(v)&&v>=0&&v<=2);
function setSpecs(h,x){if(!validSpecs(x))return false;delete h.spec;delete h.secondarySpec;if(x.length)h.spec=x[0];if(x.length>1)h.secondarySpec=x[1];return true;}
const equippedSafe=(h,eqp)=>eqp&&typeof eqp==="object"&&!Array.isArray(eqp)&&Object.keys(eqp).length<=10&&new Set(Object.values(eqp)).size===Object.keys(eqp).length&&Object.values(eqp).every(uid=>typeof uid==="string"&&h.inventory.some(i=>i.uid===uid));
function safeSnapshot(s){return validLeijiSnapshot(s)&&!s.manualOverride&&!s.locked&&['clear','raid','boss'].includes(s.mode)}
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
      const stock=clone(account),draft={...clone(hero),inventory:clone(account.inventory),stats:clone(restoreRef.stats),talents:clone(restoreRef.talents)};
      if(restoreRef.specs&&(!eq(specs(hero),restoreRef.specs.next)||!setSpecs(draft,restoreRef.specs.prior)))return null;
      if(restoreRef.changes){
        if(!Array.isArray(restoreRef.changes)||restoreRef.changes.length>64)return null;
        if(!applySocketChanges(native,draft,stock,restoreRef.changes,true))return null;
        for(const c of restoreRef.changes){if(c.kind==="card"||c.kind==="gem")continue;if(c.kind!=="gear"||draft.equipped?.[c.slot]!==c.next||!Object.hasOwn(draft.equipped,c.slot))return null;draft.equipped[c.slot]=c.prior;}
        if(!equippedSafe(draft,draft.equipped)||native.validateEquipment?.(draft)!==true)return null;
      }
      if(!validate(draft,nextPlan,snapshot.mode))return null;
      const after=inspect(draft,nextPlan);if(!safeSnapshot(after)||!sameLeijiEncounter(snapshot,after))return null;
      return {draft:{hero:draft,account:stock,plan:nextPlan},snapshot:after,restoreRef:clone(restoreRef),legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true};
    }catch{return null}
  }
  function stage(hero,account,plan,row,{snapshot,inspect,diagnosis,locks={},onReject}={}){
    const fail=reason=>{onReject?.(reason);return null};
    try{
      if(!safeSnapshot(snapshot)||typeof inspect!=='function'||!validRow(row)||locks.talents||row.mode!==snapshot.mode||plan.stage!==snapshot.stage)return fail("snapshot-or-flow-condition");
      const original={...clone(hero),inventory:clone(account.inventory)};
      const old=inspect(original,plan);if(!safeSnapshot(old)||!sameLeijiEncounter(snapshot,old)||old.build!==snapshot.build||old.anchor!==snapshot.anchor)return fail("original-context-unverified");
      const lockedFlow=locks.flow===true||snapshot.flowLocked===true;
      if(lockedFlow&&(!eq(row.skills,plan.skills)||row.focus!==plan.focus||row.deity!==plan.deity||!eq(row.stats,original.stats)))return fail("player-flow-locked");
      const next={skills:row.skills.slice(),focus:row.focus,deity:row.deity,slots5:row.skills.map(k=>String(native.skillName?.(k)??k))};
      const prior=capturePlan(plan,snapshot.stage),target=lockedFlow?prior:{top:next,profile:prior.profile===null?null:next},nextPlan=mountPlan(plan,snapshot.stage,target);
      if(!nextPlan||!unchangedNonTreatment(plan,nextPlan,snapshot.stage))return fail("plan-preservation-unverified");
      const stock=clone(account),draft={...clone(original),stats:clone(row.stats),talents:clone(row.talents)};
      if(row.specs&&(!validSpecs(row.specs)||lockedFlow&&!eq(row.specs,specs(original))||!setSpecs(draft,row.specs)))return fail("specialization-unverified");
      const changes=[];
      if(row.equipped&&!eq(row.equipped,original.equipped)){
        if(lockedFlow||row.completeOwnedKit!==true||!equippedSafe(original,row.equipped)||!eq(Object.keys(row.equipped).sort(),Object.keys(original.equipped).sort()))return fail("equipment-slot-or-lock");
        for(const [slot,next] of Object.entries(row.equipped))if(next!==original.equipped[slot])changes.push({kind:"gear",slot,prior:original.equipped[slot],next});
        draft.equipped=clone(row.equipped);if(native.validateEquipment?.(draft)!==true)return fail("native-equipment-invalid");
      }
      if(row.socketChanges?.length){
        if(lockedFlow||row.completeOwnedKit!==true||!Array.isArray(row.socketChanges)||row.socketChanges.length>54||row.socketChanges.some(c=>!["card","gem"].includes(c.kind)||!Object.values(original.equipped).includes(c.uid)))return fail("socket-treatment-invalid");
        if(!applySocketChanges(native,draft,stock,row.socketChanges))return fail("socket-stock-or-lock");
        changes.push(...row.socketChanges.map(clone));
      }else if(!sameInventory(original,draft))return fail("inventory-conservation");
      if(!validate(draft,nextPlan,snapshot.mode))return fail("native-plan-invalid");
      const after=inspect(draft,nextPlan);if(!safeSnapshot(after)||!sameLeijiEncounter(snapshot,after)||after.build===snapshot.build&&after.context===snapshot.context)return fail("candidate-context-or-no-change");
      const priorPower=native.focusPower?.(original,plan.focus),nextPower=native.focusPower?.(draft,nextPlan.focus);
      const powers=['powerMelee','powerMagic','powerRanged','powerHybrid','powerKick'];
      if(!powers.includes(priorPower)||!powers.includes(nextPower))return fail("attack-family-unresolved");
      const crossFocus=plan.focus!==nextPlan.focus,crossModule=plan.focus!==nextPlan.focus||plan.deity!==nextPlan.deity||!eq(plan.skills,nextPlan.skills),sameFamily=priorPower===nextPower;
      const stable=diagnosis?.status==="ready"&&diagnosis.metrics?.failures===0&&diagnosis.metrics?.deaths===0&&diagnosis.metrics?.revives===0&&diagnosis.metrics?.shield===0;
      // Cross-family raw attack power is not comparable. An owned, complete
      // native kit may nominate a neutral experiment only after stable play
      // and no loss of native safety; real results, not panel estimates, win.
      const crossFamilySafe=!sameFamily&&crossFocus&&stable&&row.completeOwnedKit===true;
      if(!sameFamily&&!crossFamilySafe)return fail("cross-family-unstable-or-incomplete");
      const projection=nativeLeijiPanelProjection(panel(original,plan.focus),panel(draft,nextPlan.focus),{diagnosis,focusPower:priorPower});
      const survival=diagnosis?.issues?.some(k=>['player-survival','clear-failure'].includes(k));
      const namedComparison=row.source!==undefined&&row.source!=="generated"&&(after.build!==snapshot.build||after.context!==snapshot.context);
      const nativeAxis=survival&&projection.metric==='panelEhp'?'panelEhp':plan.focus===nextPlan.focus?projection.metric:priorPower;
      const nativeGain=projection.metrics[nativeAxis],neutralModule=(crossModule||namedComparison)&&stable&&row.completeOwnedKit===true&&(crossFamilySafe||!number(nativeGain)||nativeGain<.03);
      const axis=neutralModule?"skillExploration":nativeAxis,gain=neutralModule?0:nativeGain,safety=projection.safety;
      const explore=(crossModule||namedComparison)&&stable&&gain>=0;
      if(!Object.values(safety).every(v=>number(v)&&v>=-1e-9))return fail("native-safety-loss-or-unknown");if(!number(gain)||gain<(explore?0:.03))return fail("native-model-gain-insufficient");
      const restoreRef={kind:'flow',stage:snapshot.stage,stats:clone(original.stats),talents:clone(original.talents),prior,next:capturePlan(nextPlan,snapshot.stage),comparison:{baselineSource:row.baselineSource??"generated",candidateSource:row.source??"generated",baselineNpcExact:row.baselineNpcExact===true,candidateNpcExact:row.candidateNpcExact===true,referenceId:row.referenceId??null},...(!eq(specs(original),specs(draft))?{specs:{prior:specs(original),next:specs(draft)}}:{}),...(changes.length?{changes}:{})};
      if(new TextEncoder().encode(JSON.stringify(restoreRef)).length>4096)return fail("restore-receipt-too-large");
      const inverse=restore(draft,stock,nextPlan,restoreRef,{inspect,snapshot:after});
      if(!inverse||inverse.snapshot.build!==snapshot.build||inverse.snapshot.anchor!==snapshot.anchor||!eq(inverse.draft.plan,plan)||!eq(inverse.draft.account,account)||!eq(inverse.draft.hero.stats,original.stats)||!eq(inverse.draft.hero.talents,original.talents)||!eq(inverse.draft.hero.equipped,original.equipped)||!eq(specs(inverse.draft.hero),specs(original)))return fail("inverse-unverified");
      const proposal={id:localLeijiHash(['native-panel-flow',snapshot.build,snapshot.context,after.build,after.context]),type:'flow',beforeBuild:snapshot.build,afterBuild:after.build,beforeContext:snapshot.context,afterContext:after.context,legal:true,owned:true,unlocked:true,noSpend:true,atomicRestore:true,manualProtected:false,changes:1+Number(!eq(original.stats,draft.stats))+Number(!eq(original.talents,draft.talents))+Number(!eq(specs(original),specs(draft)))+changes.length,completeFlow:true,
        model:{provenance:'native-panel',ruleset:snapshot.ruleset,context:snapshot.common,panel:{axis,gain,safety,...(snapshot.mode==="boss"?{bossVerified:true}:{}),sameFamily,crossFocus,crossModule,namedComparison,skillExploration:explore,crossFamilySafe,completeOwnedKit:row.completeOwnedKit===true}}};
      return {proposal,draft:{hero:draft,account:stock,plan:nextPlan},snapshot:after,restoreRef,legal:true,owned:true,noSpend:true,conservation:true,atomicRestore:true,exploration:true,source:row.source??"generated"};
    }catch{return fail("native-stage-exception")}
  }
  async function pick(hero,account,plan,opts={}){
    const valid=opts.valid??(()=>false),yieldTask=opts.yieldTask??(()=>Promise.resolve());let best=null,count=0,ready=0,explorable=0;const reasons={},sources={},preparations=[];
    try{if(valid()!==true)return {candidate:null,count,ready,explorable,completed:false};
      for(const row of native.candidates(hero,opts.snapshot.mode,plan,opts.locks??{})){
        if(valid()!==true)return {candidate:null,count,ready,explorable,completed:false};count++;const source=row.source??"generated",summary=sources[source]??=({count:0,ready:0,eligible:0,reasons:{}});summary.count++;const reject=reason=>{reasons[reason]=(reasons[reason]??0)+1;summary.reasons[reason]=(summary.reasons[reason]??0)+1};
        if(!validRow(row)){reject(row?.unchanged===true?"unchanged-treatment":row?.reason??"row-not-ready");if(row?.preparation&&preparations.length<32)preparations.push(row.preparation);}
        else{ready++;summary.ready++;const p=stage(hero,account,plan,row,{...opts,onReject:reject});if(p&&opts.allowedProposal&&opts.allowedProposal(p.proposal)!==true){reject("previously-rejected")}else if(p){explorable++;summary.eligible++;const a=p.proposal.model.panel,b=best?.proposal.model.panel,rank=x=>({npc:0,player:1,"npc-learned":2,"npc-alternative":3,generated:4}[x?.source]??5);const important=x=>!!(x.crossModule||x.namedComparison);if(!best||Number(important(a))>Number(important(b))||important(a)===important(b)&&(rank(p)<rank(best)||rank(p)===rank(best)&&a.gain>b.gain))best=p}}
        await yieldTask();
      }
      return {candidate:valid()===true?best:null,count,ready,explorable,reasons,sources,preparations,completed:valid()===true};
    }catch{return {candidate:null,count,ready,explorable,completed:false}}
  }
  return Object.freeze({pick,restore});
}
