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
const hook=`
window.__nativeTrialJourney={async matrix(){
  cl();Ws();Gt.hide();Es.ticker.stop();
  const rows={...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES},results=[];
  const env=JSON.stringify([null,null,null,null,[]]);
  for(const [key,row] of Object.entries(rows)){
    const j=LOADOUT_JOBS.find(x=>x.id===key.split("/")[0]);
    const hero={...OI(j.baseJob),id:"matrix",name:"Isolated matrix",slot:0,job:j.baseJob,look:{gender:j.gender||"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
    hero.advancedJob=glastAdvancement(hero)?.id;
    const branches=[...new Set(Object.keys(row.talents).filter(id=>row.talents[id]>0&&It[id]?.job===hero.job&&!It[id]?.advanced).map(id=>It[id].branch))].filter(Number.isInteger);
    hero.spec=branches[0];hero.secondarySpec=branches[1];
    for(const [slot,g] of Object.entries(row.gear)){
       const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};
       hero.inventory.push(i);hero.equipped[slot]=i.uid;
    }
    const plan={focus:row.focus,skills:row.skills,deity:row.deity};
    const report=nativeLeijiStatProvider().preview(hero,plan,{environment:env});
    const originalLegal=legalLeijiStats({min:el,max:ul,left:_r},hero.level,hero.stats),candidateLegal=report.stats?legalLeijiStats({min:el,max:ul,left:_r},hero.level,report.stats):null;
    results.push({key,focus:row.focus,status:report.status,reason:report.reason,primary:report.primary,secondary:report.secondary,originalLegal,candidateLegal,gain:report.gain,cap:report.caps,skills:report.selected?.length,reportOnly:!!report.reportOnly});
    if(key==="creator/clear"){
      const values={str:20,agi:20,vit:20,int:20,dex:20,luk:20};
      results.push({creatorNative:["acid_terror","advanced_acid_bomb","call_homunculus"].map(id=>{
        const probe=nativeLeijiStatProbe(hero,{focus:id,skills:[id]},env);
        return {id,name:uiText(we[id]?.name),tags:we[id]?.create?.()?.tags,base:probe?.(values)?.skills[0],perturb:Object.fromEntries(["str","int","dex"].map(k=>[k,probe?.({...values,[k]:30})?.skills[0]]))};
      })});
    }
  }
  return results;
}};
`;let browser;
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
 const results=await page.evaluate(()=>window.__nativeTrialJourney.matrix());console.log(JSON.stringify(results));const rows=results.filter(r=>r.key);assert.equal(rows.length,85);assert.ok(rows.every(r=>r.originalLegal));assert.ok(rows.every(r=>r.candidateLegal!==false));assert.deepEqual(errors,[]);console.log("MATRIX",rows.length, rows.filter(r=>!!r.primary).length,"native focus models");}finally{await browser?.close()}
