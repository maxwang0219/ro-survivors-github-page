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
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("batchSize:12,maxBatchSize:96,sliceMs:8,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,12))","batchSize:96,maxBatchSize:96,sliceMs:0,yieldTask:async()=>{const control=window.__scanControl;if(control&&++control.yields>=control.limit)control.provider.cancel('settlement');await new Promise(r=>setTimeout(r,0))}").replace("consider(sc.candidate);","/* fixture isolates full-flow candidate, native stat journey tested separately */");
const hook=`
window.__scanRecovery={
 async run(){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");
   const id="native-scan",row=globalThis.RO_VERIFIED_LOADOUTS["lord_knight/clear"],j=LOADOUT_JOBS.find(x=>x.id==="lord_knight");
   const hero={...OI(j.baseJob),id,name:"Isolated",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:1,secondarySpec:2,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id;
   for(const [slot,g] of Object.entries(row.gear)){
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:slot==="weapon"?0:au(Ae[g.id])?10:0,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),{stat:"skill",skill:g.affix,value:.2}]};
     hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   const weapon=hero.inventory.find(i=>i.uid===hero.equipped.weapon);
   for(let n=0;n<30;n++)hero.inventory.push({...structuredClone(weapon),refine:10,uid:"candidate-"+n});
   Yo({inventory:hero.inventory,cards:{},kafra:0,dust:0,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   const nativeSkills=flowSkills(st(id)),selected=[...new Set([...nativeSkills].filter(([id,v])=>v.starting).map(([id])=>id).concat([row.focus,row.deity],row.skills.filter(id=>nativeSkills.has(id))))].slice(0,5);
   const plan={stage:"prontera",rounds:100,skills:selected,focus:row.focus,deity:row.deity,focusCap:30,strategy:"safe",targets:[],viewMode:4},game={stageId:"prontera",raid:false,difficulty:{...An,pace:1},soloSquad:null,_m7Q:{plan}};
   const h=st(id),environment=resolvedGemEnvironment(h,{artifact:null,perks:null,pet:Zn(h),seals:h.sealedSkills??[]}),config=localPartyConfigKey(null),ruleset=flowWeaponRules.learningRuleset(),account=localLeijiHash(["local-fixture-account"]),generation="local-scan-generation",provider=trainingLeijiTrialProvider();
   const options={environment,config,ruleset,accountScope:account,generation,valid:()=>true};
   const before=JSON.stringify(Pt()),progress=[];
   for(let n=0;n<14;n++){window.__scanControl={provider,yields:0,limit:2};await provider.start(game,st(id),options);const r=provider.snapshot();progress.push({gear:r.counts.gear.count,card:r.counts.card.count,gem:r.counts.gem.count,pair:r.counts.pair.count,completed:r.completed});if(r.completed)break;}
   const sameBefore=before===JSON.stringify(Pt());window.__scanControl=null;await provider.start(game,st(id),options);
   const fullReport=provider.snapshot(),inspect=x=>nativeLeijiBattleSnapshot(game,x,{account,generation,mode:"clear",environment,config,ruleset,authorized:true,manualOverride:false,locked:false}),snapshot=inspect(st(id)),stock=structuredClone(Pt()),choices=provider.candidates().filter(x=>x.row?.kind==="gear"&&x.row?.slot==="weapon"&&String(x.row.uid).startsWith("candidate-"));
   const prepared=choices.map(raw=>provider.prepareTrial(raw,st(id),stock,{game,snapshot,inspect})).filter(Boolean);
   const seeded=prepared.map(p=>({hero:id,account,common:snapshot.common,before:snapshot.build,after:p.snapshot.build,beforeContext:snapshot.context,afterContext:p.snapshot.context,candidate:p.proposal.id,type:"equipment",ruleset,outcome:"rejected",reason:"native-test-fixture",at:Date.now()}));
   localStorage.setItem("ro.device.ai-learning.v1",JSON.stringify({v:1,settings:{},groups:[],trials:{},results:[],autonomousHistory:seeded}));
   await provider.start(game,st(id),options);
   const next=provider.candidates().filter(x=>x.row?.kind==="gear"&&x.row?.slot==="weapon"&&String(x.row.uid).startsWith("candidate-")).map(raw=>provider.prepareTrial(raw,st(id),stock,{game,snapshot,inspect})).filter(Boolean);
   const out={progress,full:fullReport.counts,complete:fullReport.completed,rejected:seeded.length,next:next.length,repeat:next.filter(p=>seeded.some(x=>x.candidate===p.proposal.id)).length,sameBefore,stockSame:before===JSON.stringify(Pt())};
   provider.cancel("player-takeover");out.cleared=provider.snapshot()===null;return out;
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
 await page.goto(origin,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__scanRecovery&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const s=await page.evaluate(()=>window.__scanRecovery.run());console.log("SCAN RECOVERY",JSON.stringify(s));
 assert(s.progress.every((p,i)=>i===0||["gear","card","gem","pair"].every(k=>p[k]>=s.progress[i-1][k])));assert(s.progress.at(-1).card>0);assert(s.progress.at(-1).gem>0);
 assert(s.complete);assert(s.rejected>0);assert(s.next>0);assert.equal(s.repeat,0);assert(s.sameBefore);assert(s.stockSame);assert(s.cleared);assert.deepEqual(errors,[]);console.log("PASS native scan continuation and rejected candidate rotation");
}finally{await browser?.close()}
