import fs from "node:fs";import path from "node:path";import assert from "node:assert/strict";
import {chromium} from "playwright";
const root=path.resolve("ro-survivors-frontend-2026-12-02"),fallback=process.env.QA_BASE_ROOT?path.resolve(process.env.QA_BASE_ROOT):root,origin="http://localhost/";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:["--no-sandbox"]});
try{
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:390,height:844},serviceWorkers:"block"});
 await ctx.route("**/*",async r=>{if(!r.request().url().startsWith(origin))return r.abort();const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"builds.html";let full=path.resolve(root,f),rel=path.relative(root,full);if(rel.startsWith("..")||path.isAbsolute(rel))return r.fulfill({status:404,body:""});if(!fs.existsSync(full)||!fs.statSync(full).isFile())full=path.resolve(fallback,f);if(!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});return r.fulfill({path:full})});
 const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto(origin+"builds.html",{waitUntil:"domcontentloaded"});
 const report=await page.evaluate(()=>{
  const refs={...RO_VERIFIED_LOADOUTS,...RO_VERIFIED_ALTERNATIVES,...RO_KNIGHT_VARIANTS},results=[];
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),asMap=x=>Object.fromEntries(Object.entries(x).sort()),norm=x=>x.replace(/\s/g,"");
  for(const [key,ref]of Object.entries(refs)){
   try{
    const [job,mode,stage,variant]=key.split("/"),isAlt=!Object.hasOwn(RO_VERIFIED_LOADOUTS,key),start=mode==="raid"?job+"/"+mode+"/"+stage+(job==="assassin_cross"?"/"+(variant==="dual"?"dual":"katar"):""):job+"/"+mode;
    currentAltKey="";currentMode="clear";currentRaid="abyss_03";currentAssassinRaidVariant="dual";history.replaceState(null,"","#"+start);applyHash();
    if(isAlt){const b=[...document.querySelectorAll("[data-alt-kit]")].find(b=>b.dataset.altKit===key);if(!b)throw Error("alternative button absent");b.click();}
    const selected=verifiedKitFor(job,mode),cfg=getActiveBuild(JOBS.find(j=>j.id===job)).cfg;
    const kit=document.querySelector("[data-verified-kit]"),audit=document.querySelector("[data-equipment-focus-audit]"),talent=document.querySelector("[data-verified-talents]"),pet=document.querySelector("[data-pet-reference]");
    const expectedSockets=Object.entries(ref.gear).map(([slot,g])=>[AUDIT_SLOT_NAMES[slot],g.cards,g.jewels.map(x=>familyGem(x,ref.focusName))]);
    const actualSockets=[...kit.querySelectorAll(":scope > div.box")].map(d=>[d.firstElementChild?.innerText,[...d.querySelectorAll("[data-card-id]")].map(x=>Number(x.dataset.cardId)),d.lastElementChild?.innerText]);
    const sockets=expectedSockets.map(([slot,cards,gems],i)=>({slot,expectedCards:cards,actualCards:actualSockets[i]?.[1],expectedGem:gems.join("＋"),actualGem:norm(actualSockets[i]?.[2]||""),match:!!actualSockets[i]&&same(cards,actualSockets[i][1])&&norm(gems.join("＋"))===norm(actualSockets[i][2])})).filter(r=>!r.match);
    function tree(){const m={};for(const panel of document.querySelectorAll(".tree-panel")){const b=Number(panel.querySelector(".tree-head strong")?.innerText.match(/分支\s+(\d+)/)?.[1]);if(!Number.isInteger(b))continue;for(const cell of panel.querySelectorAll(".t-cell.picked")){const rank=Number(cell.querySelector(".t-pts")?.innerText.split("/")[0]);m[b+"/"+cell.dataset.rc.replace(",","/")]=rank;}}return asMap(m);}
    const expectedTree=first=>asMap(Object.fromEntries(ref.talentPositions.filter(t=>(first?t.job!==ref.baseJob:t.job===ref.baseJob)&&t.rank>0).map(t=>[t.branch+"/"+t.r+"/"+t.c,t.rank])));
    const stat70=getPresetStatsFor(job,mode,70),stat99=getPresetStatsFor(job,mode,99),extra=document.querySelector("[data-build-extras]");extra.open=true;
    const skillNames=ref.skills.map(id=>ref.skillNames[id]||id),focusMatches=audit?.innerText.includes(ref.focusName),petExpected=RO_PET_REFERENCE[key],petText=pet?.innerText||"",overflow=document.documentElement.scrollWidth>innerWidth+2;
    document.querySelector("#jump-sim-btn").click();const secondMatch=same(tree(),expectedTree(false)),text=document.querySelector("#sim-summary")?.innerText||"",simulatorLabels=text.includes(skillNames.join(" ＋ "))&&text.includes("專注／Lv20 神祇："+ref.focusName);
    setView("detail");const jumpFirst=document.querySelector("#jump-first-btn");let firstMatch=null;if(jumpFirst&&getComputedStyle(jumpFirst).display!=="none"){jumpFirst.click();firstMatch=same(tree(),expectedTree(true));}
    setView("detail");document.querySelector("#jump-stat-sim-99").click();const actualStat=structuredClone(statSimValues);setView("detail");
    results.push({key,selected:selected===ref,skills:same(cfg.slots5,skillNames),simulatorLabels,focusMatches,stats70:same(asMap(stat70),asMap(ref.attributes70)),stats99:same(asMap(stat99),asMap(ref.attributes)),displayedStat99:same(asMap(actualStat),asMap(ref.attributes)),overflow,socketCount:actualSockets.length,socketExpected:expectedSockets.length,sockets,secondMatch,firstMatch,pet:!!petExpected&&petText.includes(RO_PET_NAMES[petExpected.first]),balanceObservation:ref.balanceRevision?.observation?kit.innerText.includes(ref.balanceRevision.observation):null});
   }catch(e){results.push({key,error:String(e)})}
  }return results;
 });
 const failures=report.filter(r=>r.error||!r.selected||!r.skills||!r.simulatorLabels||!r.focusMatches||!r.stats70||!r.stats99||!r.displayedStat99||r.overflow||r.sockets?.length||r.socketCount!==r.socketExpected||!r.secondMatch||r.firstMatch===false||!r.pet||r.balanceObservation===false);
 if(process.env.WEBSITE_MATRIX_OUTPUT)fs.writeFileSync(process.env.WEBSITE_MATRIX_OUTPUT,JSON.stringify({report,failures,errors},null,2));
 console.log(JSON.stringify({n:report.length,failures,errors},null,2));assert.equal(report.length,89);assert.deepEqual(failures,[]);assert.deepEqual(errors,[]);
 await ctx.close();
}finally{await browser.close()}
