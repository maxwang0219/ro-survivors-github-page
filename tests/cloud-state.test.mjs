import {saveChestPreset} from "../ro-survivors-frontend-2026-12-02/ui-session.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {direction,fingerprint,progress,regression,checkedCloud,encodeCloud} from "../ro-survivors-frontend-2026-12-02/cloud-state.js";
const base = {revision: 6,hash:"A"};
test("first login and missing or reset server never push silently", () => {
  for (const rev of [0,4,6,7]) assert.equal(direction(null,"B",rev,true),"choose");
  for (const rev of [0,4]) assert.equal(direction(base,"B",rev,true),"choose");
  assert.equal(direction(base,"B",6,false),"choose");
});
test("a single changed side wins and two changed sides require a decision", () => {
  assert.equal(direction(base,"A",6,true),"same");
  assert.equal(direction(base,"B",6,true),"upload");
  assert.equal(direction(base,"A",7,true),"download");
  assert.equal(direction(base,"B",7,true),"conflict");
});
test("compare actual progress, ignoring timestamps and localStorage enumeration order", async () => {
  const a = await fingerprint({data:{a:1,b:2},exportedAt:"old"});
  assert.equal(a,await fingerprint({data:{b:2,a:1},exportedAt:"new"}));
  assert.notEqual(a,await fingerprint({data:{a:1,b:3}}));
});

const roster="ro-survivors.characters.v1",stash="ro-survivors.account.v1";
function sample(){
  return {format:"ro-survivors-save",version:1,data:{
    [roster]:[{id:"A",level:12,record:{runs:50,totalKills:100},equipped:{armor:"f"}}],
    [stash]:{inventory:[{uid:"f"}],kafra:50,cards:{4001:1},jewels:{"g.str.4":2}}
  }};
}
test("an older roster, kill or stage counter cannot silently overwrite progress",()=>{
  const last=progress(sample());
  for(const edit of [c=>c.id="B",c=>c.level--,c=>c.record.runs--,c=>c.record.totalKills--]){
    const s=sample();edit(s.data[roster][0]);assert.ok(regression(last,s));
  }
  const s=sample();s.data[stash].kafra=0;
  assert.equal(regression(last,s),"");
});
test("cloud data round trips with a digest and accepts legacy valid saves",async()=>{
  const s=sample(),{payload,size,hash}=await encodeCloud(s,JSON.parse,"iPhone");
  assert.equal(size,Buffer.byteLength(payload));assert.equal(hash,await fingerprint(s));
  assert.deepEqual((await checkedCloud(payload,JSON.parse)).data,s.data);
  assert.deepEqual(await checkedCloud(JSON.stringify(s),JSON.parse),s);
  const damaged=JSON.parse(payload);damaged.data[stash].kafra++;
  await assert.rejects(checkedCloud(JSON.stringify(damaged),JSON.parse));
});
test("empty, partial, dangling or malformed inventories cannot enter rotation",async()=>{
  for(const edit of [s=>s[roster]=[],s=>delete s[stash],s=>s[stash].inventory=[],
      s=>s[stash].inventory.push({uid:"f"}),s=>s[stash].cards[4001]=-1,s=>s[stash].kafra=-1]){
    const save=sample();edit(save.data);
    await assert.rejects(encodeCloud(save,JSON.parse,"iPad"));
    await assert.rejects(checkedCloud(JSON.stringify(save),JSON.parse));
  }
});
test("large JSON is measured as UTF-8 bytes including cloud metadata",async()=>{
  const save=sample();save.data.note="遊".repeat(2800000);
  const {payload,size}=await encodeCloud(save,JSON.parse,"iPad");
  assert.ok(size>8000000);assert.equal((await checkedCloud(payload,JSON.parse)).data.note.length,2800000);
  save.data.note+=save.data.note;
  await assert.rejects(encodeCloud(save,JSON.parse,"iPad"),/16 MiB/);
});

