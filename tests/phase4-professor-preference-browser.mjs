import assert from "node:assert/strict";
import fs from "node:fs";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
const repo=fileURLToPath(new URL("../",import.meta.url)),root=repo+"ro-survivors-frontend-2026-12-02/";
const server=spawn(process.env.RO_MVP_PYTHON||"python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo,env:{...process.env,PYTHONUTF8:"1",PYTHONIOENCODING:"utf-8"}});
const url=await new Promise((resolve,reject)=>{let s="";const timer=setTimeout(()=>reject(Error("server timeout")),30000);server.stdout.on("data",d=>{s+=d;const m=s.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});server.once("error",reject);server.once("exit",code=>{clearTimeout(timer);reject(Error("server exit "+code))});server.stderr.on("data",d=>console.error(String(d)))});
let browser;
try {
 const chrome=process.env.CHROME_PATH;
 browser=await chromium.launch({headless:true,...(chrome?{executablePath:chrome}:{}),args:["--enable-unsafe-swiftshader"]});
 const context=await browser.newContext({locale:"zh-TW",serviceWorkers:"block"}),page=await context.newPage(),errors=[];
 await context.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
 page.on("pageerror",e=>errors.push(e.message));
 const mainSource=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");
 await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:mainSource+"\nwindow.__phase4Audit={skillJewels,It,we,ao,OI,glastAdvancement,na,ub,Ae,K5,Lh,ig,Mv,PE,ob,specializationLimit,activeAdvancedTalents,advancedTalentIdsFor,flowSkills,gearRules,Es,Zt,jt,X5,Xu,vb,to,flowWeaponRules,We,jr};"}));
 await page.goto(url,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.__phase4Audit&&!document.querySelector("#sp-play")?.disabled,undefined,{timeout:120000});
 const native=await page.evaluate(async()=>{
  const t=window.__phase4Audit;t.Es.ticker.stop();
  const {LOADOUT_JOBS}=await import("/standalone-loadout-data.js");
  const {prepareSkillPlan,adjustTrainingSockets}=await import("/standalone-loadout-manager.js");
  const j=LOADOUT_JOBS.find(x=>x.id==="professor"),key="professor/raid/abyss_03";
  const old=globalThis.RO_VERIFIED_ALTERNATIVES[key+"/advanced-original"],normal=globalThis.RO_VERIFIED_LOADOUTS[key];
  const make=(row,manual,incomplete=false)=>{
   const h={...t.OI(j.baseJob),id:"phase4-professor-"+crypto.randomUUID(),job:j.baseJob,level:99,jobLevel:100,stats:structuredClone(row.attributes),talents:structuredClone(row.talents),inventory:[],cards:{},equipped:{}};
   h.advancedJob=t.glastAdvancement(h)?.id;
   const specs=[...new Set(Object.keys(row.talents).map(id=>t.It[id]).filter(n=>n?.job===h.job).map(n=>n.branch))];
   h.spec=specs[0];h.secondarySpec=specs[1];
   for(const [slot,g] of Object.entries(row.gear)){
    const i={...t.Lh(g.id,t.ig(g.id,5)),tier:4,quality:5,refine:incomplete&&slot==="weapon"?0:10,cards:g.cards.slice(),jewels:g.jewels.slice(),
      affixes:[...structuredClone(g.roll),{stat:"skill",skill:g.affix,value:.2}]};
    h.inventory.push(i);h.equipped[slot]=i.uid;
   }
   const plan={stage:"abyss_03",focus:row.focus,deity:row.deity,skills:row.skills.slice(),editedSkills:false};
   const rec={jobId:"professor",mode:"raid",raidStage:"abyss_03",skill:row.focus,deity:row.deity,gearSkill:"heavens_drive",skills:row.skills.slice(),manualPick:manual};
   let saves=0,account={jewels:{},dust:0,kafra:0},x=new Map([["leiji.loadout.v1."+h.id,JSON.stringify(rec)]]);
   const storage={getItem:k=>x.get(k)??null,setItem:(k,v)=>x.set(k,String(v)),removeItem:k=>x.delete(k),key:i=>[...x.keys()][i],get length(){return x.size}};
   const trace={};
   const ctx={storage,session:{plan},trace,mode:"raid",raidStage:"abyss_03",flowStage:"abyss_03",raidTier:3,
    talentsRegistry:t.It,lineage:t.ao,talentSelection:t.Mv,validateTalents:t.PE,canRankTalent:t.ob,specializationLimit:t.specializationLimit,activeAdvancedTalents:t.activeAdvancedTalents,advancedTalentIdsFor:t.advancedTalentIdsFor,
    skillRegistry:t.we,skillJewels:t.skillJewels,flowSkills:t.flowSkills,gearRules:t.gearRules,itemsRegistry:t.Ae,cardsRegistry:t.Zt,stats:t.K5,parseJewel:t.na,jewelHoles:t.ub,stageCatalog:t.We,mobTraits:t.jr,
    ...t.flowWeaponRules,unequipHolder:()=>null,gearName:id=>t.to(id,""),skillChoices:{},keyFor:k=>k,cardName:t.jt,
    equipItem:t.X5,unsocketCard:t.Xu,socketCard:t.vb,readAccount:()=>account,saveCharacterWithStash:(_,a)=>{saves++;account=a;return true}};
   return {h,plan,rec,ctx,trace,getSaves:()=>saves};
  };
  const results=[];
  for(const [name,row,manual,incomplete] of [["legacy-auto-exact",old,false,false],["legacy-auto-incomplete",old,false,true],["explicit-advanced",old,true,false],["old-ordinary-explicit",normal,true,false]]){
   const f=make(row,manual,incomplete),before=JSON.stringify({h:f.h,p:f.plan}),eligible=!!t.flowSkills(f.h).get(row.focus)?.deity;
   const prepared=prepareSkillPlan(f.ctx,f.h,f.plan,f.rec,false),afterPrepare=JSON.stringify({h:f.h,p:f.plan});
   let adjusted,error;
   try{adjusted=await adjustTrainingSockets(f.ctx,f.h,"abyss_03",{raid:3,pace:1},true)}catch(e){error=e.message}
   results.push({name,eligible,prepared:prepared.n,prepareSame:before===afterPrepare,adjusted,error,focus:f.plan.focus,deity:f.plan.deity,skills:f.plan.skills,
     allSame:JSON.stringify({h:f.h,p:f.plan})===before,saves:f.getSaves(),weapon:f.h.inventory.find(i=>i.uid===f.h.equipped.weapon)?.itemId,shoe:f.h.inventory.find(i=>i.uid===f.h.equipped.shoes)?.itemId,note:f.trace.note});
  }
  return results;
 });
 console.log(JSON.stringify(native,null,2));
 for(const r of native){
  assert.ok(r.eligible,r.name);assert.equal(r.prepared,0,r.name);assert.ok(r.prepareSame,r.name);assert.equal(r.error,undefined,r.name);
  const advanced=r.name!=="old-ordinary-explicit";
  assert.equal(r.focus,advanced?"advanced_soul_burn":"heavens_drive",r.name);assert.equal(r.deity,r.focus,r.name);
  assert.equal(r.shoe,advanced?2418:2419,r.name);
  if(r.name==="legacy-auto-incomplete"){assert.equal(r.adjusted,false);assert.equal(r.saves,0);assert.ok(r.allSame)}
 }
 // Read-only guide actual UI; navigate independently of live local storage.
 await page.goto(url+"builds.html#professor/raid/abyss_03",{waitUntil:"domcontentloaded"});
 await page.locator('[data-raid="abyss_03"]').waitFor({state:"visible"});
 assert.equal(await page.evaluate(()=>verifiedKitFor("professor","raid").focus),"heavens_drive");
 await page.locator('[data-alt-kit="professor/raid/abyss_03/advanced-original"]').click();
 assert.equal(await page.evaluate(()=>verifiedKitFor("professor","raid").focus),"advanced_soul_burn");
 await page.locator('[data-raid="abbey_03"]').click();
 assert.equal(await page.locator('[data-alt-kit="professor/raid/abyss_03/advanced-original"]').count(),0);
 assert.equal(await page.evaluate(()=>verifiedKitFor("professor","raid").focus),"advanced_soul_burn");
 await page.locator('[data-alt-kit="professor/raid/abbey_03/clear-kit"]').click();
 assert.equal(await page.evaluate(()=>verifiedKitFor("professor","raid").focus),"heavens_drive");
 assert.deepEqual(errors,[]);
 console.log("PASS actual Professor legacy resume + fresh guide option scope");
}finally{await browser?.close();server.kill()}
