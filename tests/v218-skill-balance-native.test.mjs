import test from "node:test";
import assert from "node:assert/strict";
import {loadAuditInput} from "../scripts/check-upstream-compat.mjs";
const {skills}=await loadAuditInput();
// Exercise native skill factory, mod and fire methods against controlled target
// and clock callbacks. This checks combat scheduling/potential raw damage, not
// full-world AI, kills, boss defenses, survivability or empirical build ranks.
function fixture(){
 const hits=[],queue=[],enemy={hp:1e12,x:10,y:0,dead:false,def:{boss:"mvp"}};
 const game={stats:{ext:{},powerMagic:1,powerMelee:1,powerRanged:1,skillMagic:1,skillMelee:1,skillRanged:1,areaSkillDmg:0,areaMult:1,areaBase:0,areaRun:0,reachMult:1},
  skillMod:()=>({dmg:0,cd:0,count:0,cast:0,double:0,bolts:0,targets:0,area:0,areaRun:0,reach:0,pierce:0,speed:0,duration:0,splash:0,splashR:0,cone:0,hit:{}}),
  sharedUpgrades(x){return x},buffValue:()=>0,player:{x:0,y:0,cast(){},sprite:{},facingX:0,facingY:0},
  enemiesInRadius:()=>[enemy],strongestVisibleEnemies:()=>[enemy],fxRoom:()=>false,
  schedule(t,op){queue.push([t,op])},damageEnemy(target,amount,status){hits.push({amount,status,target});target.hp-=amount},addFx(){}};
 return {game,hits,queue,enemy};
}
function approx(a,b){assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`)}
function noVisuals(w){w.cfg={...w.cfg,animation:false,sound:null,fxStart:null,fxTick:()=>null,fx:()=>null};return w}
for(const lv of [1,5,20]){
 test(`V2.18 Asura Lv${lv} native strike has 4x old base damage, same STR, cooldown and cast`,()=>{
  const w=noVisuals(skills.asura_strike.create()),{game,hits,enemy}=fixture();
  w.level=lv;
  const power=w.mod(game);
  const oldBase=170*(1+(lv-1)*.2);
  approx(w.cfg.dmg(lv),oldBase*4);
  assert.equal(w.cfg.cd(lv),22);
  assert.equal(w.castTime,2);
  const prior=w.power(game);game.stats.powerMagic=3;assert.equal(w.power(game),prior);
  game.stats.powerMelee=3;approx(w.power(game),prior*3);game.stats.powerMelee=1;
  assert.equal(w.fire(game,{kind:"enemy",e:enemy,all:[enemy],only:true}),true);
  assert.equal(hits.length,1);approx(hits[0].amount,oldBase*4*(1+power.dmg));
  assert.equal(hits[0].status.src,"asura_strike");assert.equal(hits[0].target,enemy);
 });
 test(`V2.18 Magnus Lv${lv} native wave stays same damage, becomes four hits at .15s and extends to .6s waves`,()=>{
  const w=noVisuals(skills.magnus_exorcismus.create()),{game,hits,queue,enemy}=fixture();w.level=lv;
  const power=w.mod(game),oldBase=20*(1+(lv-1)*.15),waves=w.cfg.ticks(lv)+power.count;
  approx(w.cfg.dmg(lv),oldBase);
  assert.equal(w.cfg.cd(lv),16);assert.equal(w.castTime,5);
  const prior=w.power(game);game.stats.powerMelee=3;assert.equal(w.power(game),prior);
  game.stats.powerMagic=3;approx(w.power(game),prior*3);game.stats.powerMagic=1;
  assert.equal(w.cfg.hitsPerTick,4);assert.equal(w.cfg.hitGap,.15);assert.equal(w.cfg.interval,.6);
  assert.equal(w.fire(game,{kind:"ground",x:enemy.x,y:enemy.y}),true);
  assert.equal(queue.length,waves*4);
  for(const [i,[time,fn]] of queue.entries()){
   approx(time,Math.floor(i/4)*.6+(i%4)*.15);fn();
   approx(hits[i].amount,oldBase*(1+power.dmg)/4);
   assert.equal(hits[i].status.strikes,4);assert.equal(hits[i].status.followUp,i%4!==0);
   assert.equal(hits[i].status.src,"magnus_exorcismus");assert.equal(hits[i].target,enemy);
  }
  approx(hits.reduce((n,x)=>n+x.amount,0),waves*oldBase*(1+power.dmg));
  assert.ok(queue.at(-1)[0]>(waves-1)*.42,"actual final hit extends beyond old final wave");
 });
}
