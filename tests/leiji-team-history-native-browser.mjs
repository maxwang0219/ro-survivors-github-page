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
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("batchSize:12,maxBatchSize:96,sliceMs:8,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,12))","batchSize:128,maxBatchSize:128,sliceMs:0,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,0))").replace("consider(sc.candidate);","/* fixture isolates full-flow candidate, native stat journey tested separately */");
const hook=`
window.__teamHistoryFixture={
 id:"native-team-history",
 async start(){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");
   const id=this.id,row=globalThis.RO_VERIFIED_LOADOUTS["creator/raid/abbey_03"],j=LOADOUT_JOBS.find(x=>x.id==="creator");
   const hero={...OI(j.baseJob),id,name:"Isolated Team",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:0,secondarySpec:1,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id;
   for(const [slot,g] of Object.entries(row.gear)){const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,refine:au(Ae[g.id])?10:0,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),{stat:"skill",skill:g.affix,value:.2}]};hero.inventory.push(i);hero.equipped[slot]=i.uid;}
   Yo({inventory:hero.inventory,cards:{},kafra:0,dust:0,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   writePref("squad."+id,{enabled:true,count:5,stance:false,strategy:"raid",members:[{job:"high_priest",role:"heal",kit:"raid"},{job:"paladin",role:"tank",stance:true,kit:"raid"},{job:"sniper",role:"strike",kit:"boss"},{job:"gunslinger",role:"strike",kit:"boss"}]});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+id,{jobId:j.id,mode:"raid"});
   const native=flowSkills(st(id)),skills=[...new Set([...native].filter(([id,v])=>v.starting).map(([id])=>id).concat([row.focus,row.deity],row.skills.filter(k=>native.has(k))))].slice(0,5);
   for(const key of native.keys())if(skills.length<5&&!skills.includes(key)&&we[key]?.create)skills.push(key);
   const plan={stage:"abbey_03",raidChoice:{raid:3,pace:5},rounds:3,skills,focus:row.focus,deity:row.deity,focusCap:30,strategy:"safe",distance:"auto",targets:[],viewMode:4,autoRevive:false,editedSkills:true};
   ds.setItem("leiji.loadout.v1."+id,JSON.stringify({jobId:j.id,mode:"raid",skill:row.focus,focus:row.focus,deity:row.deity,skills,gearSkill:row.focus,manualPick:true,synced:{skills,focus:row.focus,deity:row.deity}}));
   ds.setItem("leiji.plan.v1."+id,JSON.stringify(plan));
   this.signature=(await import("../standalone-local-learning.js")).teamBuildSignature;
   await startTrainingSession({id,round:1,plan,difficulty:{...An,pace:5,raid:3}});Es.ticker.stop();
   return this.status();
 },
 status(){
   const g=W,h=st(this.id),cfg=readPref("squad."+this.id,null),record=readPref("combat."+this.id,[])[0]??null;
   const machine=g?._m7Q&&h?this.signature(h,g._m7Q.plan,resolvedGemEnvironment(h,{artifact:g.guildArtifact?.id??g.guildArtifact??null,perks:g.perksMax,pet:g.loadout?.pet??null,seals:g.sealedSkills}),flowWeaponRules.learningRuleset()):null;
   return {round:g?._m7Q?.round??null,phase:leijiAuthority.snapshot().phase,stack:cfg,record,machine,nativeTeam:g?.soloSquad?.members?.map(m=>[m.job,m.role,m.build?.kit]),snapshot:g?trainingTrialSnapshot(g,Ht):null};
 },
 async settle(){
   const g=W;if(!g?._m7Q||!g.soloSquad?.members?.length)throw Error("native squad absent");
   const before=this.status();
   g.time=600;g.kills=100;g.revivesUsed=0;g.player.dead=false;g.state="over";g.teamStarted=Date.now()-120000;g.dmgLog=new Map([[g._m7Q.plan.focus,new Map([["physical",60000]])]]);
   if(g.raid)g.raid.teamShieldMiss=0;
   for(const m of g.soloSquad.members)m.falls=0;
   await Pc(true);await outfitStorage.flush();return {before,after:this.status()};
 }
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader"]});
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
 await page.goto(origin,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__teamHistoryFixture&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const first=await page.evaluate(()=>window.__teamHistoryFixture.start());console.log("TEAM START",JSON.stringify(first));
 assert.equal(first.round,1);assert.equal(first.nativeTeam.length,4);assert.match(first.machine,/^[a-f0-9]{8}$/);
 const settled=await page.evaluate(()=>window.__teamHistoryFixture.settle());console.log("TEAM SETTLED",JSON.stringify(settled));
 assert.equal(settled.after.record.build,first.machine);assert.equal(settled.after.record.kitLog.length,4);
 await page.waitForFunction(()=>window.__teamHistoryFixture.status().round===2&&window.__teamHistoryFixture.status().phase==="battle",undefined,{timeout:90000,polling:500});
 const next=await page.evaluate(()=>window.__teamHistoryFixture.status());console.log("TEAM NEXT",JSON.stringify(next));
 assert.equal(next.machine,first.machine);assert.equal(JSON.parse(next.stack.context).at(-1),first.machine);assert.deepEqual(next.nativeTeam,first.nativeTeam);assert.deepEqual(errors,[]);console.log("PASS native squad resolve and atomic exact-machine team history");
}finally{await browser?.close()}
