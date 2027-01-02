// Device-only learning. This key is deliberately outside cloud-profile and
// save-transfer namespaces. Never write game saves, send requests or call an AI API here.
import {BOSSES,WORLD_BOSS_PACE} from "./standalone-world-boss-protocol.js";
import {LOCAL_MVP_PACES} from "./standalone-world-boss.js";
import {LEIJI_TRIAL_MAX,validLeijiTrialReceipt,validLeijiSnapshot,sameLeijiSnapshot,prepareLeijiTrialReceipt,matchLeijiTrialRun,recordLeijiTrialProof,compareLeijiTrialReceipt,validLeijiRestoration} from "./standalone-leiji-trial.js";
export const LOCAL_LEARNING_KEY="ro.device.ai-learning.v1";
export const LOCAL_LEARNING_MAX=96*1024;
export const LOCAL_RECOMMENDATION_KEY="ro.device.ai-recommendations.v1";
export const LOCAL_RECOMMENDATION_MAX=512*1024;
const MAX_RECOMMENDATIONS=128;
const VERSION=1,MAX_GROUPS=120,MAX_SAMPLES=6,MAX_MEMORY_SAMPLES=10,MAX_RESULTS=36,MIN_RUNS=3;
// Retain two five-run windows. On the eleventh observation drop only the
// oldest completed five-run block, keeping the last baseline intact.
const memoryBlocks=rows=>{while(rows.length>MAX_MEMORY_SAMPLES)rows=rows.slice(5);return rows};
const runs=new WeakMap();
let runSequence=0;
const ordinaryRunToken=(hero,stage)=>hash(["ordinary",hero.id,stage,Date.now(),++runSequence,Math.random()]);
const storageOf=storage=>storage??globalThis.localStorage;
const bounded=(value,max=64)=>String(value??"").slice(0,max);
const num=(v,max=1e12)=>Number.isFinite(v)?Math.max(0,Math.min(max,v)):0;
const int=(v,max=1e12)=>Math.round(num(v,max));
const size=text=>new TextEncoder().encode(text).length;
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const gemSlots=new Set(["weapon","shield","head_top","head_mid","head_low","armor","garment","shoes","acc1","acc2"]);
const safeId=id=>typeof id==="string"&&/^[\w-]{1,80}$/.test(id)&&!["__proto__","constructor","prototype"].includes(id);
const hash16=x=>typeof x==="string"&&/^[0-9a-f]{16}$/.test(x);
const gemKey=x=>typeof x==="string"&&x.length<=100&&/^(?:[ogb]\.[\w]+|r\.(?:basic-)?[\w]+|y\.(?:basic-)?[\w]+\.[\w]+)\.4$/.test(x);
const gemLocked=item=>!!(item?.locked||item?.socketLocked||item?.jewelLocked||item?.gemLocked);
const recentAt=at=>Number.isFinite(at)&&at>0&&at<=Date.now()&&Date.now()-at<7*864e5;
const blank=()=>({v:VERSION,settings:{},groups:[],trials:{},rangeTrials:{},gemGroups:[],gemTrials:{},autonomousTrials:{},autonomousHistory:[],recommendations:[],results:[]});
function read(storage){
  try{
    const raw=storageOf(storage)?.getItem(LOCAL_LEARNING_KEY);
    if(!raw||size(raw)>LOCAL_LEARNING_MAX)return blank();
    const d=JSON.parse(raw);
    if(d.v!==VERSION||!obj(d.settings)||!Array.isArray(d.groups)||!obj(d.trials)||!Array.isArray(d.results))return blank();
    d.groups=d.groups.filter(g=>obj(g)&&Array.isArray(g.samples)&&typeof g.key==="string"&&g.samples.every(obj));
    d.results=d.results.filter(r=>obj(r)&&typeof r.pair==="string");
    d.trials=Object.fromEntries(Object.entries(d.trials).filter(([id,t])=>/^[\w-]{1,80}$/.test(id)&&obj(t)&&Array.isArray(t.as)&&Array.isArray(t.bs)&&t.as.every(obj)&&t.bs.every(obj)&&Number.isSafeInteger(t.index)&&Number.isSafeInteger(t.a)&&Number.isSafeInteger(t.b)));
    d.rangeTrials=Object.fromEntries(Object.entries(obj(d.rangeTrials)?d.rangeTrials:{})
      .filter(([id,t])=>/^[\w-]{1,80}$/.test(id)&&!["__proto__","constructor","prototype"].includes(id)&&obj(t)&&
        typeof t.uid==="string"&&t.uid.length<=80&&typeof t.slot==="string"&&["head_top","head_mid","head_low"].includes(t.slot)&&
        Number.isSafeInteger(t.index)&&t.index>=0&&t.index<8&&Number.isSafeInteger(t.itemId)&&
        typeof t.focus==="string"&&typeof t.deity==="string"&&typeof t.context==="string"&&/^[0-9a-f]{16}$/.test(t.context)&&
        typeof t.build==="string"&&/^[0-9a-f]{16}$/.test(t.build)&&t.base==="o.area.4"&&t.key==="o.critDmg.4")
      .slice(0,32));
    d.gemGroups=(Array.isArray(d.gemGroups)?d.gemGroups:[]).filter(g=>obj(g)&&safeId(g.id)&&hash16(g.key)&&hash16(g.build)&&hash16(g.context)&&["clear","raid","boss"].includes(g.mode)&&typeof g.stage==="string"&&Array.isArray(g.samples)&&g.samples.every(validGemSample)).slice(0,MAX_GROUPS);
    d.gemTrials=Object.fromEntries(Object.entries(obj(d.gemTrials)?d.gemTrials:{})
      .filter(([id,t])=>safeId(id)&&obj(t)&&gemSlots.has(t.slot)&&typeof t.uid==="string"&&t.uid.length<=80&&Number.isSafeInteger(t.itemId)&&Number.isSafeInteger(t.index)&&t.index>=0&&t.index<8&&gemKey(t.base)&&gemKey(t.key)&&t.base!==t.key&&hash16(t.context)&&hash16(t.build)&&hash16(t.anchor)&&hash16(t.token)&&["trial","accepted"].includes(t.status)&&["clear","raid","boss"].includes(t.mode)&&typeof t.stage==="string"&&typeof t.focus==="string"&&typeof t.deity==="string"&&Number.isFinite(t.startedAt)).slice(0,32));
    d.autonomousTrials=Object.fromEntries(Object.entries(obj(d.autonomousTrials)?d.autonomousTrials:{}).filter(([id,t])=>safeId(id)&&validLeijiTrialReceipt(t)&&t.after.hero===id));
    d.autonomousHistory=(Array.isArray(d.autonomousHistory)?d.autonomousHistory:[]).filter(knownAutonomousHistory).slice(0,128);
    d.recommendations=(Array.isArray(d.recommendations)?d.recommendations:[]).filter(knownLeijiRecommendation).slice(0,8);
    return d;
  }catch{return blank()}
}
function write(d,storage){
  try{
    d.groups=d.groups.filter(g=>obj(g)&&Array.isArray(g.samples)).sort((a,b)=>b.at-a.at).slice(0,MAX_GROUPS);
    d.results=d.results.filter(obj).sort((a,b)=>b.at-a.at).slice(0,MAX_RESULTS);
    d.autonomousHistory=(d.autonomousHistory??[]).filter(knownAutonomousHistory).sort((a,b)=>b.at-a.at).slice(0,128);
    d.recommendations=(d.recommendations??[]).filter(knownLeijiRecommendation).sort((a,b)=>b.at-a.at).slice(0,8);
    for(const g of d.groups){g.samples=memoryBlocks(g.samples);if(Number.isInteger(g.gemCount))g.gemCount=Math.min(g.gemCount,g.samples.length)};
    d.gemGroups=(d.gemGroups||[]).filter(g=>obj(g)&&Array.isArray(g.samples)).sort((a,b)=>b.at-a.at).slice(0,MAX_GROUPS);
    for(const g of d.gemGroups)g.samples=memoryBlocks(g.samples);
    let value=JSON.stringify(d);
    while(size(value)>LOCAL_LEARNING_MAX&&(d.groups.length||d.gemGroups.length)){
      if(!d.groups.length||d.gemGroups.length&&d.gemGroups.at(-1).at<d.groups.at(-1).at)d.gemGroups.pop();else d.groups.pop();
      value=JSON.stringify(d);
    }
    while(size(value)>LOCAL_LEARNING_MAX&&d.results.length){d.results.pop();value=JSON.stringify(d)}
    while(size(value)>LOCAL_LEARNING_MAX&&d.autonomousHistory.length){d.autonomousHistory.pop();value=JSON.stringify(d)}
    while(size(value)>LOCAL_LEARNING_MAX&&d.recommendations.length){d.recommendations.pop();value=JSON.stringify(d)}
    if(size(value)>LOCAL_LEARNING_MAX)return false; // Never evict an active rollback.
    storageOf(storage).setItem(LOCAL_LEARNING_KEY,value);
    return true;
  }catch{return false}
}
export function localTrialEnabled(id,storage){return read(storage).settings[id]===true}
export function setLocalTrialEnabled(id,enabled,storage){
  if(!/^[\w-]{1,80}$/.test(id||"")||["__proto__","constructor","prototype"].includes(id))return false;
  const d=read(storage);
  if(enabled)d.settings[id]=true;else delete d.settings[id];
  return write(d,storage);
}
function hash(x){
  // Two independent 32-bit accumulators: tiny local key, not a security identifier.
  const s=JSON.stringify(x);let a=2166136261,b=5381;
  for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b,33)^c}
  return (a>>>0).toString(16).padStart(8,"0")+(b>>>0).toString(16).padStart(8,"0");
}
export const localLeijiHash=hash;
const ordered=o=>Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b));
function heroKey(hero,skip){
  const inventory=new Map((hero.inventory??[]).map(item=>[item.uid,item]));
  const gear=ordered(hero.equipped).map(([slot,uid])=>{
    const i=inventory.get(uid);
    if(!i)return [slot,null];
    return [slot,i.itemId,i.tier,i.quality,i.refine,
      (i.affixes||[]).map(a=>[a.stat,a.skill,a.value]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),
      (i.cards||[]).map((c,n)=>skip?.kind!=="gem"&&skip?.slot===slot&&skip.index===n?"trial":c),
      (i.jewels||[]).map((c,n)=>skip?.kind==="gem"&&skip.slot===slot&&skip.index===n?"trial":c)];
  });
  return hash([hero.job,hero.advancedJob,hero.level,hero.jobLevel,hero.spec,hero.secondarySpec,
    ordered(hero.stats),ordered(hero.talents),ordered(hero.skills),gear,
    typeof hero.pet==="object"&&hero.pet?[hero.pet.id,hero.pet.level,hero.pet.equipped??hero.pet.accessory??null]:hero.pet??null,hero.mount??null]);
}
const abbeyRangeFocus=new Set(["finger_offensive","advanced_palm_strike","heavens_drive","axe_tornado","ground_drift"]);
export const abbeyRangeGemProfile=(mode,stage,focus)=>mode==="raid"&&stage==="abbey_03"&&abbeyRangeFocus.has(focus);
const gemBuildKey=(hero,focus,deity)=>hash([heroKey(hero),focus,deity]);
function planKey(plan,diff,stage){
  return hash([stage,diff?.raid??null,diff?.easy??null,diff?.pace??null,diff?.level??null,diff?.raidTank??null,
    plan?.skills??[],plan?.focus,plan?.focusCap??0,plan?.deity,plan?.distance??"auto",plan?.strategy,
    plan?.chest,plan?.chestFavorites,plan?.autoRevive,plan?.skipGreedyLoot,plan?.budget,plan?.offers?.[stage]??false]);
}
function squadKey(game){
  const party=game.soloSquad;
  return hash([!!party?.selfTank,(party?.members||[]).map(m=>{
    const b=m.build||{};
    return [m.job,m.role,m.stance,b.kit,b.skill,b.deity,b.ids,b.c?heroKey(b.c):null];
  })]);
}
function currentCard(hero,trial){
  const uid=hero.equipped?.[trial.slot];
  const item=hero.inventory?.find(i=>i.uid===uid);
  return item&&item.uid===trial.uid&&item.itemId===trial.itemId?item.cards?.[trial.index]:null;
}
function matches(hero,trial,plan,diff,stage){
  return trial&&trial.stage===stage&&trial.plan===planKey(plan,diff,stage)&&
    heroKey(hero,trial)===trial.anchor&&[trial.a,trial.b].includes(currentCard(hero,trial));
}
export function localPartyConfigKey(config){
  return hash([!!config?.enabled,config?.count??1,!!config?.stance,
    (config?.members||[]).slice(0,Math.max(0,(config?.enabled?config.count:1)-1)).map(m=>[m.job,m.role,!!m.stance,m.kit??"auto",!!m.manualKit])]);
}
export function hasLocalPending(id,storage){const d=read(storage);return !!(d.trials[id]||d.rangeTrials[id]||d.gemTrials[id]||d.autonomousTrials[id])}
// Raid accessory slots are governed by the class clear-card policy.
const fixedRaidAccessoryTrial=t=>t?.mode==="raid"&&(t.slot==="acc1"||t.slot==="acc2");
export function holdLocalTrial(hero,session,stage,diff,storage,config="",ruleset=""){
  if(!hero?.id||!session?.plan)return false;
  const d=read(storage),trial=d.trials[hero.id];
  // Only the exact same character, socket, configuration and encounter is held.
  if(!fixedRaidAccessoryTrial(trial)&&trial?.config===config&&trial.ruleset===ruleset&&!trial.blocked&&matches(hero,trial,session.plan,diff,stage))return true;
  // Preserve a locally proven winner only for the same exact build/encounter.
  const champion=d.results.find(r=>!fixedRaidAccessoryTrial(r)&&r.id===hero.id&&r.status==="accept"&&Date.now()-r.at<7*864e5&&
    r.config===config&&r.ruleset===ruleset&&matches(hero,r,session.plan,diff,stage)&&currentCard(hero,r)===r.b);
  return !!d.settings[hero.id]&&!!champion;
}
// NPC only retains an already worn, locally validated winner for the matching
// build and stage. It does not assume a different difficulty is equivalent.
export function localAcceptedCard(hero,mode,stage,plan,config,storage,ruleset=""){
  if(!hero?.id||!stage||!plan)return null;
  const d=read(storage);
  if(!d.settings[hero.id])return null;
  return d.results.find(r=>!fixedRaidAccessoryTrial(r)&&r.id===hero.id&&r.status==="accept"&&r.mode===mode&&r.stage===stage&&
    r.control===planKey(plan,{},stage)&&r.config===config&&r.ruleset===ruleset&&Date.now()-r.at<7*864e5&&
    heroKey(hero,r)===r.anchor&&currentCard(hero,r)===r.b)??null;
}
export function beginLocalLearning(game,hero,flow,{enabled=true,storage,build,environment="",gemEnvironment,config="",stageTitle="",ruleset="",autonomousTrial}={}){
  if(!enabled||!game?._m7Q||runs.has(game)||!hero?.id||game.time>.1||!["clear","boss","raid"].includes(flow?.mode)||!flow?.job)return;
  const session=game._m7Q,stage=game.stageId,plan=planKey(session.plan,game.difficulty,stage),control=planKey(session.plan,{},stage),squad=squadKey(game);
  const d=read(storage),gear=heroKey(hero);let trial=d.trials[hero.id];
  const key=hash([hero.id,flow.job,flow.mode,stage,plan,squad,gear,environment,config,ruleset]);
  const gemScope=abbeyRangeGemProfile(flow.mode,stage,session.plan?.focus);
  const gemMeta=gemScope?{gemBuild:gemBuildKey(hero,session.plan.focus,session.plan.deity),gemContext:rangeGemContext(game,{environment,config,ruleset}),
    gemTier:game.difficulty?.raid??null,gemDistance:session.plan?.distance??"auto",gemConfig:config,gemRuleset:ruleset}:{};
  const gemContext=gemEvidenceContext(game,{environment:gemEnvironment,config,ruleset});
  const gemBuild=gemContext&&exactGemBuild(hero,session.plan?.focus,session.plan?.deity);
  let gemTrial=d.gemTrials[hero.id];
  // An actual entry with a complete changed/locked kit releases the obsolete
  // local ownership receipt, never the player’s jewel. Preview reads are inert.
  // Same mounted candidate in a changed encounter still retains its receipt.
  if(gemTrial&&completeGemHero(hero)&&!matchesGemReceipt(hero,gemTrial,gemTrial.key)){
    delete d.gemTrials[hero.id];write(d,storage);gemTrial=null;
  }
  const gemV2=gemBuild?{key:hash([hero.id,flow.job,flow.mode,stage,gemBuild,gemContext]),build:gemBuild,context:gemContext,focus:session.plan.focus,deity:session.plan.deity}:null;
  const common=leijiCommonEncounterContext(game,{environment:gemEnvironment,config,ruleset});
  const autoBegun=nativeTrialSnapshot(autonomousTrial,hero.id,gemBuild,gemContext,common,flow.mode,stage,ruleset,false)?structuredClone(autonomousTrial):null;
  // A stale legacy receipt cannot permanently own the new authorized kit.
  // Keep the user's mounted equipment: do not perform a surprise rollback.
  if(autoBegun&&!autoBegun.manualOverride&&!autoBegun.locked&&completeGemHero(hero)){
    let retired=false;
    if(trial&&(!matches(hero,trial,session.plan,game.difficulty,stage)||trial.squad!==squad||trial.environment!==environment||trial.config!==config||trial.ruleset!==ruleset)){
      result(d,trial,"changed");delete d.trials[hero.id];trial=null;retired=true;
    }
    const range=d.rangeTrials[hero.id];
    if(range&&(range.focus!==session.plan.focus||range.deity!==session.plan.deity||!localRangeGemTrial(hero,session.plan.focus,session.plan.deity,storage)||session.manualSkills||session.plan.editedSkills)){
      delete d.rangeTrials[hero.id];retired=true;
    }
    if(gemTrial&&(gemTrial.status==="accepted"||gemTrial.focus!==session.plan.focus||gemTrial.deity!==session.plan.deity||session.manualSkills||session.plan.editedSkills)){
      delete d.gemTrials[hero.id];gemTrial=null;retired=true;
    }
    if(retired)write(d,storage);
  }
  const gemToken=gemTrial&&gemTrial.context===gemContext&&gemTrial.build===gemBuild&&matchesGemReceipt(hero,gemTrial,gemTrial.key)?gemTrial.token:null;
  const autoToken=matchLeijiTrialRun(d.autonomousTrials[hero.id],autoBegun,gemBuild,gemContext);
  runs.set(game,{id:hero.id,runToken:ordinaryRunToken(hero,stage),autoToken,autoBegun,teamBuild:teamBuildSignature(hero,session.plan,gemEnvironment,ruleset),flow,stage,stageTitle:bounded(stageTitle||stage),plan,control,squad,gear,environment,gemEnvironment,gemV2,gemToken,config,ruleset,key,build,round:session.round,
    level:hero.level,jobLevel:hero.jobLevel,...gemMeta,
    ...(matches(hero,trial,session.plan,game.difficulty,stage)&&trial.squad===squad&&trial.environment===environment&&trial.config===config&&trial.ruleset===ruleset?
      {trial:trial.id,variant:currentCard(hero,trial)===trial.b?"B":"A"}:{})});
}
export function localRunBuild(game){return runs.get(game)?.build}
export function teamBuildSignature(hero,plan,environment,ruleset){
  if(!Array.isArray(plan?.skills)||!plan.skills.length||plan.skills.length>5||new Set(plan.skills).size!==plan.skills.length||!plan.skills.includes(plan.focus)||!plan.skills.includes(plan.deity)||typeof environment!=="string"||!environment||typeof ruleset!=="string"||!ruleset)return null;
  const build=exactGemBuild(hero,plan.focus,plan.deity);
  return build?hash(["team-machine-v2",build,plan.skills,plan.focus,plan.deity,plan.focusCap??0,plan.distance??"auto",plan.strategy??null,plan.autoRevive??false,environment,ruleset]).slice(0,8):null
}
export function localRunTeamBuild(game){const run=runs.get(game)??localMvpRuns.get(game);return run?.teamAttested===true?run.teamBuild??null:null}
function sample(game,won){
  if(!Number.isFinite(game.time)||game.time<=0||typeof won!=="boolean"||game.time<30&&(won||!game.player?.dead))return null;
  const sums=[];
  for(const [key,values] of game.dmgLog||[]){
    const n=Array.from(values?.values?.()||[]).reduce((a,b)=>a+num(b),0);
    if(n>0)sums.push([bounded(key),int(n)]);
  }
  sums.sort((a,b)=>b[1]-a[1]);
  const total=sums.reduce((a,b)=>a+b[1],0),session=game._m7Q||{};
  const paid=Math.max(0,(game.perksMax?.revive??0)-(game.perksLeft?.revive??0));
  const revives=Number.isInteger(game.revivesUsed)?game.revivesUsed+paid:
    Number.isInteger(session.reviveCount)?session.reviveCount:null;
  if(revives===null||revives<0||revives>100)return null; // unknown is not zero
  const deaths=Math.max(revives+Number(!!game.player?.dead),int(game.deaths??game.deathCount,100));
  const shield=game.raid?game.raid.teamShieldMiss:0;
  if(!Number.isSafeInteger(shield)||shield<0||shield>100)return null; // unknown is not zero
  return {win:Number(won),time:int(game.time,86400),dps:int(total/Math.max(1,game.time)),kills:int(game.kills),
    deaths,revives,shield,loss:(game.raidLosses||[]).slice(0,6).map(v=>int(v,100)),
    top:sums.slice(0,4).map(([id,n])=>[id,total?Math.round(n/total*100):0])};
}
const avg=(a,k)=>a.reduce((n,r)=>n+num(r[k]),0)/Math.max(1,a.length);
function median(rows,k){const values=rows.map(r=>num(r[k])).sort((a,b)=>a-b);return values.length?values[Math.floor(values.length/2)]:0}
export function compareLocalTrials(a,b,mode){
  if(a.length<MIN_RUNS||b.length<MIN_RUNS)return "more";
  if([...a,...b].some(r=>!Number.isSafeInteger(r.shield)||r.shield<0||r.shield>100))return "more";
  const win=avg(b,"win")-avg(a,"win"),death=avg(b,"deaths")-avg(a,"deaths"),revive=avg(b,"revives")-avg(a,"revives"),shield=avg(b,"shield")-avg(a,"shield");
  if(win<0||death>0||revive>0||shield>0)return "reject";
  if(win>0||death<0||revive<0||shield<0)return "accept";
  if(avg(a,"win")===0)return "reject";
  const speed=median(b.filter(r=>r.win),"time"),old=median(a.filter(r=>r.win),"time");
  const dps=median(b,"dps"),baseline=median(a,"dps");
  return mode==="boss"?(baseline>0&&dps>=baseline*1.05?"accept":"reject"):
    speed>0&&old>0&&speed<=old*.95?"accept":"reject";
}
function stopWorst(a,b){
  if(!a.length||!b.length)return false;
  const last=b.at(-1);
  // A previously consistently successful safe baseline losing or adding a
  // death/failed shield is enough to stop trying the candidate.
  return a.every(r=>r.win)&&!last.win||
    last.deaths>Math.max(...a.map(r=>r.deaths))||
    (last.revives||0)>Math.max(...a.map(r=>r.revives||0))||
    last.shield>Math.max(...a.map(r=>r.shield));
}
function rangeAllyDown(game){
  if(!game.soloSquad)return 0;
  const members=game.soloSquad.members;
  if(!Array.isArray(members)||members.some(m=>!Number.isSafeInteger(m.falls)||m.falls<0))return null;
  return members.reduce((n,m)=>n+m.falls,0);
}
function attachGemProof(group,run,r,game){
  if(!run.gemBuild)return;
  for(const k of ["gemBuild","gemContext","gemTier","gemDistance","gemConfig","gemRuleset"])group[k]=run[k];
  const ally=rangeAllyDown(game);
  if(!r||ally===null){group.gemCount=0;group.gemInvalid=true;return}delete group.gemInvalid;
  r.allyDown=ally;
  group.gemCount=Math.min(MAX_MEMORY_SAMPLES,(group.gemCount||0)+1);
}
// No cloud or portable fields: these are existing device-only groups, still
// below the same hard 96 KiB budget. Legacy samples cannot authorize a trial.
// Identical to the context emitted by a resolved native battle. Callers that
// cannot know the actual upcoming plan, party and environment must not invent it.
export function rangeGemContext(game,{environment="",config="",ruleset=""}={}){
  if(!game?._m7Q?.plan||!game.stageId)return null;
  return hash([planKey(game._m7Q.plan,game.difficulty,game.stageId),squadKey(game),environment,config,ruleset]);
}
export function localRangeGemTrial(hero,focus,deity,storage){
  const t=read(storage).rangeTrials?.[hero?.id];
  if(!t||t.focus!==focus||t.deity!==deity||t.build!==gemBuildKey(hero,focus,deity))return null;
  const item=hero.inventory?.find(i=>i.uid===hero.equipped?.[t.slot]);
  if(item?.uid!==t.uid||item?.itemId!==t.itemId||item.jewels?.[t.index]!==t.key)return null;
  return t;
}
// Called only in the staged loadout draft after a real one-gem change. The
// preference adapter publishes the marker only after durable equipment save.
export function recordRangeGemDecision(hero,move,storage){
  if(!move?.rangeAction)return true;
  if(!["head_top","head_mid","head_low"].includes(move.slot)||!Number.isSafeInteger(move.i)||move.i<0||move.i>=8)return false;
  const d=read(storage),item=hero.inventory?.find(i=>i.uid===hero.equipped?.[move.slot]);
  if(!item||item.jewels?.[move.i]!==move.key)return false;
  if(move.rangeAction==="rollback"){
    const t=d.rangeTrials?.[hero.id];
    if(!t||t.uid!==item.uid||t.index!==move.i||t.base!==move.key)return false;
    delete d.rangeTrials[hero.id];
  }else{
    if(move.rangeAction!=="start"||move.key!=="o.critDmg.4"||!/^[0-9a-f]{16}$/.test(move.context||"")||!move.focus||!move.deity)return false;
    if(d.autonomousTrials[hero.id]||!d.rangeTrials[hero.id]&&Object.keys(d.rangeTrials).length>=32)return false;
    d.rangeTrials[hero.id]={slot:move.slot,index:move.i,uid:item.uid,itemId:item.itemId,focus:move.focus,deity:move.deity,
      context:move.context,build:gemBuildKey(hero,move.focus,move.deity),base:"o.area.4",key:move.key};
  }
  return write(d,storage);
}
export function localRangeGemEvidence(hero,{mode,stage,focus,deity,tier,distance,config,ruleset,context},storage){
  if(!hero?.id||!abbeyRangeGemProfile(mode,stage,focus)||!Number.isInteger(tier))return [];
  const build=gemBuildKey(hero,focus,deity);
  return read(storage).groups.filter(g=>g.id===hero.id&&g.mode===mode&&g.stage===stage&&g.gemBuild===build&&
       g.gemTier===tier&&g.gemConfig===config&&g.gemRuleset===ruleset&&(distance===undefined||g.gemDistance===distance)&&
       typeof g.gemContext==="string"&&(context===undefined||g.gemContext===context)&&Number.isInteger(g.gemCount)&&(g.gemCount>0||g.gemInvalid===true))
    .sort((a,b)=>b.at-a.at).map(g=>({context:g.gemContext,at:g.at,invalid:g.gemInvalid===true,samples:g.gemCount>0?g.samples.slice(-g.gemCount):[]}));
}
// General gem evidence uses the actual resolved native context, separately
// from legacy approximate card/range history, within the same device-only key.
function completeGemHero(h){
  if(!h||typeof h.job!=="string"||!Number.isSafeInteger(h.level)||h.level<1||
    !Number.isSafeInteger(h.jobLevel)||h.jobLevel<0||!obj(h.stats)||!obj(h.talents)||
    !["str","agi","vit","int","dex","luk"].every(k=>Number.isSafeInteger(h.stats[k])&&h.stats[k]>=1)||
    !Array.isArray(h.inventory)||!obj(h.equipped))return false;
  const items=new Map(h.inventory.map(i=>[i.uid,i]));
  return ordered(h.equipped).filter(([,uid])=>uid).every(([slot,uid])=>{
    const i=items.get(uid);
    return gemSlots.has(slot)&&i&&Number.isSafeInteger(i.itemId)&&Number.isSafeInteger(i.tier)&&
      Number.isSafeInteger(i.quality)&&Number.isSafeInteger(i.refine??0)&&
      (!i.affixes||Array.isArray(i.affixes)&&i.affixes.every(a=>obj(a)&&typeof a.stat==="string"&&Number.isFinite(a.value)))&&
      (!i.cards||Array.isArray(i.cards)&&i.cards.every(c=>c==null||Number.isSafeInteger(c)))&&
      (!i.jewels||Array.isArray(i.jewels)&&i.jewels.every(c=>c==null||typeof c==="string"));
  });
}
export function exactGemBuild(hero,focus,deity,skip){
  if(!completeGemHero(hero)||typeof focus!=="string"||typeof deity!=="string")return null;
  return hash(["gem-build-v2",heroKey(hero,skip),ordered(hero.equipped),hero.look?.gender??null,
    hero.sealedSkills??[],focus,deity]);
}
function completeGemTeam(game){
  const party=game.soloSquad;
  if(party==null)return true; // actual native no virtual teammates
  return typeof party.selfTank==="boolean"&&Array.isArray(party.members)&&party.members.length<=4&&party.members.every(m=>{
    const b=m.build;
    return typeof m.job==="string"&&typeof m.role==="string"&&typeof m.stance==="boolean"&&
      b&&typeof b.kit==="string"&&typeof b.skill==="string"&&typeof b.deity==="string"&&Array.isArray(b.ids)&&
      b.ids.includes(b.skill)&&b.ids.includes(b.deity)&&completeGemHero(b.c);
  });
}
export function gemEvidenceContext(game,{environment,config,ruleset}={}){
  const p=game?._m7Q?.plan,d=game?.difficulty,stage=game?.stageId;
  if(!p||typeof stage!=="string"||!stage||stage.startsWith("local-mvp:")||p.stage&&p.stage!==stage||!obj(d)||
    !Number.isFinite(d.pace)||d.pace<=0||d.raid!=null&&(!Number.isInteger(d.raid)||d.raid<1)||
    ["abyss_03","abbey_03","dark_lord_raid"].includes(stage)&&!Number.isInteger(d.raid)||
    !Array.isArray(p.skills)||!p.skills.length||p.skills.length>5||new Set(p.skills).size!==p.skills.length||
    !p.skills.every(x=>typeof x==="string")||!p.skills.includes(p.focus)||!p.skills.includes(p.deity)||
    typeof environment!=="string"||!environment||environment.length>8192||!hash16(config)||typeof ruleset!=="string"||!ruleset||
    !completeGemTeam(game))return null;
  return hash(["gem-context-v2",planKey(p,d,stage),squadKey(game),environment,config,ruleset]);
}
// Common experiment context: remove only the treatment selection and
// the old slots5 alias. Preserve every other policy field (including route,
// remaining targets, round/quantity/time/death limits, movement, focus cap,
// chest/loot and revive policy) and the complete native difficulty.
const treatmentFields=new Set(["skills","slots5","focus","deity"]);
function canonicalPolicy(x,depth=0){
  if(depth>12)throw Error("policy depth");
  if(x===null||typeof x==="boolean"||typeof x==="string"||typeof x==="number"&&Number.isFinite(x))return x;
  if(Array.isArray(x))return ["array",x.map(v=>canonicalPolicy(v,depth+1))];
  if(!obj(x)||Object.getPrototypeOf(x)!==Object.prototype&&Object.getPrototypeOf(x)!==null)throw Error("unknown policy");
  return ["object",Object.entries(x).filter(([,v])=>v!==undefined).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,canonicalPolicy(v,depth+1)])];
}
export function leijiCommonEncounterContext(game,{environment,config,ruleset}={}){
  if(!gemEvidenceContext(game,{environment,config,ruleset})||game.standaloneParty||game.coop||game.isStory||game.glastStory||game.serverDrops)return null;
  const p=game._m7Q.plan,stage=game.stageId;
  try{
    // ui-session.At updates fails after each settled run; this is a transient
    // counter, not the user-selected losses protection threshold.
    const policy=Object.fromEntries(Object.entries(p).filter(([k])=>!treatmentFields.has(k)&&k!=="fails"));
    // The active stage's stored profile may mirror the actual treatment.
    // Other stage profiles remain unchanged; only the current treatment is excluded.
    if(obj(policy.profiles)&&obj(policy.profiles[stage]))policy.profiles={...policy.profiles,[stage]:Object.fromEntries(Object.entries(policy.profiles[stage]).filter(([k])=>!treatmentFields.has(k)))};
    // Pet identity and actual intimacy/accessory remain in the exact context/build.
    // Exclude only that treatment from the common comparison; preserve artifact, perks and seals.
    let commonEnvironment=environment;try{const env=JSON.parse(environment);if(Array.isArray(env)&&env.length===5&&Array.isArray(env[4]))commonEnvironment=JSON.stringify([env[0],env[1],null,null,env[4]])}catch{}
    const body=["leiji-common-v1",stage,canonicalPolicy(game.difficulty),canonicalPolicy(policy),squadKey(game),commonEnvironment,config,ruleset];
    if(size(JSON.stringify(body))>32768)return null;
    return hash(body);
  }catch{return null}
}
function validGemSample(r){
  return obj(r)&&Number.isFinite(r.at)&&r.at>0&&[0,1].includes(r.win)&&Number.isFinite(r.time)&&r.time>=30&&
    Number.isFinite(r.dps)&&r.dps>0&&Number.isSafeInteger(r.kills)&&r.kills>=0&&
    [r.deaths,r.revives,r.shield,r.allyDown].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000)&&
    (!r.trial||hash16(r.trial))&&Array.isArray(r.top)&&r.top.every(x=>Array.isArray(x)&&typeof x[0]==="string"&&Number.isSafeInteger(x[1])&&x[1]>=0&&x[1]<=100);
}
const cleanGemSample=r=>validGemSample(r)&&r.win===1&&!r.deaths&&!r.revives&&!r.shield&&!r.allyDown;
function gemGroup(d,run,hero,r,game,observedEnvironment,nativeOutcome,deferDone){
  const v=run.gemV2;if(!v)return;
  let g=d.gemGroups.find(x=>x.key===v.key);
  if(!g){g={...v,id:run.id,mode:run.flow.mode,stage:run.stage,samples:[]};d.gemGroups.push(g)}
  if(g.lastRun===run.runToken||g.samples.some(x=>x.evidenceRun===run.runToken))return;
  g.lastRun=run.runToken;g.at=Date.now();
  const allyDown=rangeAllyDown(game);
  const knownDamage=game.dmgLog instanceof Map&&game.dmgLog.size>0&&[...game.dmgLog.values()].every(m=>m instanceof Map&&[...m.values()].every(n=>Number.isFinite(n)&&n>=0));
  const valid=r&&knownDamage&&Number.isSafeInteger(game.kills)&&game.kills>=0&&typeof game.player?.dead==="boolean"&&
    (run.flow.mode!=="raid"||game.raid&&Number.isSafeInteger(game.raid.teamShieldMiss))&&
    allyDown!==null&&exactGemBuild(hero,v.focus,v.deity)===v.build&&
    observedEnvironment===run.gemEnvironment&&gemEvidenceContext(game,{environment:observedEnvironment,config:run.config,ruleset:run.ruleset})===v.context;
  const tagged=valid&&deferDone===true&&nativeOutcome?.provenance==="native-atomic-settlement"&&
    ["clear","raid"].includes(run.flow.mode)&&!game.standaloneParty&&!game.coop&&!game.isStory&&!game.glastStory&&
    Number.isSafeInteger(game.revivesUsed)&&game.revivesUsed>=0&&typeof run.ruleset==="string"&&run.ruleset.length>0&&
    confirmedReviveCounters(game)&&[game.deaths,game.deathCount].every(v=>v==null||Number.isSafeInteger(v)&&v>=0);
  const common=leijiCommonEncounterContext(game,{environment:observedEnvironment,config:run.config,ruleset:run.ruleset});
  const observed=nativeTrialSnapshot(nativeOutcome?.autonomousTrial,run.id,v.build,v.context,common,run.flow.mode,run.stage,run.ruleset,false)?nativeOutcome.autonomousTrial:null;
  const sample=valid?{...r,at:g.at,allyDown,evidenceRun:run.runToken,
    ...(tagged?{nativeExact:true,...nativeMetrics(nativeOutcome,r),...nativeTrialScope(run.autoBegun,observed)}:{}),
    ...(run.gemToken?{trial:run.gemToken}:{})}:null;
  if(tagged)g.ruleset=run.ruleset;
  if(!validGemSample(sample)){g.samples=[];g.invalid=true;if(run.autoToken)rememberAutonomousProof(d,run.id,run.autoToken,run.autoBegun,observed,v.build,v.context,null);return}
  run.teamAttested=tagged&&sameLeijiSnapshot(run.autoBegun,observed)&&!run.autoBegun.manualOverride&&!run.autoBegun.locked&&run.teamBuild===teamBuildSignature(hero,game._m7Q.plan,observedEnvironment,run.ruleset);
  delete g.invalid;g.samples.push(sample);g.samples=memoryBlocks(g.samples);
  if(run.autoToken)rememberAutonomousProof(d,run.id,run.autoToken,run.autoBegun,observed,v.build,v.context,tagged?sample:null);
}
// Native optional outcomes must come from the atomic settlement callback,
// not guessed from cumulative stage totals, partial clocks or drop tables.
function confirmedReviveCounters(game){
  const max=game.perksMax?.revive,left=game.perksLeft?.revive;
  return (max==null&&left==null)||Number.isSafeInteger(max)&&Number.isSafeInteger(left)&&max>=0&&left>=0&&left<=max;
}
function nativeMetrics(outcome,r){
  const o={};
  if(Number.isFinite(outcome.elapsed)&&outcome.elapsed>0&&outcome.elapsed<=86400)o.elapsed=outcome.elapsed;
  if(Number.isFinite(outcome.loot)&&outcome.loot>=0&&outcome.loot<=1e12&&typeof outcome.lootUnit==="string"&&/^[\w-]{1,40}$/.test(outcome.lootUnit)){
    o.loot=outcome.loot;o.lootUnit=outcome.lootUnit;
  }
  if(Number.isSafeInteger(outcome.shieldSeen)&&outcome.shieldSeen>=r.shield&&outcome.shieldSeen<=1000)o.shieldSeen=outcome.shieldSeen;
  return o;
}
// Read-only native adapter for the LeiJi brain. Explicit build is for an
// executor's receipt-bound baseline lookup; current kit is the default.
// Legacy timestamps and aggregate rows cannot become native proof.
// Generic trial operations share this bounded local learning document.
// All write APIs require the caller's existing atomic transaction overlay.
// The native adapter must inspect the actual draft, not return a predicted hash.
const nativeTrialSnapshot=(s,id,build,context,common,mode,stage,ruleset,requireUnprotected=true)=>validLeijiSnapshot(s)&&s.hero===id&&s.build===build&&s.context===context&&(common===undefined||common===s.common)&&(mode===undefined||mode===s.mode)&&(stage===undefined||stage===s.stage)&&(ruleset===undefined||ruleset===s.ruleset)&&(!requireUnprotected||s.manualOverride===false&&s.locked===false);
// Protected/manual builds are valid read-only observations, never mutation proof.
const nativeTrialScope=(begun,observed)=>sameLeijiSnapshot(begun,observed)?{accountScope:begun.account,commonScope:begun.common,...(begun.manualOverride||begun.locked?{protectedEvidence:true}:{})}:{};
const legacyPending=(d,id)=>!!(d.trials[id]||d.rangeTrials[id]||d.gemTrials[id]);
const adapterDraftOK=x=>obj(x)&&obj(x.draft)&&validLeijiSnapshot(x.snapshot)&&x.legal===true&&x.owned===true&&x.noSpend===true&&x.conservation===true&&x.atomicRestore===true;
const trialStorageOK=o=>o?.atomic===true&&o.storage&&typeof o.storage.getItem==="function"&&typeof o.storage.setItem==="function";
function knownAutonomousHistory(r){return obj(r)&&safeId(r.hero)&&hash16(r.account)&&hash16(r.common)&&hash16(r.before)&&hash16(r.after)&&typeof r.candidate==="string"&&r.candidate.length<=256&&typeof r.ruleset==="string"&&r.ruleset.length<=256&&["accepted","rejected","released"].includes(r.outcome)&&typeof r.reason==="string"&&r.reason.length<=100&&recentAt(r.at)}
const ADVICE_CLOCK_SKEW_MS=300000;
const historicalAt=at=>Number.isFinite(at)&&at>0&&at<=Date.now()+ADVICE_CLOCK_SKEW_MS;
// Only the separately validated cross-device recommendation archive may
// tolerate clock skew. Local trial evidence keeps its strict time gate.
const recentRecommendationAt=at=>historicalAt(at)&&Date.now()-at<7*864e5;
function knownLeijiRecommendation(r){
  try{return obj(r)&&safeId(r.hero)&&hash16(r.account)&&hash16(r.build)&&hash16(r.common)&&["clear","raid","boss"].includes(r.mode)&&typeof r.stage==="string"&&typeof r.ruleset==="string"&&historicalAt(r.at)&&
    Array.isArray(r.skills)&&r.skills.length>0&&r.skills.length<=5&&r.skills.every(safeId)&&r.skills.includes(r.focus)&&r.skills.includes(r.deity)&&obj(r.stats)&&obj(r.talents)&&Array.isArray(r.gear)&&r.gear.length>0&&r.gear.length<=10&&
    r.gear.every(g=>obj(g)&&gemSlots.has(g.slot)&&Number.isSafeInteger(g.itemId)&&Array.isArray(g.cards)&&Array.isArray(g.jewels)&&Array.isArray(g.affixes))&&Array.isArray(r.team)&&r.team.length<=4&&obj(r.baseline)&&obj(r.confirmed)&&r.baseline.runs===5&&r.confirmed.runs===10&&[r.confirmed.wins,r.confirmed.deaths,r.confirmed.down,r.confirmed.shield].every(n=>Number.isSafeInteger(n)&&n>=0)&&size(JSON.stringify(r))<=8000}catch{return false}
}
// Only the native durable 5+5 confirmed receipt supplies a learned recommendation.
// Store exact mounted legal items, not predicted catalog scores or trial hypotheses.
function recommendationIdentity(r){return JSON.stringify([r.hero,r.account,r.mode,r.stage,r.difficulty,r.teamConfig,r.ruleset])}
function readRecommendationArchive(storage){
  try{const raw=storageOf(storage)?.getItem(LOCAL_RECOMMENDATION_KEY);
    if(!raw||size(raw)>LOCAL_RECOMMENDATION_MAX)return [];
    const d=JSON.parse(raw);return d.v===1&&Array.isArray(d.rows)?d.rows.filter(knownLeijiRecommendation).slice(0,MAX_RECOMMENDATIONS):[];
  }catch{return []}
}
function mergeRecommendations(rows){
  const seen=new Set();return rows.filter(knownLeijiRecommendation).sort((a,b)=>b.at-a.at||b.build.localeCompare(a.build)).filter(r=>{
    const k=recommendationIdentity(r);if(seen.has(k))return false;seen.add(k);return true;
  }).slice(0,MAX_RECOMMENDATIONS);
}
// Cloud advice is a separate, optional record. It contains validated summaries only,
// never rolling combat observations or an outstanding rollback transaction.
export const LEIJI_ADVICE_WIRE_MAX=240*1024;
const wireAccount="0000000000000000";
const adviceFields=["hero","build","common","mode","stage","ruleset","at","type","level","jobLevel","spec","secondarySpec","focus","deity","pet","difficulty","teamConfig"];
const adviceScalar=v=>v===null||typeof v==="string"||Number.isFinite(v);
const pickAdvice=(row,keys)=>obj(row)?Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)&&adviceScalar(row[k])).map(k=>[k,row[k]])):{};
function wireAdviceRow(row){
  if(!row.gear.every(g=>g.cards.every(v=>v===null||Number.isSafeInteger(v))&&g.jewels.every(v=>v===null||typeof v==="string")&&g.affixes.every(obj))||!row.team.every(obj))return null;
  return {...pickAdvice(row,adviceFields),account:wireAccount,skills:row.skills.slice(),stats:pickAdvice(row.stats,["str","agi","vit","int","dex","luk"]),
    talents:Object.fromEntries(Object.entries(row.talents).filter(([k,n])=>/^[A-Za-z0-9_.-]{1,100}$/.test(k)&&Number.isSafeInteger(n)&&n>=0&&n<=100)),
    gear:row.gear.map(g=>({...pickAdvice(g,["slot","uid","itemId","tier","quality","refine"]),affixes:g.affixes.map(a=>pickAdvice(a,["stat","skill","value"])),cards:g.cards.slice(),jewels:g.jewels.slice()})),
    team:row.team.map(m=>pickAdvice(m,["job","role","kit"])),
    baseline:pickAdvice(row.baseline,["runs","wins","deaths","down","shield","dps","time","source","focus","deity","module","npcExact","referenceId"]),
    confirmed:pickAdvice(row.confirmed,["runs","wins","deaths","down","shield","dps","time","source"])};
}
export function portableLeijiRecommendations(scope,heroes,storage){
  if(!hash16(scope)||!Array.isArray(heroes))return [];
  const ids=new Set(heroes.filter(safeId)),rows=[];let bytes=2;
  for(const row of mergeRecommendations([...readRecommendationArchive(storage),...read(storage).recommendations])){
    if(row.account!==scope||!ids.has(row.hero))continue;
    const next=wireAdviceRow(row);if(!next)continue;const extra=size(JSON.stringify(next))+(rows.length?1:0);
    if(knownLeijiRecommendation(next)&&bytes+extra<=LEIJI_ADVICE_WIRE_MAX){rows.push(next);bytes+=extra;}
  }
  return rows;
}
export function importLeijiRecommendations(scope,heroes,rows,storage){
  if(!hash16(scope)||!Array.isArray(heroes)||!Array.isArray(rows)||rows.length>MAX_RECOMMENDATIONS||
    size(JSON.stringify(rows))>LOCAL_RECOMMENDATION_MAX||
    rows.some(r=>!knownLeijiRecommendation(r)||r.account!==wireAccount))return false;
  const ids=new Set(heroes.filter(safeId)),local=readRecommendationArchive(storage);
  const clean=rows.map(wireAdviceRow);if(clean.some(r=>!r||!knownLeijiRecommendation(r)))return false;
  const imported=clean.filter(r=>ids.has(r.hero)).map(r=>({...r,account:scope}));
  if(!imported.length)return true;
  // For equal timestamp/build, the server already chose a deterministic
  // canonical winner from concurrent devices. Prefer its returned row; a
  // genuinely newer local result still wins the timestamp/build sort.
  const merged=mergeRecommendations([...imported,...local,...read(storage).recommendations]);
  let value=JSON.stringify({v:1,rows:merged});
  while(size(value)>LOCAL_RECOMMENDATION_MAX&&merged.length){merged.pop();value=JSON.stringify({v:1,rows:merged})}
  try{if(storageOf(storage).getItem(LOCAL_RECOMMENDATION_KEY)!==value)storageOf(storage).setItem(LOCAL_RECOMMENDATION_KEY,value);return true}catch{return false}
}
export function leijiAdviceIdentity(row){return hash([row.hero,row.mode,row.stage,row.difficulty,row.teamConfig,row.ruleset])}
function rememberRecommendationArchive(row,legacy,storage){
  const rows=mergeRecommendations([row,...legacy,...readRecommendationArchive(storage)]);
  let raw=JSON.stringify({v:1,rows});
  while(size(raw)>LOCAL_RECOMMENDATION_MAX&&rows.length){rows.pop();raw=JSON.stringify({v:1,rows})}
  // This is staged by the same settlement overlay as the confirmed receipt.
  // Never write to a cloud or transferable profile.
  storageOf(storage).setItem(LOCAL_RECOMMENDATION_KEY,raw);
}
function rememberLeijiRecommendation(d,t,hero,feedback,storage){
  try{
    const p=feedback?.plan;if(!p||t.status!=="accepted"||t.confirmations?.length!==5||exactGemBuild(hero,p.focus,p.deity)!==t.after.build)return false;
    const items=new Map(hero.inventory.map(i=>[i.uid,i]));
    const gear=Object.entries(hero.equipped).filter(([,uid])=>uid).map(([slot,uid])=>{
      const i=items.get(uid);if(!i)throw Error("missing gear");
      return {slot,uid:i.uid,itemId:i.itemId,tier:i.tier,quality:i.quality,refine:i.refine,affixes:(i.affixes??[]).map(a=>({stat:a.stat,skill:a.skill,value:a.value})),cards:(i.cards??[]).slice(),jewels:(i.jewels??[]).slice()};
    });
    const metric=rows=>({runs:rows.length,wins:rows.filter(r=>r.win).length,deaths:rows.reduce((n,r)=>n+r.deaths,0),down:rows.reduce((n,r)=>n+r.allyDown,0),shield:rows.reduce((n,r)=>n+r.shield,0),dps:median(rows,"dps"),time:median(rows,"time")});
    const row={hero:hero.id,account:t.after.account,build:t.after.build,common:t.after.common,mode:t.after.mode,stage:t.after.stage,ruleset:t.after.ruleset,at:Date.now(),type:t.type,level:hero.level,jobLevel:hero.jobLevel,spec:hero.spec,secondarySpec:hero.secondarySpec,skills:p.skills.slice(),focus:p.focus,deity:p.deity,stats:{...hero.stats},talents:{...hero.talents},gear,pet:typeof hero.pet==="string"?hero.pet:null,
      difficulty:t.before.mode==="boss"?feedback.difficulty?.pace??2:feedback.difficulty?.raid??feedback.difficulty?.easy??0,teamConfig:feedback.config??null,team:(feedback.team?.members??[]).map(m=>({job:m.job,role:m.role,kit:m.build?.kit??null})),baseline:metric(t.baseline),confirmed:metric([...t.samples,...t.confirmations])};
    const comparison=t.restoreRef?.comparison,prior=t.restoreRef?.prior?.top;
    if(comparison&&prior?.skills?.length){
      row.baseline={...row.baseline,source:comparison.baselineSource,focus:prior.focus,deity:prior.deity,module:JSON.stringify(prior.skills),npcExact:comparison.baselineNpcExact===true?"yes":"no",referenceId:comparison.referenceId??null};
      row.confirmed={...row.confirmed,source:comparison.candidateSource};
    }
    // The confirmation record must be exact for the selected skill set as well.
    if(knownLeijiRecommendation(row)){
      rememberRecommendationArchive(row,d.recommendations??[],storage);
      // The archive is authoritative; keep only the newest compatibility row in rolling memory.
      d.recommendations=[row];return true;
    }
    return false;
  }catch{return false}
}
export function localLeijiRecommendation(hero,{account,mode,stage,ruleset,difficulty,teamConfig}={},storage){
  if(!safeId(hero?.id)||!hash16(account)||!["clear","raid","boss"].includes(mode)||!ruleset)return null;
  const rows=mergeRecommendations([...readRecommendationArchive(storage),...read(storage).recommendations]).filter(r=>r.hero===hero.id&&r.account===account&&(!stage||r.stage===stage)&&r.mode===mode);
  const sameContext=r=>Number.isInteger(difficulty)&&hash16(teamConfig)&&r.difficulty===difficulty&&r.teamConfig===teamConfig;
  // A roster query may contain only an ID (archive transport), but the
  // actual player's known Base/Job level must match before claiming proof.
  const sameLevel=r=>(!Number.isInteger(hero.level)||r.level===hero.level)&&(!Number.isInteger(hero.jobLevel)||r.jobLevel===hero.jobLevel);
  const current=stage?rows.find(r=>r.ruleset===ruleset&&recentRecommendationAt(r.at)&&sameContext(r)&&sameLevel(r)):null;
  if(current)return {...current,matchedContext:true};
  const old=rows.find(r=>r.ruleset===ruleset&&sameContext(r)&&sameLevel(r))??rows.find(r=>r.ruleset===ruleset&&sameContext(r))??rows.find(r=>r.ruleset===ruleset&&sameLevel(r))??rows.find(r=>r.ruleset===ruleset)??rows.find(sameContext)??rows[0];
  return old?{...old,matchedContext:false,staleReason:old.ruleset!==ruleset?"ruleset":!recentRecommendationAt(old.at)?"age":!sameLevel(old)?"level":"context"}:null;
}
function rememberAutonomousHistory(d,t,outcome,reason){
  const row={hero:t.before.hero,account:t.before.account,common:t.before.common,before:t.before.build,after:t.after.build,beforeContext:t.before.context,afterContext:t.after.context,candidate:t.candidateId,type:t.type,ruleset:t.before.ruleset,outcome,reason,at:Date.now()};
  if(knownAutonomousHistory(row))d.autonomousHistory=[row,...(d.autonomousHistory??[]).filter(r=>!(r.account===row.account&&r.hero===row.hero&&r.common===row.common&&r.candidate===row.candidate))].slice(0,128);
}
function rejectedProposal(d,snapshot,proposal){
  return !!snapshot&&!!proposal&&(d.autonomousHistory??[]).some(r=>r.account===snapshot.account&&r.hero===snapshot.hero&&r.common===snapshot.common&&r.ruleset===snapshot.ruleset&&(
      r.outcome==="rejected"&&(r.candidate===proposal.id||r.after===proposal.afterBuild&&(!proposal.afterContext||!r.afterContext||r.afterContext===proposal.afterContext)&&(r.type==="flow"||r.before===snapshot.build))||
      r.outcome==="accepted"&&r.after===snapshot.build&&(!r.afterContext||r.afterContext===snapshot.context)&&r.before===proposal.afterBuild&&(!proposal.afterContext||!r.beforeContext||r.beforeContext===proposal.afterContext)));
}
export function leijiRejectionScope(hero,snapshot,storage){return (read(storage).autonomousHistory??[]).filter(r=>r.account===snapshot.account&&r.hero===hero.id&&r.common===snapshot.common&&r.ruleset===snapshot.ruleset)}
export function leijiRejectedInScope(rows,snapshot,proposal){return rejectedProposal({autonomousHistory:rows},snapshot,proposal)}
export function localLeijiRejected(hero,snapshot,proposal,storage){return hero?.id===snapshot?.hero&&rejectedProposal(read(storage),snapshot,proposal)}
export function localLeijiHistory(hero,account,storage,scope=null){return read(storage).autonomousHistory.filter(r=>r.hero===hero?.id&&r.account===account&&(!scope||r.common===scope.common&&r.ruleset===scope.ruleset)).slice(0,12).map(r=>({...(r.type?{type:r.type}:{}),outcome:r.outcome,reason:r.reason,at:r.at}))}
export function localLeijiTrial(hero,{account}={},storage){
  if(!safeId(hero?.id)||!hash16(account))return null;
  const t=read(storage).autonomousTrials[hero.id];
  return t?.after.account===account?t:null;
}
export function beginLocalLeijiTrial(hero,proposal,options={}){
  const {storage,adapter,permission}=options;
  if(!trialStorageOK(options)||!safeId(hero?.id)||typeof adapter?.inspect!=="function"||typeof adapter?.prepare!=="function")return null;
  try{
    const d=read(storage);if(legacyPending(d,hero.id)||d.autonomousTrials[hero.id]||Object.keys(d.autonomousTrials).length>=LEIJI_TRIAL_MAX)return null;
    const before=adapter.inspect(structuredClone(hero));
    if(!validLeijiSnapshot(before)||before.hero!==hero.id||before.account!==options.account||rejectedProposal(d,before,proposal))return null;
    const prepared=adapter.prepare(structuredClone(hero),structuredClone(proposal));
    if(!adapterDraftOK(prepared)||prepared.draft.id!==hero.id)return null;
    const after=adapter.inspect(structuredClone(prepared.draft));
    if(!sameLeijiSnapshot(after,prepared.snapshot))return null;
    const baseline=localBrainEvidence(hero,{mode:before.mode,stage:before.stage,bossKey:before.bossKey,context:before.context,ruleset:before.ruleset,build:before.build,account:before.account,common:before.common,includeProtected:!before.locked&&!before.manualOverride},storage)[0];
    const t=prepareLeijiTrialReceipt({proposal,before,after,baseline,restoreRef:prepared.restoreRef,permission,
      token:hash([hero.id,before.account,before.build,after.build,Date.now(),++runSequence,Math.random()])});
    if(!t)return null;
    d.autonomousTrials[hero.id]=t;
    return write(d,storage)?{receipt:structuredClone(t),draft:prepared.draft}:null;
  }catch{return null}
}
function rememberAutonomousProof(d,id,token,begun,observed,build,nativeContext,row){
  const t=d.autonomousTrials[id];if(!t)return false;
  const next=recordLeijiTrialProof(t,{token,begun,observed,build,nativeContext,row});
  if(next!==t)d.autonomousTrials[id]=next;
  return next!==t;
}
// Explicit native callback for a staged settled row. Cannot manufacture a
// sample: it must be the already-recorded native run token and exact group.
export function recordLocalLeijiTrialOutcome(game,hero,observed,options={}){
  if(!trialStorageOK(options)||!safeId(hero?.id))return false;
  const d=read(options.storage),run=runs.get(game),mvp=localMvpRuns.get(game),r=run?.autoToken?run:mvp?.autoToken?mvp:null;
  if(!r||r.id!==hero.id)return false;
  const token=r.autoToken,begun=r.autoBegun,t=d.autonomousTrials[hero.id];
  if(!t||t.token!==token)return false;
  const build=run?.autoToken?run.gemV2?.build:mvp.build,context=run?.autoToken?run.gemV2?.context:mvp.context;
  const g=d.gemGroups.find(g=>g.id===hero.id&&g.build===build&&g.context===context&&g.samples.some(x=>x.evidenceRun===r.runToken));
  const row=g?.samples.find(x=>x.evidenceRun===r.runToken);
  if(!row||g.invalid||!g.localMvp&&row.nativeExact!==true)return false;
  if(t.samples.some(x=>x.evidenceRun===row.evidenceRun)||(t.confirmations??[]).some(x=>x.evidenceRun===row.evidenceRun))return true;
  return rememberAutonomousProof(d,hero.id,token,begun,observed,build,context,row)&&write(d,options.storage);
}
export function compareLocalLeijiTrial(hero,current,storage){
  const t=localLeijiTrial(hero,{account:current?.account},storage);
  return compareLeijiTrialReceipt(t,current);
}
// Recompute the decision from the mounted actual hero. Only an atomic native
// rollback draft can clear a rollback receipt, and manual release never
// changes gear. Acceptance keeps the receipt to handle later encounter drift.
// When the NPC module is the challenger and loses after five complete
// rounds, compare the original baseline against that same NPC sample set.
// Keep the restored user kit for five quality-confirmation rounds; only a
// genuinely better, sustained baseline becomes the new NPC recommendation.
function reverseNpcComparison(t,hero,snapshot){
  try{
    const ref=t.restoreRef,c=ref?.comparison;
    if(t.type!=="flow"||c?.candidateSource!=="npc"||c.baselineSource==="npc"||t.samples.length!==5||t.baseline.length!==5)return null;
    const token=hash(["npc-lost",t.token,snapshot.anchor]),noTrial=r=>{const {trial,...rest}=r;return rest};
    const reverse={token,candidateId:hash(["npc-lost",t.candidateId,snapshot.context]),type:"flow",status:"trial",before:t.after,after:snapshot,startedAt:Date.now(),
      baseline:t.samples.map(noTrial),samples:t.baseline.map(r=>({...noTrial(r),trial:token})),restoreRef:{...ref,stats:{...hero.stats},talents:{...hero.talents},prior:ref.next,next:ref.prior,comparison:{baselineSource:"npc",candidateSource:c.baselineSource,baselineNpcExact:c.candidateNpcExact===true,candidateNpcExact:c.baselineNpcExact===true,referenceId:c.referenceId??null,reverse:true},...(ref.specs?{specs:{prior:ref.specs.next,next:ref.specs.prior}}:{}),...(ref.changes?{changes:ref.changes.map(r=>({...r,prior:r.next,next:r.prior}))}:{})}};
    if(!validLeijiTrialReceipt(reverse)||compareLeijiTrialReceipt(reverse,snapshot).action!=="accept")return null;
    return {...reverse,status:"accepted",acceptedAt:Date.now(),confirmations:[]};
  }catch{return null}
}
export function clearLocalLeijiTrial(hero,options={}){
  const {storage,adapter,permission}=options;
  if(!trialStorageOK(options)||!safeId(hero?.id)||typeof adapter?.inspect!=="function")return null;
  try{
    const d=read(storage),t=d.autonomousTrials[hero.id],current=adapter.inspect(structuredClone(hero));
    if(!t||!validLeijiSnapshot(current)||current.hero!==hero.id||current.account!==options.account)return null;
    const decision=compareLeijiTrialReceipt(t,current);
    if(decision.action==="hold")return {decision,draft:null};
    if(decision.action==="release"){
      rememberAutonomousHistory(d,t,"released",decision.reason);
      delete d.autonomousTrials[hero.id];
      return write(d,storage)?{decision,draft:null}:null;
    }
    if(!permission?.autonomous||permission.safeBoundary!==true||permission.generation!==current.generation)return null;
    if(decision.action==="accept"){
      d.autonomousTrials[hero.id]={...t,status:"accepted",acceptedAt:Date.now(),confirmations:[]};
      return write(d,storage)?{decision,draft:null}:null;
    }
    if(decision.action==="finalize"){if(options.feedback&&!rememberLeijiRecommendation(d,t,hero,options.feedback,storage))return null;rememberAutonomousHistory(d,t,"accepted",decision.reason);delete d.autonomousTrials[hero.id];return write(d,storage)?{decision,draft:null}:null}
    if(decision.action!=="rollback"||typeof adapter.restore!=="function")return null;
    if(t.restoreRef?.comparison?.reverse===true){rememberAutonomousHistory(d,t,"released","npc-comparison-not-sustained");delete d.autonomousTrials[hero.id];return write(d,storage)?{decision:{action:"release",reason:"npc-comparison-not-sustained"},draft:null}:null}
    const restored=adapter.restore(structuredClone(hero),structuredClone(t.restoreRef));
    if(!adapterDraftOK(restored)||restored.draft.id!==hero.id)return null;
    const snapshot=adapter.inspect(structuredClone(restored.draft));
    if(!sameLeijiSnapshot(snapshot,restored.snapshot)||!validLeijiRestoration(t,current,snapshot))return null;
    if(!["context-drift","candidate-invalid","baseline-lost","receipt-unverified"].includes(decision.reason))rememberAutonomousHistory(d,t,"rejected",decision.reason);
    const reverse=reverseNpcComparison(t,hero,snapshot);
    if(reverse)d.autonomousTrials[hero.id]=reverse;else delete d.autonomousTrials[hero.id];
    return write(d,storage)?{decision,draft:restored.draft}:null;
  }catch{return null}
}
export function localBrainEvidence(hero,{mode,stage,focus,deity,context,ruleset,build,bossKey,account,common,includeProtected=false}={},storage){
  if(!safeId(hero?.id)||!["clear","raid","boss"].includes(mode)||typeof stage!=="string"||!hash16(context)||
    typeof ruleset!=="string"||!ruleset||mode==="boss"&&localMvpEvidenceStage(bossKey)!==stage)return [];
  build=build??exactGemBuild(hero,focus,deity);if(!hash16(build)||((account!==undefined||common!==undefined)&&(!hash16(account)||!hash16(common))))return [];
  return read(storage).gemGroups.filter(g=>g.id===hero.id&&g.mode===mode&&g.stage===stage&&g.context===context&&g.build===build&&
    g.ruleset===ruleset&&recentAt(g.at)&&(mode!=="boss"||g.localMvp===true&&g.bossKey===bossKey))
    .sort((a,b)=>b.at-a.at).map(g=>{
      // Keep only the contiguous latest fully attested rows. Never mix
      // earlier legacy or direct/non-atomic outcomes with durable evidence.
      const samples=[];if(!g.invalid)for(let i=g.samples.length-1;i>=0;i--){
        const row=g.samples[i];if(!hash16(row.evidenceRun)||(mode==="boss"?!validLocalMvpSample(row,bossKey):row.nativeExact!==true)||row.protectedEvidence===true&&!includeProtected||account!==undefined&&(row.accountScope!==account||row.commonScope!==common))break;
        samples.unshift({...row});
      }
      const unique=new Set(samples.map(r=>r.evidenceRun)).size===samples.length;
      return {mode,stage,context,ruleset,build,...(account!==undefined?{account,common}:{}),...(mode==="boss"?{bossKey}:{}),provenance:"native-exact",invalid:g.invalid===true||!unique,samples:unique?samples:[]};
    });
}
export function localGemEvidence(hero,{mode,stage,focus,deity,context}={},storage){
  if(!safeId(hero?.id)||!["clear","raid","boss"].includes(mode)||typeof stage!=="string"||!hash16(context))return [];
  const build=exactGemBuild(hero,focus,deity);if(!build)return [];
  const bossKey=stage.startsWith("local-mvp:")?stage.slice("local-mvp:".length):null;
  if(bossKey&&(mode!=="boss"||localMvpEvidenceStage(bossKey)!==stage))return [];
  return read(storage).gemGroups.filter(g=>g.id===hero.id&&g.mode===mode&&g.stage===stage&&g.build===build&&
    g.context===context&&recentAt(g.at)&&(!bossKey||g.localMvp===true&&g.bossKey===bossKey&&g.samples.every(r=>validLocalMvpSample(r,bossKey))))
    .sort((a,b)=>b.at-a.at).map(g=>({context:g.context,at:g.at,invalid:g.invalid===true,samples:g.samples.slice(-MAX_MEMORY_SAMPLES)}));
}
function gemItem(hero,t){
  const uid=hero.equipped?.[t.slot],item=hero.inventory?.find(i=>i.uid===uid);
  return item&&item.uid===t.uid&&item.itemId===t.itemId&&!gemLocked(item)?item:null;
}
function matchesGemReceipt(hero,t,key){
  const item=gemItem(hero,t);
  return !!item&&item.jewels?.[t.index]===key&&exactGemBuild(hero,t.focus,t.deity,{kind:"gem",slot:t.slot,index:t.index})===t.anchor;
}
export function localGemTrial(hero,{focus,deity}={},storage){
  if(!safeId(hero?.id))return null;
  const t=read(storage).gemTrials[hero.id];
  return t&&t.focus===focus&&t.deity===deity&&matchesGemReceipt(hero,t,t.key)?t:null;
}
function replaceGemCopy(hero,t,key){
  const i=hero.inventory.findIndex(x=>x.uid===t.uid);
  if(i<0)return null;
  const item={...hero.inventory[i],jewels:hero.inventory[i].jewels.slice()};
  item.jewels[t.index]=key;
  const inventory=hero.inventory.slice();inventory[i]=item;
  return {...hero,inventory};
}
// Only a successful staged socket mutation may create/clear a receipt. A
// manual or locked item, an absent baseline, or ambiguous context never can.
export function recordGemDecision(hero,move,storage){
  if(!move?.gemAction)return true;
  if(!safeId(hero?.id)||!gemSlots.has(move.slot)||!Number.isSafeInteger(move.i)||move.i<0||move.i>=8)return false;
  const d=read(storage),item=hero.inventory?.find(i=>i.uid===hero.equipped?.[move.slot]);
  if(!item||gemLocked(item)||item.jewels?.[move.i]!==move.key)return false;
  const t=d.gemTrials[hero.id];
  if(move.gemAction==="rollback"){
    if(!t||t.slot!==move.slot||t.index!==move.i||t.base!==move.key||!matchesGemReceipt(hero,t,t.base))return false;
    delete d.gemTrials[hero.id];return write(d,storage);
  }
  if(move.gemAction==="accept"){
    if(!t||t.status!=="trial"||t.slot!==move.slot||t.index!==move.i||t.key!==move.key||t.context!==move.context||
      !matchesGemReceipt(hero,t,t.key)||exactGemBuild(hero,t.focus,t.deity)!==t.build)return false;
    const option={mode:t.mode,stage:t.stage,focus:t.focus,deity:t.deity,context:t.context};
    const trial=localGemEvidence(hero,option,storage)[0],base=localGemEvidence(replaceGemCopy(hero,t,t.base),option,storage)[0];
    const live=trial?.samples.filter(r=>r.trial===t.token).slice(-5)??[],baseline=base?.samples.slice(-5)??[];
    if(trial?.invalid||base?.invalid||baseline.length!==5||!baseline.every(cleanGemSample)||
      live.length!==5||!live.every(cleanGemSample))return false;
    // A receipt cannot be accepted merely because the candidate survived.
    // Enforce the native measured harm bounds independently of static scoring.
    const rate=rs=>rs.reduce((n,r)=>n+r.kills/r.time,0)/rs.length;
    if(avg(live,"dps")<.98*avg(baseline,"dps")||t.mode!=="boss"&&(avg(live,"time")>1.05*avg(baseline,"time")||rate(live)<.95*rate(baseline)))return false;
    const benefit=avg(live,"dps")>=1.02*avg(baseline,"dps")||t.mode!=="boss"&&(avg(live,"time")<=.98*avg(baseline,"time")||rate(live)>=1.02*rate(baseline));
    const defense=t.base.startsWith("b.")&&t.key.startsWith("b.")&&Number.isFinite(t.defensiveBenefit)&&t.defensiveBenefit>.01;
    if(!benefit&&!defense)return false;
    t.status="accepted";t.acceptedAt=Date.now();return write(d,storage);
  }
  if(move.gemAction!=="start"||t||d.trials[hero.id]||d.rangeTrials[hero.id]||d.autonomousTrials[hero.id]||Object.keys(d.gemTrials).length>=32||
    !gemKey(move.base)||!gemKey(move.key)||move.base===move.key||!hash16(move.context)||
    !["clear","raid","boss"].includes(move.mode)||typeof move.stage!=="string"||typeof move.focus!=="string"||typeof move.deity!=="string")return false;
  const receipt={slot:move.slot,index:move.i,uid:item.uid,itemId:item.itemId,base:move.base,key:move.key,
    mode:move.mode,stage:move.stage,focus:move.focus,deity:move.deity,context:move.context,status:"trial",startedAt:Date.now(),
    token:hash([hero.id,move.slot,move.i,move.base,move.key,move.context,Date.now(),Math.random()]),
    ...(move.base.startsWith("b.")&&move.key.startsWith("b.")&&Number.isFinite(move.defensiveBenefit)&&move.defensiveBenefit>.01?{defensiveBenefit:move.defensiveBenefit}:{})};
  receipt.build=exactGemBuild(hero,receipt.focus,receipt.deity);
  receipt.anchor=exactGemBuild(hero,receipt.focus,receipt.deity,{kind:"gem",slot:receipt.slot,index:receipt.index});
  if(!receipt.build||!receipt.anchor)return false;
  const base=localGemEvidence(replaceGemCopy(hero,receipt,receipt.base),receipt,storage)[0];
  if(base?.invalid||base?.samples.slice(-5).length!==5||!base.samples.slice(-5).every(cleanGemSample))return false;
  d.gemTrials[hero.id]=receipt;return write(d,storage);
}

