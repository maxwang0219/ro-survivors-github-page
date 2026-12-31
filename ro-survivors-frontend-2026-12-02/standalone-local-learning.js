// Device-only learning. This key is deliberately outside cloud-profile and
// save-transfer namespaces. Never write game saves, send requests or call an AI API here.
import {BOSSES,WORLD_BOSS_PACE} from "./standalone-world-boss-protocol.js";
export const LOCAL_LEARNING_KEY="ro.device.ai-learning.v1";
export const LOCAL_LEARNING_MAX=96*1024;
const VERSION=1,MAX_GROUPS=120,MAX_SAMPLES=6,MAX_RESULTS=36,MIN_RUNS=3;
const runs=new WeakMap();
const storageOf=storage=>storage??globalThis.localStorage;
const bounded=(value,max=64)=>String(value??"").slice(0,max);
const num=(v,max=1e12)=>Number.isFinite(v)?Math.max(0,Math.min(max,v)):0;
const int=(v,max=1e12)=>Math.round(num(v,max));
const size=text=>new TextEncoder().encode(text).length;
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const gemSlots=new Set(["weapon","shield","head_top","head_mid","head_low","armor","garment","shoes","acc1","acc2"]);
const safeId=id=>typeof id==="string"&&/^[\w-]{1,80}$/.test(id)&&!["__proto__","constructor","prototype"].includes(id);
const hash16=x=>typeof x==="string"&&/^[0-9a-f]{16}$/.test(x);
const gemKey=x=>typeof x==="string"&&x.length<=100&&/^(?:[ogb]\.[\w]+|r\.[\w]+|y\.[\w]+\.[\w]+)\.4$/.test(x);
const gemLocked=item=>!!(item?.locked||item?.socketLocked||item?.jewelLocked||item?.gemLocked);
const recentAt=at=>Number.isFinite(at)&&at>0&&at<=Date.now()&&Date.now()-at<7*864e5;
const blank=()=>({v:VERSION,settings:{},groups:[],trials:{},rangeTrials:{},gemGroups:[],gemTrials:{},results:[]});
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
    return d;
  }catch{return blank()}
}
function write(d,storage){
  try{
    d.groups=d.groups.filter(g=>obj(g)&&Array.isArray(g.samples)).sort((a,b)=>b.at-a.at).slice(0,MAX_GROUPS);
    d.results=d.results.filter(obj).sort((a,b)=>b.at-a.at).slice(0,MAX_RESULTS);
    for(const g of d.groups)g.samples=g.samples.slice(-MAX_SAMPLES);
    d.gemGroups=(d.gemGroups||[]).filter(g=>obj(g)&&Array.isArray(g.samples)).sort((a,b)=>b.at-a.at).slice(0,MAX_GROUPS);
    for(const g of d.gemGroups)g.samples=g.samples.slice(-MAX_SAMPLES);
    let value=JSON.stringify(d);
    while(size(value)>LOCAL_LEARNING_MAX&&(d.groups.length||d.gemGroups.length)){
      if(!d.groups.length||d.gemGroups.length&&d.gemGroups.at(-1).at<d.groups.at(-1).at)d.gemGroups.pop();else d.groups.pop();
      value=JSON.stringify(d);
    }
    while(size(value)>LOCAL_LEARNING_MAX&&d.results.length){d.results.pop();value=JSON.stringify(d)}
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
export function hasLocalPending(id,storage){const d=read(storage);return !!(d.trials[id]||d.rangeTrials[id]||d.gemTrials[id])}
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
export function beginLocalLearning(game,hero,flow,{enabled=true,storage,build,environment="",gemEnvironment,config="",stageTitle="",ruleset=""}={}){
  if(!enabled||!game?._m7Q||!hero?.id||game.time>.1||!["clear","boss","raid"].includes(flow?.mode)||!flow?.job)return;
  const session=game._m7Q,stage=game.stageId,plan=planKey(session.plan,game.difficulty,stage),control=planKey(session.plan,{},stage),squad=squadKey(game);
  const d=read(storage),trial=d.trials[hero.id],gear=heroKey(hero);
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
  const gemToken=gemTrial&&gemTrial.context===gemContext&&gemTrial.build===gemBuild&&matchesGemReceipt(hero,gemTrial,gemTrial.key)?gemTrial.token:null;
  const gemV2=gemBuild?{key:hash([hero.id,flow.job,flow.mode,stage,gemBuild,gemContext]),build:gemBuild,context:gemContext,focus:session.plan.focus,deity:session.plan.deity}:null;
  runs.set(game,{id:hero.id,flow,stage,stageTitle:bounded(stageTitle||stage),plan,control,squad,gear,environment,gemEnvironment,gemV2,gemToken,config,ruleset,key,build,round:session.round,
    level:hero.level,jobLevel:hero.jobLevel,...gemMeta,
    ...(matches(hero,trial,session.plan,game.difficulty,stage)&&trial.squad===squad&&trial.environment===environment&&trial.config===config&&trial.ruleset===ruleset?
      {trial:trial.id,variant:currentCard(hero,trial)===trial.b?"B":"A"}:{})});
}
export function localRunBuild(game){return runs.get(game)?.build}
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
  group.gemCount=Math.min(MAX_SAMPLES,(group.gemCount||0)+1);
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
    if(!d.rangeTrials[hero.id]&&Object.keys(d.rangeTrials).length>=32)return false;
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
function exactGemBuild(hero,focus,deity,skip){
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
function validGemSample(r){
  return obj(r)&&Number.isFinite(r.at)&&r.at>0&&[0,1].includes(r.win)&&Number.isFinite(r.time)&&r.time>=30&&
    Number.isFinite(r.dps)&&r.dps>0&&Number.isSafeInteger(r.kills)&&r.kills>=0&&
    [r.deaths,r.revives,r.shield,r.allyDown].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000)&&
    (!r.trial||hash16(r.trial))&&Array.isArray(r.top)&&r.top.every(x=>Array.isArray(x)&&typeof x[0]==="string"&&Number.isSafeInteger(x[1])&&x[1]>=0&&x[1]<=100);
}
const cleanGemSample=r=>validGemSample(r)&&r.win===1&&!r.deaths&&!r.revives&&!r.shield&&!r.allyDown;
function gemGroup(d,run,hero,r,game,observedEnvironment){
  const v=run.gemV2;if(!v)return;
  let g=d.gemGroups.find(x=>x.key===v.key);
  if(!g){g={...v,id:run.id,mode:run.flow.mode,stage:run.stage,samples:[]};d.gemGroups.push(g)}
  g.at=Date.now();
  const allyDown=rangeAllyDown(game);
  const knownDamage=game.dmgLog instanceof Map&&game.dmgLog.size>0&&[...game.dmgLog.values()].every(m=>m instanceof Map&&[...m.values()].every(n=>Number.isFinite(n)&&n>=0));
  const valid=r&&knownDamage&&Number.isSafeInteger(game.kills)&&game.kills>=0&&typeof game.player?.dead==="boolean"&&
    (run.flow.mode!=="raid"||game.raid&&Number.isSafeInteger(game.raid.teamShieldMiss))&&
    allyDown!==null&&exactGemBuild(hero,v.focus,v.deity)===v.build&&
    observedEnvironment===run.gemEnvironment&&gemEvidenceContext(game,{environment:observedEnvironment,config:run.config,ruleset:run.ruleset})===v.context;
  const sample=valid?{...r,at:g.at,allyDown,...(run.gemToken?{trial:run.gemToken}:{})}:null;
  if(!validGemSample(sample)){g.samples=[];g.invalid=true;return}
  delete g.invalid;g.samples.push(sample);g.samples=g.samples.slice(-MAX_SAMPLES);
}
export function localGemEvidence(hero,{mode,stage,focus,deity,context}={},storage){
  if(!safeId(hero?.id)||!["clear","raid","boss"].includes(mode)||typeof stage!=="string"||!hash16(context))return [];
  const build=exactGemBuild(hero,focus,deity);if(!build)return [];
  const bossKey=stage.startsWith("local-mvp:")?stage.slice("local-mvp:".length):null;
  if(bossKey&&(mode!=="boss"||localMvpEvidenceStage(bossKey)!==stage))return [];
  return read(storage).gemGroups.filter(g=>g.id===hero.id&&g.mode===mode&&g.stage===stage&&g.build===build&&
    g.context===context&&recentAt(g.at)&&(!bossKey||g.localMvp===true&&g.bossKey===bossKey&&g.samples.every(r=>validLocalMvpSample(r,bossKey))))
    .sort((a,b)=>b.at-a.at).map(g=>({context:g.context,at:g.at,invalid:g.invalid===true,samples:g.samples.slice(-MAX_SAMPLES)}));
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
  if(move.gemAction!=="start"||t||d.trials[hero.id]||d.rangeTrials[hero.id]||Object.keys(d.gemTrials).length>=32||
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
  if(!stage||!b||!plan||plan.stage!==stage&&plan.stage!==BOSSES[bossKey].stage||!obj(difficulty)||difficulty.pace!==WORLD_BOSS_PACE||difficulty.raid!=null||difficulty.easy===1||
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
export function beginLocalMvpLearning(game,hero,{fixed=false,plan,environment,config,ruleset,storage}={}){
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
    environment,config,ruleset,token,start:game.time,player:0,team:0,parts:new Map(),bad:false,
    runToken:hash([hero.id,stage,game.time,Date.now(),Math.random()])});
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
  const run=t.run,actualWon=run.over?.()==="defeated"&&run.ended==="defeated";
  // Timeout events may surface a native won flag before the local result is
  // normalized. Accept only a definite final local result and its agreed flag.
  if(typeof won!=="boolean"||won!==actualWon||!actualWon&&!["dead","time"].includes(run.ended))return null;
  if(typeof game.player?.dead!=="boolean"||!actualWon&&run.ended==="dead"&&!game.player.dead||
    !actualWon&&run.ended==="time"&&game.player.dead)return null;
  const end=actualWon?run.victoryGameSeconds:game.time,time=end-t.start;
  if(!Number.isFinite(time)||time<30||time>86400||t.bad||!(t.player>0))return null;
  const deity=game.runItems?.skillDeity?.();
  if(!Array.isArray(game.slots)||game.slots.length!==plan.skills.length||
    new Set(game.slots).size!==game.slots.length||!plan.skills.every(id=>game.slots.includes(id))||
    deity?.item!==plan.deity||!Array.isArray(deity.vals)||!deity.vals.length)return null;
  const max=game.perksMax?.revive,left=game.perksLeft?.revive;
  if(!Number.isSafeInteger(game.revivesUsed)||game.revivesUsed<0||
    max!=null&&(!Number.isSafeInteger(max)||max<0)||left!=null&&(!Number.isSafeInteger(left)||left<0)||
    (max==null)!==(left==null)||max!=null&&left>max)return null;
  const revives=game.revivesUsed+(max??0)-(left??0),deaths=Math.max(revives+Number(game.player.dead),game.deaths??game.deathCount??0);
  const allyDown=rangeAllyDown(game),sum=[...t.parts.values()].reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(revives)||!Number.isSafeInteger(deaths)||revives<0||deaths<0||allyDown===null||
    Math.abs(sum-t.player)>Math.max(.001,t.player*1e-9))return null;
  const sorted=[...t.parts].sort((a,b)=>b[1]-a[1]);
  const r={at:Date.now(),win:Number(actualWon),time:Math.round(time),dps:Math.round(t.player/time),kills:Number(actualWon),
    deaths,revives,shield:0,allyDown,top:sorted.slice(0,4).map(([id,n])=>[id,Math.floor(n/t.player*100)]),
    bossDamage:t.player,squadDamage:t.team,unattributed:t.parts.get("unattributed")||0,bossKey:t.bossKey,localMvp:true,evidenceRun:t.runToken,
    ...(t.token?{trial:t.token}:{})};
  return validLocalMvpSample(r,t.bossKey)?r:null;
}
function validLocalMvpSample(r,bossKey){
  return validGemSample(r)&&r.localMvp===true&&r.bossKey===bossKey&&hash16(r.evidenceRun)&&Number.isFinite(r.bossDamage)&&r.bossDamage>0&&
    Number.isFinite(r.squadDamage)&&r.squadDamage>=0&&Number.isFinite(r.unattributed)&&r.unattributed>=0&&r.unattributed<=r.bossDamage&&r.kills===r.win;
}
export function settleLocalMvpLearning(game,hero,won,{fixed=false,plan,environment,config,ruleset,storage,deferDone=false}={}){
  const t=localMvpRuns.get(game);
  if(!t||t.done||hero?.id!==t.id)return null;
  if(!deferDone)t.done=true;
  const d=read(storage);
  let g=d.gemGroups.find(x=>x.key===t.key);
  if(!g){g={key:t.key,id:t.id,mode:"boss",stage:t.stage,bossKey:t.bossKey,localMvp:true,build:t.build,context:t.context,samples:[]};d.gemGroups.push(g)}
  // A retried durable settlement may replay preparation, but a persisted
  // native run token may never count twice toward the five-run proof.
  if(g.lastRun===t.runToken||g.samples.some(r=>r.evidenceRun===t.runToken))return null;
  g.lastRun=t.runToken;g.at=Date.now();
  const current=fixed&&actualLocalMvp(game)===t.run&&environment===t.environment&&config===t.config&&ruleset===t.ruleset&&
    localMvpGemContext({bossKey:t.bossKey,balance:t.run.balance,plan,difficulty:game.difficulty,soloSquad:game.soloSquad},{environment,config,ruleset})===t.context&&
    exactGemBuild(hero,t.focus,t.deity)===t.build;
  const sample=current?localMvpOutcome(game,t,won,plan):null;
  if(!sample){g.samples=[];g.invalid=true;write(d,storage);return null}
  delete g.invalid;g.samples.push(sample);g.samples=g.samples.slice(-MAX_SAMPLES);
  return write(d,storage)?sample:null;
}

function remember(d,run,r,game){
  let g=d.groups.find(g=>g.key===run.key);
  if(!g){g={key:run.key,id:run.id,job:run.flow.job,mode:run.flow.mode,stage:run.stage,stageTitle:run.stageTitle,samples:[],at:0};d.groups.push(g)}
  g.at=Date.now();attachGemProof(g,run,r,game);g.samples.push(r);g.samples=g.samples.slice(-MAX_SAMPLES);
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
export function settleLocalLearning(game,hero,won,api,{storage,enabled=true,deferDone=false,gemEnvironment}={}){
  const run=runs.get(game);
  if(!run||run.id!==hero?.id||run.done||!game._m7Q)return null;
  if(!deferDone)run.done=true;
  const d=read(storage),r=sample(game,won);
  gemGroup(d,run,hero,r,game,gemEnvironment);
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
      g.at=Date.now();attachGemProof(g,run,null,game);write(d,storage);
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
  if(!enabled||!d.settings[hero.id]||d.gemTrials[hero.id]||d.rangeTrials[hero.id]||!exact||!canNext(game,won)||g.samples.length<MIN_RUNS||!api.managed?.(hero,game)){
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
    mode:g.mode,stage:g.stage,bossKey:g.bossKey,localMvp:g.localMvp,contextHash:g.context,buildHash:g.build,focus:g.focus,deity:g.deity,invalid:!!g.invalid,at:g.at,
    samples:g.samples.map(({at,win,time,dps,kills,deaths,revives,shield,allyDown,top,bossDamage,squadDamage,unattributed,trial})=>({at,win,time,dps,kills,deaths,revives,shield,allyDown,top,bossDamage,squadDamage,unattributed,trialGroup:trialLabel(trial)}))
  }));
  const t=d.gemTrials[id],gemTrial=t?{mode:t.mode,stage:t.stage,slot:t.slot,index:t.index,base:t.base,key:t.key,status:t.status,startedAt:t.startedAt,acceptedAt:t.acceptedAt,contextHash:t.context,candidateBuildHash:t.build,focus:t.focus,deity:t.deity,defensiveBenefit:t.defensiveBenefit,trialGroup:trialLabel(t.token)}:null;
  return {gemEvidenceVersion:2,gemGroups,gemTrial,groups:d.groups.filter(g=>g.id===id).map(({key,job,mode,stage,stageTitle,samples,at})=>({key,job,mode,stage,stageTitle,samples,at})),
    results:d.results.filter(r=>r.id===id).map(({stage,stageTitle,mode,slot,index,a,b,status,aSamples,bSamples,aWins,bWins,aDeaths,bDeaths,aTime,bTime,aDps,bDps,at})=>({stage,stageTitle,mode,slot,index,a,b,status,aSamples,bSamples,aWins,bWins,aDeaths,bDeaths,aTime,bTime,aDps,bDps,at}))};
}
