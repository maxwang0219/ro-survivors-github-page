// Isolated native local MVP journey. No outcome, HP, damage, reward or skill-pick injection.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),origin="http://localhost/";
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("batchSize:12,maxBatchSize:96,sliceMs:8,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,12))","batchSize:128,maxBatchSize:128,sliceMs:0,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,0))");
const argValue=name=>process.argv.find(x=>x.startsWith("--"+name+"="))?.split("=")[1];
const count=Number(process.env.MVP_TEST_ROUNDS??argValue("rounds")??6);
const assetRetryTest=process.env.MVP_ASSET_RETRY_TEST??argValue("asset-retry")??"";
let mapFailures=0,sceneRetries=0;
const resourceTest=process.env.MVP_RESOURCE_TEST==="1",realTicker=process.env.MVP_REAL_TICKER==="1";
if(resourceTest)assert.ok(count>=20,"resource regression needs at least twenty real restarts");
const snapshotRounds=new Set((process.env.MVP_HEAP_SNAPSHOT??"").split(",").filter(Boolean).map(Number));
for(const round of snapshotRounds)assert.ok(Number.isInteger(round)&&round>=0&&round<=count,"invalid snapshot round");
const snapshotDir=process.env.MVP_HEAP_SNAPSHOT_DIR??"heap-debug";
if(snapshotRounds.size)fs.mkdirSync(snapshotDir,{recursive:true});
const measureHeap=resourceTest||snapshotRounds.size>0||realTicker;
const soulFile="build/soul_linker-JI7_ZzFw.js";
const soulProbe=measureHeap?fs.readFileSync(path.join(root,soulFile),"utf8")+`
globalThis.__dotMvpPixmapCache=()=>({entries:No._cache.size,canvases:[...No._cache.keys()].filter(k=>k?.nodeName==="CANVAS").length});
`:null;
const key=process.env.MVP_TEST_BOSS??"maya",pace=Number(process.env.MVP_TEST_PACE??5),team=Number(process.env.MVP_TEST_TEAM??1),balanceTest=process.env.MVP_BALANCE_TEST==="1";
const hook=`
window.__mvpJourney={
 id:"isolated-mvp-journey",
 startTicker(){Es.ticker.start()},
 resourceProbe(){
   const cache=globalThis.__dotMvpPixmapCache?.(),queues={pending:0,stale:0,capacity:0,groups:0};
   const todo=[Es.stage?.renderGroup],seen=new Set;
   while(todo.length){
     const group=todo.pop();if(!group||seen.has(group))continue;seen.add(group);queues.groups++;
     const measure=(q,depth)=>{if(!q||!Array.isArray(q.list))return;queues.pending+=q.index;queues.capacity+=q.list.length;
       for(let n=0;n<q.index;n++){const c=q.list[n];if(!c||c.destroyed||c.parentRenderGroup!==group||depth!==undefined&&String(c.relativeRenderGroupDepth)!==depth)queues.stale++}};
     for(const [depth,q] of Object.entries(group.childrenToUpdate??{}))measure(q,depth);
     measure(group.childrenRenderablesToUpdate);
     todo.push(...group.renderGroupChildren??[]);
   }
   return {cache,queues,glRefs:typeof ehRefs==="undefined"?eh.size:ehRefs.size,
     scene:W?.world3d?.scene?.children?.length,tex:W?.world3d?.renderer?.info?.memory?.textures,
     dom:document.querySelectorAll("*").length,canvases:document.querySelectorAll("canvas").length};
 },
 async setup(){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");
   const j=LOADOUT_JOBS.find(x=>x.id==="lord_knight"),row=globalThis.RO_VERIFIED_LOADOUTS["lord_knight/boss"];
   const hero={...OI(j.baseJob),id:this.id,name:"Isolated MVP",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:1,secondarySpec:2,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id;hero.talents=PE(Object.entries(hero.talents),hero.job,hero.jobLevel,Mv(hero,[hero.spec,hero.secondarySpec]));
   for(const [slot,g] of Object.entries(row.gear)){
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};
     hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   const weapon=hero.inventory.find(i=>i.uid===hero.equipped.weapon);
   if(!${balanceTest}){hero.inventory.push({...structuredClone(weapon),uid:"mvp-test-better-weapon",refine:10});weapon.refine=0;}
   Yo({inventory:hero.inventory,cards:{},kafra:0,dust:0,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   // Isolated endgame account has the normal learned Chronicle perks.
   // These are existing native unlock ranks, not injected battle outcomes.
   ad({...wa(),perks:{...wa().perks,reroll:4,banish:4,focus:3,skill_seal:3}});
   writePref("squad."+this.id,{enabled:${team}>1,count:${team},stance:false,strategy:${balanceTest}?"manual":"auto",members:${team}===1?[]:[{job:"paladin",role:"tank",stance:true,kit:"boss"},{job:"high_priest",role:"heal",kit:"boss"},{job:"sniper",role:"strike",kit:"boss"},{job:"high_wizard",role:"strike",kit:"boss"}]});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+this.id,{jobId:j.id,mode:"boss"});
   const native=flowSkills(st(this.id));const selected=[...new Set([...native].filter(([id,v])=>v.starting).map(([id])=>id).concat([row.focus,row.deity],row.skills.filter(id=>native.has(id))))].slice(0,5);
   for(const id of native.keys())if(selected.length<5&&!selected.includes(id))selected.push(id);
   if(!selected.includes(row.focus)||!selected.includes(row.deity))throw Error("fixture focus not legal");
   const stage=localMvpEvidenceStage(${JSON.stringify(key)});
   const plan={stage,rounds:${count+1},mvpPace:${pace},skills:selected,focus:row.focus,deity:row.deity,focusCap:0,strategy:"boss",distance:"auto",targets:[],viewMode:4,autoRevive:false,editedSkills:true};
   ds.setItem("leiji.loadout.v1."+this.id,JSON.stringify({jobId:j.id,mode:"boss",skill:row.focus,focus:row.focus,deity:row.deity,skills:selected,gearSkill:row.focus,manualPick:true,synced:{skills:selected,focus:row.focus,deity:row.deity}}));
   localStorage.setItem("leiji.plan.v1."+this.id,JSON.stringify(plan));
   this.stage=stage;this.plan=plan;
   $uP0Q=true;verifiedTrainingUser="isolated-owner";
   if(${process.env.MVP_PANEL_TEST==="1"?"true":"false"}){$uP8Q(this.id,stage);return {panel:!!document.getElementById("leiji-plan")};}
   await startTrainingSession({id:this.id,round:1,plan:structuredClone(plan),difficulty:{...An,pace:${pace}}});Es.ticker.stop();
   return this.status();
 },
 status(){
   const d=JSON.parse(localStorage.getItem("ro.device.ai-learning.v1")||"{}"),h=st(this.id),task=trainingAuthorityTask,auth=leijiAuthority.snapshot(),report=nativeLeijiAnalysis?.snapshot();
   const snap=W?trainingTrialSnapshot(W,Ht):null;
   return {round:W?._m7Q?.round??null,phase:auth.phase,stage:W?.stageId,semantic:W?._m7Q?.plan.stage,local:W?.localMvpTraining?.stage,pace:W?.difficulty?.pace,wb:W?.wbRun?.bossKey,runLength:W?.script?.runLength,time:W?.time,state:W?.state,learningStatus:W?.localMvpLearningStatus,actualSkills:W?.slots,actualDeity:W?.runItems?.skillDeity?.()?.item,plan:W?._m7Q?.plan,generation:task?.generation,snap:snap&&{mode:snap.mode,stage:snap.stage,bossKey:snap.bossKey,context:snap.context,common:snap.common},proof:d.gemGroups?.filter(x=>x.id===this.id).map(x=>({mode:x.mode,stage:x.stage,bossKey:x.bossKey,n:x.samples.length,invalid:!!x.invalid,scoped:x.samples.filter(y=>y.accountScope&&y.commonScope).length,metrics:x.samples.at(-1)}))??[],receipt:d.autonomousTrials?.[this.id]?.status??null,receiptSamples:d.autonomousTrials?.[this.id]?.samples?.length??0,history:(d.autonomousHistory??[]).map(({type,outcome,reason})=>({type,outcome,reason})),recommendations:JSON.parse(localStorage.getItem("ro.device.ai-recommendations.v1")||"[]"),analysis:report&&{completed:report.completed,n:report.diagnosis?.metrics?.n??0},combat:readPref("combat."+this.id,[])[0]??null,save:!!Ah(this.id),hero:h?.job,dialog:document.querySelector("dialog[open]")?.textContent?.slice(0,400)};
 },
 async chunk(){
   const g=W;Es.ticker.stop();if(!g?._m7Q)return this.status();
   await g.world3d.whenReady();let ticks=0;
   for(;ticks<1000&&W===g&&g.state==="playing";ticks++)g.tick(.05);
   await new Promise(r=>setTimeout(r,0));return {...this.status(),ticks};
 }
};
`;
let browser;
try{
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
  const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"});
  await ctx.route("**/*",async r=>{
    if(!r.request().url().startsWith(origin))return r.abort();
    const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
    if(assetRetryTest&&f==="assets/maps/anthell02/map.json"&&mapFailures<(assetRetryTest==="stop"?9:3)){mapFailures++;return r.fulfill({status:503,body:"isolated map failure"});}
    if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
    if(f===soulFile&&soulProbe)return r.fulfill({contentType:"application/javascript",body:soulProbe});
    const full=path.resolve(root,f),rel=path.relative(root,full);
    if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
    return r.fulfill({path:full});
  });
  await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>{errors.push(e.message);console.log("PAGE ERROR",e.message)});
  page.on("console",m=>{if(m.text().includes("[leiji] Stage asset retry"))sceneRetries++;if(["warning","error"].includes(m.type())&&/LeiJi|MVP|Session unavailable|Resolved gem|配裝|出發/.test(m.text()))console.log("WARN",m.text())});
  await page.goto(origin,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__mvpJourney&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const call=method=>page.evaluate(m=>window.__mvpJourney[m](),method);
  if(assetRetryTest==="stop"){
    const pending=call("setup");
    await page.waitForFunction(()=>document.querySelector(".lj-asset-retry-control")?.textContent.includes("自動重試"),undefined,{timeout:45000,polling:100});
    await page.getByRole("button",{name:"停止並交還主控"}).click();
    const result=await pending;
    assert.ok(sceneRetries>=1);assert.ok(mapFailures>=3);assert.equal(result.round,null);assert.notEqual(result.phase,"battle");assert.deepEqual(errors,[]);
    console.log("MVP ASSET STOP VERIFIED",JSON.stringify({mapFailures,sceneRetries,phase:result.phase}));
  }else{
  const initial=await call("setup");
  if(assetRetryTest){assert.equal(mapFailures,3);assert.equal(sceneRetries,1);assert.equal(initial.round,1);assert.equal(initial.phase,"battle");assert.equal(await page.locator(".lj-asset-retry-control").count(),0);assert.deepEqual(errors,[]);console.log("MVP ASSET RETRY VERIFIED",JSON.stringify({mapFailures,sceneRetries,round:initial.round,phase:initial.phase}));}

  if(process.env.MVP_PANEL_TEST==="1"){
    assert.equal(initial.panel,true);const panel=page.locator("#leiji-plan");
    await panel.getByRole("button",{name:"MVP 打王",exact:true}).click();
    const stage=panel.locator("[data-stage-groups] + label select");
    assert.deepEqual(await stage.locator("option").evaluateAll(options=>options.map(x=>x.value)),["local-mvp:maya","local-mvp:phreeoni"]);
    const speeds=panel.locator("label").filter({hasText:"MVP 戰鬥倍速"}).locator("select");
    assert.deepEqual(await speeds.locator("option").evaluateAll(options=>options.map(x=>x.value)),["2","3","5"]);
    await speeds.selectOption("5");await panel.locator("[data-rounds]").getByRole("button",{name:"200 場",exact:true}).click();
    assert.equal(await panel.locator("[data-rounds] button[aria-pressed=true]").textContent(),"200 場");
    assert.ok(await panel.locator("[data-focus]").isVisible());assert.ok(await panel.locator("[data-deity]").isVisible());
    await page.screenshot({path:"test-results-mvp-panel.png"});
    assert.deepEqual(errors,[]);console.log("MVP PANEL VERIFIED: both native bosses, ×2/3/5, 200 rounds, independent controls");
    process.exitCode=0;
  }else{
  console.log("MVP START",JSON.stringify(initial));assert.equal(initial.round,1);assert.equal(initial.semantic,"local-mvp:"+key);assert.equal(initial.pace,pace);assert.equal(initial.runLength,1800);assert.equal(initial.save,false);
  const actual=[],resources=[];let s=initial;
  const cdp=measureHeap?await ctx.newCDPSession(page):null;
  async function measureResources(run){
    if(!cdp)return;
    // The page keeps the same JS realm and hero. All samples follow native
    // settlement and the next world launch, not a browser reload.
    for(let i=0;i<3;i++)await cdp.send("HeapProfiler.collectGarbage");
    const used=await cdp.send("Runtime.getHeapUsage");
    const probe=await call("resourceProbe");
    const value={run,heapAfterMB:Math.round(used.usedSize/1048576*100)/100,...probe};
    resources.push(value);console.log("MVP RESOURCE",JSON.stringify(value));
    if(snapshotRounds.has(run)){
      // Write CDP chunks synchronously as delivered; do not retain them in
      // Node or evaluate additional references in the browser while capturing.
      const filename=path.join(snapshotDir,`round-${String(run).padStart(3,"0")}.heapsnapshot`);
      const fd=fs.openSync(filename,"w");
      const chunk=({chunk})=>fs.writeSync(fd,chunk,null,"utf8");
      cdp.on("HeapProfiler.addHeapSnapshotChunk",chunk);
      try{await cdp.send("HeapProfiler.takeHeapSnapshot",{reportProgress:false,captureNumericValue:true})}
      finally{cdp.off("HeapProfiler.addHeapSnapshotChunk",chunk);fs.closeSync(fd)}
      console.log("MVP HEAP SNAPSHOT",filename,fs.statSync(filename).size);
    }
  }
  await measureResources(0);
  if(realTicker)await call("startTicker");
  for(let n=1;n<=count;n++){
    const start=Date.now();let last=null,stall=0;
    while(Date.now()-start<240000){
      const r=realTicker?(await page.waitForTimeout(120),await call("status")):await call("chunk");
      if(r.round!==n||r.phase!=="battle"&&r.state==="over")break;
      if(!realTicker&&!r.ticks&&last?.time===r.time)stall++;else stall=0;
      if(stall>100)throw Error("MVP native paused/stalled "+JSON.stringify(r));
      if(!realTicker&&r.wb&&r.phase==="battle"&&!r.analysis?.completed&&r.time<70)await page.waitForFunction(()=>window.__mvpJourney.status().analysis?.completed===true,undefined,{timeout:120000,polling:500});
      if(!r.ticks)await page.waitForTimeout(30);last=r;
    }
    s=await call("status");actual.push(s.combat);console.log("MVP NATIVE",n,JSON.stringify(s));
    await page.waitForFunction(n=>window.__mvpJourney.status().round===n&&window.__mvpJourney.status().phase==="battle",n+1,{timeout:60000,polling:500});
    s=await call("status");assert.equal(s.semantic,"local-mvp:"+key);assert.equal(s.generation,initial.generation);assert.equal(s.save,false);
    if(n===1||n%5===0||n===count||snapshotRounds.has(n))await measureResources(n);
  }
  if(resourceTest){
    // Allow legitimate cold sprite/skill loading in the first ten battles.
    // A fresh 512px cache entry every battle is not legitimate warm growth.
    const warm=resources.find(s=>s.run===10),last=resources.at(-1);
    assert.ok(warm?.cache&&last?.cache,"native Pixi cache probe available");
    console.log("MVP RESOURCE SUMMARY",JSON.stringify({key,pace,count,resources,warmToLastMB:last.heapAfterMB-warm.heapAfterMB}));
    assert.ok(last.cache.canvases-warm.cache.canvases<=4,"procedural canvas cache must plateau");
    assert.ok(last.glRefs<=warm.glRefs+4,"renderer diagnostic context registry must stay bounded");
    assert.ok(last.queues.stale<=warm.queues.stale+64,"removed scene nodes must not accumulate in Pixi queues");
    assert.ok(last.queues.capacity<=warm.queues.capacity+256,"pending renderer queue storage must remain bounded");
    assert.ok(last.heapAfterMB-warm.heapAfterMB<=64,"post-GC heap cannot keep accumulating a full scene each battle");
  }
  if(realTicker&&!resourceTest&&count>=10){
    const warm=resources.find(s=>s.run===5),last=resources.at(-1);
    console.log("MVP LIVE RENDER SUMMARY",JSON.stringify({count,resources,warmToLastMB:last.heapAfterMB-warm.heapAfterMB}));
    assert.ok(last.queues.stale<=warm.queues.stale+64,"normal renderer queues must not retain detached worlds");
    assert.ok(last.heapAfterMB-warm.heapAfterMB<=48,"normal rendered battles must not accumulate old scenes");
  }
  if(cdp)await cdp.detach();
  assert.ok(actual.every(r=>r?.stage==="local-mvp:"+key&&r.mode==="boss"&&r.cardDifficulty==="MVP ×"+pace),"all native rows must be separated from ordinary map");
  assert.equal(new Set(actual.map(r=>r.at)).size,count);
  if(balanceTest){
    assert.ok(actual.every(r=>r.squad===team),"native real team count must match the fixture");
    console.log("MVP BALANCE",JSON.stringify({key,pace,team,runs:actual.map(r=>({win:r.win,gameSeconds:r.mvpSeconds,settlementSeconds:r.seconds,baseXP:r.baseXP,deaths:r.deaths,allyDown:r.allyDown??0}))}));
  }else assert.ok(s.proof.some(g=>g.mode==="boss"&&g.stage==="local-mvp:"+key&&g.scoped>=Math.min(5,count)),"native boss evidence must be durable and scoped");
  if(!balanceTest&&count>=6)assert.ok(s.receipt||s.history.length,"native training must actually open a candidate after the baseline");
  if(!balanceTest&&count>=16)assert.ok(s.history.length||s.receiptSamples>=5,"extended native run must reach a candidate decision or five proof samples");
  assert.deepEqual(errors,[]);console.log("MVP REAL SUMMARY",JSON.stringify({runs:count,wins:actual.filter(x=>x.win).length,proof:s.proof,receipt:s.receipt,receiptSamples:s.receiptSamples,history:s.history,recommendations:s.recommendations,pace}));
  }
}
}finally{await browser?.close()}