// Local MVP fixed-plan proof is a distinct mode identity, not a map stage.
// Only actual armed personal hunts can produce these groups.
const localMvpRuns=new WeakMap();
export function localMvpEvidenceStage(bossKey){
  return typeof bossKey==="string"&&Object.hasOwn(BOSSES,bossKey)?"local-mvp:"+bossKey:null;
}
function localMvpBalanceKey(balance,party){
  const count=1+(party?.members?.length??0);
  if(!obj(balance)||!Number.isSafeInteger(balance.count)||balance.count!==count||count<1||count>5||
    ![balance.hp,balance.attack,balance.defense].every(x=>Number.isFinite(x)&&x>0))return null;
  return [balance.count,balance.hp,balance.attack,balance.defense,balance.baseExpCap??null];
}
export function localMvpGemContext({bossKey,balance,plan,difficulty,soloSquad}={},{environment,config,ruleset}={}){
  const stage=localMvpEvidenceStage(bossKey),b=localMvpBalanceKey(balance,soloSquad);
  if(!stage||!b||!plan||plan.stage!==stage&&plan.stage!==BOSSES[bossKey].stage||!obj(difficulty)||!LOCAL_MVP_PACES.includes(difficulty.pace)||difficulty.raid!=null||difficulty.easy===1||
    !ordered(difficulty).every(([,x])=>x==null||typeof x==="boolean"||typeof x==="string"||Number.isFinite(x))||
    !Array.isArray(plan.skills)||!plan.skills.length||plan.skills.length>5||new Set(plan.skills).size!==plan.skills.length||
    !plan.skills.every(x=>typeof x==="string")||!plan.skills.includes(plan.focus)||!plan.skills.includes(plan.deity)||
    typeof environment!=="string"||!environment||environment.length>8192||!hash16(config)||typeof ruleset!=="string"||!ruleset||
    !completeGemTeam({soloSquad}))return null;
  return hash(["local-mvp-gem-v1",bossKey,b,ordered(difficulty),planKey(plan,difficulty,stage),
    squadKey({soloSquad}),environment,config,ruleset]);
}
function actualLocalMvp(game){
  const run=game?.wbRun,boss=run&&Object.hasOwn(BOSSES,run.bossKey)&&BOSSES[run.bossKey];
  return run?.localMvp===true&&run.mode==="dungeon"&&boss&&game.stageId===boss.stage&&!game.coop&&!game.standaloneParty&&!game.serverDrops?run:null;
}
// Autonomous local MVP evidence uses a distinct semantic stage. The physical
// ant_nest / sograt_desert IDs are shared with ordinary expeditions.
export function localMvpTrainingContext(game,{environment,config,ruleset}={}){
  const run=actualLocalMvp(game),plan=game?._m7Q?.plan,stage=localMvpEvidenceStage(run?.bossKey);
  if(!run||!stage||plan?.stage!==stage||run.pace!==game.difficulty?.pace||game.isStory||game.glastStory)return null;
  const context=localMvpGemContext({bossKey:run.bossKey,balance:run.balance,plan,difficulty:game.difficulty,soloSquad:game.soloSquad},{environment,config,ruleset});
  if(!context)return null;
  try{
    // The scheduled round count and HUD presentation do not change a single boss battle.
    // Keep learning across a user extending the queue or switching display mode.
    const perEncounter=k=>!treatmentFields.has(k)&&!["fails","rounds","viewMode"].includes(k);
    const policy=Object.fromEntries(Object.entries(plan).filter(([k])=>perEncounter(k)));
    if(obj(policy.profiles)&&obj(policy.profiles[stage]))policy.profiles={...policy.profiles,[stage]:Object.fromEntries(Object.entries(policy.profiles[stage]).filter(([k])=>perEncounter(k)))};
    let commonEnvironment=environment;try{const env=JSON.parse(environment);if(Array.isArray(env)&&env.length===5&&Array.isArray(env[4]))commonEnvironment=JSON.stringify([env[0],env[1],null,null,env[4]])}catch{}
    const body=["local-mvp-common-v1",run.bossKey,localMvpBalanceKey(run.balance,game.soloSquad),canonicalPolicy(game.difficulty),canonicalPolicy(policy),squadKey(game),commonEnvironment,config,ruleset];
    if(size(JSON.stringify(body))>32768)return null;
    return {mode:"boss",stage,bossKey:run.bossKey,context,common:hash(body)};
  }catch{return null}
}
export function beginLocalMvpLearning(game,hero,{fixed=false,plan,environment,config,ruleset,storage,autonomousTrial}={}){
  const run=actualLocalMvp(game),stage=localMvpEvidenceStage(run?.bossKey);
  if(!fixed||!run||!safeId(hero?.id)||!Number.isFinite(game.time)||game.time<0||localMvpRuns.has(game))return null;
  const context=localMvpGemContext({bossKey:run.bossKey,balance:run.balance,plan,difficulty:game.difficulty,soloSquad:game.soloSquad},{environment,config,ruleset});
  const build=context&&exactGemBuild(hero,plan.focus,plan.deity);
  if(!build)return null;
  const d=read(storage);let receipt=d.gemTrials[hero.id];
  // Only actual native entry may discard stale ownership evidence; no socket is changed here.
  if(receipt&&completeGemHero(hero)&&!matchesGemReceipt(hero,receipt,receipt.key)){
    delete d.gemTrials[hero.id];write(d,storage);receipt=null;
  }
  const token=receipt&&receipt.build===build&&receipt.context===context&&matchesGemReceipt(hero,receipt,receipt.key)?receipt.token:null;
  const key=hash([hero.id,"local-mvp",stage,build,context]);
  localMvpRuns.set(game,{id:hero.id,run,stage,bossKey:run.bossKey,context,build,key,focus:plan.focus,deity:plan.deity,
    environment,config,ruleset,teamBuild:teamBuildSignature(hero,plan,environment,ruleset),token,start:game.time,player:0,team:0,parts:new Map(),bad:false,
    runToken:hash([hero.id,stage,game.time,Date.now(),Math.random()]),autoToken:matchLeijiTrialRun(read(storage).autonomousTrials[hero.id],autonomousTrial,build,context),autoBegun:nativeTrialSnapshot(autonomousTrial,hero.id,build,context,undefined,"boss",stage,ruleset)?structuredClone(autonomousTrial):null});
  return context;
}
// Called at the native effective HP subtraction site after clamping overkill.
// No mob damage, estimated points, or virtual teammate damage enters player DPS.
// Where a native compound hit is ambiguous, assign only a conservative lower
// bound to each known player skill; remaining actual damage is unattributed.
export function recordLocalMvpDamage(game,{bossKey,damage,source,member,parts}={}){
  const t=localMvpRuns.get(game);
  if(!t||t.done||actualLocalMvp(game)!==t.run||bossKey!==t.bossKey)return false;
  if(!Number.isFinite(damage)||damage<0||damage>Number.MAX_SAFE_INTEGER){t.bad=true;return false}
  if(!damage)return true;
  if(member!=null&&member!==false&&member!==0){t.team+=damage;if(!Number.isSafeInteger(Math.round(t.team)))t.bad=true;return !t.bad}
  t.player+=damage;if(!Number.isSafeInteger(Math.round(t.player))){t.bad=true;return false}
  const add=(id,n)=>{
    if(!(n>0))return;
    id=typeof id==="string"&&id?bounded(id):"unattributed";
    t.parts.set(id,(t.parts.get(id)||0)+n);
  };
  if(!Array.isArray(parts)){
    add(source,damage);return true;
  }
  if(parts.some(x=>!Array.isArray(x)||!Number.isFinite(x[1])||x[1]<0)){t.bad=true;return false}
  const values=new Map();
  for(const [id,n] of parts){const k=typeof id==="string"&&id?bounded(id):"unattributed";values.set(k,(values.get(k)||0)+n)}
  const total=[...values.values()].reduce((a,b)=>a+b,0),excess=Math.max(0,total-damage);
  let known=0;
  for(const [id,n] of values){const portion=Math.max(0,Math.min(damage-known,n-excess));add(id,portion);known+=portion}
  add("unattributed",damage-known);
  return true;
}
function localMvpOutcome(game,t,won,plan){
  const reject=reason=>{game.localMvpLearningStatus=reason;return null};
  const run=t.run,actualWon=run.over?.()==="defeated"&&run.ended==="defeated";
  // Timeout events may surface a native won flag before the local result is
  // normalized. Accept only a definite final local result and its agreed flag.
  if(typeof won!=="boolean"||won!==actualWon||!actualWon&&!["dead","time"].includes(run.ended))return reject("結果未確定");
  if(typeof game.player?.dead!=="boolean"||!actualWon&&run.ended==="dead"&&!game.player.dead||
    !actualWon&&run.ended==="time"&&game.player.dead)return reject("死亡或逾時狀態不一致");
  const end=actualWon?run.victoryGameSeconds:game.time,time=end-t.start;
  if(!Number.isFinite(time)||time<30||time>86400||t.bad||!(t.player>0))return reject("戰鬥時間或個人王傷不足");
  const deity=game.runItems?.skillDeity?.();
  if(!Array.isArray(game.slots)||game.slots.length!==plan.skills.length||
    new Set(game.slots).size!==game.slots.length||!plan.skills.every(id=>game.slots.includes(id))||
    deity?.item!==plan.deity||!Array.isArray(deity.vals)||!deity.vals.length)return reject("實際技能／神祇未達所選配置");
  const max=game.perksMax?.revive,left=game.perksLeft?.revive;
  if(!Number.isSafeInteger(game.revivesUsed)||game.revivesUsed<0||
    max!=null&&(!Number.isSafeInteger(max)||max<0)||left!=null&&(!Number.isSafeInteger(left)||left<0)||
    (max==null)!==(left==null)||max!=null&&left>max)return reject("復活或隊友遙測不完整");
  const revives=game.revivesUsed+(max??0)-(left??0),deaths=Math.max(revives+Number(game.player.dead),game.deaths??game.deathCount??0);
  const allyDown=rangeAllyDown(game),sum=[...t.parts.values()].reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(revives)||!Number.isSafeInteger(deaths)||revives<0||deaths<0||allyDown===null||
    Math.abs(sum-t.player)>Math.max(.001,t.player*1e-9))return reject("傷害或生存遙測不完整");
  const sorted=[...t.parts].sort((a,b)=>b[1]-a[1]);
  const r={at:Date.now(),win:Number(actualWon),time:Math.round(time),dps:Math.round(t.player/time),kills:Number(actualWon),
    deaths,revives,shield:0,allyDown,top:sorted.slice(0,4).map(([id,n])=>[id,Math.floor(n/t.player*100)]),
    bossDamage:t.player,squadDamage:t.team,unattributed:t.parts.get("unattributed")||0,bossKey:t.bossKey,localMvp:true,evidenceRun:t.runToken,
    ...(t.token?{trial:t.token}:{})};
  if(!validLocalMvpSample(r,t.bossKey))return reject("原生王戰樣本格式不合格");game.localMvpLearningStatus="本場王戰有效證據";return r;
}
function validLocalMvpSample(r,bossKey){
  return validGemSample(r)&&r.localMvp===true&&r.bossKey===bossKey&&hash16(r.evidenceRun)&&Number.isFinite(r.bossDamage)&&r.bossDamage>0&&
    Number.isFinite(r.squadDamage)&&r.squadDamage>=0&&Number.isFinite(r.unattributed)&&r.unattributed>=0&&r.unattributed<=r.bossDamage&&r.kills===r.win;
}
export function settleLocalMvpLearning(game,hero,won,{fixed=false,plan,environment,config,ruleset,storage,deferDone=false,autonomousTrial}={}){
  const t=localMvpRuns.get(game);
  if(!t||t.done||hero?.id!==t.id)return null;
  if(!deferDone)t.done=true;
  const d=read(storage);
  let g=d.gemGroups.find(x=>x.key===t.key);
  if(!g){g={key:t.key,id:t.id,mode:"boss",stage:t.stage,bossKey:t.bossKey,localMvp:true,build:t.build,context:t.context,ruleset:t.ruleset,samples:[]};d.gemGroups.push(g)}
  // A retried durable settlement may replay preparation, but a persisted
  // native run token may never count twice toward the five-run proof.
  if(g.lastRun===t.runToken||g.samples.some(r=>r.evidenceRun===t.runToken))return null;
  g.lastRun=t.runToken;g.at=Date.now();
  const current=fixed&&actualLocalMvp(game)===t.run&&environment===t.environment&&config===t.config&&ruleset===t.ruleset&&
    localMvpGemContext({bossKey:t.bossKey,balance:t.run.balance,plan,difficulty:game.difficulty,soloSquad:game.soloSquad},{environment,config,ruleset})===t.context&&
    exactGemBuild(hero,t.focus,t.deity)===t.build;
  const sample=current?localMvpOutcome(game,t,won,plan):null;
  if(!current)game.localMvpLearningStatus="結算機體／隊伍／技能條件已變更";
  if(sample&&deferDone===true)Object.assign(sample,nativeTrialScope(t.autoBegun,autonomousTrial));
  if(!sample){
    // A native RNG miss is not evidence for the planned treatment; retain the prior
    // complete five-run memory block for this exact context instead of forgetting it.
    // All other integrity mismatches still invalidate the group and receipt.
    const drawMiss=current&&game.localMvpLearningStatus==="實際技能／神祇未達所選配置";
    if(!drawMiss)g.samples=[];g.invalid=true;if(t.autoToken)rememberAutonomousProof(d,t.id,t.autoToken,t.autoBegun,autonomousTrial,t.build,t.context,null);write(d,storage);return null
  }
  t.teamAttested=deferDone===true&&sameLeijiSnapshot(t.autoBegun,autonomousTrial)&&!t.autoBegun.manualOverride&&!t.autoBegun.locked&&t.teamBuild===teamBuildSignature(hero,plan,environment,ruleset);
  delete g.invalid;g.samples.push(sample);g.samples=memoryBlocks(g.samples);
  if(t.autoToken)rememberAutonomousProof(d,t.id,t.autoToken,t.autoBegun,autonomousTrial,t.build,t.context,deferDone===true?sample:null);
  return write(d,storage)?sample:null;
}

