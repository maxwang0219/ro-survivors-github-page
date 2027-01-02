// Only these records can cross devices. Never accept storage keys from the network.
const tools="ro.custom.tools.v1.", session="\u006c\u0065\u0069\u006a\u0069";
const names={squad:tools+"squad.",analysis:tools+"analysis.",flow:tools+"flow.",today:tools+"today.",wishes:tools+"wishes.",compare:tools+"compare.",combat:tools+"combat.",sets:tools+"sets.",skills:tools+"skills.",runs:tools+"runs.",
  plan:session+".plan.v1.",results:"ro.results.v2.",last:session+".lastTime.v1."};
const globals={favorites:tools+"favorites",rules:tools+"saleRules",labels:tools+"versionNames",sale:tools+"stageSale",targets:tools+"targets",learning:tools+"learning",loadoutCustom:"ro-survivors.loadout-custom.v1",artifactExchange:"ro-survivors.artifact-exchange.v1"};
const deviceFields=["catchUp","catchKey","oled","viewMode","guard","quiet","lite","awake"];
const fields=["slots5","hunts","rounds","stage","skills","focus","focusCap","deity","chest","targets","autoRevive","budget","route","goal","cut","strategy","distance","skipGreedyLoot","profiles","minutes","losses","quantity","until"];
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const validId=x=>typeof x==="string"&&/^[\w-]{1,40}$/.test(x);
const scalar=x=>typeof x==="string"||Number.isSafeInteger(x);
const count=x=>Number.isSafeInteger(x)&&x>=0;
const ids=save=>(save.data["ro-survivors.characters.v1"]??[]).map(c=>c.id).filter(validId).sort();
// Pack only the three preferences of the saved character's class. No equipment
// objects, inventory IDs, device locks or arbitrary localStorage keys travel.
const weaponClasses=new Map(Object.entries({
  knight:"lord_knight",crusader:"paladin",wizard:"high_wizard",sage:"professor",
  hunter:"sniper",priest:"high_priest",monk:"champion",assassin:"assassin_cross",
  rogue:"stalker",blacksmith:"whitesmith",alchemist:"creator",star_gladiator:"star_gladiator",
  soul_linker:"soul_linker",ninja:"ninja",gunslinger:"gunslinger"
}));
const weaponJobs=new Set([...weaponClasses.values(),"gypsy","clown"]);

// Retired preset migration. Never reinterpret combat samples as a different flow.
function cleanFlow(type,v){
  if(type==="flow"&&v?.mode==="hybrid")return null;
  if(type==="combat"&&Array.isArray(v))return v.filter(x=>x?.mode!=="hybrid");
  if(type==="analysis"&&Array.isArray(v))return v.filter(x=>!Array.isArray(x)||!/推圖打王兼顧|兼顧流|推圖 80%＋打王 20%/.test(x[3]));
  if(type==="recent"&&Array.isArray(v))return v.filter(x=>x?.kind!=="apply-builtin"||x.mode!=="hybrid");
  if(type==="squad"&&record(v)){
    const roster=a=>Array.isArray(a)?a.map(m=>m?.kit==="hybrid"?{...m,kit:"auto",manualKit:false}:m):a;
    const team={...v,members:roster(v.members)};
    if(record(v.manual))team.manual={...v.manual,members:roster(v.manual.members)};
    if(typeof team.context==="string"&&team.context.includes("hybrid"))delete team.context;
    return team;
  }
  return v;
}
export function retireMixedFlow(storage){
  if(!storage)return;
  const keys=Array.from({length:storage.length},(_,i)=>storage.key(i));
  for(const k of keys)try{
    if(!k)continue;
    if(k.startsWith(weaponPrefix)&&k.endsWith(".hybrid")&&k.split(".").length===6){storage.removeItem(k);continue}
    const type=k==="ro-survivors.loadout-recent.v1"?"recent":k.startsWith(session+".loadout.v1.")?"flow":
      ["flow","combat","squad","analysis"].find(t=>k.startsWith(names[t]));
    if(!type)continue;
    const raw=storage.getItem(k);
    if(!raw||!/hybrid|推圖打王兼顧|兼顧流|推圖 80%＋打王 20%/.test(raw))continue;
    const old=JSON.parse(raw),next=cleanFlow(type,old);
    if(next===null&&old?.mode==="hybrid")storage.removeItem(k);
    else if(JSON.stringify(next)!==JSON.stringify(old))storage.setItem(k,JSON.stringify(next));
  }catch{/* Keep malformed or inaccessible settings intact. */}
}

