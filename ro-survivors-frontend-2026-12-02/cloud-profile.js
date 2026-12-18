// Only these records can cross devices. Never accept storage keys from the network.
const tools="ro.custom.tools.v1.", session="\u006c\u0065\u0069\u006a\u0069";
const names={sets:tools+"sets.",skills:tools+"skills.",runs:tools+"runs.",
  plan:session+".plan.v1.",results:"ro.results.v2.",last:session+".lastTime.v1."};
const globals={sale:tools+"stageSale",targets:tools+"targets"};
const deviceFields=["viewMode","guard","quiet","lite","awake"];
const fields=["rounds","stage","skills","focus","deity","chest","targets","autoRevive","budget","route","goal","cut"];
const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const validId=x=>typeof x==="string"&&/^[\w-]{1,40}$/.test(x);
const scalar=x=>typeof x==="string"||Number.isSafeInteger(x);
const count=x=>Number.isSafeInteger(x)&&x>=0;
const ids=save=>(save.data["ro-survivors.characters.v1"]??[]).map(c=>c.id).filter(validId).sort();
function entries(save){
  const all=Object.entries(globals).map(([type,key])=>[type,"",key]);
  for(const id of ids(save))for(const [type,prefix] of Object.entries(names))all.push([type,id,prefix+id]);
  return all;
}
export function isProfileKey(k){
  return Object.values(globals).includes(k)||Object.values(names).some(p=>k.startsWith(p)&&validId(k.slice(p.length)));
}
function valid(type,v){
  if(type==="sale")return count(v)&&v>=15&&v<=20;
  if(type==="targets")return Array.isArray(v)&&v.every(scalar);
  if(type==="last")return typeof v==="string";
  if(!record(v))return false;
  if(type==="plan"){
    const route=v.route??[];
    return Object.keys(v).every(k=>fields.includes(k))&&Array.isArray(route)&&
      route.every(x=>record(x)&&scalar(x.id)&&count(x.n)&&x.n>0)&&route.reduce((n,x)=>n+x.n,0)<=200&&
      [v.skills,v.targets].every(a=>a==null||Array.isArray(a)&&a.every(scalar))&&
      (v.rounds==null||count(v.rounds)&&v.rounds<=200)&&
      (v.budget==null||count(v.budget))&&
      (v.autoRevive==null||typeof v.autoRevive==="boolean")&&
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
    if(typeof type!=="string"||typeof id!=="string"||!key||!valid(type,v))throw Error("自訂資料檢查失敗");
    allowed.delete(k);
    return [type,key,v];
  });
}
export function withProfile(save,storage){
  const rows=[];
  for(const [type,id,key] of entries(save)){
    const raw=storage.getItem(key);
    if(raw===null)continue;
    let v=type==="last"?raw:JSON.parse(raw);
    if(type==="plan"&&record(v))v=Object.fromEntries(fields.filter(k=>Object.hasOwn(v,k)).map(k=>[k,v[k]]));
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
  return checkProfile(save).map(([type,key,value])=>{
    const raw=storage.getItem(key);
    if(type==="plan"&&raw!==null){
      const previous=JSON.parse(raw);
      for(const k of deviceFields)
        if(Object.hasOwn(previous,k))value={...value,[k]:previous[k]};
    }
    return [key,type==="last"?value:JSON.stringify(value)];
  });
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
    const here=storage?JSON.parse(storage.getItem(names.plan+id)??"{}"):null;
    for(const k of deviceFields){
      delete plan[k];
      if(record(here)&&Object.hasOwn(here,k))plan[k]=here[k];
    }
    data[key]={...run,[session]:{...current,plan}};
  }
  return {...save,data};
}
