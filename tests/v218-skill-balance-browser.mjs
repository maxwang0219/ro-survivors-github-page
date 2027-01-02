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
 async begin(boss,count,seed,profile){
  cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
  const row=RO_VERIFIED_LOADOUTS[profile]??RO_VERIFIED_ALTERNATIVES[profile],job=LOADOUT_JOBS.find(j=>j.id===profile.split("/")[0]);
  const c={...OI(job.baseJob),id:"mvp-real-play",name:"MVP synthetic playthrough",slot:0,job:job.baseJob,look:{gender:job.gender||"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:99,jobLevel:100,talents:structuredClone(row.talents),stats:structuredClone(row.attributes),inventory:[],cards:{},equipped:{}};
  c.advancedJob=glastAdvancement(c)?.id;const specs=[...new Set(Object.keys(row.talents).map(id=>It[id]).filter(n=>n?.job===c.job).map(n=>n.branch))];c.spec=specs[0];c.secondarySpec=specs[1];
  io(c);const draft=st(c.id);draft.inventory=[];draft.equipped={};draft.cards={};
  for(const [slot,g] of Object.entries(row.gear)){
    if(!g?.id)continue;
    const affixes=g.roll.map(x=>({...x}));if(g.affix)affixes.push(g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2});
    const item={...Lh(g.id,ig(g.id,5)),itemId:g.id,tier:4,quality:5,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes};
    draft.inventory.push(item);draft.equipped[slot]=item.uid;
  }
  io(draft);await outfitStorage.flush();ad({...wa(),perks:{...wa().perks,reroll:4,banish:4,focus:3,skill_seal:3}});const hero=st(c.id);const expected=Object.values(row.gear).filter(g=>g?.id).length;const worn=Object.values(hero.equipped).filter(uid=>hero.inventory.some(i=>i.uid===uid)).length;if(worn!==expected||hero.inventory.length!==expected)throw Error("invalid test kit: "+worn+"/"+expected+" gear "+hero.inventory.length);
  const mode=profile.split("/")[1],s=job.modes[mode].squad;
  writePref("squad."+c.id,{enabled:count>1,count,members:s.members.slice(0,count-1).map(x=>({...x,kit:mode})),stance:!!s.selfStance});
  // A reproducible random seed controls random choices; all native damage and HP remain untouched.
  let rng=seed>>>0;Math.random=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296};
  const isRaid=mode==="raid",isMap=mode!=="boss",run=isMap?null:createLocalMvpRun(boss);if(run)armWorldBossRun(run);
  await Zi(hero,undefined,{...An,bank:0,pace:WORLD_BOSS_PACE,...(isRaid?{raid:3}:{})},isMap?boss:BOSSES[boss].stage);
  const w=W;await w.world3d.whenReady();Es.ticker.stop();$uP0Q=true;
  // Isolated fixture grants the native local-only authority to the same
  // full-kit actor, without running adaptive preflight (which would confound
  // the compared profiles). Native level/chest/deity picks and movement then
  // execute in the normal engine, under its explicitly validated authority.
  const stage=isMap?boss:localMvpEvidenceStage(boss);
  const session={id:c.id,round:1,plan:{stage,rounds:1,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:0,strategy:isMap?(isRaid?"survival":"clear"):"boss",distance:"auto",skipGreedyLoot:true,targets:[],chest:"refine",autoRevive:true},report:{cost:0}};
  w._m7Q=session;
  if(run)w.localMvpTraining={stage,run};
  if(!trainingAuthorityStart(session)||!leijiAuthority.advance("battle",trainingAuthorityTask.context)||!trainingAuthorityAct(w))throw Error("isolated native controller authority invalid");
  w.focused.add(row.focus);w.autoPick=true;w.autoChest=true;w.autoDeity=true;
  const onOver=w.events.onGameOver;this.ended=null;this.run=run;this.w=w;
  w.events.onGameOver=won=>{
    if(!won&&w.player.dead&&w.revivesUsed<(w.stats.revives||0)){onOver?.(won);return;}
    if(!this.ended)this.ended={won:!!won,time:w.time};
    w.reviveDeclined=true;delete w._m7Q;delete w.localMvpTraining;revokeTrainingAuthority();onOver?.(won);
  };
  this.heroId=c.id;this.minHero=1;this.minParty={};this.killedAt=null;this.seed=seed;
  return {boss,count,profile,job:hero.advancedJob,focus:row.focus,deity:row.deity,plannedSkills:row.skills.slice(),gear:hero.inventory.length,worn,gearIds:hero.inventory.map(x=>x.itemId),maxHp:w.stats.maxHp,revives:w.stats.revives,slots:w.slots,roundLevel:w.level,squad:w.soloSquad?.members?.map(x=>({job:x.job,role:x.role}))||[],initialState:w.state};
 },
 async chunk(gameSeconds=60){
  const w=this.w,r=this.run;const stop=w.time+gameSeconds;let idle=0;
  // Native advance uses real fixed simulation steps; yield for actual pick callbacks.
  while(!this.ended&&w.time<stop&&w.time<1802){
    const before=w.time;
    w.advance(.1,WORLD_BOSS_PACE);
    this.minHero=Math.min(this.minHero,Math.max(0,w.hp/w.stats.maxHp));for(const m of w.soloSquad?.members||[]){const k=m.job+"."+m.mid;this.minParty[k]=Math.min(this.minParty[k]??1,Math.max(0,m.hp/(m.maxHp||m.build?.stats?.maxHp||m.hp||1)));}
    if(r?.over()==="defeated")this.killedAt??=w.time;
    if(w.time===before||w.state!=="playing"){await new Promise(res=>setTimeout(res,0));if(w.time===before&&++idle>200){return {...this.status(),stalled:true}}}
    else idle=0;
    if(r?.over()==="defeated"||r?.over()==="time"||r?.ended==="dead"){
      await new Promise(res=>setTimeout(res,0));if(w.state==="over")break;
    }
  }
  // Native async auto-choice/settlement callbacks can run before sampling.
  await new Promise(res=>setTimeout(res,0));return this.status();
 },
 status(){
  const w=this.w,r=this.run,b=w.bosses.find(x=>x.def.id===r?.bossKey);return {time:w.time,killedAt:this.killedAt,minHero:this.minHero,minParty:this.minParty,state:w.state,ended:this.ended,over:r?.over(),runEnded:r?.ended,bossHp:b?.hp??null,bossMaxHp:b?.maxHp??null,bossHpPct:b?Math.max(0,b.hp/b.maxHp):null,phase:r?.phase(),heroHp:w.hp,maxHp:w.stats.maxHp,heroDead:w.player.dead,revives:w.revivesUsed,slots:w.slots.slice(),level:w.level,deity:w.runItems.skillDeity()?.item??null,kills:w.kills,exp:w.charExp.base,victoryExp:r?.victoryExp,killTime:r?.victoryGameSeconds,damage:w.mvpDealt,skillDamage:[...w.dmgLog].map(([id,v])=>[id,[...v.values()].reduce((a,b)=>a+b,0)]),casts:w.weapons.map(x=>({id:x.id,casts:x.casts,level:x.level})),party:w.soloSquad?.members.map(x=>({job:x.job,role:x.role,hp:x.hp,down:x.down}))||[],balance:r?.balance};
 }
};`;
const seeds=(process.env.RO_MVP_SEEDS||process.env.RO_MVP_SEED||"271828").split(",").map(Number);assert.ok(seeds.every(seed=>Number.isInteger(seed)&&seed>=0));
const configs=(process.argv[2]||"maya:1:champion/boss,maya:1:champion/boss/investigate,abbey_03:1:high_priest/raid/abbey_03").split(",").map(x=>{const [boss,n,profile]=x.split(":");return {boss,count:Number(n),profile}});
let browser;
try{browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});}catch(error){server.kill();throw error}
const results=[];const output=process.env.RO_MVP_RESULT||"qa-v218-balance-smoke.json";
try{
 for(const seed of seeds)for(const {boss,count,profile} of configs){
  const context=await browser.newContext({locale:"zh-TW",serviceWorkers:"block",viewport:{width:1200,height:850}});
  await context.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  await context.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
  if(experimentalModule)await context.route("**/standalone-world-boss.js*",r=>r.fulfill({contentType:"application/javascript",body:experimentalModule}));
  await context.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+hook}));
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__mvpPlay&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const start=await page.evaluate(({boss,count,seed,profile})=>window.__mvpPlay.begin(boss,count,seed,profile),{boss,count,seed,profile});console.log("START",JSON.stringify(start));
  let last;const samples=[];
  const began=Date.now();
  for(let j=0;j<Math.ceil(Number(process.env.RO_BALANCE_SECONDS||120)/60);j++){
    last=await page.evaluate(()=>window.__mvpPlay.chunk(60));samples.push(last);console.log("RUN",seed,profile,boss,count,JSON.stringify(last));
    if(last.ended||last.state==="over"||last.stalled||last.time>=1800)break;
  }
  if(process.env.RO_BALANCE_SCREENSHOT)await page.screenshot({path:process.env.RO_BALANCE_SCREENSHOT+"-"+seed+"-"+profile.replaceAll("/","-")+"-"+boss+".png"});
  results.push({boss,count,profile,seed,hpTest,attackTest,defenseTest,start,last,samples,elapsedMs:Date.now()-began,errors});fs.writeFileSync(output,JSON.stringify(results,null,2));
  await context.close();
  assert.equal(errors.length,0);assert.ok(last.time>=Number(process.env.RO_BALANCE_SECONDS||120)-1||last.ended||last.over==="defeated","native advance");
 }
}finally{await browser.close();server.kill();}