const weaponModes=["clear","boss","raid"];
const weaponPrefix="ro-survivors.weapon.v1.",handPrefix="ro-survivors.raid-weapon.v1.";
function weaponKeys(hero){
  const job=hero.job==="bard"?(hero.look?.gender==="f"?"gypsy":"clown"):
    weaponJobs.has(hero.advancedJob)?hero.advancedJob:weaponClasses.get(hero.job)??hero.job;
  if(!weaponJobs.has(job))return null;
  return weaponModes.map(mode=>job==="assassin_cross"&&mode==="raid"?handPrefix+hero.id:
    weaponPrefix+hero.id+"."+job+"."+mode);
}
// Shared with the NPC's dual-wield menu; every offered legal pair must be
// representable in the existing cloud weapons row.
export const FLOW_DUAL_WEAPON_IDS=Object.freeze([1135,1214,1216,1219,1222,1228,1234,13046,13420]);
const flowDualIds=new Set(FLOW_DUAL_WEAPON_IDS.map(String));
function validWeapon(key,v){
  if(v==="auto")return true;
  if(key.startsWith(handPrefix))return v==="katar"||v==="dual";
  if(/\.assassin_cross\.(clear|hybrid)$/.test(key)){
    if(typeof v!=="string")return false;
    const pair=v.split("-");
    return pair.length===2&&pair.every(id=>flowDualIds.has(id))||
      ["1265-1219","1265-1265"].includes(v); // Historical backups; NPC still checks actual legality.
  }
  return typeof v==="string"&&/^[1-9][0-9]{2,5}$/.test(v);
}
function entries(save){
  const all=Object.entries(globals).map(([type,key])=>[type,"",key]);
  for(const id of ids(save))for(const [type,prefix] of Object.entries(names))all.push([type,id,prefix+id]);
  for(const hero of [...(save.data["ro-survivors.characters.v1"]??[])].filter(h=>validId(h.id)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)){
    const keys=weaponKeys(hero);
    if(keys)all.push(["weapons",hero.id,keys]);
  }
  return all;
}
export function isProfileKey(k){
  if(k.startsWith(handPrefix))return validId(k.slice(handPrefix.length));
  if(k.startsWith(weaponPrefix)){
    const [id,job,mode,...rest]=k.slice(weaponPrefix.length).split(".");
    return !rest.length&&validId(id)&&weaponJobs.has(job)&&weaponModes.includes(mode)&&!(job==="assassin_cross"&&mode==="raid");
  }
  return Object.values(globals).includes(k)||Object.values(names).some(p=>k.startsWith(p)&&validId(k.slice(p.length)));
}
function validTeam(v){
  const roster=a=>Array.isArray(a)&&a.length<=4&&a.every(m=>record(m)&&validId(m.job)&&
    ["tank","heal","aid","cover","reserve","strike"].includes(m.role)&&(m.stance===undefined||typeof m.stance==="boolean")&&
    Object.keys(m).every(k=>["job","role","stance","kit","manualKit"].includes(k))&&
    (!m.kit||["auto","clear","hybrid","boss","raid","safe"].includes(m.kit))&&
    (m.manualKit===undefined||typeof m.manualKit==="boolean"));
  return record(v)&&Object.keys(v).every(k=>["strategy","enabled","count","stance","members","manual","autoJob","autoRole","autoTank","adapt","locks","context","reviewed"].includes(k))&&
    (!v.strategy||["auto","manual","safe","speed","balance","raid"].includes(v.strategy))&&
    typeof v.enabled==="boolean"&&count(v.count)&&v.count>=1&&v.count<=5&&roster(v.members)&&v.members.length>=v.count-1&&
    ["stance","autoJob","autoRole","autoTank","adapt"].every(k=>v[k]===undefined||typeof v[k]==="boolean")&&
    (v.manual===undefined||record(v.manual)&&Object.keys(v.manual).length===2&&typeof v.manual.stance==="boolean"&&roster(v.manual.members))&&
    (v.locks===undefined||Array.isArray(v.locks)&&v.locks.length<=4&&v.locks.every(b=>typeof b==="boolean"))&&
    (v.context===undefined||typeof v.context==="string"&&v.context.length<=512)&&
    (v.reviewed===undefined||count(v.reviewed));
}
function valid(type,v){
  if(type==="squad")return validTeam(v);
  if(type==="analysis")return Array.isArray(v)&&v.length<=200&&v.every(r=>Array.isArray(r)&&r.length===6&&
    count(r[0])&&count(r[1])&&count(r[2])&&r[1]<=r[2]&&r.slice(3).every(x=>typeof x==="string"))&&
    new TextEncoder().encode(JSON.stringify(v)).length<=12288;
  if(type==="flow")return record(v)&&Object.keys(v).length===2&&validId(v.jobId)&&["clear","hybrid","boss","raid"].includes(v.mode);
  if(type==="today")return record(v)&&/^\d{4}-\d{1,2}-\d{1,2}$/.test(v.day)&&["rounds","wins","seconds","idleMs","sales","relics","perfect","cards","mini","mvp"].every(k=>count(v[k]));
  if(type==="compare")return typeof v==="boolean";
  if(type==="learning")return typeof v==="boolean";
  if(type==="wishes")return Array.isArray(v)&&v.length<=30&&v.every(w=>record(w)&&count(w.id)&&typeof w.skill==="string"&&typeof w.attr==="string"&&count(w.min)&&w.min<=20);
  if(type==="favorites")return Array.isArray(v)&&v.every(scalar);
  if(type==="labels")return record(v)&&Object.entries(v).every(([k,x])=>/^\d+$/.test(k)&&typeof x==="string"&&x.length<=32);
  if(type==="rules")return record(v)&&(v.strict19===undefined||typeof v.strict19==="boolean")&&(v.t4Only===undefined||typeof v.t4Only==="boolean")&&(v.requirePair===undefined||typeof v.requirePair==="boolean")&&record(v.slots)&&Object.values(v.slots).every(x=>x===0||count(x)&&x>=15&&x<=20)&&
    [v.items,v.skills,v.pair].every(a=>Array.isArray(a)&&a.every(scalar))&&[0,1,2].includes(v.pair.length)&&(v.minRoll===undefined||[0,15,16,17,18,19,20].includes(v.minRoll))&&typeof v.perfect==="boolean"&&typeof v.foreign==="boolean";
  if(type==="combat")return Array.isArray(v)&&v.length<=30&&v.every(x=>record(x)&&Number.isFinite(x.dps)&&Array.isArray(x.sums)&&x.sums.every(r=>Array.isArray(r)&&typeof r[0]==="string"&&Number.isFinite(r[1]))&&
    (x.basicId===undefined||typeof x.basicId==="string"&&x.basicId.length<=64)&&
    (x.activeSkills===undefined||Array.isArray(x.activeSkills)&&x.activeSkills.length<=5&&x.activeSkills.every(id=>typeof id==="string"&&id.length<=64))&&
    (x.job===undefined||typeof x.job==="string"&&x.job.length<=40)&&(x.mode===undefined||typeof x.mode==="string"&&x.mode.length<=32)&&
    (x.build===undefined||typeof x.build==="string"&&/^[a-f0-9]{8}$/.test(x.build))&&(x.auto===undefined||typeof x.auto==="boolean")&&
    (x.distance===undefined||["auto","melee","ranged"].includes(x.distance))&&(x.squad===undefined||count(x.squad)&&x.squad>=1&&x.squad<=5)&&
    (x.kitLog===undefined||Array.isArray(x.kitLog)&&x.kitLog.length<=4&&x.kitLog.every(a=>Array.isArray(a)&&[6,9].includes(a.length)&&a.slice(0,3).every(validId)&&a.slice(3).every(count)))&&
    (x.teamMode===undefined||["auto","manual","safe","speed","balance","raid"].includes(x.teamMode))&&
    [x.allyDown,x.mvpSeconds,x.baseXP,x.salePoints,x.elapsed,x.shieldMiss].every(n=>n===undefined||count(n))&&
    [x.revives,x.deaths].every(n=>n===undefined||count(n)&&n<=100));
  if(type==="sale")return count(v)&&v>=15&&v<=20;
  if(type==="targets")return Array.isArray(v)&&v.every(scalar);
  if(type==="loadoutCustom")return record(v)&&Object.values(v).every(arr=>Array.isArray(arr)&&arr.length<=4&&arr.every(p=>p===null||record(p)));
  if(type==="artifactExchange")return record(v)&&count(v.merit)&&count(v.totalMerit)&&count(v.opened)&&count(v.misses)&&record(v.stock)&&record(v.forged)&&(v.equipped===null||count(v.equipped));
  if(type==="last")return typeof v==="string";
  if(!record(v))return false;
  if(type==="plan"){
    if(Object.hasOwn(v,"slots5")&&(!Array.isArray(v.slots5)||v.slots5.length>5||
      !v.slots5.every(x=>x===null||scalar(x))))return false;
    if(v.profiles&&(!record(v.profiles)||!Object.values(v.profiles).every(p=>record(p)&&Object.keys(p).every(k=>["slots5","skills","focus","focusCap","deity","chest","strategy","distance","skipGreedyLoot","targets"].includes(k))&&valid("plan",p))))return false;
    if(![v.minutes,v.losses,v.quantity,v.focusCap].every(n=>n==null||count(n))||v.distance!=null&&!["auto","melee","ranged"].includes(v.distance)||v.strategy!=null&&!["safe","crowd","boss"].includes(v.strategy)||v.until!=null&&typeof v.until!=="string")return false;
    if(v.hunts&&(!Array.isArray(v.hunts)||v.hunts.length>20||!v.hunts.every(q=>record(q)&&validId(q.id)&&/^c[0-9]+$/.test(q.key))))return false;
    const route=v.route??[];
    return Object.keys(v).every(k=>fields.includes(k))&&Array.isArray(route)&&
      route.every(x=>record(x)&&scalar(x.id)&&count(x.n)&&x.n>0)&&route.reduce((n,x)=>n+x.n,0)<=200&&
      [v.skills,v.targets].every(a=>a==null||Array.isArray(a)&&a.every(scalar))&&
      (v.rounds==null||count(v.rounds)&&v.rounds<=200)&&
      (v.budget==null||count(v.budget))&&
      (v.autoRevive==null||typeof v.autoRevive==="boolean")&&
      (v.skipGreedyLoot==null||typeof v.skipGreedyLoot==="boolean")&&
      ["stage","focus","deity","chest","goal","cut"].every(k=>v[k]==null||scalar(v[k]));
  }
  if(type==="results")return Array.isArray(v.recent)&&v.recent.length<=10&&Array.isArray(v.stages)&&
    [...v.recent,...v.stages].every(x=>record(x)&&count(x.rounds));
  if(type==="runs")return Object.values(v).every(x=>record(x)&&count(x.n)&&record(x.hits));
  return Object.values(v).every(record);
}
export function checkProfile(save){
  if(!Object.hasOwn(save,"customV1"))return [];
  const rows=save.customV1, allowed=new Map(entries(save).map(([type,id,key])=>[type+":"+id,key]));
  if(!Array.isArray(rows)||rows.length>allowed.size)throw Error("自訂資料格式錯誤");
  return rows.map(row=>{
    if(!Array.isArray(row)||row.length!==3)throw Error("自訂資料欄位錯誤");
    const [type,id,v]=row,k=type+":"+id,key=allowed.get(k);
    const legacy=type==="weapons"&&Array.isArray(v)&&v.length===4&&Array.isArray(key);
    const keys=legacy?[key[0],key[0].replace(/\.clear$/,".hybrid"),key[1],key[2]]:key;
    if(typeof type!=="string"||typeof id!=="string"||!key||(type==="weapons"?!(Array.isArray(v)&&v.length===keys.length&&v.some(x=>x!==null)&&v.every((x,i)=>x===null||validWeapon(keys[i],x))):!valid(type,v)))throw Error("自訂資料檢查失敗");
    allowed.delete(k);
    return [type,key,legacy?[v[0],v[2],v[3]]:cleanFlow(type,v)];
  });
}
// Only local optional preferences can be isolated. Incoming backups stay strict.
function localValue(type,raw){
  let v;
  try{v=type==="last"?raw:JSON.parse(raw)}catch{return undefined}
  // This scheduling marker belongs to the local adaptive team learner. Keep
  // the actual roster portable without widening the strict cloud schema.
  if(type==="squad"&&record(v)&&typeof v.playerCheckBeforeNextTeam==="boolean"){
    const {playerCheckBeforeNextTeam,...portable}=v;v=portable;
  }
  if(type==="plan"&&record(v)){
    v=Object.fromEntries(fields.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));
    // Native stage editor stores a local boolean marker alongside the existing
    // portable skill plan. Omit only that known marker from the wire profile;
    // never relax validation of incoming backups or unknown nested fields.
    if(record(v.profiles))v.profiles=Object.fromEntries(Object.entries(v.profiles).map(([stage,p])=>{
      if(record(p)&&typeof p.editedSkills==="boolean"){const {editedSkills,...portable}=p;return [stage,portable]}
      return [stage,p];
    }));
  }
  return valid(type,v)?v:undefined;
}
export function withProfile(save,storage,recovery=[]){
  const rows=[];
  for(const [type,id,key] of entries(save)){
    if(type==="weapons"){
      const values=key.map(k=>{
        const raw=storage.getItem(k);
        if(raw===null||validWeapon(k,raw))return raw;
        recovery.push({type,id,raw});return null;
      });
      if(values.some(v=>v!==null))rows.push([type,id,values]);
      continue;
    }
    const raw=storage.getItem(key);
    if(raw===null)continue;
    const v=cleanFlow(type,localValue(type,raw));
    if(type==='flow'&&v===null)continue;
    if(v===undefined){
      recovery.push({type,id,raw});
      continue;
    }
    rows.push([type,id,v]);
  }
  if(!rows.length)return save;
  const result={...save,customV1:rows};
  checkProfile(result);
  return result;
}
// Missing entries (including legacy backups) leave local choices intact.
// Counters are snapshots, never deltas. Reapplying a version is idempotent.
export function profileChanges(save,storage){
  return checkProfile(save).flatMap(([type,key,value])=>{
    if(type==='flow'&&value===null)return [];
    if(type==="weapons")return key.flatMap((k,i)=>{
      if(value[i]===null)return [];
      const old=storage.getItem(k);
      return old!==null&&!validWeapon(k,old)?[]:[[k,value[i]]];
    });
    const raw=storage.getItem(key);
    // A newer or malformed local setting must survive even an explicit restore.
    if(raw!==null&&localValue(type,raw)===undefined)return [];
    if(type==="squad"&&raw!==null){
      const previous=JSON.parse(raw);
      // Preserve the local turn boundary only for the identical team snapshot.
      // A different remotely chosen team must earn its own trial evidence.
      const canonical=v=>JSON.stringify(v,(_,x)=>record(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0)):x);
      if(typeof previous.playerCheckBeforeNextTeam==="boolean"&&canonical(localValue(type,raw))===canonical(value))
        value={...value,playerCheckBeforeNextTeam:previous.playerCheckBeforeNextTeam};
    }
    if(type==="plan"&&raw!==null){
      const previous=JSON.parse(raw);
      for(const k of deviceFields)
        if(Object.hasOwn(previous,k))value={...value,[k]:previous[k]};
      // These controls are device-local until a new compatible wire format
      // exists. Do not lose their values when applying a portable plan.
      if([2,3,5].includes(previous.mvpPace))value={...value,mvpPace:previous.mvpPace};
      if(record(previous.raidChoice)&&Number.isInteger(previous.raidChoice.raid)&&previous.raidChoice.raid>=0&&[1,2,3,4,5].includes(previous.raidChoice.pace))
        value={...value,raidChoice:previous.raidChoice};
      if(typeof previous.lockSkills==="boolean")value={...value,lockSkills:previous.lockSkills};
      // The player comparison seed and saved chest presets are independent of
      // the current portable stage/skills. Preserve valid device-local choices
      // on cloud restore; they must never be imported from an untrusted save.
      const skillId=id=>typeof id==="string"&&id.length>0&&id.length<=64;
      const playerChoice=p=>record(p)&&Array.isArray(p.skills)&&p.skills.length>0&&p.skills.length<=5&&
        p.skills.every(skillId)&&p.skills.includes(p.focus)&&p.skills.includes(p.deity);
      if(record(previous.playerRecommendations)&&Object.entries(previous.playerRecommendations).every(([stage,p])=>/^[\w:-]{1,96}$/.test(stage)&&playerChoice(p)))
        value={...value,playerRecommendations:previous.playerRecommendations};
      if(Array.isArray(previous.chestFavorites)&&previous.chestFavorites.length<=4&&previous.chestFavorites.every(p=>record(p)&&
          typeof p.name==="string"&&p.name.length<=24&&Array.isArray(p.targets)&&p.targets.every(t=>record(t)&&typeof t.id==="string"&&t.id.length<=64)))
        value={...value,chestFavorites:previous.chestFavorites};
      const sameModule=(a,b)=>Array.isArray(a?.skills)&&Array.isArray(b?.skills)&&JSON.stringify(a.skills)===JSON.stringify(b.skills)&&a.focus===b.focus&&a.deity===b.deity;
      if(typeof previous.editedSkills==="boolean"&&sameModule(previous,value))value={...value,editedSkills:previous.editedSkills};
      if(record(value.profiles)&&record(previous.profiles)){
        const profiles=Object.fromEntries(Object.entries(value.profiles).map(([stage,p])=>{
          const old=previous.profiles[stage];
          return [stage,typeof old?.editedSkills==="boolean"&&sameModule(old,p)?{...p,editedSkills:old.editedSkills}:p];
        }));
        value={...value,profiles};
      }
    }
    return [[key,type==="last"?value:JSON.stringify(value)]];
  });
}


