import test from "node:test";
import assert from "node:assert/strict";
import {memberKit,prepareTrainingTeam,realRun,planTeam,scoreParty,teamModes,soloRoster} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {LOADOUT_JOBS as jobs} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
import {withProfile,profileChanges} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
const opt={stage:"ice",difficulty:"普通"},job=jobs.find(j=>j.id==="sniper");
const base=planTeam({enabled:true,count:5,strategy:"auto"},job,"clear",opt).config;
test("17 jobs × 3 flows × 5 sizes × 5 strategies",()=>{
  let cases=0;
  for(const j of jobs)for(const mode of Object.keys(j.modes))for(let count=1;count<=5;count++)
    for(const strategy of Object.keys(teamModes).filter(k=>k!=="manual")){
      const c=planTeam({enabled:count>1,count,strategy},j,mode,opt).config;
      assert.equal(soloRoster(c,jobs).length,count-1);
      assert.equal(scoreParty(c).count,count);
      assert.ok(c.members.filter(m=>m.stance).length+Number(!!c.stance)<=1);
      cases++;
    }
  assert.equal(cases,1275);
});
test("legacy manual, individual locks, controls, no virtual hunts",()=>{
  const old={enabled:true,count:5,members:base.members};
  assert.deepEqual(planTeam(old,job,"raid").config.members,base.members);
  const tank={role:"tank",job:"paladin",stance:true};
  const c=planTeam({...base,members:[tank,...base.members.slice(1)],locks:[true]},jobs[0],"raid",opt).config;
  assert.deepEqual(c.members[0],tank);assert.equal(c.stance,false);
  assert.equal(scoreParty(planTeam(c,job,"raid",{blocked:true}).config).count,1);
  for(const [flag,key] of [["autoJob","job"],["autoRole","role"],["autoTank","stance"]])
    assert.deepEqual(planTeam({...base,[flag]:false},job,"raid").config.members.map(x=>x[key]),base.members.map(x=>x[key]));
});
const samples=(extra={},n=5,start=10)=>Array.from({length:n},(_,i)=>({auto:true,job:job.id,mode:"clear",teamMode:"auto",squad:5,stage:"ice",cardDifficulty:"普通",at:start-i,party:scoreParty(base).key,seconds:100,kills:1000,win:true,deaths:0,elapsed:20,...extra}));
const run=rows=>planTeam(base,job,"clear",{...opt,rows});
test("five-run sample gate, stage isolation, all adaptive signals",()=>{
  assert.match(run(samples({deaths:1},4)).reason,/4\/5/);
  assert.match(run(samples({stage:"other"})).reason,/0\/5/);
  for(const [extra,pattern] of [[{revives:1},/復活/],[{shieldMiss:1},/破盾/],[{allyDown:1},/倒地/],[{mvpSeconds:40},/MVP/],[{},/零死亡/]])
    assert.match(run(samples(extra)).reason,pattern);
  assert.match(run([...samples({kills:500}),...samples({},5,5)]).reason,/清怪/);
  const other=planTeam({...base,strategy:"safe"},job,"clear").config;
  assert.match(run([...samples({salePoints:10}),...samples({party:scoreParty(other).key,salePoints:20},5,5)]).reason,/每小時/);
  assert.equal(run(samples({deaths:1})).config.members[0].role,"heal");
});
test("cloud profile restores team and ignores invalid roster",()=>{
  const save={data:{"ro-survivors.characters.v1":[{id:"A"}]}},key="ro.custom.tools.v1.squad.A";
  const profile=v=>withProfile(save,{getItem:k=>k===key?JSON.stringify(v):null});
  assert.deepEqual(profileChanges(profile(base),{getItem:()=>null}),[[key,JSON.stringify(base)]]);
  assert.equal(profile({...base,members:[]}).customV1,undefined);
});
test("legacy synthetic results survive restore but do not authorize current native team changes",()=>{
  const mem=new Map(),storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
  const key="ro.custom.tools.v1.squad.A",hero={id:"A",job:"hunter",equipped:{}};
  globalThis.localStorage=storage;
  try{
    storage.setItem(key,JSON.stringify(base));
    for(let i=0;i<5;i++)realRun({time:120,stageId:"ice",kills:600,revivesUsed:1,_m7Q:{},charExp:{base:650},teamBossTime:13,teamStarted:Date.now()-24000,
      soloSquad:{members:base.members.map((m,k)=>({...m,falls:k===0?1:0}))}},hero,true,{},123);
    const save=withProfile({data:{"ro-survivors.characters.v1":[{id:"A"}]}},storage);
    mem.clear();
    for(const [k,v] of profileChanges(save,storage))storage.setItem(k,v);
    const first=JSON.parse(mem.get("ro.custom.tools.v1.combat.A"))[0];
    assert.equal(first.kitLog.length,4);
    assert.equal(first.kitLog[0][3],1);
    assert.deepEqual([first.baseXP,first.salePoints,first.mvpSeconds,first.allyDown],[650,123,13,1]);
    assert.doesNotMatch(prepareTrainingTeam(hero,"ice",{},false),/復活/);
    assert.deepEqual(JSON.parse(mem.get(key)).members,base.members);
    assert.match(prepareTrainingTeam(hero,"ice",{},false),/0\/5/);
  }finally{delete globalThis.localStorage}
});
test("individual survival tuning, fixed kits and lock protection",()=>{
  const members=base.members.map(m=>({...m}));
  members[1].kit="boss";members[1].manualKit=true;
  const input={...base,members,locks:[false,false,true,false]};
  const log=members.map((m,i)=>[m.job,m.role,m.kit,i===0?1:0,1200,0]);
  const first=planTeam(input,job,"clear",opt).config;
  const rows=samples({party:scoreParty(first).key,kitLog:log,allyDown:1});
  const next=planTeam(first,job,"clear",{...opt,rows}).config;
  assert.deepEqual(next.members[2],first.members[2]);
  assert.equal(next.members[1].kit,"boss");
  assert.equal(next.members[1].manualKit,true);
  const stable=planTeam({...base,autoRole:false,autoJob:false},job,"clear",opt).config;
  const kept=planTeam(stable,job,"clear",{...opt,rows:samples({party:scoreParty(stable).key,kitLog:log,allyDown:1})}).config;
  assert.equal(kept.members[0].kit,"safe");
  assert.notEqual(memberKit({kit:"hybrid"},base,{job:"hunter"}),"hybrid");
});
test("four kits keep each teammate's selection across a cloud restore",()=>{
  for(const kit of ["clear","boss","raid","safe"]){
    const v={...base,members:base.members.map(m=>({...m,kit,manualKit:true}))};
    const key="ro.custom.tools.v1.squad.A",save={data:{"ro-survivors.characters.v1":[{id:"A"}]}};
    const restored=withProfile(save,{getItem:k=>k===key?JSON.stringify(v):null});
    assert.deepEqual(profileChanges(restored,{getItem:()=>null}),[[key,JSON.stringify(v)]]);
  }
});

test("current native team evidence excludes stale machine and mismatched actual team kits",()=>{
 const currentBuild="12345678",cfg=planTeam(base,job,"clear",{...opt,currentBuild}).config;
 const rows=samples({build:currentBuild,kitLog:cfg.members.map(m=>[m.job,m.role,m.kit??"clear",0,1,0]),revives:1});
 assert.match(planTeam(cfg,job,"clear",{...opt,currentBuild,rows}).reason,/復活/);
 assert.match(planTeam(cfg,job,"clear",{...opt,currentBuild,rows:rows.map(r=>({...r,build:"aaaaaaaa"}))}).reason,/0\/5/);
});
