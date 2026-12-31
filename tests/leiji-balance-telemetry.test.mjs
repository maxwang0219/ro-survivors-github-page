import test from "node:test";
import assert from "node:assert/strict";
import {realRun,buildSignature,leijiEvidenceAll} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {cardHistory,gunnerShoes,waveBodyPolicy,scoringProfile,stableCardHistory,safeCardTrial} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
import {DarkLordRaid} from "../ro-survivors-frontend-2026-12-02/standalone-dark-lord-raid.js";
import {AbyssRaid} from "../ro-survivors-frontend-2026-12-02/standalone-abyss-raid.js";
import {withProfile} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
import {beginLocalLearning,settleLocalLearning,localLearningSummary,compareLocalTrials} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
function setup(t){
  const mem=new Map(),prior=globalThis.localStorage;
  const storage={get length(){return mem.size},key:i=>[...mem.keys()][i],getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)};
  globalThis.localStorage=storage;
  t.after(()=>{if(prior===undefined)delete globalThis.localStorage;else globalThis.localStorage=prior});
  return storage;
}
const key="ro.custom.tools.v1.combat.fixture";
const hero={id:"fixture",job:"gunslinger",level:99,jobLevel:100,stats:{dex:99},
  equipped:{shoes:"shoe"},inventory:[{uid:"shoe",itemId:2401,refine:10,tier:4,quality:5,cards:[4319,4319],affixes:[],jewels:[]}],talents:{}};
const game=()=>({stageId:"ice_dun03",time:120,difficulty:{pace:2,easy:0},_m7Q:{round:1,plan:{stage:"ice_dun03",skills:["rapid_shower"],focus:"rapid_shower",deity:"rapid_shower",rounds:6}},
  dmgLog:new Map([["rapid_shower",new Map([["physical",1200]])]]),revivesUsed:0,player:{dead:false},kills:20,charExp:{base:150000},teamStarted:Date.now()-65000,slots:["rapid_shower"]});