function remember(d,run,r,game){
  let g=d.groups.find(g=>g.key===run.key);
  if(!g){g={key:run.key,id:run.id,job:run.flow.job,mode:run.flow.mode,stage:run.stage,stageTitle:run.stageTitle,samples:[],at:0};d.groups.push(g)}
  g.lastRun=run.runToken;g.at=Date.now();attachGemProof(g,run,r,game);g.samples.push(r);g.samples=memoryBlocks(g.samples);if(Number.isInteger(g.gemCount))g.gemCount=Math.min(g.gemCount,g.samples.length);
  return g;
}
function swapDraft(hero,trial,id,api){
  const prior=currentCard(hero,trial);
  if(prior===id)return {inventory:hero.inventory,cards:hero.cards};
  if(![trial.a,trial.b].includes(prior)||!(hero.cards?.[id]>0)||!api.legal?.(hero,trial,id))return null;
  const index=hero.inventory.findIndex(i=>i.uid===trial.uid),item=hero.inventory[index];
  if(index<0||!item||item.cards[trial.index]!==prior)return null;
  const copy={...hero,cards:{...hero.cards},inventory:hero.inventory.slice()};
  copy.inventory[index]={...item,cards:item.cards.slice()};
  if(api.socketCard(copy,trial.uid,trial.index,id)||copy.inventory[index].cards[trial.index]!==id)return null;
  // Swap must exactly conserve both physical cards, and never touch other inventory.
  if((copy.cards[prior]||0)!==(hero.cards[prior]||0)+1||(copy.cards[id]||0)!==(hero.cards[id]||0)-1)return null;
  return {inventory:copy.inventory,cards:copy.cards};
}
function canNext(game,won){
  const s=game._m7Q,p=s?.plan;
  return !!p&&!s.hit&&s.round<p.rounds&&
    !p.route?.length&&!p.remaining?.length&&!p.hunts?.length&&!p.targets?.length&&!p.goal&&!p.minutes&&!p.deadline&&!p.until&&
    !(p.losses&&!won&&(p.fails||0)+1>=p.losses);
}
function result(d,t,status){
  d.results.unshift({id:t.hero,stage:t.stage,stageTitle:t.stageTitle,mode:t.mode,pair:t.pair,slot:t.slot,index:t.index,uid:t.uid,itemId:t.itemId,anchor:t.anchor,plan:t.plan,control:t.control,squad:t.squad,environment:t.environment,config:t.config,ruleset:t.ruleset,a:t.a,b:t.b,an:t.an,bn:t.bn,status,
    aSamples:t.as.length,bSamples:t.bs.length,at:Date.now(),aWins:avg(t.as,"win"),bWins:avg(t.bs,"win"),
    aDeaths:avg(t.as,"deaths"),bDeaths:avg(t.bs,"deaths"),aTime:median(t.as,"time"),bTime:median(t.bs,"time"),
    aDps:median(t.as,"dps"),bDps:median(t.bs,"dps")});
}
// Called once from the ordinary game settlement, immediately before its existing
// character/stash save. No extra save, cloud checkpoint, gear issue, craft or API.
export function settleLocalLearning(game,hero,won,api,{storage,enabled=true,deferDone=false,gemEnvironment,nativeOutcome}={}){
  const run=runs.get(game);
  if(!run||run.id!==hero?.id||run.done||!game._m7Q)return null;
  if(!deferDone)run.done=true;
  const d=read(storage);
  // The game transaction may discard an overlay after a failed write and
  // replay this same run, but a committed token must never count/swap twice.
  if(d.groups.some(g=>g.key===run.key&&g.lastRun===run.runToken)||
    d.gemGroups.some(g=>g.key===run.gemV2?.key&&(g.lastRun===run.runToken||g.samples.some(x=>x.evidenceRun===run.runToken))))return null;
  const r=sample(game,won);
  gemGroup(d,run,hero,r,game,gemEnvironment,nativeOutcome,deferDone);
  const obsolete=d.trials[hero.id];
  if(fixedRaidAccessoryTrial(obsolete)){
    // Do not restore a legacy socket into a newly fixed raid configuration.
    // The ordinary managed loadout pass reconciles the cards from owned stock.
    result(d,obsolete,"cancelled");delete d.trials[hero.id];write(d,storage);
  }
  if(!r){
    if(run.gemBuild){
      let g=d.groups.find(g=>g.key===run.key);
      if(!g){g={key:run.key,id:run.id,job:run.flow.job,mode:run.flow.mode,stage:run.stage,stageTitle:run.stageTitle,samples:[],at:0};d.groups.push(g)}
      g.lastRun=run.runToken;g.at=Date.now();attachGemProof(g,run,null,game);write(d,storage);
    }else if(run.gemV2)write(d,storage);
    const t=d.trials[hero.id];
    if(t&&run.trial===t.id&&run.variant==="B"&&matches(hero,t,game._m7Q.plan,game.difficulty,game.stageId)){
      const draft=swapDraft(hero,t,t.a,api);
      if(draft&&write(d,storage)){hero.inventory=draft.inventory;hero.cards=draft.cards}
    }
    return null;
  }
  const g=remember(d,run,r,game);let t=d.trials[hero.id],next=null,status="";
  const exact=hero.level===run.level&&hero.jobLevel===run.jobLevel&&heroKey(hero)===run.gear&&
    planKey(game._m7Q.plan,game.difficulty,game.stageId)===run.plan;
  const active=t&&run.trial===t.id&&matches(hero,t,game._m7Q.plan,game.difficulty,game.stageId)&&
    t.environment===run.environment&&t.squad===run.squad&&t.config===run.config&&t.ruleset===run.ruleset;
  if(t&&active&&exact){
    if(api.manualChanged?.(hero,game)){
      result(d,t,"changed");delete d.trials[hero.id];write(d,storage);return null;
    }
    (run.variant==="B"?t.bs:t.as).push(r);t.as=t.as.slice(-MAX_SAMPLES);t.bs=t.bs.slice(-MAX_SAMPLES);
    if(!enabled||!d.settings[hero.id])status="cancelled";
    else if(stopWorst(t.as,t.bs))status="reject";
    else{
      const decision=compareLocalTrials(t.as,t.bs,run.flow.mode);
      if(decision!=="more")status=decision;
    }
    if(status)next=status==="accept"?t.b:t.a;
    else if(!canNext(game,won))next=t.a; // leave baseline equipped when stopping naturally
    else next=run.variant==="A"?t.b:t.a;
    const draft=swapDraft(hero,t,next,api);
    if(!draft){t.blocked=true;write(d,storage);return null} // inventory changed; never create a missing card
    delete t.blocked;
    if(status){result(d,t,status);delete d.trials[hero.id]}
    if(write(d,storage)){hero.inventory=draft.inventory;hero.cards=draft.cards;return status||"trial"}
    return null;
  }
  // A manual gear, skill, level or team change must never be overwritten.
  if(t){
    if((currentCard(hero,t)!==t.a&&currentCard(hero,t)!==t.b||heroKey(hero,t)!==t.anchor)||
       t.stage===run.stage&&t.plan===run.plan&&(t.squad!==run.squad||t.config!==run.config||t.environment!==run.environment||t.ruleset!==run.ruleset)){
       result(d,t,"changed");delete d.trials[hero.id];
    }
    write(d,storage);return null;
  }
  if(!enabled||!d.settings[hero.id]||d.gemTrials[hero.id]||d.rangeTrials[hero.id]||d.autonomousTrials[hero.id]||!exact||!canNext(game,won)||g.samples.length<MIN_RUNS||!api.managed?.(hero,game)){
    write(d,storage);return null;
  }
  const rejected=new Set(d.results.filter(x=>x.id===hero.id).map(x=>x.pair));
  const pairKey=proposal=>hash([hero.id,run.flow.job,run.flow.mode,run.stage,run.plan,run.squad,run.environment,run.config,run.ruleset,heroKey(hero,proposal),proposal.slot,proposal.index,[proposal.a,proposal.b].sort((a,b)=>a-b)]);
  const option=api.choose?.(hero,run.flow,g.samples,proposal=>{
    const pair=pairKey(proposal);
    return !rejected.has(pair);
  });
  if(!option){write(d,storage);return null}
  const pair=pairKey(option);
  t={...option,an:bounded(option.an),bn:bounded(option.bn),pair,id:pair,hero:hero.id,mode:run.flow.mode,stage:run.stage,stageTitle:run.stageTitle,plan:run.plan,control:run.control,squad:run.squad,environment:run.environment,config:run.config,ruleset:run.ruleset,
    anchor:heroKey(hero,option),as:g.samples.slice(-MIN_RUNS),bs:[]};
  const draft=swapDraft(hero,t,t.b,api);
  if(!draft){write(d,storage);return null}
  d.trials[hero.id]=t;
  if(!write(d,storage))return null;
  hero.inventory=draft.inventory;hero.cards=draft.cards;return "trial";
}
export function localLearningSummary(id,storage){
  const d=read(storage),groups=d.groups.filter(g=>g.id===id&&g.samples.length).sort((a,b)=>b.at-a.at);
  return {enabled:d.settings[id]===true,bytes:size(JSON.stringify(d)),groups:groups.slice(0,5).map(g=>({stage:g.stage,stageTitle:g.stageTitle||g.stage,mode:g.mode,n:g.samples.length,
    wins:avg(g.samples,"win"),deaths:avg(g.samples,"deaths"),revives:avg(g.samples,"revives"),shield:avg(g.samples,"shield"),
    dps:median(g.samples,"dps"),time:median(g.samples,"time"),top:g.samples.at(-1)?.top||[],loss:g.samples.at(-1)?.loss||[]})),
    trial:d.trials[id]??null,gemTrial:d.gemTrials[id]??null,results:d.results.filter(r=>r.id===id).slice(0,5)};
}