import {withProfile,profileChanges,reconcileLoadoutChanges,checkProfile,runPreferences} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
const prefix="ro.custom.tools.v1.", name="\u006c\u0065\u0069\u006a\u0069", plan=name+".plan.v1.A";
const store=values=>({getItem:key=>Object.hasOwn(values,key)?JSON.stringify(values[key]):null});
test("only saved heroes and allowed settings affect cloud sync, never credentials or display controls",async()=>{
  const s=sample(),a=await fingerprint(s);
  const values={[plan]:{rounds:10,route:[{id:"x",n:10}],viewMode:2,guard:true,awake:true,quiet:true,lite:true},
    [prefix+"skills.A"]:{one:{skills:[]}},[prefix+"sets.A"]:{one:{gear:{}}},[prefix+"stageSale"]:19,
    [prefix+"runs.A"]:{x:{n:5,hits:{}}},[prefix+"sets.B"]:{secret:{}},token:"secret"};
  const local=withProfile(s,store(values)),b=await fingerprint(local);
  assert.equal(local.customV1.length,5);
  assert.doesNotMatch(JSON.stringify(local),/secret|viewMode|guard|awake|quiet|lite/);
  assert.equal(direction({hash:a,revision:2},b,2,true),"upload");
  values[plan].guard=false;
  assert.equal(await fingerprint(withProfile(s,store(values))),b);
  values[prefix+"stageSale"]=20;
  assert.equal(direction({hash:b,revision:2},await fingerprint(withProfile(s,store(values))),3,true),"conflict");
});
test("history and totals replace exactly once, retaining destination settings and legacy preferences",async()=>{
  const results="ro.results.v2.A",book={recent:[{rounds:12}],stages:[{rounds:12}]};
  const source=withProfile(sample(),store({[plan]:{rounds:10,guard:true},[results]:book}));
  const {payload}=await encodeCloud(source,JSON.parse,"iPad");
  const target={[plan]:{rounds:50,viewMode:1,guard:false}};
  for(let n=0;n<2;n++)for(const [key,raw] of profileChanges(await checkedCloud(payload,JSON.parse),store(target)))target[key]=JSON.parse(raw);
  assert.deepEqual(target[results],book);
  assert.deepEqual(target[plan],{rounds:10,viewMode:1,guard:false});
  assert.deepEqual(profileChanges(sample(),store(target)),[]);
  await assert.rejects(checkedCloud(payload.replace('"rounds":12','"rounds":13'),JSON.parse));
});
test("unknown keys, duplicate records, malformed plans and foreign character IDs are rejected",()=>{
  for(const rows of [[["token","",{}]],[["sale","",19],["sale","",20]],[["sets","B",{}]],[["plan","A",{viewMode:2}]],[["plan","A",{route:[{id:"x",n:201}]}]]])
    assert.throws(()=>checkProfile({...sample(),customV1:rows}));
});
test("paused runs preserve progress and use the destination display",()=>{
  const key="ro-survivors.run.v1.A",s=sample();
  s.data[key]={[name]:{round:7,plan:{stage:"a",viewMode:2,guard:true}}};
  const cloud=runPreferences(s);
  assert.deepEqual(cloud.data[key][name].plan,{stage:"a"});
  assert.deepEqual(runPreferences(cloud,store({[plan]:{viewMode:1}})).data[key][name],{round:7,plan:{stage:"a",viewMode:1}});
  assert.equal(s.data[key][name].plan.viewMode,2);
});

test("presence distinguishes tabs from devices and ignores duplicate reconnects",async()=>{
  const {presenceSummary}=await import("../ro-survivors-frontend-2026-12-02/local-archive.js");
  const state={a:[{tab:"me"},{tab:"me"}],b:[{tab:"two"},{tab:"two",hidden:true}],c:[{tab:"three"}]};
  assert.match(presenceSummary(state,"me"),/另有 2 個遊戲連線（前景 1、背景 1）/);
  assert.match(presenceSummary({a:state.a},"me"),/未偵測/);
  assert.match(presenceSummary({d:[{online:true}]},"me"),/狀態未知 1/);
});

