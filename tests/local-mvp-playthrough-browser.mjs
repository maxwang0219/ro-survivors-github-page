import fs from "node:fs";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import assert from "node:assert/strict";
// Real fixed-step native combat, ordinary skill/deity choices and AI movement.
// No direct boss damage, invulnerability, fabricated EXP or real user saves.
const root=process.cwd()+"/ro-survivors-frontend-2026-12-02/";
const python=process.env.RO_MVP_PYTHON||"python3";
const server=spawn(python,["serve_local.py","--no-browser","--port","0"],{cwd:process.cwd()});
const url=await new Promise((resolve,reject)=>{let s="";const timer=setTimeout(()=>reject(Error("server timeout")),15000);server.stdout.on("data",d=>{s+=d;const m=s.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});server.stderr.on("data",d=>console.error(String(d)));server.once("exit",code=>reject(Error("server exited "+code)));server.once("error",reject)});
const main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");
const hpTest=Number(process.env.RO_MVP_HP_MULT||1),combatTest=Number(process.env.RO_MVP_COMBAT_MULT||1),attackTest=Number(process.env.RO_MVP_ATTACK_MULT||combatTest),defenseTest=Number(process.env.RO_MVP_DEFENSE_MULT||combatTest);assert.ok(Number.isFinite(hpTest)&&hpTest>=1&&hpTest<=100&&[attackTest,defenseTest].every(n=>Number.isFinite(n)&&n>=1&&n<=20));
const bossModule=fs.readFileSync(root+"standalone-world-boss.js","utf8");
const marker="const base=LOCAL_MVP_TUNING[bossKey]??LOCAL_MVP_DEFAULT;";if(hpTest!==1||attackTest!==1||defenseTest!==1)assert.equal(bossModule.split(marker).length,2);
const experimentalModule=hpTest===1&&attackTest===1&&defenseTest===1?null:bossModule.replace(marker,"const base={hp:"+hpTest+",attack:"+attackTest+",defense:"+defenseTest+"};");
const hook=`
window.__mvpPlay={
 async begin(boss,count,seed){
  cl();Gt.hide();Es.ticker.stop();$uP0Q=true;
  const row=RO_VERIFIED_LOADOUTS["assassin_cross/boss"],job=LOADOUT_JOBS.find(j=>j.id==="assassin_cross");
  const c={...OI(job.baseJob),id:"mvp-real-play",name:"MVP synthetic playthrough",slot:0,job:job.baseJob,look:{gender:job.gender||"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:99,jobLevel:100,talents:structuredClone(row.talents),stats:structuredClone(row.attributes),inventory:[],cards:{},equipped:{}};
  c.advancedJob=glastAdvancement(c)?.id;
  io(c);const draft=st(c.id);draft.inventory=[];draft.equipped={};draft.cards={};
  for(const [slot,g] of Object.entries(row.gear)){
    if(!g?.id)continue;
    const affixes=g.roll.map(x=>({...x}));if(g.affix)affixes.push(g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2});
    const item={...Lh(g.id,ig(g.id,5)),itemId:g.id,tier:4,quality:5,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes};
    draft.inventory.push(item);draft.equipped[slot]=item.uid;
  }
  io(draft);await outfitStorage.flush();const hero=st(c.id);const expected=Object.values(row.gear).filter(g=>g?.id).length;const worn=Object.values(hero.equipped).filter(uid=>hero.inventory.some(i=>i.uid===uid)).length;if(worn!==expected||hero.inventory.length!==expected)throw Error("invalid test kit: "+worn+"/"+expected+" gear "+hero.inventory.length);
  const s=job.modes.boss.squad;
  writePref("squad."+c.id,{enabled:count>1,count,members:s.members.slice(0,count-1).map(x=>({...x,kit:"boss"})),stance:!!s.selfStance});
  // A reproducible random seed controls random choices; all native damage and HP remain untouched.
  let rng=seed>>>0;Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296};
  const run=createLocalMvpRun(boss);armWorldBossRun(run);
  await Zi(hero,undefined,{...An,bank:0,pace:WORLD_BOSS_PACE},BOSSES[boss].stage);
  const w=W;await w.world3d.whenReady();Es.ticker.stop();$uP0Q=true;
  // Use native Leiji decision policy as an input controller ONLY. MVP does not
  // expose Leiji itself. No rewards or next-run scheduling from this helper.
  w._m7Q={id:c.id,round:1,plan:{stage:w.stageId,rounds:1,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:0,strategy:"boss",distance:"melee",skipGreedyLoot:true,targets:[],chest:"refine",autoRevive:false},report:{cost:0}};
  w.focused.add(row.focus);w.autoPick=true;w.autoChest=true;w.autoDeity=true;
  const onOver=w.events.onGameOver;this.ended=null;this.run=run;this.w=w;
  w.events.onGameOver=won=>{
    if(!won&&w.player.dead&&w.revivesUsed<(w.stats.revives||0)){onOver?.(won);return;}
    if(!this.ended)this.ended={won:!!won,time:w.time};
    w.reviveDeclined=true;delete w._m7Q;onOver?.(won);
  };
  this.heroId=c.id;this.minHero=1;this.minParty={};this.killedAt=null;this.seed=seed;
  return {boss,count,job:hero.advancedJob,focus:row.focus,gear:hero.inventory.length,worn,gearIds:hero.inventory.map(x=>x.itemId),maxHp:w.stats.maxHp,revives:w.stats.revives,slots:w.slots,roundLevel:w.level,squad:w.soloSquad?.members?.map(x=>({job:x.job,role:x.role}))||[],initialState:w.state};
 },
 async chunk(gameSeconds=60){
  const w=this.w,r=this.run;const stop=w.time+gameSeconds;let idle=0;
  // Native advance uses real fixed simulation steps; yield for actual pick callbacks.
  while(!this.ended&&w.time<stop&&w.time<1802){
    const before=w.time;
    w.advance(.1,WORLD_BOSS_PACE);
    this.minHero=Math.min(this.minHero,Math.max(0,w.hp/w.stats.maxHp));for(const m of w.soloSquad?.members||[]){const k=m.job+"."+m.mid;this.minParty[k]=Math.min(this.minParty[k]??1,Math.max(0,m.hp/(m.maxHp||m.build?.stats?.maxHp||m.hp||1)));}
    if(r.over()==="defeated")this.killedAt??=w.time;
    if(w.time===before||w.state!=="playing"){await new Promise(res=>setTimeout(res,0));if(w.time===before&&++idle>200){return {...this.status(),stalled:true}}}
    else idle=0;
    if(r.over()==="defeated"||r.over()==="time"||r.ended==="dead"){
      await new Promise(res=>setTimeout(res,0));if(w.state==="over")break;
    }
  }
  // Native async auto-choice/settlement callbacks can run before sampling.
  await new Promise(res=>setTimeout(res,0));return this.status();
 },
 status(){
  const w=this.w,r=this.run,b=w.bosses.find(x=>x.def.id===r.bossKey);return {time:w.time,killedAt:this.killedAt,minHero:this.minHero,minParty:this.minParty,state:w.state,ended:this.ended,over:r.over(),runEnded:r.ended,bossHp:b?.hp??null,bossMaxHp:b?.maxHp??null,bossHpPct:b?Math.max(0,b.hp/b.maxHp):null,phase:r.phase(),heroHp:w.hp,maxHp:w.stats.maxHp,heroDead:w.player.dead,revives:w.revivesUsed,slots:w.slots.slice(),level:w.level,deity:w.runItems.skillDeity()?.item??null,kills:w.kills,exp:w.charExp.base,victoryExp:r.victoryExp,killTime:r.victoryGameSeconds,damage:w.mvpDealt,party:w.soloSquad?.members.map(x=>({job:x.job,role:x.role,hp:x.hp,down:x.down}))||[],balance:r.balance};
 }
};`;
const seed=Number(process.env.RO_MVP_SEED||271828);assert.ok(Number.isInteger(seed)&&seed>=0);
const configs=(process.argv[2]||"maya:1,maya:5,phreeoni:1,phreeoni:5").split(",").map(x=>{const [boss,n]=x.split(":");return {boss,count:Number(n)}});
const browser=await chromium.launch({headless:true,channel:"chrome",args:["--enable-unsafe-swiftshader"]});
const results=[];const output=process.env.RO_MVP_RESULT||"../mvp-test-temp/mvp-playthrough.json";
try{
 for(const {boss,count} of configs){
  const context=await browser.newContext({locale:"zh-TW",serviceWorkers:"block",viewport:{width:1200,height:850}});
  await context.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  await context.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
  if(experimentalModule)await context.route("**/standalone-world-boss.js*",r=>r.fulfill({contentType:"application/javascript",body:experimentalModule}));
  await context.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+hook}));
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__mvpPlay&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const start=await page.evaluate(({boss,count,seed})=>window.__mvpPlay.begin(boss,count,seed),{boss,count,seed});console.log("START",JSON.stringify(start));
  let last;const samples=[];
  const began=Date.now();
  for(let j=0;j<40;j++){
    last=await page.evaluate(()=>window.__mvpPlay.chunk(60));samples.push(last);console.log("RUN",boss,count,JSON.stringify(last));
    if(last.ended||last.state==="over"||last.over==="defeated"||last.stalled||last.time>=1800)break;
  }
  results.push({boss,count,seed,hpTest,attackTest,defenseTest,start,last,samples,elapsedMs:Date.now()-began,errors});fs.writeFileSync(output,JSON.stringify(results,null,2));
  await context.close();
  assert.equal(errors.length,0);if(!experimentalModule){assert.equal(last.over,"defeated","MVP must be defeated by native combat");assert.ok(last.killedAt<(count===1?780:900));assert.ok(last.exp<=Math.min(5000000,Math.floor(last.killTime/2/60*440000))+1,"total Base EXP must stay within the time budget");}
 }
}finally{await browser.close();server.kill();}