const latest=s=>JSON.parse(s.getItem(key))[0];
test("solo Leiji records measured XP, sale points, elapsed and shield count, cloud profile unchanged",t=>{
  const s=setup(t),g=game();
  realRun(g,hero,true,{},550);
  let row=latest(s);
  assert.equal(row.squad,1);assert.equal(row.baseXP,150000);assert.equal(row.salePoints,550);
  assert.ok(row.elapsed>=64&&row.elapsed<=66);assert.equal(row.shieldMiss,0);
  assert.equal(row.kitLog,undefined);
  g.raid={teamShieldMiss:2};g.difficulty={pace:2,raid:2};
  realRun(g,hero,true,{},550);
  row=latest(s);assert.equal(row.shieldMiss,2);assert.equal(row.cardDifficulty,"副本等級 2");
  const save=withProfile({data:{"ro-survivors.characters.v1":[{id:hero.id,job:hero.job}]}},s);
  assert.ok(save.customV1,"existing cloud combat profile must accept measured solo rows");
  // No new field from unmeasured XP, sale, time or shield.
  g.raid={};g.charExp={base:NaN};g.teamStarted=Date.now()+10000;
  realRun(g,hero,true,{});
  row=latest(s);
  for(const f of ["baseXP","salePoints","elapsed","shieldMiss"])assert.ok(!Object.hasOwn(row,f),f+" unknown");
  for(let i=0;i<40;i++)realRun(game(),hero,true,{},0);
  assert.equal(JSON.parse(s.getItem(key)).length,30);
  s.setItem("ro.custom.tools.v1.learning",JSON.stringify(false));
  for(let i=0;i<11;i++)realRun(game(),hero,true,{},550);
  row=latest(s);assert.ok(!Object.hasOwn(row,"baseXP"));assert.equal(JSON.parse(s.getItem(key)).length,10);
});
test("both native raid types count failed shields with or without virtual mates",()=>{
  for(const Type of [DarkLordRaid,AbyssRaid])for(const team of [false,true]){
    const g={_m7Q:{},...(team?{soloSquad:{members:[{}]}}:{})};
    const r=new Type(g);r.impact=()=>{};assert.equal(r.teamShieldMiss,0);
    r.finishShield(false);assert.equal(r.teamShieldMiss,1);
    r.finishShield(true);assert.equal(r.teamShieldMiss,1);
    r.finishShield(false);assert.equal(r.teamShieldMiss,2);
  }
});
test("mixed legacy clean clears cannot authorize fewer defensive cards or optimistic survival weights",t=>{
  const s=setup(t),rows=Array.from({length:5},(_,i)=>({at:i,stage:"ice_dun03",cardDifficulty:"普通",auto:true,job:"gunslinger",mode:"clear",squad:1,win:true,deaths:0,revives:0,shieldMiss:0,seconds:600,dps:1,total:600,sums:[["rapid_shower",600]],build:i%2?"11111111":"22222222"}));
  s.setItem(key,JSON.stringify(rows));
  const h=cardHistory({},hero,"gunslinger","clear")[0];
  assert.equal(h.n,5);assert.equal(h.wins,5);assert.equal(h.deaths,0);assert.equal(h.observedStableFive,true);
  assert.equal(h.stableFive,false);assert.equal(h.survivalEvidence,false);assert.match(h.label,/不可據此減防/);
  const hp=[4319,4319],mixed=[4160,4319],stock={4319:2,4160:2};
  assert.deepEqual(gunnerShoes("clear",h,hp,stock,10,true),hp);
  assert.deepEqual(gunnerShoes("clear",h,mixed,stock,10,true),mixed);
  assert.equal(waveBodyPolicy("clear","gunslinger",h,"ice_dun03",{members:[]}).stable,false);
  assert.equal(scoringProfile("clear",null,h).life,scoringProfile("clear",null,{...h,style:"均衡"}).life);
  rows[0].shieldMiss=1;s.setItem(key,JSON.stringify(rows));
  const risky=cardHistory({},hero,"gunslinger","clear")[0];
  assert.equal(risky.shieldMiss,1);assert.equal(risky.observedStableFive,false);
  assert.deepEqual(gunnerShoes("clear",risky,mixed,stock,10,true),hp);
  const clean=Array.from({length:5},()=>({win:1,deaths:0,revives:0,shield:0}));
  assert.equal(stableCardHistory(clean),true);assert.equal(safeCardTrial({hp:100,life:100},{hp:94,life:94},true),true);
  assert.equal(stableCardHistory([...clean.slice(1),{win:1,deaths:0,revives:0}]),false);
  const trial=clean.slice(0,3).map(r=>({...r,time:100,dps:100}));
  assert.equal(compareLocalTrials(trial,trial.map(r=>({...r,time:94})),"clear"),"accept");
  assert.equal(compareLocalTrials(trial,trial.map(r=>({...r,time:94,shield:undefined})),"clear"),"more");
});
test("local learning rejects a raid sample with unknown shield telemetry instead of assuming zero",t=>{
  const s=setup(t),g=game(),flow={job:"gunslinger",mode:"raid"};
  g.raid={};g.stageId="abyss_03";g._m7Q.plan.stage=g.stageId;g.difficulty={raid:2,pace:2};
  g.time=0;beginLocalLearning(g,hero,flow,{storage:s,ruleset:"synthetic-v2"});g.time=120;
  settleLocalLearning(g,hero,true,{managed:()=>false},{storage:s});
  assert.equal(localLearningSummary(hero.id,s).groups.length,0);
  const fresh=game();fresh.raid={teamShieldMiss:1};fresh.stageId="abyss_03";fresh._m7Q.plan.stage=fresh.stageId;fresh.difficulty={raid:2,pace:2};
  fresh.time=0;beginLocalLearning(fresh,hero,flow,{storage:s,ruleset:"synthetic-v2"});fresh.time=120;
  settleLocalLearning(fresh,hero,true,{managed:()=>false},{storage:s});
  assert.equal(localLearningSummary(hero.id,s).groups[0].shield,1);
});

test("single manual data export collects all characters with evidence, no character IDs or mutations",t=>{
  const s=setup(t),other={...hero,id:"private-second",job:"monk"},empty={...hero,id:"private-empty"};
  realRun(game(),hero,true,{},550);realRun(game(),other,false,{},0);
  const before=Array.from({length:s.length},(_,i)=>[s.key(i),s.getItem(s.key(i))]);
  const out=leijiEvidenceAll([hero,other,other,empty],s),str=JSON.stringify(out);
  assert.equal(out.format,"ro-leiji-evidence-all-v1");assert.equal(out.characters.length,2);
  assert.deepEqual(out.characters.map(x=>[x.character,x.job,x.recentRuns.length]),[[1,"gunslinger",1],[2,"monk",1]]);
  assert.ok(!str.includes("private-second")&&!str.includes("private-empty"));
  assert.deepEqual(Array.from({length:s.length},(_,i)=>[s.key(i),s.getItem(s.key(i))]),before);
});