test("settlements never upload and late selector acknowledgements retain newer local progress",async t=>{
  const {installCloud}=await import("../ro-survivors-frontend-2026-12-02/google-cloud-save.js");
  const url="https://fixture.supabase.co",key="ro.cloud.v1."+url,local=sample(),remote=sample();
  local.data[roster][0].record.runs+=5;
  const data=new Map(),events={},storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const base=revision=>JSON.stringify({owner:"me",revision,hash:"old",progress:progress(remote)});
  let select=false,tick,button,requests=0,opened=0,applied=0,durable=true;
  const bind=(k,f)=>{events[k]=f};
  const globals={window:{addEventListener:bind},document:{hidden:false,addEventListener:bind,createElement:()=>({setAttribute(){}}),
    getElementById:()=>null,querySelector:()=>({classList:{contains:()=>true}})},navigator:{onLine:true},
    location:{href:url},MutationObserver:class{observe(){}},setInterval:f=>{tick=f},localStorage:storage,sessionStorage:storage};
  for(const [k,v] of Object.entries(globals)){
    const old=Object.getOwnPropertyDescriptor(globalThis,k);
    Object.defineProperty(globalThis,k,{value:v,configurable:true});
    t.after(()=>old?Object.defineProperty(globalThis,k,old):delete globalThis[k]);
  }
  data.set(key,base(422));data.set(key+".interval","1");data.set(key+".pending","50");
  let response=()=>({data:{revision:424,payload:JSON.stringify(remote)}});
  await installCloud({url,publishableKey:"sb_publishable_demo"},{actions:{append:b=>button=b},isSelecting:()=>select,read:()=>local,
    checkedSave:JSON.parse,ensureSaved:async()=>durable,openPanel(){opened++},apply(){applied++}},()=>({
      auth:{onAuthStateChange(){},getSession:async()=>({data:{session:{user:{id:"me"}}}})},
      rpc:async(_,args)=>{requests++;return response(args)}
    }));
  assert.equal(events["ro-stage-settled"],undefined);
  await tick();assert.equal(requests,0);
  select=true;await tick();await tick();
  assert.equal(button.textContent,"請比對");assert.equal(requests,1);
  data.set(key,base(425));
  const uploaded=await fingerprint(local);
  response=args=>{
    if(!args.upload)return {data:{revision:425}};
    select=false;
    return {data:{revision:426}};
  };
  durable=false;await tick();
  assert.equal(requests,2,"failed IndexedDB commit must never upload");
  assert.equal(JSON.parse(data.get(key)).revision,425);
  assert.equal(button.textContent,"請比對");
  durable=true;await tick();
  assert.equal(requests,4);
  assert.equal(JSON.parse(data.get(key)).revision,426);
  assert.equal(JSON.parse(data.get(key)).hash,uploaded);
  assert.equal(button.textContent,"待同步");
  local.data[roster][0].record.runs++;
  await tick();assert.equal(requests,4);
  select=true;
  response=args=>{
    if(!args.upload)return {data:{revision:426}};
    data.set(key,base(428));
    return {data:{revision:427}};
  };
  await tick();
  assert.equal(requests,6);
  assert.equal(data.get(key),base(428));
  assert.equal(opened,0);assert.equal(applied,0);
});

test("loadout NPC five-slot skills survive Leiji stage and cloud round trips",async()=>{
  const {syncLeijiPlan}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const prefs=syncLeijiPlan({rounds:200,profiles:{lake:{skills:["a"]}}},{slots5:["a","b","c",null,"e"],strategy:"boss"});
  const save=withProfile(sample(),store({[plan]:prefs}));
  const {payload}=await encodeCloud(save,JSON.parse,"test");
  const restored=profileChanges(await checkedCloud(payload,JSON.parse),store({}));
  assert.deepEqual(JSON.parse(restored[0][1]),prefs);
  for(const slots5 of [Array(6).fill("a"),[{}],"12345"])
    assert.throws(()=>checkProfile({...sample(),customV1:[["plan","A",{profiles:{lake:{slots5}}}]]}));
});
test("raw recovery stays local and restore does not overwrite invalid settings",async()=>{
  const key="ro-survivors.loadout-custom.v1";
  const raw=JSON.stringify({hunter:Array(5).fill(null)});
  const data={[plan]:"{broken",[key]:raw,[prefix+"compare.A"]:"true"};
  const storage={getItem:k=>data[k]??null};
  const recovery=[];
  const save=withProfile(sample(),storage,recovery);
  assert.deepEqual(recovery.map(x=>x.raw),[raw,"{broken"]);
  assert.deepEqual(save.customV1,[["compare","A",true]]);
  const {payload}=await encodeCloud(save,JSON.parse,"test");
  assert.ok(!payload.includes("{broken"));
  const incoming=withProfile(sample(),store({[plan]:{rounds:100},[key]:{hunter:[null]}}));
  assert.deepEqual(profileChanges(incoming,storage),[]);
  assert.throws(()=>withProfile(sample(),{getItem(){throw Error("unavailable")}}));
  assert.throws(()=>checkProfile({...sample(),customV1:[["loadoutCustom","",JSON.parse(raw)]]}));
});

