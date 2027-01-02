// Isolated actual browser regression; no real save or outside service.
import fs from "node:fs";import path from "node:path";import assert from "node:assert/strict";
import {chromium} from "playwright";
const root=path.resolve(process.env.WEBSITE_QA_DIR||"ro-survivors-frontend-2026-12-02"),fallback=process.env.QA_BASE_ROOT?path.resolve(process.env.QA_BASE_ROOT):root,origin="http://localhost/",report={};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
try{
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:390,height:844},serviceWorkers:"block"});
 await ctx.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async s=>{window.__copied=s}}}));
 await ctx.route("**/*",async r=>{if(!r.request().url().startsWith(origin))return r.abort();const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"builds.html";
  let full=path.resolve(root,f),rel=path.relative(root,full);if(rel.startsWith("..")||path.isAbsolute(rel))return r.fulfill({status:404,body:""});
  if(!fs.existsSync(full)||!fs.statSync(full).isFile())full=path.resolve(fallback,f);
  if(!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});return r.fulfill({path:full});
 });
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 const goto=hash=>page.goto(origin+"builds.html"+hash,{waitUntil:"domcontentloaded"});
 await goto("");
 report.search=await page.evaluate(()=>{
  const rows=Object.entries({...RO_VERIFIED_LOADOUTS,...RO_VERIFIED_ALTERNATIVES,...RO_KNIGHT_VARIANTS}),result=[];
  for(const term of ["群葉貓","小巴風特","毛皮大衣","言靈魔杖"]){
   const expected=[...new Set(rows.filter(([,r])=>JSON.stringify(r.gear).includes(term)).map(([key])=>key.split("/")[0]))].sort();
   const input=document.querySelector("#global-search");input.value=term;input.dispatchEvent(new Event("input",{bubbles:true}));
   const actual=[...document.querySelectorAll("#job-cards [data-jump]:not(.hidden)")].map(x=>x.dataset.jump);
   result.push({term,expected,actual:[...new Set(actual)].sort(),missing:expected.filter(x=>!actual.includes(x))});
  }return result;
 });
 if(process.env.SEARCH_BASELINE==="1"){console.log(JSON.stringify(report,null,2));}
 else{
 assert.ok(report.search.every(x=>!x.missing.length),JSON.stringify(report.search));
 await goto("#champion/boss");
 await page.locator('[data-alt-kit="champion/boss/investigate"]').click();
 const selected=()=>page.evaluate(()=>({key:currentAltKey,focus:verifiedKitFor(currentId,"boss")?.focus,hash:location.hash}));
 let current=await selected();assert.equal(current.key,"champion/boss/investigate");assert.match(current.hash,/kit=/);
 await page.reload({waitUntil:"domcontentloaded"});assert.deepEqual(await selected(),current);
 await page.locator("#copy-build-btn").click();const copy=await page.evaluate(()=>window.__copied);assert.match(copy,/v2\.18/i);assert.ok(copy.includes(current.hash));report.copy=copy;
 await page.locator("[data-build-extras] > summary").click();await page.locator("#jump-stat-sim-99").click();
 assert.match(await page.evaluate(()=>location.hash),/#stats\/champion\/boss\?kit=/);
 await page.reload({waitUntil:"domcontentloaded"});assert.equal((await selected()).key,"champion/boss/investigate");
 await goto(current.hash);await page.locator("#jump-sim-btn").click();assert.match(await page.evaluate(()=>location.hash),/#talents\/champion\/boss\?kit=/);
 await page.reload({waitUntil:"domcontentloaded"});assert.equal((await selected()).key,"champion/boss/investigate");
 const summary=await page.locator("#sim-summary").innerText();assert.match(summary,/v2.18|歷史版本|修訂/);assert.match(summary,/專注／Lv20 神祇/);report.talentSummary=summary;
 if(process.env.QA_SCREEN_DIR){await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(process.env.QA_SCREEN_DIR,"website-alt-talents-mobile.png")});}
 await goto("#sniper/raid/abbey_03");await page.locator("[data-build-extras] > summary").click();await page.locator("#jump-stat-sim-99").click();await page.reload({waitUntil:"domcontentloaded"});
 const stat=()=>page.evaluate(()=>({stage:currentRaid,values:statSimValues,hash:location.hash,stageVisible:!document.querySelector("#stat-raid-subbar").classList.contains("hidden"),overflow:document.documentElement.scrollWidth>innerWidth+2}));
 let a=await stat();assert.equal(a.stage,"abbey_03");assert.equal(a.values.agi,11);assert.equal(a.values.luk,80);assert.ok(a.stageVisible&&!a.overflow);
 await page.locator('[data-stat-raid="abyss_03"]').click();let b=await stat();assert.equal(b.stage,"abyss_03");assert.equal(b.values.agi,49);assert.equal(b.values.luk,60);
 await page.reload({waitUntil:"domcontentloaded"});assert.deepEqual(await stat(),b);report.stats={abbey:a,abyss:b};
 if(process.env.QA_SCREEN_DIR)await page.screenshot({path:path.join(process.env.QA_SCREEN_DIR,"website-stat-stage-mobile.png")});
 await page.setViewportSize({width:1280,height:900});await goto("#soul_linker/raid/abyss_03");await page.locator("[data-verified-kit] [data-card-id='4129']").first().click();
 const popup=await page.locator("dialog.card-pop").innerText();assert.match(popup,/小巴風特/);assert.match(popup,/#4129/);assert.match(popup,/\+3 AGI.*\+1% 爆擊/s);report.cardPopup=popup;
 if(process.env.QA_SCREEN_DIR)await page.screenshot({path:path.join(process.env.QA_SCREEN_DIR,"website-card-popup-desktop.png")});
 await page.locator("[data-close-card-pop]").click();assert.ok(!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)));
 assert.deepEqual(errors,[]);console.log(JSON.stringify(report,null,2));
 }
 await ctx.close();
}finally{await browser.close()}
