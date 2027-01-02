import test from "node:test";
import assert from "node:assert/strict";
import {BOSSES,defaultLoot,WORLD_BOSS_RUN_SECS,WORLD_BOSS_PACE} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss-protocol.js";
import {LOCAL_MVP_RUN_SECS,LOCAL_MVP_BASE_EXP,LOCAL_MVP_EXP_PER_ACTIVE_MIN,localMvpVictoryExp,LOCAL_MVP_PACES,armedLocalMvpPace,localMvpBalance,localMvpCatalog,localMvpEligible,createLocalMvpRun,localMvpLayout,armWorldBossRun,disarmWorldBossRun,claimWorldBossRun,closeWorldBossRun,saveWorldBossRewards,worldBossResultHtml} from "../ro-survivors-frontend-2026-12-02/standalone-world-boss.js";
const text=(es,en,zh)=>zh;
test("MVP catalogue follows upstream and exposes both native dungeon bosses, never hardcodes a UI list",()=>{
 const list=localMvpCatalog();assert.deepEqual(list.map(e=>e.key),Object.keys(BOSSES));
 for(const e of list)assert.deepEqual(e.loot,defaultLoot("dungeon",BOSSES[e.key]));
 assert.equal(localMvpCatalog((id)=>id==="phreeoni").filter(e=>e.available).length,1);
 assert.equal(localMvpEligible({level:29,mvpsDefeated:[]},["strouf"]),false);
 assert.equal(localMvpEligible({level:29,mvpsDefeated:["strouf"]},["strouf"]),true);
 assert.equal(localMvpEligible({level:30}),true);
});
test("30-minute local mode leaves original 15-minute online runs unchanged",async()=>{
 assert.equal(LOCAL_MVP_BASE_EXP,5_000_000);for(const [key,hp,atk,def] of [["maya",15,4.5,2.5],["phreeoni",10,3.75,2.5],["future-boss",10,2.5,2.5]])assert.deepEqual([1,2,3,4,5].map(n=>localMvpBalance(n,key)),[1,2,3,4,5].map(n=>({count:n,hp:n*hp,attack:(1+(n-1)*.5)*atk,defense:(1+(n-1)*.5)*def,baseExpCap:5_000_000})));assert.equal(localMvpBalance(0).count,1);assert.equal(localMvpBalance(9).baseExpCap,5_000_000);assert.equal(LOCAL_MVP_RUN_SECS,1800);assert.equal(WORLD_BOSS_RUN_SECS,900);assert.equal(WORLD_BOSS_PACE,2);
 for(const k of Object.keys(BOSSES)){
  const r=createLocalMvpRun(k,{random:()=>.05});armWorldBossRun(r);
  assert.deepEqual(localMvpLayout(BOSSES[k].stage),{runLength:1800});assert.deepEqual(localMvpLayout("wrong"),{});
  assert.equal(claimWorldBossRun({}),r);assert.deepEqual(localMvpLayout(BOSSES[k].stage),{});
  r.syncHp(66,100);assert.equal(r.phase(),2);r.syncHp(33,100);assert.equal(r.phase(),3);
  r.add(50,900);assert.equal(r.lastHitReward,null);assert.equal(r.complete(),true);assert.equal(r.lastHitReward,BOSSES[k].card);
  assert.equal(r.complete(),false);await r.settle();assert.equal(r.over(),"defeated");
  let n=0;await saveWorldBossRewards(r,reward=>{assert.equal(reward,null);n++});assert.equal(n,1);
  const html=worldBossResultHtml(r,text);assert.ok(html.includes("個人討伐獎勵"));assert.ok(!html.includes("最後一擊"));assert.ok(!html.includes("目前名次"));
  await closeWorldBossRun();
 }
});
test("fresh attempts have independent rewards; timeouts cannot award success",async()=>{
 const r=createLocalMvpRun("phreeoni",{random:()=>.99});await r.settle();assert.equal(r.complete(),false);assert.equal(r.lastHitReward,null);
 const next=createLocalMvpRun("phreeoni",{random:()=>.99});assert.equal(next.complete(),true);assert.ok(BOSSES.phreeoni.gear.some(g=>g.id===next.lastHitReward));
 assert.equal(localMvpLayout("sograt_desert").runLength,undefined);
});

test("Local MVP Base EXP tracks active real minutes, counts normal mob EXP and caps every team equally",()=>{
 assert.equal(LOCAL_MVP_EXP_PER_ACTIVE_MIN,1_070_000);
 for(const n of [1,2,3,4,5])assert.equal(localMvpBalance(n).baseExpCap,5_000_000);
 for(const [seconds,mobs,expected] of [[0,0,0],[60,0,535_000],[120,0,1_070_000],[900,0,5_000_000],[1800,0,5_000_000],[3600,0,5_000_000],[120,123.1,1069876],[60,600000,0],[-1,0,0],[NaN,0,0],[120,NaN,0]])assert.equal(localMvpVictoryExp(seconds,mobs),expected);
});
test("custom MVP supports 2/3/5 pace with identical XP for equal active time; official pace unchanged",()=>{
  assert.deepEqual(LOCAL_MVP_PACES,[2,3,5]);
  for(const pace of LOCAL_MVP_PACES){
    assert.equal(localMvpVictoryExp(pace*60,0,pace),1070000);
    const run=createLocalMvpRun("maya",{pace});assert.equal(run.pace,pace);
    armWorldBossRun(run);assert.equal(armedLocalMvpPace("ant_nest"),pace);assert.equal(armedLocalMvpPace("sograt_desert"),null);disarmWorldBossRun();
  }
  assert.throws(()=>createLocalMvpRun("maya",{pace:4}));
  assert.equal(localMvpVictoryExp(60,0,4),0);
});

test("equal active time gives equal total Base EXP budget regardless of team and pace",()=>{
 for(const n of [1,2,3,4,5])for(const pace of LOCAL_MVP_PACES){
   const mobs=100000*n;
   assert.equal(localMvpVictoryExp(130*pace,mobs,pace)+mobs,Math.floor(130/60*LOCAL_MVP_EXP_PER_ACTIVE_MIN));
   if(300*pace<=LOCAL_MVP_RUN_SECS)assert.equal(localMvpVictoryExp(300*pace,mobs,pace)+mobs,LOCAL_MVP_BASE_EXP);
 }
});