// Derive the local-only NPC record from the existing portable flow, effective
// stage plan and worn weapon. Never add a customV1 record type: older clients
// must still read every backup. An unrecognized/manual plan is a guard rather
// than permission to replace it with the default verified build.
export function reconcileLoadoutChanges(save,storage,changes,verified,alternatives={}){
  const applied=new Map(changes),allItems=save.data["ro-survivors.account.v1"]?.inventory??[];
  const itemMap=new Map(allItems.map(item=>[item.uid,item]));
  const result=[],attrs=["str","agi","vit","int","dex","luk"];
  const same=(plan,row)=>plan?.focus===row?.focus&&plan?.deity===row?.deity&&
    Array.isArray(plan?.skills)&&Array.isArray(row?.skills)&&plan.skills.length===row.skills.length&&
    new Set(plan.skills).size===plan.skills.length&&row.skills.every(id=>plan.skills.includes(id));
  const read=(key,where)=>{try{return JSON.parse(where.get(key)??"null")}catch{return null}};
  for(const hero of save.data["ro-survivors.characters.v1"]??[]){
    const id=hero.id,flowKey=names.flow+id,planKey=names.plan+id;
    if(!applied.has(flowKey)||!applied.has(planKey))continue;
    const flow=read(flowKey,applied),plan=read(planKey,applied);
    if(!flow||!plan||!valid("flow",flow))continue;
    const actualJob=hero.job==="bard"?(hero.look?.gender==="f"?"gypsy":"clown"):
      weaponJobs.has(hero.advancedJob)?hero.advancedJob:weaponClasses.get(hero.job)??hero.job;
    if(actualJob!==flow.jobId)continue;
    const key=session+".loadout.v1."+id,old=read(key,{get:k=>storage.getItem(k)});
    const stage=plan.stage,raidStage=["abyss_03","abbey_03"].includes(stage)?stage:null;
    const effective={...plan,...(plan.profiles?.[stage]??{})};
    const path=flow.jobId+"/"+flow.mode+(flow.mode==="raid"&&raidStage?"/"+raidStage:"");
    const weapon=itemMap.get(hero.equipped?.weapon)?.itemId;
    const shield=itemMap.get(hero.equipped?.shield)?.itemId;
    const matchesWeapon=row=>!!row?.gear?.weapon&&row.gear.weapon.id===weapon&&
      (row.gear.shield?.id??null)===(shield??null);
    const candidates=(flow.mode==="raid"&&!raidStage)?[]:[
      ...(verified[path]?[{row:verified[path],manual:false}]:[]),
      ...(flow.jobId==="assassin_cross"&&flow.mode==="raid"&&verified[path+"/dual"]?
        [{row:verified[path+"/dual"],manual:false}]:[]),
      ...Object.entries(alternatives).filter(([name])=>name.startsWith(path+"/")&&name.split("/").length===path.split("/").length+1)
        .map(([,row])=>({row,manual:true}))
    ].filter(({row})=>same(effective,row)&&matchesWeapon(row));
    const match=candidates.length===1?candidates[0]:null;
    const row=match?.row,gearSkill=row?.gear?.weapon?.affix??null;
    const current={jobId:flow.jobId,mode:flow.mode,manualPick:match?match.manual:true,
      ...(raidStage&&flow.mode==="raid"?{raidStage}:{}),
      skill:effective.focus??null,deity:effective.deity??null,
      gearSkill:typeof gearSkill==="string"&&gearSkill?gearSkill:null,
      skills:Array.isArray(effective.skills)?effective.skills.slice():[],
      slots5:Array.isArray(effective.slots5)?effective.slots5.slice():[],
      label:row?.focusName?("雲端恢復 · "+row.focusName):"雲端恢復 · 保留手動技能",
      ...(row&&!row.gear.shield?{twoHand:true}:{})};
    // The original confirmation's limits were never portable. Do not invent
    // automatic stat permission; preserve an exact matching local opt-in only.
    if(match&&old?.jobId===flow.jobId&&old.mode===flow.mode&&!!old.manualPick===current.manualPick&&
        old.raidStage===current.raidStage&&old.gearSkill===current.gearSkill&&
        same({...old,focus:old.skill},row)&&old.autoStats?.last&&
        attrs.every(k=>Number.isInteger(hero.stats?.[k])&&hero.stats[k]===old.autoStats.last[k]))
      current.autoStats=old.autoStats;
    result.push([key,JSON.stringify(current)]);
  }
  return [...changes,...result];
}

