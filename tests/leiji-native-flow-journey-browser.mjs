// Isolated Chromium fixture: the real native start/settlement/next-run
// pipeline is used, while combat outcomes are controlled test metrics.
// No live account, network, official server or user save is used.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const origin="http://localhost/";
// Isolate the full-flow family for this fixture: the separately tested stat-only
// provider would otherwise correctly prioritize the deliberately empty stats.
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("batchSize:12,maxBatchSize:96,sliceMs:8,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,12))","batchSize:128,maxBatchSize:128,sliceMs:0,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,0))").replace("if(eligible(sc.candidate))pending=sc.candidate;","/* fixture isolates full-flow candidate, native stat journey tested separately */");
const hook=`
window.__nativeTrialJourney={
 id:"native-flow-trial-fixture",
 async setup(){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");
   const row=globalThis.RO_VERIFIED_LOADOUTS["lord_knight/clear"],j=LOADOUT_JOBS.find(x=>x.id==="lord_knight");
   const hero={...OI(j.baseJob),id:this.id,name:"Isolated Native Flow Trial",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:1,secondarySpec:2,talents:{...row.talents},stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id;
   for(const [slot,g] of Object.entries(row.gear)){
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};
     hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   this.baseUid=hero.equipped.weapon;this.betterUid=null;
   Yo({inventory:hero.inventory,cards:{},kafra:0,dust:0,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   writePref("squad."+this.id,{enabled:false,count:1,stance:false,strategy:"safe",members:[]});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+this.id,{jobId:"lord_knight",mode:"clear"});
   ds.setItem("leiji.loadout.v1."+this.id,JSON.stringify({jobId:"lord_knight",mode:"clear",skill:row.focus,focus:row.focus,deity:row.deity,skills:row.skills,gearSkill:row.focus,manualPick:false,synced:{skills:row.skills,focus:row.focus,deity:row.deity}}));
   this.plan={stage:"prontera",rounds:20,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:30,strategy:"safe",distance:"auto",targets:[],viewMode:4,autoRevive:false};
   localStorage.setItem("leiji.plan.v1."+this.id,JSON.stringify(this.plan));
   this.session={id:this.id,round:1,plan:structuredClone(this.plan),difficulty:{...An,pace:1}};
   this.initialStock=this.stock();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";
   await startTrainingSession(this.session);Es.ticker.stop();
   if(!W?._m7Q){const h=st(this.id);return {...this.status(),debug:{trainingEnabled:$uP0Q,cloud:cloudPlayBlocked,verified:verifiedTrainingUser,stageAllowed:$uP6Q(h).some(i=>i.id===this.plan.stage),bb:bb(h),owner:matchesTrainingUser(this.id),plan:this.plan,session:this.session,body:document.body.innerText.slice(-800),advanced:h?.advancedJob,job:h?.job,skills:[...flowSkills(h).keys()]}};}
   this.initialHero={stats:structuredClone(st(this.id).stats),talents:structuredClone(st(this.id).talents),equipped:structuredClone(st(this.id).equipped)};this.initialPlan=structuredClone(W._m7Q.plan);localStorage.setItem("leiji.plan.v1."+this.id,JSON.stringify(this.initialPlan));
   return this.status();
 },
 stock(){
   const h=st(this.id),a=Pt();
   return {inventory:a.inventory.map(i=>({uid:i.uid,itemId:i.itemId,refine:i.refine,cards:i.cards,jewels:i.jewels,affixes:i.affixes})).sort((x,y)=>x.uid.localeCompare(y.uid)),cards:a.cards,jewels:a.jewels,kafra:a.kafra,dust:a.dust,materials:a.materials,equipped:h?.equipped};
 },
 status(){
   const d=JSON.parse(localStorage.getItem("ro.device.ai-learning.v1")||"{}"),task=trainingAuthorityTask,auth=leijiAuthority.snapshot(),report=nativeLeijiAnalysis?.snapshot(),raw=nativeLeijiAnalysis?.candidate(),h=st(this.id);
   const snap=W?trainingTrialSnapshot(W,Ht):null;
   return {round:W?._m7Q?.round??null,phase:auth.phase,mode:auth.mode,state:W?.state,generation:task?.generation??null,weapon:h?.equipped.weapon,base:this.baseUid,better:this.betterUid,receipt:d.autonomousTrials?.[this.id]?{type:d.autonomousTrials[this.id].type,restoreKind:d.autonomousTrials[this.id].restoreRef?.kind,status:d.autonomousTrials[this.id].status,samples:d.autonomousTrials[this.id].samples.length,confirmations:d.autonomousTrials[this.id].confirmations?.length??0,before:d.autonomousTrials[this.id].before.build,after:d.autonomousTrials[this.id].after.build}:null,
   proof:d.gemGroups?.filter(x=>x.id===this.id).map(x=>({context:x.context,build:x.build,n:x.samples.length,invalid:!!x.invalid,scoped:x.samples.filter(y=>y.accountScope&&y.commonScope).length,common:x.samples.at(-1)?.commonScope,metrics:x.samples.at(-1)&&{win:x.samples.at(-1).win,deaths:x.samples.at(-1).deaths,loot:x.samples.at(-1).loot,elapsed:x.samples.at(-1).elapsed}}))??[],
   stats:h?.stats,talents:h?.talents,equipped:h?.equipped,initialHero:this.initialHero,initialPlan:this.initialPlan,sessionPlan:W?._m7Q?.plan,savedPlan:JSON.parse(localStorage.getItem("leiji.plan.v1."+this.id)||"null"),rollbackReserved:currentRollbackReservations().gear?.includes(this.baseUid)===true,planFails:W?._m7Q?.plan?.fails??null,snapshot:snap&&{build:snap.build,context:snap.context,common:snap.common,account:snap.account,manual:snap.manualOverride,locked:snap.locked},analysis:report&&{completed:report.completed,status:report.status,reason:report.reason,n:report.diagnosis?.metrics?.n??0,top:report.top?.slice(0,1)},raw:raw&&{gain:raw.gain,uid:raw.row?.uid,slot:raw.row?.slot,metric:raw.metric},dialog:document.querySelector("dialog[open]")?.textContent?.slice(0,300),stockSame:JSON.stringify(this.initialStock&&Object.fromEntries(Object.entries(this.initialStock).filter(([k])=>k!=="equipped")))===JSON.stringify(Object.fromEntries(Object.entries(this.stock()).filter(([k])=>k!=="equipped")))};
 },
 async settle({dps=100,deaths=0}={}){
   const g=W;if(!g?._m7Q)throw Error("missing battle");
   // Controlled test outcomes, not gameplay measurements.
   g.time=600;g.kills=100;g.revivesUsed=deaths;g.player.dead=false;g.state="over";g.teamStarted=Date.now()-120000;g.dmgLog=new Map([[g._m7Q.plan.focus,new Map([["physical",dps*600]])]]);
   await Pc(true);await outfitStorage.flush();
   return this.status();
 },
 stop(){W?._m7Q?.button?.click();return this.status()}
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader"]});
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"});
 const page=await ctx.newPage(),errors=[];
 page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
 page.on("console",m=>{if(["warning","error"].includes(m.type())&&/LeiJi|Session unavailable|Resolved gem|Battle settlement|配裝|出發/.test(m.text()))console.error("WARN",m.text())});
 await ctx.route("**/*",async r=>{
  if(!r.request().url().startsWith(origin))return r.abort();
  const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
  if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
  const full=path.resolve(root,f),rel=path.relative(root,full);
  if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
  return r.fulfill({path:full});
 });
 await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
 await page.goto(origin,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.__nativeTrialJourney&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const call=(method,args)=>page.evaluate(({method,args})=>window.__nativeTrialJourney[method](args),{method,args});
 const compact=s=>({round:s.round,phase:s.phase,receipt:s.receipt,proof:s.proof,snapshot:s.snapshot,analysis:s.analysis&&{completed:s.analysis.completed,status:s.analysis.status,n:s.analysis.n},stats:s.stats,focus:s.sessionPlan?.focus,deity:s.sessionPlan?.deity,savedFocus:s.savedPlan?.focus,stockSame:s.stockSame,dialog:s.dialog,debug:s.debug});
 const setup=await call("setup");console.log("START",JSON.stringify(compact(setup)));assert.equal(setup.round,1);assert.equal(setup.weapon,setup.base);
 const generation=setup.generation;
 const waitRound=async n=>{
  try{await page.waitForFunction(n=>window.__nativeTrialJourney.status().round===n&&window.__nativeTrialJourney.status().phase==="battle",n,{timeout:120000,polling:500})}
  catch(e){console.error("ROUND TIMEOUT",JSON.stringify(compact(await call("status"))));throw e}
  const s=await call("status");console.log("ROUND",n,JSON.stringify(compact(s)));assert.equal(s.generation,generation);return s;
 };
 const waitAnalysis=async()=>{
  await page.waitForFunction(()=>window.__nativeTrialJourney.status().analysis?.completed===true,undefined,{timeout:120000,polling:500});
  const s=await call("status");console.log("ANALYSIS",s.round,JSON.stringify({analysis:s.analysis,raw:s.raw,snapshot:s.snapshot}));return s;
 };
 let s=setup;
 for(let n=1;n<=5;n++){
  const a=n===5?await waitAnalysis():await call("status");assert.equal(a.weapon,setup.base);assert.equal(a.snapshot.common,setup.snapshot.common);
  const settled=await call("settle",{dps:100});console.log("SETTLED",n,JSON.stringify(compact(settled)));
  assert.ok(settled.proof.some(g=>g.scoped>=n),"exact scoped baseline count "+n);
  s=await waitRound(n+1);
 }
 assert.equal(s.receipt?.type,"flow","native YV must stage complete flow trial");
 assert.equal(s.receipt?.restoreKind,"flow");assert.equal(s.receipt.status,"trial");
 assert.equal(s.stockSame,true);assert.deepEqual(s.equipped,setup.initialHero.equipped);
 assert.notDeepEqual(s.stats,setup.initialHero.stats);
 const treatment=p=>Object.fromEntries(["skills","focus","deity","slots5"].filter(k=>Object.hasOwn(p??{},k)).map(k=>[k,p[k]]));
 assert.deepEqual(treatment(s.savedPlan),treatment(s.sessionPlan),"durable local plan equals actual native session plan");
 assert.notDeepEqual(treatment(s.sessionPlan),treatment(setup.initialPlan),"actual selected flow treatment changed");
 assert.equal(s.savedPlan.rounds,setup.initialPlan.rounds);assert.equal(s.savedPlan.strategy,setup.initialPlan.strategy);
 const degraded=await call("settle",{dps:120,deaths:1});console.log("FLOW CANDIDATE DEATH",JSON.stringify(compact(degraded)));
 assert.equal(degraded.receipt?.samples,1);
 const rolled=await waitRound(7);assert.equal(rolled.receipt,null);assert.equal(rolled.stockSame,true);
 assert.deepEqual(rolled.stats,setup.initialHero.stats);assert.deepEqual(rolled.talents,setup.initialHero.talents);
 assert.deepEqual(rolled.equipped,setup.initialHero.equipped);
 assert.deepEqual(treatment(rolled.sessionPlan),treatment(setup.initialPlan));
 assert.deepEqual(treatment(rolled.savedPlan),treatment(setup.initialPlan));
 console.log("PASS actual native whole-flow plan/hero atomic start and rollback");
 assert.deepEqual(errors,[]);
 console.log("PASS native YV actual start and five atomic fixture baseline settlements");
}finally{await browser?.close()}