test("local rescue keeps raw active hero settings without auth or unrelated slots",async()=>{
  const {rescueSettings}=await import("../ro-survivors-frontend-2026-12-02/cloud-profile.js");
  const raw={[plan]:"{broken",[prefix+"squad.A"]:"[1]",[name+".loadout.v1.A"]:"{}",[prefix+"squad.B"]:"foreign","ro-survivors.cloud-auth.v1:x":"secret"};
  const result=Object.fromEntries(rescueSettings(sample(),{getItem:k=>raw[k]??null}));
  assert.deepEqual(result,{[plan]:"{broken",[prefix+"squad.A"]:"[1]",[name+".loadout.v1.A"]:"{}"});
  assert.throws(()=>rescueSettings({data:{}},store({})));
});

test("Leiji focus stop level syncs per-stage and rejects malformed thresholds",async()=>{
  const prefs={rounds:200,focusCap:30,profiles:{lake:{skills:["a"],focus:"a",focusCap:11},ice:{focusCap:0}}};
  const save=withProfile(sample(),store({[plan]:prefs}));
  const {payload}=await encodeCloud(save,JSON.parse,"test");
  const restored=profileChanges(await checkedCloud(payload,JSON.parse),store({}));
  assert.deepEqual(JSON.parse(restored[0][1]),prefs);
  for(const focusCap of [-1,1.5,"30",{},Infinity]){
    assert.throws(()=>checkProfile({...sample(),customV1:[["plan","A",{focusCap}]]}));
    assert.throws(()=>checkProfile({...sample(),customV1:[["plan","A",{profiles:{lake:{focusCap}}}]]}));
  }
});

test("restore exact verified same-mode variants locally, no new cloud field",async()=>{
  await import("../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js");
  const rows=globalThis.RO_VERIFIED_LOADOUTS,alts=globalThis.RO_VERIFIED_ALTERNATIVES;
  const flow=prefix+"flow.A",rec=name+".loadout.v1.A";
  const row=alts["champion/raid/abyss_03/tiger"],main=rows["champion/raid/abyss_03"];
  const source=sample(),hero=source.data[roster][0];
  hero.job="monk";hero.advancedJob="champion";hero.stats=row.attributes;hero.equipped={weapon:"f"};
  source.data[stash].inventory[0].itemId=row.gear.weapon.id;
  if(row.gear.shield){hero.equipped.shield="s";source.data[stash].inventory.push({uid:"s",itemId:row.gear.shield.id})}
  const synced={stage:"abyss_03",profiles:{abyss_03:{skills:row.skills,focus:row.focus,deity:row.deity,slots5:row.skills.map(id=>row.skillNames[id])}},skills:main.skills,focus:main.focus,deity:main.deity};
  const sourceValues={[flow]:{jobId:"champion",mode:"raid"},[plan]:synced,[rec]:{jobId:"champion",mode:"raid",skill:row.focus}};
  const saved=withProfile(source,store(sourceValues));
  assert.deepEqual(saved.customV1.map(r=>r[0]).sort(),["flow","plan"]);
  const hash=await fingerprint(saved);
  const target={[rec]:{jobId:"champion",mode:"raid",raidStage:"abyss_03",gearSkill:main.gear.weapon.affix,
    manualPick:false,skills:main.skills,skill:main.focus,deity:main.deity,autoStats:{last:row.attributes,limits:{str:99}}},[plan]:{viewMode:1}};
  const changes=reconcileLoadoutChanges(saved,store(target),profileChanges(saved,store(target)),rows,alts),restored=JSON.parse(new Map(changes).get(rec));
  assert.equal(restored.skill,row.focus);assert.equal(restored.gearSkill,row.gear.weapon.affix);
  assert.equal(restored.raidStage,"abyss_03");assert.equal(restored.manualPick,true);assert.deepEqual(restored.skills,row.skills);
  assert.equal(restored.autoStats,undefined);
  assert.equal(JSON.parse(new Map(changes).get(plan)).viewMode,1);
  for(const [k,v] of changes)target[k]=JSON.parse(v);
  assert.equal(await fingerprint(withProfile(source,store(target))),hash);
  const direct=withProfile(source,store({...sourceValues,[plan]:{...synced,profiles:{} ,skills:["manual"],focus:"manual",deity:"manual"}}));
  const guarded=JSON.parse(new Map(reconcileLoadoutChanges(direct,store(target),profileChanges(direct,store(target)),rows,alts)).get(rec));
  assert.equal(guarded.gearSkill,null);assert.equal(guarded.manualPick,true);assert.equal(guarded.skill,"manual");
  const partial=withProfile(source,store({[flow]:sourceValues[flow]}));
  assert.equal(new Map(reconcileLoadoutChanges(partial,store(target),profileChanges(partial,store(target)),rows,alts)).has(rec),false);
});


