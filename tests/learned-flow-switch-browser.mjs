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
 async setup({job,mode,stage,level,missing=false,dual=false,unfunded=false,scarce=false,locked=false,choice=null,capacity=false}){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");const id="npc-apply-"+job;
   const key=job+"/"+mode+(mode==="raid"?"/"+stage+(dual?"/dual":""):"");
   const row=choice?(globalThis.RO_VERIFIED_ALTERNATIVES?.[key+"/"+choice]??globalThis.RO_KNIGHT_VARIANTS?.[key+"/"+choice]):globalThis.RO_VERIFIED_LOADOUTS[key],j=LOADOUT_JOBS.find(x=>x.id===job);
   if(!row||!j)throw Error("Missing native fixture "+job+"/"+mode+"/"+stage);
   const replaceSlots=missing==="all"?["weapon","shield","acc1","acc2"]:["sniper","sniper-empty"].includes(missing)?["weapon","acc1","acc2"]:missing?["shield","acc1","acc2"]:[];
   const oldKey=["g.luk.4","g.vit.4","g.agi.4","g.int.4"].find(k=>!Object.values(row.gear).some(g=>g.jewels.includes(k)));let replaced=0;
   const hero={...OI(j.baseJob),id,name:"NPC Regression",slot:0,job:j.baseJob,look:{gender:j.id==="gypsy"?"f":"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level,jobLevel:100,spec:row.spec??0,secondarySpec:row.secondarySpec??1,talents:{...row.talents},stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1},inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id??job;
   const missingGear=scarce?Object.keys(row.gear).filter(slot=>["weapon","shield","acc1","head_top"].includes(slot)):[];
   for(const [slot,g] of Object.entries(row.gear)){
     if(missingGear.includes(slot))continue;
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};if(replaceSlots.includes(slot)){if(String(missing).includes("empty"))i.jewels=i.jewels.map(()=>null);else{replaced+=i.jewels.length;i.jewels=i.jewels.map(()=>oldKey)}}
     if(locked&&slot==="weapon")i.locked=true;
     if(scarce)i.cards=i.cards.map(()=>null);hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   if(capacity){for(const slot of missingGear){const g=row.gear[slot],old={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:0,affixes:[],cards:g.cards.map(()=>null),jewels:g.jewels.map(()=>null)};hero.inventory.push(old);hero.equipped[slot]=old.uid;}
   const sample=hero.inventory[0];for(let index=0;index<6000;index++)hero.inventory.push({...structuredClone(sample),uid:"capacity-filler-"+index,tier:1,quality:1,refine:0,affixes:[],cards:[],jewels:[]});}
   Yo({inventory:hero.inventory,cards:scarce?{}:Object.fromEntries(Object.keys(Zt).map(id=>[id,100])),kafra:unfunded?0:100000000,dust:unfunded?0:1000000,materials:{},unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   writePref("squad."+id,{enabled:false,count:1,stance:false,strategy:"safe",members:[]});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+id,{jobId:job,mode});
   ds.setItem("leiji.loadout.v1."+id,JSON.stringify({jobId:job,mode,skill:row.focus,focus:row.focus,deity:row.deity,skills:row.skills,gearSkill:row.focus,manualPick:false,raidStage:mode==="raid"?stage:undefined,synced:{skills:row.skills,focus:row.focus,deity:row.deity}}));
   const plan={stage,rounds:20,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:30,strategy:mode==="boss"?"boss":"crowd",distance:"auto",targets:[],viewMode:4,autoRevive:false,raidChoice:{raid:3,pace:1}};
   localStorage.setItem("leiji.plan.v1."+id,JSON.stringify(plan));
   await os(id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";syncOwnerNpcs?.();this.id=id;return {job,mode,stage,focus:row.focus,deity:row.deity,skills:row.skills,level,owner:$wQ0Z(),replaceSlots,replaced,oldKey,missingGear,existingUids:hero.inventory.map(i=>i.uid),originalEquipped:{...hero.equipped},gear:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,{id:g.id,affix:g.affix,cards:g.cards.length}])),dust:Pt().dust,kafra:Pt().kafra,gems:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,g.jewels.slice()])),npc:ce?.npcs?.map(n=>n.id)};
 },
 fixedWeapon(key){return ds.getItem(key)},
 launch(){if(document.querySelector(".lm-dialog[open]"))return true;const n=ce?.npcs?.find(n=>n.id==="loadout-manager");if(!n)return false;n.onTalk();return !!document.querySelector(".lm-dialog[open]")},
 async check(id=this.id){await outfitStorage.flush();const h=st(id),a=Pt(),plan=JSON.parse(ds.getItem("leiji.plan.v1."+id)||"null");const rec=JSON.parse(ds.getItem("leiji.loadout.v1."+id)||"null");const active=flowSkills(h),specs=[h.spec,h.secondarySpec].filter(x=>x!=null),canonical=PE(Object.entries(h.talents),h.job,h.jobLevel,Mv(h,specs));return {statValid:legalLeijiStats({min:el,max:ul,left:_r},h.level,h.stats),talentValid:JSON.stringify(Object.entries(canonical).sort())===JSON.stringify(Object.entries(h.talents).sort()),skillValid:plan?.skills?.every(id=>active.has(id))&&!!active.get(plan.deity)?.deity,equipped:h?.equipped,skills:plan?.skills,focus:plan?.focus,deity:plan?.deity,rec,stats:h.stats,talents:h.talents,auth:leijiAuthority.snapshot().mode,unique:new Set(a.inventory.map(i=>i.uid)).size===a.inventory.length,dust:a.dust,kafra:a.kafra,jewels:a.jewels,count:a.inventory.length,gear:Object.fromEntries(Object.entries(h.equipped).filter(([slot,uid])=>uid).map(([slot,uid])=>[slot,a.inventory.find(i=>i.uid===uid)])),mounted:Object.fromEntries(Object.entries(h.equipped).map(([slot,uid])=>[slot,a.inventory.find(i=>i.uid===uid)?.jewels]))}}
};
`;


const replayHook=`
Object.assign(window.__npcApplyRegression,{
 async snapshot(){
   await outfitStorage.flush();
   const h=st(this.id),account=Pt(),p=JSON.parse(ds.getItem("leiji.plan.v1."+this.id)||"null"),rec=JSON.parse(ds.getItem("leiji.loadout.v1."+this.id)||"null");
   const {exactGemBuild}=await import("../standalone-local-learning.js");
   const counts=(field,loose)=>{
     const out=new Map(Object.entries(loose||{}).map(([k,v])=>[k,v||0]));
     for(const i of h.inventory)for(const key of i[field]||[])if(key)out.set(String(key),(out.get(String(key))||0)+1);
     return [...out].filter(([,v])=>v).sort(([a],[b])=>a.localeCompare(b));
   };
   return {level:h.level,jobLevel:h.jobLevel,equipped:h.equipped,stats:h.stats,talents:h.talents,skills:p?.skills,focus:p?.focus,deity:p?.deity,stage:p?.stage,raidChoice:p?.raidChoice,
     rec,flow:readPref("flow."+this.id,null),squad:readPref("squad."+this.id,null),hash:exactGemBuild(h,p?.focus,p?.deity),
     stock:{cards:counts("cards",h.cards),jewels:counts("jewels",account.jewels),kafra:account.kafra,dust:account.dust,materials:account.materials,
       uids:h.inventory.map(i=>i.uid).sort()},archive:localStorage.getItem("ro.device.ai-recommendations.v1")};
 },
 async archive(){
   const h=st(this.id),p=JSON.parse(ds.getItem("leiji.plan.v1."+this.id)),rec=JSON.parse(ds.getItem("leiji.loadout.v1."+this.id));
   const {exactGemBuild}=await import("../standalone-local-learning.js");
   const row={hero:h.id,account:localLeijiHash(["account-v1",verifiedTrainingUser,[saveKey(Ir),saveKey(Cw)]]),
     build:exactGemBuild(h,p.focus,p.deity),common:localLeijiHash(["controlled QA evidence fixture"]),mode:"raid",stage:"abbey_03",ruleset:flowWeaponRules.learningRuleset(),at:Date.now(),
     level:h.level,jobLevel:h.jobLevel,spec:h.spec,secondarySpec:h.secondarySpec,stats:{...h.stats},talents:{...h.talents},
     skills:p.skills.slice(),focus:p.focus,deity:p.deity,pet:h.pet||null,difficulty:p.raidChoice.raid,teamConfig:localPartyConfigKey(readPref("squad."+h.id,null)),team:[],
     gear:Object.entries(h.equipped).filter(([,uid])=>uid).map(([slot,uid])=>{const i=h.inventory.find(x=>x.uid===uid);return {slot,uid,itemId:i.itemId,tier:i.tier,quality:i.quality,refine:i.refine,affixes:structuredClone(i.affixes),cards:i.cards.slice(),jewels:i.jewels.slice()}}),
     baseline:{runs:5},confirmed:{runs:10,wins:10,deaths:0,down:0,shield:0}};
   localStorage.setItem("ro.device.ai-recommendations.v1",JSON.stringify({v:1,rows:[row]}));this.qaRow=row;return {build:row.build,focus:row.focus,level:row.level,skills:row.skills};
 },
 async invalidArchivePreview(){
   const h=structuredClone(st(this.id)),stock=structuredClone(Pt()),row=structuredClone(this.qaRow),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
   const {prepareLearnedLeijiOutfit}=await import("../standalone-loadout-manager.js"),{exactGemBuild}=await import("../standalone-local-learning.js");
   const ctx={...flowWeaponRules,itemsRegistry:Ae,cardsRegistry:Zt,parseJewel:na,colorFits:tx,jewelHoles:ub,skillJewels,equipItem:X5,validateTalents:PE,talentSelection:Mv,flowSkills,statRules:{min:el,max:ul,left:_r},readAccount:()=>stock,readPets:Ln};
   const lawful=prepareLearnedLeijiOutfit(ctx,h,row);
   const bad=row.gear.map(g=>({g,i:h.inventory.find(i=>i.uid===g.uid)})).find(({g,i})=>g.jewels?.length&&["r.acid_terror.4","b.hp.4","o.area.4","g.str.4"].some(key=>{const gem=na(key);return gem&&(!tx(gem.color,Ae[i.itemId].slot)||!skillJewels.official.canUse(h,gem))}));
   if(!bad)return {lawful:!!lawful.draft,lawfulReason:lawful.reason,error:"no-native-illegal-socket-fixture"};
   const key=["r.acid_terror.4","b.hp.4","o.area.4","g.str.4"].find(key=>{const gem=na(key);return gem&&(!tx(gem.color,Ae[bad.i.itemId].slot)||!skillJewels.official.canUse(h,gem))});
   bad.i.jewels[0]=key;bad.g.jewels[0]=key;row.build=exactGemBuild(h,row.focus,row.deity);
   const before=structuredClone(h),result=prepareLearnedLeijiOutfit(ctx,h,row);
   return {lawful:!!lawful.draft,lawfulReason:lawful.reason,slot:bad.g.slot,key,result:!!result.draft,reason:result.reason,heroSame:eq(h,before),stockSame:eq(Pt(),stock)};
 },
 socketDifference(){
   const h=st(this.id),row=this.qaRow,map=new Map(h.inventory.map(i=>[i.uid,i]));
   return row.gear.filter(g=>{const i=map.get(g.uid);return i&&(JSON.stringify(g.cards)!==JSON.stringify(i.cards)||JSON.stringify(g.jewels)!==JSON.stringify(i.jewels))}).map(g=>g.slot);
 },
 async reopen(){
   document.querySelector(".lm-dialog[open]")?.remove();await os(this.id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";syncOwnerNpcs?.();return true;
 },
 async historicalLevel(){
   const h=st(this.id);h.level+=1;saveCharacterWithStash(h,Pt());await outfitStorage.flush();
   const planKey="leiji.plan.v1."+h.id,p=JSON.parse(ds.getItem(planKey));p.stage="abbey_03";p.raidChoice={raid:1,pace:1};ds.setItem(planKey,JSON.stringify(p));
   writePref("squad."+h.id,{enabled:true,count:2,stance:false,strategy:"safe",members:[{job:"high_priest",role:"heal",kit:"raid"}]});
   await this.reopen();return this.snapshot();
 },
 async lockOriginal(){
   const h=st(this.id),equipped=new Set(Object.values(h.equipped)),row=this.qaRow;
   // The alternate flows may still own the same piece; lock an archived
   // item that must move or change sockets, never an unrelated item.
   const target=row.gear.find(g=>!equipped.has(g.uid))||row.gear.find(g=>{const i=h.inventory.find(x=>x.uid===g.uid);return i&&(JSON.stringify(i.cards)!==JSON.stringify(g.cards)||JSON.stringify(i.jewels)!==JSON.stringify(g.jewels))});
   if(!target)throw Error("fixture did not produce a different archived piece");
   h.inventory.find(i=>i.uid===target.uid).locked=true;saveCharacterWithStash(h,Pt());await outfitStorage.flush();await this.reopen();return target.slot;
 }
});
`;
// The confirmation counts are controlled archive fixtures only. Actual NPC
// click, gear/socket transfer, native rules and IndexedDB writes are genuine.
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
 const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"}),page=await ctx.newPage(),errors=[];
 page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE ERROR",e.message)});page.on("dialog",d=>d.accept());
 await ctx.route("**/*",async r=>{
   if(!r.request().url().startsWith(origin))return r.abort();
   const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
   if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook+replayHook});
   const full=path.resolve(root,f),rel=path.relative(root,full);
   if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
   return r.fulfill({path:full});
 });
 await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
 await page.goto(origin,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.__npcApplyRegression&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const call=(method,arg)=>page.evaluate(([m,a])=>window.__npcApplyRegression[m](a),[method,arg]);
 const open=()=>page.waitForFunction(()=>window.__npcApplyRegression.launch(),undefined,{timeout:30000,polling:500});
 const setup=await call("setup",{job:"creator",mode:"raid",stage:"abbey_03",level:97});assert(setup.owner);await open();
 const select=()=>page.locator('.lm-dialog[open] select[data-raid-stage]').first().selectOption("abbey_03");
 const waitStatus=async pattern=>{
   await page.waitForFunction(p=>{const el=document.querySelector(".lm-dialog[open] #lm-status");return el?.classList.contains("show")&&!document.querySelector(".lm-dialog[open]")?.inert&&new RegExp(p).test(el.textContent)},pattern,{timeout:60000,polling:100});
   const s=await page.locator(".lm-dialog[open] #lm-status").innerText();console.log("STATUS",s);return s;
 };
 const apply=async mode=>{
   if(mode==="raid")await select();
   await page.locator('.lm-dialog[open] [data-act="apply-builtin"][data-job="creator"][data-mode="'+mode+'"]').click();
   await waitStatus("已為.*套用|已取消|已保留|失敗");
   const err=await page.locator(".lm-dialog[open] #lm-status.err").count();assert.equal(err,0,await page.locator(".lm-dialog[open] #lm-status").innerText());
   const snap=await call("snapshot");assert.equal(snap.rec.mode,mode);return snap;
 };
 const learned=()=>page.locator('.lm-dialog[open] [data-act="apply-learned"][data-job="creator"][data-mode="raid"]');
 await apply("raid");const row=await call("archive"),illegal=await call("invalidArchivePreview");
 console.log("NATIVE UNCHANGED ARCHIVE LEGALITY",JSON.stringify(illegal));assert.equal(illegal.lawful,true,illegal.lawfulReason);assert.equal(illegal.error,undefined);assert.equal(illegal.result,false);assert.match(illegal.reason,/已不合法/);assert.equal(illegal.heroSame,true);assert.equal(illegal.stockSame,true);
 await call("reopen");await open();await select();
 const first=await call("snapshot"),archive=first.archive;assert.equal(first.hash,row.build);
 // A→B→C→A in one native dialog, with actual weapon/socket changes.
 await apply("clear");await apply("boss");await select();
 const moved=await call("socketDifference");assert(moved.length>0,"fixture must demonstrate moved sockets");console.log("RAPID SWITCH moved sockets",moved);
 const before=await call("snapshot");
 await learned().waitFor({timeout:20000});await learned().click();await waitStatus("已沿用雷基|已試用雷基|已保留|已取消");
 assert.equal(await page.locator(".lm-dialog[open] #lm-status.err").count(),0,await page.locator(".lm-dialog[open] #lm-status").innerText());
 const after=await call("snapshot");assert.deepEqual(after.stock,before.stock);assert.equal(after.hash,row.build);assert.equal(after.rec.mode,"raid");assert.equal(after.flow.mode,"raid");assert.equal(after.archive,archive);
 console.log("PASS same-level rapid A→B→C→A exact restored hash, no resource duplication/spend");
 // Repeat rapid switching, then retain actual new level, difficulty and
 // adaptive-team choice while trying old kit as historical only.
 await apply("clear");await apply("boss");await call("historicalLevel");await open();await select();
 const history=await call("snapshot");assert.equal(history.level,98);assert.match(await learned().innerText(),/歷史配置/);
 await learned().click();await waitStatus("已試用雷基|已保留|已取消");
 assert.equal(await page.locator(".lm-dialog[open] #lm-status.err").count(),0,await page.locator(".lm-dialog[open] #lm-status").innerText());
 const higher=await call("snapshot");assert.equal(higher.level,98);assert.notEqual(higher.hash,row.build);assert.deepEqual(higher.stock,history.stock);
 assert.deepEqual(higher.raidChoice,history.raidChoice);assert.deepEqual(higher.squad,history.squad);assert.match(higher.rec.label,/待重新驗證/);assert.equal(higher.archive,archive);
 console.log("PASS Lv97→98 historical replay leaves level, difficulty and team unchanged without false verified label");
 // A different selected stage cannot silently apply the Abbey history.
 await page.locator('.lm-dialog[open] select[data-raid-stage]').first().selectOption("abyss_03");assert.equal(await learned().count(),0);assert.equal(await page.locator('.lm-dialog[open] [data-act="apply-builtin"][data-mode="raid"][data-job="creator"]').isEnabled(),true);await select();
 // A locked original item must fail atomically, but fallback remains visible.
 await apply("boss");const locked=await call("lockOriginal");await open();await select();
 const lockBefore=await call("snapshot");await learned().click();await waitStatus("已鎖定|原裝備|已保留");
 assert.equal(await page.locator(".lm-dialog[open] #lm-status.err").count(),1);const lockAfter=await call("snapshot");assert.deepEqual(lockAfter,lockBefore);
 assert.equal(await page.locator('.lm-dialog[open] [data-act="apply-builtin"][data-mode="raid"][data-job="creator"]').isEnabled(),true);
 assert.deepEqual(errors,[]);console.log("PASS locked original "+locked+" refuses without changing any data; fallback remains available");
}finally{await browser?.close()}
