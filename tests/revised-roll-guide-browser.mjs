
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),origin="http://localhost/";
const rows=JSON.parse(fs.readFileSync(new URL("./fixtures/verified-main-rolls.json",import.meta.url),"utf8")).changed,byProfile=new Map();
for(const row of rows){const list=byProfile.get(row.profile)??[];list.push(row);byProfile.set(row.profile,list)}
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--no-sandbox"]});
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:390,height:844},serviceWorkers:"block"}),page=await ctx.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await ctx.route("**/*",async r=>{
  if(!r.request().url().startsWith(origin))return r.abort();
  const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"builds.html",src=path.resolve(root,f),rel=path.relative(root,src);
  if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(src)||!fs.statSync(src).isFile())return r.fulfill({status:404,body:""});
  return r.fulfill({path:src});
 });
 let total=0;
 for(const [profile,expect] of byProfile){
  const parts=profile.split("/"),base=parts.slice(0,parts[1]==="raid"?3:2).join("/");
  await page.goto(origin+"builds.html#"+base,{waitUntil:"domcontentloaded"});
  if(profile!==base)await page.locator('[data-alt-kit="'+profile+'"]').click();
  const kit=page.locator("[data-verified-kit]").first();await kit.waitFor({state:"visible",timeout:30000});
  assert.match(await kit.locator("h3").innerText(),/尚未實戰/);
  assert.match(await kit.locator("p").last().innerText(),/修訂前歷史紀錄/);
  const details=kit.locator("[data-main-roll-revision]");assert.equal(await details.count(),1);await details.locator("summary").click();
  assert.equal(await details.locator("[data-revised-slot]").count(),expect.length);
  for(const ch of expect){
   const line=await details.locator('[data-revised-slot="'+ch.slot+'"]').innerText();
   assert(line.includes("#"+ch.itemId),profile+"/"+ch.slot);
   assert(line.includes(ch.newRoll[0].stat.toUpperCase()+" +4"));
   assert(line.includes(ch.newRoll[1].stat.toUpperCase()+" +4"));
   assert(line.includes("冷卻縮減 +4%"));
   assert(line.includes("+20%"));
   total++;
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true,profile+" mobile overflow");
  if(profile==="ninja/clear")await page.screenshot({path:"qa-main-roll-guide-mobile.png",fullPage:true});
  console.log("PASS GUIDE",profile,expect.length);
 }
 assert.equal(total,59);assert.equal(byProfile.size,17);
 await page.goto(origin+"builds.html#creator/clear",{waitUntil:"domcontentloaded"});await page.locator("[data-verified-kit]").first().waitFor({state:"visible"});
 assert.equal(await page.locator("[data-main-roll-revision]").count(),0,"unrelated unchanged guides not relabeled");
 await page.setViewportSize({width:1280,height:900});await page.goto(origin+"builds.html#gunslinger/raid/abyss_03",{waitUntil:"domcontentloaded"});
 await page.locator("[data-main-roll-revision] summary").click();assert.equal(await page.locator("[data-revised-slot]").count(),9);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
 await page.screenshot({path:"qa-main-roll-guide-desktop.png",fullPage:true});
 assert.deepEqual(errors,[]);console.log("PASS GUIDE MATRIX",byProfile.size,total,"mobile and desktop; historical evidence clearly labelled");
}finally{await browser?.close()}