test("native remembered stage plan with local editedSkills syncs without recovery or schema expansion",async()=>{
 const key=plan,skills=["acid_terror","advanced_berserk_pitcher","crazy_uproar","enlarge_weight","mammonite"],stage="abbey_03";
 const module={editedSkills:true,skills,focus:skills[0],deity:skills[0],focusCap:0,chest:"quality",targets:[],strategy:"boss",distance:"auto",skipGreedyLoot:true};
 const local={...module,stage,rounds:200,raidChoice:{raid:3,pace:5},mvpPace:3,lockSkills:false,profiles:{[stage]:module,"local-mvp:maya":{...module,editedSkills:false}}};
 const original=JSON.stringify(local),recovery=[];
 const source=withProfile(sample(),{getItem:k=>k===key?original:null},recovery);
 assert.deepEqual(recovery,[]);assert.equal(source.customV1.length,1);
 const wire=source.customV1[0][2];assert.deepEqual(wire.profiles[stage].skills,skills);assert.equal(wire.profiles[stage].focus,skills[0]);
 assert.ok(!Object.hasOwn(wire.profiles[stage],"editedSkills"));assert.ok(!Object.hasOwn(wire,"mvpPace"));assert.ok(!Object.hasOwn(wire,"raidChoice"));
 const {payload}=await encodeCloud(source,JSON.parse,"iPad");const checked=await checkedCloud(payload,JSON.parse);
 const restored=JSON.parse(new Map(profileChanges(checked,store({[key]:{...local,mvpPace:5}}))).get(key));
 assert.deepEqual(restored.profiles[stage],module);assert.equal(restored.mvpPace,5);assert.equal(restored.raidChoice.pace,5);assert.equal(restored.lockSkills,false);
 assert.equal(await fingerprint(withProfile(sample(),store({[key]:restored}))),await fingerprint(source));
 // Old wire and strict malformed incoming data behaviour stays unchanged.
 assert.throws(()=>checkProfile({...sample(),customV1:[["plan","A",{profiles:{[stage]:module}}]]}));
 for(const bad of [{...module,editedSkills:"true"},{...module,unknown:1},{...module,focusCap:-1}]){
   const warnings=[];withProfile(sample(),store({[key]:{...local,profiles:{[stage]:bad}}}),warnings);assert.equal(warnings.length,1);
 }
});

test("cloud restore retains device-local player skill recommendations and native chest presets",async()=>{
 const selected=["acid_terror","mammonite"],other=["acid_terror","crazy_uproar"],stage="abbey_03";
 const module={skills:selected,focus:selected[0],deity:selected[0],strategy:"boss",distance:"auto"};
 const local={...module,stage,targets:[{id:"p_area",slot:"potion"}],playerRecommendations:{[stage]:{skills:selected,focus:selected[0],deity:selected[0]},"local-mvp:maya":{skills:other,focus:other[0],deity:other[0]}}};
 saveChestPreset(local,"我的寶箱");
 local.targets=local.targets.map(t=>t.id);
 const remote={...module,stage:"local-mvp:maya",skills:other,focus:other[0],deity:other[0]};
 const source=withProfile(sample(),store({[plan]:remote}));
 const {payload}=await encodeCloud(source,JSON.parse,"iPhone"),checked=await checkedCloud(payload,JSON.parse);
 const out=JSON.parse(new Map(profileChanges(checked,store({[plan]:local}))).get(plan));
 assert.equal(out.stage,remote.stage);assert.deepEqual(out.skills,other);
 assert.deepEqual(out.playerRecommendations,local.playerRecommendations);assert.deepEqual(out.chestFavorites,local.chestFavorites);
 const wire=withProfile(sample(),store({[plan]:out}));
 assert.equal(await fingerprint(wire),await fingerprint(source));
 assert.ok(!Object.hasOwn(wire.customV1[0][2],"playerRecommendations"));assert.ok(!Object.hasOwn(wire.customV1[0][2],"chestFavorites"));
 const fresh=JSON.parse(new Map(profileChanges(checked,store({}))).get(plan));
 assert.deepEqual(fresh,remote);
 for(const field of ["playerRecommendations","chestFavorites"]){
   assert.throws(()=>checkProfile({...sample(),customV1:[["plan","A",{...remote,[field]:local[field]}]]}));
 }
});
