// Device-only learning. This key is deliberately outside cloud-profile and
// save-transfer namespaces. Never write game saves, send requests or call an AI API here.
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
const blank=()=>({v:VERSION,settings:{},groups:[],trials:{},rangeTrials:{},results:[]});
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
    return d;
  }catch{return blank()}
}
function write(d,storage){
  try{
    d.groups=d.groups.filter(g=>obj(g)&&Array.isArray(g.samples)).sort((a,b)=>b.at-a.at).slice(0,MAX_GROUPS);
    d.results=d.results.filter(obj).sort((a,b)=>b.at-a.at).slice(0,MAX_RESULTS);
    for(const g of d.groups)g.samples=g.samples.slice(-MAX_SAMPLES);
    let value=JSON.stringify(d);
    while(size(value)>LOCAL_LEARNING_MAX&&d.groups.length){d.groups.pop();value=JSON.stringify(d)}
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
      (i.cards||[]).map((c,n)=>skip?.slot===slot&&skip.index===n?"trial":c),i.jewels||[]];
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
export function hasLocalPending(id,storage){return !!read(storage).trials[id]}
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
export function beginLocalLearning(game,hero,flow,{enabled=true,storage,build,environment="",config="",stageTitle="",ruleset=""}={}){
  if(!enabled||!game?._m7Q||!hero?.id||game.time>.1||!["clear","boss","raid"].includes(flow?.mode)||!flow?.job)return;
  const session=game._m7Q,stage=game.stageId,plan=planKey(session.plan,game.difficulty,stage),control=planKey(session.plan,{},stage),squad=squadKey(game);
  const d=read(storage),trial=d.trials[hero.id],gear=heroKey(hero);
  const key=hash([hero.id,flow.job,flow.mode,stage,plan,squad,gear,environment,config,ruleset]);
  const gemScope=abbeyRangeGemProfile(flow.mode,stage,session.plan?.focus);
  const gemMeta=gemScope?{gemBuild:gemBuildKey(hero,session.plan.focus,session.plan.deity),gemContext:rangeGemContext(game,{environment,config,ruleset}),
    gemTier:game.difficulty?.raid??null,gemDistance:session.plan?.distance??"auto",gemConfig:config,gemRuleset:ruleset}:{};
  runs.set(game,{id:hero.id,flow,stage,stageTitle:bounded(stageTitle||stage),plan,control,squad,gear,environment,config,ruleset,key,build,round:session.round,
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
export function settleLocalLearning(game,hero,won,api,{storage,enabled=true,deferDone=false}={}){
  const run=runs.get(game);
  if(!run||run.id!==hero?.id||run.done||!game._m7Q)return null;
  if(!deferDone)run.done=true;
  const d=read(storage),r=sample(game,won);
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
    }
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
  if(!enabled||!d.settings[hero.id]||!exact||!canNext(game,won)||g.samples.length<MIN_RUNS||!api.managed?.(hero,game)){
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
    trial:d.trials[id]??null,results:d.results.filter(r=>r.id===id).slice(0,5)};
}

// A user-initiated, read-only export of the selected character's analysis.
// No inventory, personal identifier, save payload or cloud operation.
export function localLearningEvidence(id,storage){
  const d=read(storage);
  return {groups:d.groups.filter(g=>g.id===id).map(({key,job,mode,stage,stageTitle,samples,at})=>({key,job,mode,stage,stageTitle,samples,at})),
    results:d.results.filter(r=>r.id===id).map(({stage,stageTitle,mode,slot,index,a,b,status,aSamples,bSamples,aWins,bWins,aDeaths,bDeaths,aTime,bTime,aDps,bDps,at})=>({stage,stageTitle,mode,slot,index,a,b,status,aSamples,bSamples,aWins,bWins,aDeaths,bDeaths,aTime,bTime,aDps,bDps,at}))};
}
