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
// Only test scheduling is accelerated; native registry/scan, decisions and save logic are untouched.
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("batchSize:12,maxBatchSize:96,sliceMs:8,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,12))","batchSize:128,maxBatchSize:128,sliceMs:0,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,0))");
const protectedSlot=process.argv.includes("--protected-slot");
const manualPick=process.argv.includes("--manual-pick");
const manualSkills=process.argv.includes("--manual-skills");
const lockSkills=process.argv.includes("--lock-skills");
const npcFeedback=process.argv.includes("--npc-feedback");
const realRaid=process.argv.includes("--real-battle");
const realKind=process.argv.includes("--real-gear")?"equipment":process.argv.includes("--real-card")?"card":process.argv.includes("--real-gem")?"gem":null;
const realBattle=realRaid||!!realKind;
const hook=`
window.__nativeTrialJourney={
 id:"native-trial-fixture",
 async setup(){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");
   const row=globalThis.RO_VERIFIED_LOADOUTS[${JSON.stringify(realRaid?"creator/raid/abbey_03":"lord_knight/clear")}],j=LOADOUT_JOBS.find(x=>x.id===${JSON.stringify(realRaid?"creator":"lord_knight")});
   const hero={...OI(j.baseJob),id:this.id,name:"Isolated Native Trial",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:${realRaid||npcFeedback?0:1},secondarySpec:${realRaid?1:2},talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id;
   if(${npcFeedback})hero.talents=PE(Object.entries(hero.talents),hero.job,hero.jobLevel,Mv(hero,[hero.spec,hero.secondarySpec]));
   for(const [slot,g] of Object.entries(row.gear)){
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,refine:slot==="weapon"&&${JSON.stringify(realKind)}!=="card"&&${JSON.stringify(realKind)}!=="gem"?0:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};
     if(${protectedSlot}&&slot==="head_top")i.safe=true;hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   const weapon=hero.inventory.find(i=>i.uid===hero.equipped.weapon);
   this.baseUid=weapon.uid;this.betterUid="better-native-weapon";
   const cards={},jewels={},socketKind=${JSON.stringify(realKind)};
   if(["card","gem"].includes(socketKind)){
     const {nativeLeijiPanel,nativeLeijiPanelProjection}=await import("../standalone-leiji-native-analysis.js"),focus=row.focus,power=waveAttributes({skillRegistry:we},j.id,"clear",{skill:focus})?.wavePower;
     const panel=h=>nativeLeijiPanel(K5(h),yg(h).mods,focus),full=panel(hero),field=socketKind==="card"?"cards":"jewels",choices=[];
     for(const [slot,uid] of Object.entries(hero.equipped)){
       const i=hero.inventory.find(x=>x.uid===uid);
       for(let hole=0;hole<(i[field]??[]).length;hole++){const value=i[field][hole];if(!value)continue;
         const draft=structuredClone(hero);draft.inventory.find(x=>x.uid===uid)[field][hole]=null;
         const p=nativeLeijiPanelProjection(panel(draft),full,{focusPower:power});
         if(p.trialEligible)choices.push({slot,uid,hole,value,gain:p.gain,metric:p.metric,field});
       }
     }
     choices.sort((a,b)=>b.gain-a.gain);const choice=choices[0];if(!choice)throw Error("No native reversible "+socketKind+" panel candidate for fixture");
     const item=hero.inventory.find(x=>x.uid===choice.uid);item[field][choice.hole]=null;(socketKind==="card"?cards:jewels)[choice.value]=1;this.socket=choice;this.betterUid=null;
   }else hero.inventory.push({...structuredClone(weapon),uid:this.betterUid,refine:10});
   Yo({inventory:hero.inventory,cards,kafra:0,dust:0,materials:{},unlocks:[],jewels});sd([hero]);await outfitStorage.flush();
   writePref("squad."+this.id,${JSON.stringify(realRaid?{enabled:true,count:5,stance:false,strategy:"raid",members:[{job:"high_priest",role:"heal",kit:"raid"},{job:"paladin",role:"tank",stance:true,kit:"raid"},{job:"sniper",role:"strike",kit:"boss"},{job:"gunslinger",role:"strike",kit:"boss"}]}:{enabled:false,count:1,stance:false,strategy:"safe",members:[]})});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+this.id,{jobId:j.id,mode:"clear"});
   ds.setItem("leiji.loadout.v1."+this.id,JSON.stringify({jobId:j.id,mode:"clear",skill:row.focus,focus:row.focus,deity:row.deity,skills:row.skills,gearSkill:row.focus,manualPick:${manualPick},synced:{skills:row.skills,focus:row.focus,deity:row.deity}}));
   const native=flowSkills(st(this.id)),selected=${manualSkills}?row.skills.filter(id=>native.has(id)):row.skills.slice();
   if(${manualSkills})for(const id of ["endure","hp_recovery","advanced_concentration","auto_counter"])if(selected.length<5&&native.has(id)&&!selected.includes(id))selected.push(id);
   if(${npcFeedback}){
     const legal=[...new Set([...native].filter(([id,v])=>v.starting).map(([id])=>id).concat([row.focus,row.deity],row.skills.filter(k=>native.has(k))))].slice(0,5);
     if(!legal.every(k=>native.has(k))||!legal.includes(row.focus)||!legal.includes(row.deity))throw Error("fixture focus not legal in native tree");
     for(const k of native.keys())if(legal.length<5&&!legal.includes(k))legal.push(k);
     selected.splice(0,selected.length,...legal);
     ds.setItem("leiji.loadout.v1."+this.id,JSON.stringify({jobId:j.id,mode:"clear",skill:row.focus,focus:row.focus,deity:row.deity,skills:selected,gearSkill:row.focus,manualPick:true,synced:{skills:selected,focus:row.focus,deity:row.deity}}));
   }
   this.plan={stage:${JSON.stringify(realRaid?"abbey_03":"prontera")},${realRaid?"raidChoice:{raid:3,pace:5},":""}rounds:${realBattle?30:20},skills:selected,focus:row.focus,deity:row.deity,focusCap:30,strategy:"safe",distance:"auto",targets:[],viewMode:4,autoRevive:false,editedSkills:${manualSkills},lockSkills:${lockSkills}};
   if(${npcFeedback})ds.setItem("leiji.plan.v1."+this.id,JSON.stringify(this.plan));
   this.session={id:this.id,round:1,plan:structuredClone(this.plan),difficulty:{...An,pace:1}};
   this.initialStock=this.stock();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";
   await startTrainingSession(this.session);Es.ticker.stop();
   if(!W?._m7Q){const h=st(this.id);return {...this.status(),debug:{trainingEnabled:$uP0Q,cloud:cloudPlayBlocked,verified:verifiedTrainingUser,stageAllowed:$uP6Q(h).some(i=>i.id===this.plan.stage),bb:bb(h),owner:matchesTrainingUser(this.id),plan:this.plan,session:this.session,body:document.body.innerText.slice(-800),advanced:h?.advancedJob,job:h?.job,skills:[...flowSkills(h).keys()]}};}
   return this.status();
 },
 stock(){
   const h=st(this.id),a=Pt();
   return {inventory:a.inventory.map(i=>({uid:i.uid,itemId:i.itemId,refine:i.refine,safe:!!i.safe,cards:i.cards,jewels:i.jewels,affixes:i.affixes})).sort((x,y)=>x.uid.localeCompare(y.uid)),cards:a.cards,jewels:a.jewels,kafra:a.kafra,dust:a.dust,materials:a.materials,equipped:h?.equipped};
 },
 status(){
   const d=JSON.parse(localStorage.getItem("ro.device.ai-learning.v1")||"{}"),task=trainingAuthorityTask,auth=leijiAuthority.snapshot(),report=nativeLeijiAnalysis?.snapshot(),raw=nativeLeijiAnalysis?.candidate(),h=st(this.id);
   const snap=W?trainingTrialSnapshot(W,Ht):null;
   return {round:W?._m7Q?.round??null,phase:auth.phase,mode:auth.mode,state:W?.state,generation:task?.generation??null,weapon:h?.equipped.weapon,base:this.baseUid,better:this.betterUid,socket:this.socket?{...this.socket,mounted:h?.inventory?.find(i=>i.uid===this.socket.uid)?.[this.socket.field]?.[this.socket.hole]??null,totalMounted:(h?.inventory??[]).filter(i=>Object.values(h?.equipped??{}).includes(i.uid)).flatMap(i=>i[this.socket.field]??[]).filter(x=>x===this.socket.value).length,loose:(this.socket.field==="cards"?Pt().cards:Pt().jewels)?.[this.socket.value]??0}:null,receipt:d.autonomousTrials?.[this.id]?{type:d.autonomousTrials[this.id].type,status:d.autonomousTrials[this.id].status,samples:d.autonomousTrials[this.id].samples.length,confirmations:d.autonomousTrials[this.id].confirmations?.length??0,before:d.autonomousTrials[this.id].before.build,after:d.autonomousTrials[this.id].after.build}:null,
   proof:d.gemGroups?.filter(x=>x.id===this.id).map(x=>({context:x.context,build:x.build,n:x.samples.length,invalid:!!x.invalid,scoped:x.samples.filter(y=>y.accountScope&&y.commonScope).length,common:x.samples.at(-1)?.commonScope,metrics:x.samples.at(-1)&&{win:x.samples.at(-1).win,deaths:x.samples.at(-1).deaths,loot:x.samples.at(-1).loot,elapsed:x.samples.at(-1).elapsed}}))??[],
   combat:readPref("combat."+this.id,[])[0]??null,team:readPref("squad."+this.id,null),recommendations:(d.recommendations??[]).map(r=>({mode:r.mode,stage:r.stage,build:r.build,focus:r.focus,runs:r.confirmed.runs,wins:r.confirmed.wins,gear:r.gear.map(g=>[g.slot,g.uid,g.refine])})),rollbackReserved:currentRollbackReservations().gear?.includes(this.baseUid)===true,planFails:W?._m7Q?.plan?.fails??null,snapshot:snap&&{build:snap.build,context:snap.context,common:snap.common,account:snap.account,manual:snap.manualOverride,locked:snap.locked,flowLocked:!!snap.flowLocked},analysis:report&&{completed:report.completed,status:report.status,reason:report.reason,n:report.diagnosis?.metrics?.n??0,top:report.top?.slice(0,1)},raw:raw&&{gain:raw.gain,uid:raw.row?.uid,slot:raw.row?.slot,metric:raw.metric},dialog:document.querySelector("dialog[open]")?.textContent?.slice(0,300),stockSame:JSON.stringify(this.initialStock&&Object.fromEntries(Object.entries(this.initialStock).filter(([k])=>k!=="equipped")))===JSON.stringify(Object.fromEntries(Object.entries(this.stock()).filter(([k])=>k!=="equipped")))};
 },
 async playChunk(){
   const g=W;Es.ticker.stop();if(!g?._m7Q)return {round:null,state:null};
   if(g.world3d?.whenReady)await g.world3d.whenReady();
   // Advance the actual engine without rewriting HP, RNG, DPS, drops, status,
   // skill picks, team AI or settlement. Native callbacks choose all actions.
   let ticks=0;
   for(;ticks<1200&&W===g&&g.state==="playing";ticks++)g.tick(.05);
   await new Promise(r=>setTimeout(r,0));
   return {round:g._m7Q.round,phase:leijiAuthority.snapshot().phase,state:g.state,time:g.time,kills:g.kills,dead:g.player?.dead,ticks,receipt:this.status().receipt};
 },
 async settle({dps=100,deaths=0}={}){
   const g=W;if(!g?._m7Q)throw Error("missing battle");
   // Controlled test outcomes, not gameplay measurements.
   g.time=600;g.kills=100;g.revivesUsed=deaths;g.player.dead=false;g.state="over";g.teamStarted=Date.now()-120000;g.dmgLog=new Map([[g._m7Q.plan.focus,new Map([["physical",dps*600]])]]);
   await Pc(true);await outfitStorage.flush();
   return this.status();
 },
 async manualNpc(){
   W?._m7Q?.button?.click();if(leijiAuthority.snapshot().mode!=="manual")throw Error("manual handoff failed");
   const h=st(this.id),prior=structuredClone(h),ok=X5(prior,this.baseUid,"weapon");if(!ok)throw Error("manual native equip failed");
   prior.dev=true;saveCharacterWithStash(prior,Pt());await outfitStorage.flush();
   const archive=JSON.parse(localStorage.getItem("ro.device.ai-recommendations.v1")||"{}");
   const key=localLeijiHash(["account-v1",verifiedTrainingUser,[saveKey(Ir),saveKey(Cw)]]);
   const {localLeijiRecommendation}=await import("../standalone-local-learning.js");
   const row=localLeijiRecommendation(st(this.id),{account:key,mode:"clear",stage:"prontera",ruleset:flowWeaponRules.learningRuleset(),difficulty:0,teamConfig:localPartyConfigKey(readPref("squad."+this.id,null))},localStorage);
   await os(this.id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";syncOwnerNpcs?.();
   return {archive:archive.rows?.length??0,matched:row?.matchedContext,weapon:st(this.id).equipped.weapon,better:this.betterUid,base:this.baseUid,town:this.townDebug()};
 },
 townDebug(){return {ce:!!ce,npcs:ce?.npcs?.map(n=>n.id),owner:$wQ0Z(),auth:leijiAuthority.snapshot().mode,dialog:document.querySelector("dialog[open]")?.className,body:document.body.className,loading:document.querySelector("#loading")?.className}},
 launchNpc(){const n=ce?.npcs?.find(n=>n.id==="loadout-manager");if(!n)return false;n.onTalk();return !!document.querySelector(".lm-dialog[open]")},
 manualMount(){return {weapon:st(this.id)?.equipped.weapon,stock:this.stock(),plan:JSON.parse(ds.getItem("leiji.plan.v1."+this.id)||"null"),auth:leijiAuthority.snapshot().mode}},
 stop(){W?._m7Q?.button?.click();return this.status()}
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader"]});
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"});
 const page=await ctx.newPage(),errors=[];
 page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
 page.on("console",m=>{if(["warning","error"].includes(m.type())&&/LeiJi|Session unavailable|Resolved gem|Battle settlement|配裝|出發|NPC_VALIDATION_/.test(m.text()))console.error("WARN",m.text())});
 await ctx.route("**/*",async r=>{
  if(!r.request().url().startsWith(origin))return r.abort();
  const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
  if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
  if(npcFeedback&&f==="standalone-loadout-manager.js"){
    const source=fs.readFileSync(path.join(root,f),"utf8"),start=source.indexOf("export function learnedLeijiOutfit"),end=source.indexOf("export function captureCustomLoadout",start);let i=0;
    let diagnostic=source.slice(start,end).replace('if(talentSignature(legal)!==talentSignature(draft.talents))return null;','if(talentSignature(legal)!==talentSignature(draft.talents)){console.warn("NPC_VALIDATION_TALENTS",JSON.stringify({selected,job:draft.job,jobLevel:draft.jobLevel,expected:draft.talents,legal}));return null;}').replace('||[...skills].some(([k,v])=>v.starting&&!row.skills.includes(k)))return null;','||[...skills].some(([k,v])=>v.starting&&!row.skills.includes(k))){console.warn("NPC_VALIDATION_SKILLS",JSON.stringify({chosen:row.skills,available:[...skills.keys()],required:[...skills].filter(([k,v])=>v.starting).map(([k])=>k),deity:row.deity}));return null;}').replace('return exactGemBuild(draft,row.focus,row.deity)===row.build?draft:null;','const actual=exactGemBuild(draft,row.focus,row.deity);if(actual!==row.build)console.warn("NPC_VALIDATION_HASH",JSON.stringify({actual,expected:row.build,job:draft.job,advancedJob:draft.advancedJob,skills:draft.skills,mount:draft.mount}));return actual===row.build?draft:null;').replace('}catch{return null}','}catch(e){console.warn("NPC_VALIDATION_EXCEPTION",String(e));return null}').replace(/return null/g,()=> "return (console.warn('NPC_VALIDATION_FAILED "+(++i)+"'),null)");
    return r.fulfill({contentType:"application/javascript",body:source.slice(0,start)+diagnostic+source.slice(end)});
  }
  const full=path.resolve(root,f),rel=path.relative(root,full);
  if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
  return r.fulfill({path:full});
 });
 await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
 await page.goto(origin,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.__nativeTrialJourney&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const call=(method,args)=>page.evaluate(({method,args})=>window.__nativeTrialJourney[method](args),{method,args});
 const setup=await call("setup");console.log("START",JSON.stringify(setup));assert.equal(setup.round,1);assert.equal(setup.weapon,setup.base);if(protectedSlot)assert.equal(setup.snapshot.locked,false,"one protected item shall not lock all other slots");
 if(manualPick||manualSkills||lockSkills){assert.equal(setup.snapshot.manual,false);assert.equal(setup.snapshot.flowLocked,lockSkills);}
 const generation=setup.generation;
 const waitRound=async n=>{
  try{await page.waitForFunction(n=>window.__nativeTrialJourney.status().round===n&&window.__nativeTrialJourney.status().phase==="battle",n,{timeout:45000,polling:500})}
  catch(e){console.error("ROUND TIMEOUT",JSON.stringify(await call("status")));throw e}
  const s=await call("status");console.log("ROUND",n,JSON.stringify(s));assert.equal(s.generation,generation);return s;
 };
 const waitAnalysis=async()=>{
  await page.waitForFunction(()=>window.__nativeTrialJourney.status().analysis?.completed===true,undefined,{timeout:120000,polling:500});
  const s=await call("status");console.log("ANALYSIS",s.round,JSON.stringify({analysis:s.analysis,raw:s.raw,snapshot:s.snapshot}));return s;
 };
 let s=setup;
 if(realBattle){
   // Real engine smoke/decision journey, not a synthetic outcome fixture.
   const actual=[];let sawTrial=false,sawFeedback=false,sawExpected=false;const count=realRaid?20:12;
   for(let n=1;n<=count;n++){
     const started=Date.now();let last=null,stalls=0;
     while(Date.now()-started<240000){
       const r=await call("playChunk");
       if(r.round!==n||r.phase!=="battle"&&r.state==="over")break;
       if(!r.ticks&&last?.time===r.time)stalls++;else stalls=0;
       if(stalls>=100)throw Error("native battle progression stalled: "+JSON.stringify(r));
       if(!r.ticks)await page.waitForTimeout(30);
       last=r;
     }
     const before=await call("status");actual.push(before.combat);console.log("NATIVE_ACTUAL",n,JSON.stringify({combat:before.combat,team:before.team,proof:before.proof,receipt:before.receipt,analysis:before.analysis,snapshot:before.snapshot,weapon:before.weapon,socket:before.socket,recommendations:before.recommendations}));
     s=await waitRound(n+1);if(s.receipt)sawTrial=true;if(s.recommendations.length)sawFeedback=true;
     if(realKind===s.receipt?.type){sawExpected=true;if(realKind==="equipment")assert.equal(s.weapon,setup.better);else assert.equal(s.socket?.totalMounted,setup.socket?.totalMounted+1,"native socket trial must mount one owned card/gem");}
   }
   assert.ok(s.proof.some(g=>g.scoped>=5),"actual combat must produce five comparable durable scoped observations");
   assert.equal(actual.filter(Boolean).length,count);assert.equal(new Set(actual.map(r=>r.at)).size,count);assert.ok(sawTrial,"actual battle learner must stage at least one eligible native reversible trial");
   if(realKind)assert.ok(sawExpected,"actual combat did not exercise "+realKind);
   console.log("NATIVE_ACTUAL_SUMMARY",JSON.stringify({runs:actual.length,wins:actual.filter(r=>r?.win).length,deaths:actual.reduce((n,r)=>n+(r?.deaths??0),0),teamDown:actual.reduce((n,r)=>n+(r?.allyDown??0),0),realKind,sawExpected,sawTrial,sawFeedback,finalTeam:s.team,finalReceipt:s.receipt}));
   assert.deepEqual(errors,[]);
   console.log("PASS actual engine "+count+" complete battles, "+(realKind||"raid")+" trial, no outcome injection");
 }else{
 for(let n=1;n<=5;n++){
  const a=n===5?await waitAnalysis():await call("status");assert.equal(a.weapon,setup.base);assert.equal(a.snapshot.common,setup.snapshot.common);
  const settled=await call("settle",{dps:100});console.log("SETTLED",n,JSON.stringify(settled));
  assert.ok(settled.proof.some(g=>g.scoped>=n),"exact scoped baseline count "+n);
  s=await waitRound(n+1);
 }
 if(manualPick||manualSkills||lockSkills)assert.equal(s.snapshot.flowLocked,lockSkills);
 assert.equal(s.weapon,setup.better,"native YV candidate must mount owned better weapon");
 assert.equal(s.receipt?.status,"trial");assert.equal(s.rollbackReserved,true);
 assert.equal(s.stockSame,true);
 if(process.argv.includes("--accept")){
   for(let n=6;n<=10;n++){
     const t=await call("settle",{dps:120});assert.equal(t.receipt.samples,n-5);
     s=await waitRound(n+1);assert.equal(s.weapon,setup.better);assert.equal(s.stockSame,true);
   }
   assert.equal(s.receipt?.status,"accepted");assert.equal(s.rollbackReserved,true);
   for(let n=11;n<=15;n++){
     const t=await call("settle",{dps:120});assert.equal(t.receipt.confirmations,n-10);
     s=await waitRound(n+1);assert.equal(s.weapon,setup.better);assert.equal(s.stockSame,true);
   }
   assert.equal(s.receipt,null);assert.equal(s.rollbackReserved,false);assert.equal(s.recommendations.length,1);assert.equal(s.recommendations[0].runs,10);assert.ok(s.recommendations[0].gear.some(g=>g[0]==="weapon"&&g[1]===setup.better));
   if(npcFeedback){
     const restored=await call("manualNpc");console.log("NPC MANUAL",JSON.stringify(restored));assert.equal(restored.archive,1);assert.equal(restored.matched,true);assert.equal(restored.weapon,restored.base);
     // Manual stop correctly leaves the ordinary settlement popup; dismiss it as a player would.
     const settlement=page.locator(".pt-modal[open]");if(await settlement.count())await settlement.getByRole("button",{name:"關閉",exact:true}).click();
     try{await page.waitForFunction(()=>window.__nativeTrialJourney.launchNpc(),undefined,{timeout:30000,polling:500})}catch(e){console.error("NPC OPEN DEBUG",JSON.stringify(await call("townDebug")));throw e;}
     const primary=page.locator('.lm-dialog [data-act="apply-learned"][data-mode="clear"]');await primary.waitFor({timeout:20000});
     const before=await call("manualMount");assert.equal(before.auth,"manual");
     page.on("dialog",d=>d.accept());await primary.click();
     try{await page.waitForFunction(()=>window.__nativeTrialJourney.manualMount().weapon==="better-native-weapon",undefined,{timeout:15000})}catch(e){console.error("NPC APPLY DEBUG",await page.locator("#lm-status").innerText().catch(()=>""));throw e;}
     const applied=await call("manualMount");assert.deepEqual({...before.stock,equipped:applied.stock.equipped},applied.stock);assert.equal(applied.plan.focus,s.recommendations[0].focus);assert.equal(applied.auth,"manual");
     console.log("PASS manual native NPC presents and applies confirmed exact gear without stock spending");
   }
   console.log("PASS native accepted 5+5 confirmation and receipt-only finalize");
 }else{ const degraded=await call("settle",{dps:120,deaths:1});console.log("CANDIDATE DEATH",JSON.stringify(degraded));
 assert.equal(degraded.receipt?.samples,1);
 const rolled=await waitRound(7);assert.equal(rolled.weapon,setup.base);assert.equal(rolled.receipt,null);assert.equal(rolled.rollbackReserved,false);assert.equal(rolled.stockSame,true);assert.equal(rolled.recommendations.length,0);
 }
 assert.deepEqual(errors,[]);
 console.log("PASS native YV actual start and five atomic fixture baseline settlements");
 }
}finally{await browser?.close()}
