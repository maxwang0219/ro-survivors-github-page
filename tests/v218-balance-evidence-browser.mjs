import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),origin="http://localhost/";
const version=JSON.parse(fs.readFileSync(path.join(root,"release.json"),"utf8")).version;
await import("../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js");
const rows={...RO_VERIFIED_LOADOUTS,...RO_VERIFIED_ALTERNATIVES};
const marked=Object.entries(rows).filter(([,v])=>v.balanceRevision);
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const fixtureSource=fs.readFileSync(new URL("./npc-default-apply-regression-browser.mjs",import.meta.url),"utf8");
const hook=Function("return "+fixtureSource.match(/const hook=(`[\s\S]*?`);\n/)[1])();
const shotPrefix=process.env.RO_BALANCE_GUIDE_SHOT||"qa-v218-evidence";
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:390,height:844},serviceWorkers:"block"});
 await ctx.route("**/*",async r=>{
  if(!r.request().url().startsWith(origin))return r.abort();
  const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
  if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
  const full=path.resolve(root,f),rel=path.relative(root,full);
  if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
  return r.fulfill({path:full});
 });
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
 for(const [key,row] of marked){
   const parts=key.split("/"),base=parts.slice(0,parts[1]==="raid"?3:2).join("/");
   await page.goto(origin+"builds.html#"+base,{waitUntil:"domcontentloaded"});
   if(key!==base)await page.locator('[data-alt-kit="'+key+'"]').click();
   const note=page.locator("[data-balance-observation]").first();await note.waitFor({state:"visible"});
   assert.ok((await note.innerText()).includes(row.balanceRevision.observation),key);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,key+" mobile overflow");
   if(key==="champion/boss")await note.screenshot({path:shotPrefix+"-guide-champion-mobile.png"});
   if(key==="high_priest/raid/abbey_03")await note.screenshot({path:shotPrefix+"-guide-priest-mobile.png"});
   console.log("PASS GUIDE",key);
 }
 await page.setViewportSize({width:1280,height:900});
 await page.goto(origin+"builds.html#champion/boss",{waitUntil:"domcontentloaded"});
 const note=page.locator("[data-balance-observation]").first();await note.waitFor({state:"visible"});await note.screenshot({path:shotPrefix+"-guide-champion-desktop.png"});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
 await page.goto(origin+"tips.html",{waitUntil:"domcontentloaded"});
 assert.equal(await page.locator(`a[href="./builds.html?v=${version}#champion/boss"]`).count(),1);
 assert.equal(await page.locator(`a[href="./builds.html?v=${version}#high_priest/raid/abbey_03"]`).count(),1);
 await ctx.close();
 // New isolated game context; click the actual loadout NPC for the matching
 // fixture, not a mocked DOM. Nothing is connected to an account or service.
 const npc=await browser.newContext({locale:"zh-TW",viewport:{width:1280,height:900},serviceWorkers:"block"});
 await npc.route("**/*",async r=>{
  if(!r.request().url().startsWith(origin))return r.abort();
  const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
  if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
  const full=path.resolve(root,f),rel=path.relative(root,full);
  if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
  return r.fulfill({path:full});
 });
 await npc.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
 const p=await npc.newPage();p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
 await p.goto(origin,{waitUntil:"domcontentloaded"});
 await p.waitForFunction(()=>window.__npcApplyRegression&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const expected=await p.evaluate(()=>window.__npcApplyRegression.setup({job:"champion",mode:"boss",stage:"prontera",level:99}));
 assert.equal(expected.owner,true);
 await p.waitForFunction(()=>window.__npcApplyRegression.launch(),undefined,{timeout:30000,polling:500});
 const bossButton=p.locator('.lm-dialog [data-act="apply-builtin"][data-job="champion"][data-mode="boss"]');
 await bossButton.waitFor({state:"visible"});
 const match=p.locator(".lm-dialog .lm-meta").filter({hasText:"蟻后：阿修羅 32.65 秒／滲透勁 36.68 秒"}).first();
 await match.waitFor({state:"visible"});
 assert.match(await match.innerText(),/皮里恩：阿修羅 54\.37 秒／滲透勁 53\.83 秒/);
 await match.screenshot({path:shotPrefix+"-native-npc-champion.png"});
 console.log("PASS native NPC visible historical vs local V2.18 evidence");
 assert.deepEqual(errors,[]);
 await npc.close();
}finally{await browser?.close()}