// Suspended runs already carry a plan. Its display controls belong to this device.
export function runPreferences(save,storage){
  const data={...save.data};
  for(const key of Object.keys(data)){
    if(!key.startsWith("ro-survivors.run.v1."))continue;
    const run=data[key], current=run?.[session];
    if(!record(current?.plan))continue;
    const plan={...current.plan};
    const id=key.slice("ro-survivors.run.v1.".length);
    let here=null;
    if(storage){
      const raw=storage.getItem(names.plan+id);
      if(raw!==null)try{here=JSON.parse(raw)}catch{/* keep device settings untouched */}
    }
    for(const k of deviceFields){
      delete plan[k];
      if(record(here)&&Object.hasOwn(here,k))plan[k]=here[k];
    }
    data[key]={...run,[session]:{...current,plan}};
  }
  return {...save,data};
}

// Local-only export. Do not expand the cloud allowlist or enumerate auth storage.
export function rescueSettings(save,storage){
  const keys=entries(save).flatMap(([, ,key])=>key);
  const heroes=ids(save);
  if(!heroes.length)throw Error("Invalid characters");
  for(const id of heroes)keys.push(session+".loadout.v1."+id);
  return keys.map(key=>[key,storage.getItem(key)]).filter(([,value])=>value!==null);
}
