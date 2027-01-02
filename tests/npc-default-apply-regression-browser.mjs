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
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const hook=`
window.__npcApplyRegression={
 async setup({job,mode,stage,level,missing=false}){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");const id="npc-apply-"+job;
   const row=globalThis.RO_VERIFIED_LOADOUTS[job+"/"+mode+(mode==="raid"?"/"+stage:"")],j=LOADOUT_JOBS.find(x=>x.id===job);
   if(!row||!j)throw Error("Missing native fixture "+job+"/"+mode+"/"+stage);
   const hero={...OI(j.baseJob),id,name:"NPC Regression",slot:0,job:j.baseJob,look:{gender:j.id==="gypsy"?"f":"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level,jobLevel:100,spec:row.spec??0,secondarySpec:row.secondarySpec??1,talents:{...row.talents},stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id??job;
   for(const [slot,g] of Object.entries(row.gear)){
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};if(missing&&["shield","acc1","acc2"].includes(slot))i.jewels=i.jewels.map(()=>"g.vit.4");
     hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   Yo({inventory:hero.inventory,cards:Object.fromEntries(Object.keys(Zt).map(id=>[id,100])),kafra:100000000,dust:1000000,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   writePref("squad."+id,{enabled:false,count:1,stance:false,strategy:"safe",members:[]});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+id,{jobId:job,mode});
   ds.setItem("leiji.loadout.v1."+id,JSON.stringify({jobId:job,mode,skill:row.focus,focus:row.focus,deity:row.deity,skills:row.skills,gearSkill:row.focus,manualPick:false,raidStage:mode==="raid"?stage:undefined,synced:{skills:row.skills,focus:row.focus,deity:row.deity}}));
   const plan={stage,rounds:20,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:30,strategy:mode==="boss"?"boss":"crowd",distance:"auto",targets:[],viewMode:4,autoRevive:false,raidChoice:{raid:3,pace:1}};
   localStorage.setItem("leiji.plan.v1."+id,JSON.stringify(plan));
   await os(id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";syncOwnerNpcs?.();this.id=id;return {job,mode,stage,focus:row.focus,deity:row.deity,skills:row.skills,level,owner:$wQ0Z(),dust:Pt().dust,kafra:Pt().kafra,gems:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,g.jewels.slice()])),npc:ce?.npcs?.map(n=>n.id)};
 },
 launch(){if(document.querySelector(".lm-dialog[open]"))return true;const n=ce?.npcs?.find(n=>n.id==="loadout-manager");if(!n)return false;n.onTalk();return !!document.querySelector(".lm-dialog[open]")},
 async check(){await outfitStorage.flush();const h=st(this.id),a=Pt(),plan=JSON.parse(ds.getItem("leiji.plan.v1."+this.id)||"null");return {equipped:h?.equipped,skills:plan?.skills,focus:plan?.focus,deity:plan?.deity,auth:leijiAuthority.snapshot().mode,unique:new Set(a.inventory.map(i=>i.uid)).size===a.inventory.length,dust:a.dust,kafra:a.kafra,jewels:a.jewels,mounted:Object.fromEntries(Object.entries(h.equipped).map(([slot,uid])=>[slot,a.inventory.find(i=>i.uid===uid)?.jewels]))}}
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader"]});
 const cases=[{job:"sniper",mode:"clear",stage:"prontera",level:80},{job:"creator",mode:"raid",stage:"abbey_03",level:97},{job:"lord_knight",mode:"boss",stage:"prontera",level:97},{job:"creator",mode:"raid",stage:"abbey_03",level:97,missing:true},{job:"creator",mode:"clear",stage:"prontera",level:97,missing:true},{job:"lord_knight",mode:"boss",stage:"prontera",level:97,missing:true}];
 for(const fixture of process.env.NPC_EXPECT_OLD_FAILURE==="1"?[cases[3]]:cases){
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"});const page=await ctx.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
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
 await page.waitForFunction(()=>window.__npcApplyRegression&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const expected=await page.evaluate(f=>window.__npcApplyRegression.setup(f),fixture);console.log("NPC SETUP",expected);assert(expected.owner);
 await page.waitForFunction(()=>window.__npcApplyRegression.launch(),undefined,{timeout:30000,polling:500});
 const btn=page.locator('.lm-dialog [data-act="apply-builtin"][data-job="'+fixture.job+'"][data-mode="'+fixture.mode+'"]');
 if(fixture.mode==="raid"){
   const selector=page.locator('.lm-dialog [data-raid-stage]').first();
   await selector.selectOption(fixture.stage);
 }
 await btn.click();
 await page.locator("#lm-status.show").waitFor({timeout:30000});
 const status=await page.locator("#lm-status").innerText();console.log("NPC RESULT",fixture,status);
 if(process.env.NPC_EXPECT_OLD_FAILURE==="1"){
   assert.equal(await page.locator("#lm-status.err").count(),1,status);assert.match(status,/盾牌寶石.*飾品1寶石.*飾品2寶石/);
   const after=await page.evaluate(()=>window.__npcApplyRegression.check());assert.equal(after.dust,expected.dust);assert.equal(after.kafra,expected.kafra);
   console.log("REPRODUCED missing named gem slots with no committed mutation");await ctx.close();continue;
 }
 assert.equal(await page.locator("#lm-status.err").count(),0,status);
 assert.match(status,/已為.*套用/);
 const result=await page.evaluate(()=>window.__npcApplyRegression.check());
 if(fixture.missing){for(const slot of ["shield","acc1","acc2"])if(expected.gems[slot])assert.deepEqual(result.mounted[slot],expected.gems[slot],slot);assert.ok(result.dust<expected.dust);assert.ok(result.kafra<expected.kafra);assert.equal(result.jewels["g.vit.4"],(expected.gems.shield?6:4));console.log("GEM SUPPLY",fixture,result.dust,expected.dust,result.jewels["g.vit.4"])}
 assert(result.equipped?.weapon);assert.equal(result.auth,"manual");assert.equal(result.unique,true);assert.equal(result.focus,expected.focus);assert.equal(result.deity,expected.deity);assert(result.skills.includes(expected.focus));
 assert.deepEqual(errors,[]);await ctx.close();
 console.log("PASS native NPC default apply",fixture.job,fixture.mode);
 }
}finally{await browser?.close()}