// A user-initiated, read-only export of the selected character's analysis.
// No inventory, personal identifier, save payload or cloud operation.
export function localLearningEvidence(id,storage){
  const d=read(storage),tokens=new Map();
  const trialLabel=token=>{if(!token)return undefined;if(!tokens.has(token))tokens.set(token,"trial-"+(tokens.size+1));return tokens.get(token)};
  const gemGroups=d.gemGroups.filter(g=>g.id===id).map(g=>({
    mode:g.mode,stage:g.stage,bossKey:g.bossKey,localMvp:g.localMvp,ruleset:g.ruleset,contextHash:g.context,buildHash:g.build,focus:g.focus,deity:g.deity,invalid:!!g.invalid,at:g.at,
    samples:g.samples.map(({at,win,time,dps,kills,deaths,revives,shield,allyDown,top,bossDamage,squadDamage,unattributed,trial,nativeExact,protectedEvidence,accountScope,commonScope,elapsed,loot,lootUnit,shieldSeen})=>({at,win,time,dps,kills,deaths,revives,shield,allyDown,top,bossDamage,squadDamage,unattributed,nativeExact,protectedEvidence:protectedEvidence===true,scopeVerified:hash16(accountScope)&&hash16(commonScope),elapsed,loot,lootUnit,shieldSeen,trialGroup:trialLabel(trial)}))
  }));
  const t=d.gemTrials[id],gemTrial=t?{mode:t.mode,stage:t.stage,slot:t.slot,index:t.index,base:t.base,key:t.key,status:t.status,startedAt:t.startedAt,acceptedAt:t.acceptedAt,contextHash:t.context,candidateBuildHash:t.build,focus:t.focus,deity:t.deity,defensiveBenefit:t.defensiveBenefit,trialGroup:trialLabel(t.token)}:null;
  // Diagnostic exports remain read-only and device-local, and deliberately
  // omit account IDs, native run tokens, inventory UIDs and restoration refs.
  const active=d.autonomousTrials[id],autonomousTrial=active?{type:active.type,status:active.status,mode:active.after.mode,stage:active.after.stage,startedAt:active.startedAt,acceptedAt:active.acceptedAt??null,baselineCount:active.baseline.length,sampleCount:active.samples.length,confirmationCount:active.confirmations?.length??0,trialGroup:trialLabel(active.token)}:null;
  const autonomousHistory=(d.autonomousHistory??[]).filter(r=>r.hero===id).map(({type,outcome,reason,at})=>({type,outcome,reason,at}));
  return {gemEvidenceVersion:2,gemGroups,gemTrial,autonomousTrial,autonomousHistory,groups:d.groups.filter(g=>g.id===id).map(({key,job,mode,stage,stageTitle,samples,at})=>({key,job,mode,stage,stageTitle,samples,at})),
    results:d.results.filter(r=>r.id===id).map(({stage,stageTitle,mode,slot,index,a,b,status,aSamples,bSamples,aWins,bWins,aDeaths,bDeaths,aTime,bTime,aDps,bDps,at})=>({stage,stageTitle,mode,slot,index,a,b,status,aSamples,bSamples,aWins,bWins,aDeaths,bDeaths,aTime,bTime,aDps,bDps,at}))};
}
