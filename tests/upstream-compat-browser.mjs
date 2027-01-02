// No real game account or external network. Read the actual booted native
// dictionaries and the published tips UI in an isolated browser.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {auditCatalog,loadAuditInput} from "../scripts/check-upstream-compat.mjs";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const entry=fs.readFileSync(path.join(root,"shared-entry.js"),"utf8");
const found=[...entry.matchAll(/import\("\.\/(build\/main-[\w-]+\.js)"\)/g)].map(x=>x[1]);
assert.equal(new Set(found).size,1,"cannot resolve live game bundle");
const mainPath=found[0],main=fs.readFileSync(path.join(root,mainPath),"utf8");
const hook=`
window.__upstreamCatalogProof = async () => {
  Es.ticker.stop();
  const {auditedCardEffects,effectSignature}=await import("../standalone-loadout-manager.js");
  const {LOADOUT_JOBS}=await import("../standalone-loadout-data.js");
  const {createNativeCatalogueDefinitions}=await import("../standalone-leiji-native-catalog.js");
  const catalogue=createNativeCatalogueDefinitions({items:Ae,cards:Zt,gearSources:eK,cardSources:sK,gearStages:wikiGearStages,stages:We,stageRewards:pt,jobWeapons:qE,shopItems:ptShop,rewardQuality:Fr,gearRules,
    itemName:id=>kt(Number(id)),cardName:jt,jewelName:id=>na(id)?Yn(na(id)):id,jewelGroups:fw,officialJewels:skillJewels.official,parseJewel:na,permanentCard:id=>id!==94147&&id!==94148});
  const rows=[...Object.entries(globalThis.RO_VERIFIED_LOADOUTS),...Object.entries(globalThis.RO_VERIFIED_ALTERNATIVES),...Object.entries(globalThis.RO_KNIGHT_VARIANTS)];
  const mismatches=[],gems=new Set(),gearCount=catalogue.gearDefinitions().length;
  // Native canCraft, not just a syntactically recognizable key.
  for(const [key,row] of rows){
    const job=LOADOUT_JOBS.find(j=>j.id===key.split("/")[0]);
    if(!job){mismatches.push({key,why:"job"});continue;}
    const hero={...OI(job.baseJob),job:job.baseJob,look:{gender:job.gender||"m"},level:99,jobLevel:100};
    hero.advancedJob=glastAdvancement(hero)?.id;
    const definitions=new Map(catalogue.gemDefinitions(hero).map(g=>[g.id,g]));
    for(const [slot,g] of Object.entries(row.gear))for(const id of g.jewels){
      const parsed=na(id);if(!parsed||skillJewels.official.canCraft(hero,parsed)!==true||definitions.get(id)?.craftable!==true)
        mismatches.push({key,slot,id,why:"not-current-native-recipe"});
      gems.add(id);
    }
  }
  return {petIds:Fo.map(p=>p.id).sort(),petAccessory:Object.fromEntries(Fo.map(p=>[p.id,!!p.acc])),cardIds:Object.keys(Zt).map(Number).sort((a,b)=>a-b),
    cardSignatureFailures:Object.values(Zt).filter(c=>c.id!==94147&&c.id!==94148&&auditedCardEffects[c.id]!==effectSignature(c)).map(c=>c.id),
    gearIds:Object.keys(Ae).map(Number).sort((a,b)=>a-b),skillIds:Object.keys(we).sort(),gems:[...gems],mismatches,gearCount,
    sourcedCardCount:catalogue.cardDefinitions().filter(x=>x.permanent&&x.sources.length).length,referenceKits:rows.length,
    flowEquipment:flowEquipmentCatalog(),bossGear:Object.values(BOSSES).flatMap(b=>b.gear.map(x=>x.id))};
};`;
const origin="http://localhost/";
let browser;
try {
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader"]});
  const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:390,height:844},serviceWorkers:"block"});
  const page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",async route=>{
    const url=route.request().url();
    if(!url.startsWith(origin))return route.abort();
    const rel=decodeURIComponent(new URL(url).pathname.slice(1))||"index.html";
    if(rel===mainPath)return route.fulfill({contentType:"application/javascript",body:main+hook});
    if(rel==="cloud-save-config.json")return route.fulfill({json:{}});
    const full=path.resolve(root,rel),safe=path.relative(root,full);
    if(safe.startsWith("..")||path.isAbsolute(safe)||!fs.existsSync(full)||!fs.statSync(full).isFile())return route.fulfill({status:404,body:""});
    return route.fulfill({path:full});
  });
  await page.goto(origin,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.__upstreamCatalogProof&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const actual=await page.evaluate(()=>window.__upstreamCatalogProof());
  const input=await loadAuditInput(),report=auditCatalog({...input,browserSnapshot:actual});
  assert.deepEqual(report.requiresReview,{});assert.equal(report.passed,true);
  assert.equal(actual.petIds.length,Object.keys(input.petNames).length);assert.equal(actual.referenceKits,report.scan.references.total);
  assert.deepEqual(actual.cardIds,Object.keys(input.cards).map(Number).sort((a,b)=>a-b));
  assert.deepEqual(actual.cardSignatureFailures,[]);
  assert.equal(actual.gems.length,report.scan.jewels.verifiedJewelsCount);
  for(const [name,group] of Object.entries(input.referenceGroups))for(const [key,row] of Object.entries(group)){
    for(const g of Object.values(row.gear))assert(actual.gearIds.includes(g.id),name+"/"+key+" missing native equipment "+g.id);
    for(const skill of row.skills)assert(actual.skillIds.includes(skill),name+"/"+key+" missing native skill "+skill);
  }
  assert.deepEqual(actual.mismatches,[]);
  assert.ok(actual.sourcedCardCount>0,"missing native card sources");
  for(const id of actual.bossGear)assert(actual.flowEquipment.includes(id),"T4 boss source missing from NPC fallback "+id);
  for(const p of input.tipsPets)assert.equal(p.hasAcc,actual.petAccessory[p.id],p.id+" accessory flag differs from native registry");
  await page.goto(origin+"tips.html",{waitUntil:"domcontentloaded"});
  await page.locator("#tab-pets").click();
  const table=page.locator("#petTableBody tr");assert.equal(await table.count(),input.tipsPets.length);
  await page.locator("#petSearch").fill("米雅畢");assert.equal(await table.count(),1);assert.match(await table.first().innerText(),/米雅畢/);
  await page.locator("#petSearch").fill("");
  await page.locator('#petFilterChips [data-pf="acc"]').click();assert.equal(await table.count(),input.tipsPets.filter(p=>p.hasAcc).length);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({passed:true,nativeCards:actual.cardIds.length,nativePets:actual.petIds.length,nativeSkills:actual.skillIds.length,nativeGear:actual.gearCount,sourcedCardCount:actual.sourcedCardCount,verifiedJewels:actual.gems.length,referenceKits:actual.referenceKits,renderedPetGuide:input.tipsPets.length}));
}finally{await browser?.close();}
