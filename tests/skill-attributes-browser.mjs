// UI render test: only isolated in-memory fixture and localhost, no real account/save/combat/network.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const repo=fileURLToPath(new URL("../",import.meta.url));
const root=path.join(repo,"ro-survivors-frontend-2026-12-02"),origin="http://localhost/";
const mainPath="build/main-B5fPZH1M.js",main=fs.readFileSync(path.join(root,mainPath),"utf8");
const results=path.join(repo,"test-results","skill-attributes");fs.mkdirSync(results,{recursive:true});
const hook=`
window.__attributeTest={
  async npc(){
    cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
    const job="creator",row=globalThis.RO_VERIFIED_LOADOUTS[job+"/clear"],j=LOADOUT_JOBS.find(x=>x.id===job),id="attribute-display-fixture";
    const hero={...OI(j.baseJob),id,name:"屬性顯示測試",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:row.spec??0,secondarySpec:row.secondarySpec??1,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
    hero.advancedJob=glastAdvancement(hero)?.id??job;
    for(const [slot,g] of Object.entries(row.gear)){const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};hero.inventory.push(i);hero.equipped[slot]=i.uid}
    Yo({inventory:hero.inventory,cards:{},kafra:1000000,dust:10000,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
    writePref("squad."+id,{enabled:false,count:1,stance:false,strategy:"safe",members:[]});
    writePref("flow."+id,{jobId:job,mode:"clear"});
    localStorage.setItem("leiji.plan.v1."+id,JSON.stringify({stage:"prontera",rounds:20,skills:row.skills,focus:row.focus,deity:row.deity}));
    await os(id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();
    $uP0Q=true;verifiedTrainingUser="isolated-owner";syncOwnerNpcs?.();this.id=id;

    return {id,focus:row.focus,skills:row.skills};
  },
  launch(){const n=ce?.npcs?.find(n=>n.id==="loadout-manager");if(!n)return false;if(!document.querySelector(".lm-dialog[open]"))n.onTalk();return !!document.querySelector(".lm-dialog[open]")},
  training(){document.querySelector(".lm-dialog[open]")?.close();$uP8Q(this.id);return !!document.querySelector("#leiji-plan")},
  monitor(){
    document.querySelector("#leiji-plan")?.close();
    // Only the read-only render input is synthetic: not a combat or learning success claim.
    const original={analysis:nativeLeijiAnalysis,hero:trainingAnalysisHero,report:trainingFlowReport};
    const report={completed:true,context:{stage:"prontera"},counts:{},diagnosis:{status:"ready",metrics:{n:5,failures:0,deaths:0,revives:0,shield:0}}};
    nativeLeijiAnalysis={snapshot:()=>report};trainingAnalysisHero=this.id;trainingFlowReport={id:this.id,stage:"prontera",count:2,ready:2,explorable:2,candidateFocus:"advanced_acid_bomb",candidateSkills:["advanced_acid_bomb","acid_terror","call_homunculus"]};
    trainingStatReport={id:this.id,focus:"acid_terror",report:{primary:["str"],secondary:[],caps:{baseFlee:0.5,baseDR:0.6,baseCrit:1}}};
    const host=document.createElement("div");host.id="attribute-monitor-fixture";host.style.cssText="position:fixed;inset:auto 0 0 auto;z-index:999999;width:min(100%,440px);background:#101e35;color:white";document.body.append(host);
    const panel=trainingAnalysisPanel(host,this.id,"autonomy");panel.box.open=true;
    // Context is closed after the snapshot; no live profile exists.
    return host.textContent;
  }
};`;
const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
try{
 for(const [w,h] of [[1280,900],[390,844],[768,1024]]){
  const ctx=await browser.newContext({viewport:{width:w,height:h},locale:"zh-TW",serviceWorkers:"block"});
  const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  await ctx.route("**/*",async r=>{if(!r.request().url().startsWith(origin))return r.abort();const rel=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
   if(rel===mainPath)return r.fulfill({contentType:"application/javascript",body:main+hook});
   if(rel==="cloud-save-config.json")return r.fulfill({json:{}});
   const full=path.resolve(root,rel),safe=path.relative(root,full);if(safe.startsWith("..")||path.isAbsolute(safe)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});return r.fulfill({path:full});
  });
  await page.goto(origin+"guide.html#skills",{waitUntil:"domcontentloaded"});
  await page.waitForSelector("#skill-guide .sg-list [data-skill]",{timeout:120000,state:"attached"});
  const guide=page.locator("#skill-guide");
  if(w<=600)await guide.locator(".guide-filter summary").click().catch(()=>{});
  await guide.locator("nav button").nth(2).click();
  const job=guide.locator('select[aria-label="職業"]');
  const option=await job.locator("option").evaluateAll(xs=>xs.find(x=>/creator/.test(x.value)||/創造者/.test(x.textContent))?.value);
  assert.ok(option,"creator job entry");await job.selectOption(option);
  await guide.locator('select[aria-label="技能方式"]').selectOption("主動");
  if(w<=600)await guide.locator(".skill-choice summary").click();
  const acid=guide.locator('[data-skill="acid_terror"]');
  await acid.waitFor({state:"attached"});
  assert.equal(await acid.locator(".sg-scale").textContent(),"STR");
  await acid.click();assert.match(await guide.locator("article").innerText(),/主要成長屬性[\s\S]*STR/);
  await guide.locator("article").evaluate(el=>el.scrollTop=0);await page.screenshot({path:path.join(results,`guide-${w}.png`)});
  const overflow=await guide.evaluate(x=>x.scrollWidth-x.clientWidth);assert.ok(overflow<=2,`guide width ${w}: ${overflow}`);
  await page.goto(origin,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__attributeTest&&!document.querySelector("#sp-play")?.disabled,undefined,{timeout:120000});
  const info=await page.evaluate(()=>window.__attributeTest.npc());await page.waitForFunction(()=>window.__attributeTest.launch(),undefined,{timeout:30000,polling:500});const npc=page.locator(".lm-dialog[open]");await npc.waitFor({timeout:90000});
  assert.match(await npc.innerText(),/專注技能：[\s\S]*〔(?:STR|INT|DEX)/);assert.match(await npc.innerText(),/神祈：[\s\S]*〔(?:STR|INT|DEX)/);
  await npc.locator(".lm-card").first().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(results,`npc-${w}.png`)});
  assert.equal(await page.evaluate(()=>window.__attributeTest.training()),true);
  const training=page.locator("#leiji-plan");await training.waitFor();
  assert.match(await training.locator("[data-skills]").innerText(),/〔(?:STR|INT|DEX)/);
  assert.match(await training.locator("[data-focus]").innerText(),/〔(?:STR|INT|DEX)/);
  assert.match(await training.locator("[data-deity]").innerText(),/〔(?:STR|INT|DEX)/);
  await training.locator("[data-skills]").scrollIntoViewIfNeeded();await page.screenshot({path:path.join(results,`training-${w}.png`)});
  const monitor=await page.evaluate(()=>window.__attributeTest.monitor());
  assert.match(monitor,/強酸火煙瓶投擲〔INT＋DEX〕/);assert.match(monitor,/強酸攻擊〔STR〕/);
  assert.match(monitor,/主要（單擊） STR；次要（傷害、詠唱、毒傷） 無/);assert.match(monitor,/DEX 影響雙重施放/);
  await page.screenshot({path:path.join(results,`monitor-${w}.png`)});
  assert.deepEqual(errors,[],w+" browser errors");
  console.log(JSON.stringify({width:w,height:h,focus:info.focus,guide:"pass",npc:"pass",training:"pass",monitor:"pass"}));await ctx.close();
 }
}finally{await browser.close()}
