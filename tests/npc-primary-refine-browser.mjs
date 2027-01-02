// Isolated Chromium fixture: the real native start/settlement/next-run
// pipeline is used, while combat outcomes are controlled test metrics.
// No live account, network, official server or user save is used.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||"playwright");
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const origin="http://localhost/";
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const hook=`
window.__npcApplyRegression={
 async setup({job,mode,stage,level,missing=false,dual=false,unfunded=false,scarce=false,locked=false,choice=null,capacity=false,mainStat=false,refineShort=false,missingPrimary=false,legacyAffix=false}){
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
   const mainProof={},materials={};
   if(mainStat){
     const attrs=["str","agi","vit","int","dex","luk"];
     const {waveAttributes}=await import("../standalone-loadout-manager.js");
     const selected=waveAttributes({skillRegistry:we},job,mode,{skill:row.focus,skillIds:row.skills,primaryStats:row.primary,secondaryStats:row.secondary});
     const primary=selected.primaryStats,secondary=selected.secondaryStats;
     // Exactly the observed rev615 small-devil hat, plus same-ID comparators for all native slots.
     for(const [slot,uid] of Object.entries(hero.equipped)){
       const old=hero.inventory.find(x=>x.uid===uid),g=row.gear[slot];
       if(mainStat==="hat"&&slot!=="head_top")continue;
       const wrong=attrs.filter(k=>!primary.includes(k)).slice(-2),correct=[...primary,...secondary.filter(k=>!primary.includes(k))].slice(0,2);
       const skill=g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2};
       old.safe=true;old.affixes=[...wrong.map(stat=>({stat,value:4})),{stat:"cd",value:.04},{stat:"spd",value:.04},skill];
       const better={...structuredClone(old),uid:"replacement-"+slot,safe:false,cards:old.cards.map(()=>null),jewels:old.jewels.map(()=>null),affixes:[...correct.map(stat=>({stat,value:4})),{stat:"cd",value:.04},{stat:"area",value:.04},skill]};
       if(job==="creator"&&slot==="head_top"&&g.id===5038&&g.affix==="acid_terror"){
         old.affixes=[{stat:"int",value:4},{stat:"dex",value:4},{stat:"cd",value:.04},{stat:"spd",value:.04},skill];
         better.affixes=[{stat:"str",value:4},{stat:"vit",value:4},{stat:"cd",value:.04},{stat:"area",value:.04},skill];
       }
       better.refine=0;old.refine=au(Ae[better.itemId])?10:0;const legacy=legacyAffix&&slot==="garment";if(legacy)old.affixes=old.affixes.filter(a=>a.stat!=="skill"&&a.stat!=="basic");if(old.refine&&!legacy)for(let n=1;n<=10;n++){const k=pb(au(Ae[better.itemId]),n);materials[k]=(materials[k]||0)+1;}if(!missingPrimary||slot!=="garment")hero.inventory.push(better);mainProof[slot]={old:uid,correct:better.uid,primary:primary.slice(),power:selected.wavePower,refine:legacy?0:old.refine,missing:missingPrimary&&slot==="garment"};
     }
   }
   if(capacity){for(const slot of missingGear){const g=row.gear[slot],old={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:0,affixes:[],cards:g.cards.map(()=>null),jewels:g.jewels.map(()=>null)};hero.inventory.push(old);hero.equipped[slot]=old.uid;}
   const sample=hero.inventory[0];for(let index=0;index<6000;index++)hero.inventory.push({...structuredClone(sample),uid:"capacity-filler-"+index,tier:1,quality:1,refine:0,affixes:[],cards:[],jewels:[]});}
   // Large owner inventory stress fixture; native item IDs and exact rolls
   // are retained, and UIDs are unique. No real save is read or written.
   if(window.__npcPerfSize){const originals=hero.inventory.slice();for(let index=0;index<window.__npcPerfSize;index++){const it=structuredClone(originals[index%originals.length]);it.uid="perf-filler-"+index;hero.inventory.push(it);}}
   Yo({inventory:hero.inventory,cards:scarce?{}:Object.fromEntries(Object.keys(Zt).map(id=>[id,100])),kafra:unfunded?0:100000000,dust:unfunded?0:1000000,materials:refineShort?{...materials,[pb("armor",10)]:0}:materials,unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   writePref("squad."+id,{enabled:false,count:1,stance:false,strategy:"safe",members:[]});
   writePref("learning",true);writePref("autoSockets",true);writePref("flow."+id,{jobId:job,mode});
   ds.setItem("leiji.loadout.v1."+id,JSON.stringify({jobId:job,mode,skill:row.focus,focus:row.focus,deity:row.deity,skills:row.skills,gearSkill:row.focus,manualPick:false,raidStage:mode==="raid"?stage:undefined,synced:{skills:row.skills,focus:row.focus,deity:row.deity}}));
   const plan={stage,rounds:20,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:30,strategy:mode==="boss"?"boss":"crowd",distance:"auto",targets:[],viewMode:4,autoRevive:false,raidChoice:{raid:3,pace:1}};
   localStorage.setItem("leiji.plan.v1."+id,JSON.stringify(plan));
   await os(id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();
   $uP0Q=true;verifiedTrainingUser="isolated-owner";syncOwnerNpcs?.();this.id=id;return {socketTotals:this.socketTotals(id),mainProof,job,mode,stage,focus:row.focus,deity:row.deity,skills:row.skills,level,owner:$wQ0Z(),replaceSlots,replaced,oldKey,missingGear,existingUids:hero.inventory.map(i=>i.uid),originalEquipped:{...hero.equipped},gear:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,{id:g.id,affix:g.affix,cards:g.cards.length}])),dust:Pt().dust,kafra:Pt().kafra,materials:Pt().materials,gems:Object.fromEntries(Object.entries(row.gear).map(([slot,g])=>[slot,g.jewels.slice()])),npc:ce?.npcs?.map(n=>n.id)};
 },
 socketTotals(id=this.id){const a=Pt(),h=st(id),total=field=>{const m={...(a[field]??{})};for(const item of a.inventory)for(const key of item[field]??[])if(key)m[key]=(m[key]??0)+1;return Object.fromEntries(Object.entries(m).filter(([,n])=>n>0).sort(([a],[b])=>a.localeCompare(b)))};return {cards:total("cards"),jewels:total("jewels")}},
 fixedWeapon(key){return ds.getItem(key)},
 previewEquipment(){A3(this.id)},
 launch(){if(document.querySelector(".lm-dialog[open]"))return true;const n=ce?.npcs?.find(n=>n.id==="loadout-manager");if(!n)return false;n.onTalk();return !!document.querySelector(".lm-dialog[open]")},
 async check(id=this.id){await outfitStorage.flush();const h=st(id),a=Pt(),plan=JSON.parse(ds.getItem("leiji.plan.v1."+id)||"null");const rec=JSON.parse(ds.getItem("leiji.loadout.v1."+id)||"null");const active=flowSkills(h),specs=[h.spec,h.secondarySpec].filter(x=>x!=null),canonical=PE(Object.entries(h.talents),h.job,h.jobLevel,Mv(h,specs));return {socketTotals:this.socketTotals(id),statValid:legalLeijiStats({min:el,max:ul,left:_r},h.level,h.stats),talentValid:JSON.stringify(Object.entries(canonical).sort())===JSON.stringify(Object.entries(h.talents).sort()),skillValid:plan?.skills?.every(id=>active.has(id))&&!!active.get(plan.deity)?.deity,equipped:h?.equipped,skills:plan?.skills,focus:plan?.focus,deity:plan?.deity,rec,stats:h.stats,talents:h.talents,auth:leijiAuthority.snapshot().mode,unique:new Set(a.inventory.map(i=>i.uid)).size===a.inventory.length,dust:a.dust,kafra:a.kafra,jewels:a.jewels,nativeSlotsValid:Object.values(h.equipped).every(uid=>{const i=a.inventory.find(i=>i.uid===uid),def=Ae[i.itemId];return i.cards.every(c=>Zt[c]?.compound===LE(def.slot))&&i.jewels.every(k=>{const j=na(k);return !!j&&tx(j.color,def.slot)&&skillJewels.official.canUse(h,j)})}),count:a.inventory.length,materials:a.materials,allUids:a.inventory.map(i=>i.uid).sort(),gear:Object.fromEntries(Object.entries(h.equipped).filter(([slot,uid])=>uid).map(([slot,uid])=>[slot,a.inventory.find(i=>i.uid===uid)])),mounted:Object.fromEntries(Object.entries(h.equipped).map(([slot,uid])=>[slot,a.inventory.find(i=>i.uid===uid)?.jewels]))}}
};
`;

const cases=[{job:"creator",mode:"raid",stage:"abbey_03",level:98,mainStat:"all"}];let fixtures=[...cases,{...cases[0],refineShort:true},{...cases[0],missingPrimary:true},{...cases[0],legacyAffix:true}];
if(process.env.NPC_PERF_SIZE)fixtures=cases;
if(process.env.NPC_MATRIX==="1"){
 await import("../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js");
 fixtures=Object.keys(globalThis.RO_VERIFIED_LOADOUTS).map(key=>{
  const [job,mode,stage,hand]=key.split("/");return {job,mode,stage:stage??"prontera",dual:hand==="dual",level:99,mainStat:"all",scarce:false};
 });
 const [index,total]=(process.env.NPC_SHARD??"0/1").split("/").map(Number);
 fixtures=fixtures.filter((_,i)=>i%total===index);
}
if(process.env.NPC_ALTERNATIVES==="1"){
 await import("../ro-survivors-frontend-2026-12-02/standalone-verified-loadouts.js");
 fixtures=Object.keys({...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS}).map(key=>{const [job,mode,stageOrChoice,choice]=key.split("/");return {job,mode,stage:mode==="raid"?stageOrChoice:"prontera",choice:mode==="raid"?choice:stageOrChoice,level:99,mainStat:"all",scarce:false};});
}
let browser;
const failures=[];let fixedTested=0,fixedUnavailable=0;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
 for(const fixture of fixtures){
 let ctx;
 try{
 ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"});const page=await ctx.newPage(),errors=[];
 page.on("pageerror",e=>errors.push(e.message));page.on("dialog",d=>d.accept());
 await ctx.route("**/*",async r=>{
   if(!r.request().url().startsWith(origin))return r.abort();
   const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
   if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
   const full=path.resolve(root,f),rel=path.relative(root,full);
   if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
   return r.fulfill({path:full});
 });
 await ctx.addInitScript(size=>{window.__npcPerfSize=size;localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true}))},Number(process.env.NPC_PERF_SIZE)||0);
 await page.goto(origin,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.__npcApplyRegression&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const expected=await page.evaluate(f=>window.__npcApplyRegression.setup(f),fixture);assert(expected.owner);
 const openStarted=Date.now();
 await page.waitForFunction(()=>window.__npcApplyRegression.launch(),undefined,{timeout:30000,polling:500});
 if(process.env.NPC_PERF_SIZE)console.log("NPC_PERF_OPEN_MS",Date.now()-openStarted);
 const btn=page.locator('.lm-dialog [data-act="apply-builtin"][data-job="'+fixture.job+'"][data-mode="'+fixture.mode+'"]');
 if(fixture.mode==="raid"){
   const selector=page.locator('.lm-dialog [data-raid-stage]').first();
   await selector.selectOption(fixture.stage);
   if(fixture.job==="assassin_cross")await page.locator(".lm-dialog [data-raid-weapon]").selectOption(fixture.dual?"dual":"katar");
 }
 if(fixture.choice)await page.locator('.lm-dialog [data-skill-choice="'+fixture.job+'/'+fixture.mode+'"]').selectOption(fixture.choice);
 const weaponKey="ro-survivors.weapon.v1.npc-apply-"+fixture.job+"."+fixture.job+"."+fixture.mode;
 let fixedValue=null;
 if(fixture.fixed){
   const picker=page.locator('.lm-dialog [data-flow-weapon="'+weaponKey+'"]');
   const reference=[expected.gear.weapon.id,...(expected.gear.shield&&[1219,1220,1222].includes(expected.gear.shield.id)?[expected.gear.shield.id]:[])].join("-");
   if(await picker.count()){
     const values=await picker.locator("option").evaluateAll(opts=>opts.filter(o=>!o.disabled&&o.value!=="auto").map(o=>o.value));
     const fixed=fixture.fixed==="reference"?values.find(v=>v===reference):values.find(v=>v!==reference);
     if(fixed){
       await picker.selectOption(fixed);
       assert.equal(await picker.inputValue(),fixed,"fixed weapon selection must survive the render immediately");
       fixedValue=fixed;fixedTested++;
       const [main,off]=fixed.split("-").map(Number);
       expected.gear.weapon.id=main;
       if(off)expected.gear.shield.id=off;
     }else fixedUnavailable++;
   }else fixedUnavailable++;
 }
 const applyStarted=Date.now();
 await btn.click();
 await page.locator("#lm-status.show").waitFor({timeout:30000});
 if(process.env.NPC_PERF_SIZE)console.log("NPC_PERF_APPLY_MS",Date.now()-applyStarted);
 const status=await page.locator("#lm-status").innerText();console.log("NPC RESULT",JSON.stringify(fixture),status);
 if(fixture.refineShort||process.env.NPC_EXPECT_OLD_FAILURE==="1"||fixture.unfunded||fixture.locked||fixture.capacity){
   assert.equal(await page.locator("#lm-status.err").count(),1,status);
   if(process.env.NPC_EXPECT_OLD_FAILURE==="1")assert.match(status,/盾牌.*飾品1.*飾品2/);
   const after=await page.evaluate(()=>window.__npcApplyRegression.check());assert.equal(after.dust,expected.dust);assert.equal(after.kafra,expected.kafra);assert.deepEqual(after.equipped,expected.originalEquipped);assert.equal(after.count,expected.existingUids.length);if(fixture.refineShort){assert.ok(status.includes("+10"),status);assert.deepEqual(after.materials,expected.materials);}
   if(fixture.capacity)assert.match(status,/容量|倉庫/);
   for(const slot of expected.replaceSlots)if(expected.gems[slot]&&!expected.missingGear.includes(slot))assert.deepEqual(after.mounted[slot],expected.gems[slot].map(()=>expected.oldKey));
   console.log("PASS missing gem atomic rollback",JSON.stringify(fixture));continue;
 }
 assert.equal(await page.locator("#lm-status.err").count(),0,status);assert.match(status,/已為.*套用/);
 const result=await page.evaluate(()=>window.__npcApplyRegression.check());
 if(fixture.mainStat&&!fixture.missingPrimary&&!fixture.legacyAffix){
   const before=expected.socketTotals,after=result.socketTotals,sum=x=>Object.values(x).reduce((a,b)=>a+b,0);
   assert.deepEqual(after.cards,before.cards,"exact loose+mounted card totals");
   for(const [key,n] of Object.entries(before.jewels))assert.ok((after.jewels[key]??0)>=n,"lost jewel "+key);
   const crafts=sum(after.jewels)-sum(before.jewels);assert.ok(crafts>=0);
   assert.equal(expected.dust-result.dust,crafts*100,"every new gem needs native dust debit");
   assert.equal(expected.kafra-result.kafra,crafts*1000,"every new gem needs native Kafra debit");
   assert.deepEqual(Object.entries(result.materials??{}).filter(([,n])=>n>0),[],"exact funded +10 ore spent");
   console.log("NPC STOCK CONSERVATION",JSON.stringify({job:fixture.job,mode:fixture.mode,stage:fixture.stage,choice:fixture.choice,dual:fixture.dual,cardTotal:sum(before.cards),gemTotal:sum(before.jewels),crafts,ore:sum(expected.materials)}));
 }
 if(fixture.mainStat){assert.deepEqual(result.materials,{});assert.equal(result.dust,expected.dust,"previous gems recovered rather than crafted");assert.equal(result.kafra,expected.kafra);for(const [slot,p] of Object.entries(expected.mainProof)){const actual=result.gear[slot];assert.equal(actual.refine,p.refine);console.log("MAIN_STAT",JSON.stringify({job:fixture.job,mode:fixture.mode,slot,expected:p.correct,actual:actual.uid,affixes:actual.affixes}));const g=expected.gear[slot],group=Object.keys(expected.mainProof).filter(k=>expected.gear[k].id===g.id&&expected.gear[k].affix===g.affix),uids=group.map(k=>expected.mainProof[k].correct);
     assert.ok(p.missing?!expected.existingUids.includes(actual.uid):uids.includes(actual.uid),slot+" must select correct main-stat same-ID candidate from exact group");const has=k=>actual.affixes.some(a=>a.stat===k&&a.value>0);assert.ok(p.power==="powerKick"?p.primary.some(has):p.primary.every(has));}assert.equal(result.count,expected.existingUids.length+(fixture.missingPrimary?1:0),"only one necessary piece dispatched");assert.ok(expected.existingUids.every(uid=>result.allUids.includes(uid)),"all old gear remains owned");assert.equal(new Set(Object.values(result.equipped)).size,Object.values(result.equipped).length);}
 if(fixture.missing){
   for(const slot of expected.replaceSlots)if(expected.gems[slot])assert.deepEqual(result.mounted[slot],expected.gems[slot],slot);
   assert.ok(result.dust<expected.dust);assert.ok(result.kafra<expected.kafra);assert.equal(result.jewels[expected.oldKey]??0,expected.replaced);
   console.log("GEM SUPPLY",JSON.stringify({fixture,spentDust:expected.dust-result.dust,spentKafra:expected.kafra-result.kafra,recovered:result.jewels[expected.oldKey]}));
 }
 for(const [slot,g] of Object.entries(expected.gear)){const item=result.gear[slot];assert.ok(item,slot);assert.equal(item.itemId,g.id,slot);assert.ok(item.affixes.some(a=>(a.skill===g.affix||a.stat===g.affix)&&a.value===.2),slot);assert.equal(item.cards.length,g.cards,slot);assert.ok(item.cards.every(Boolean),slot);assert.ok(item.jewels.every(k=>k?.endsWith(".4")),slot);if(!expected.existingUids.includes(item.uid))assert.ok(item.affixes.some(a=>a.stat==="cd"&&a.value===.04),slot+" new item cooldown");}
 assert.equal(result.nativeSlotsValid,true);assert.equal(result.statValid,true);assert.equal(result.talentValid,true);assert.equal(result.skillValid,true);assert.equal(result.rec.focus??result.rec.skill,expected.focus);assert.equal(result.rec.deity??result.rec.synced?.deity,expected.deity);
 assert(result.equipped?.weapon);assert.equal(result.auth,"manual");assert.equal(result.unique,true);assert.equal(result.focus,expected.focus);assert.equal(result.deity,expected.deity);assert(result.skills.includes(expected.focus));
 if(fixedValue){
   assert.deepEqual([...result.skills].sort(),[...expected.skills].sort(),"fixed weapon retains complete verified skill kit");
   assert.equal(await page.evaluate(key=>window.__npcApplyRegression.fixedWeapon(key),weaponKey),fixedValue,"native storage retains selected fixed weapon");
 }
 if(fixture.scarce&&process.env.NPC_MATRIX!=="1"&&process.env.NPC_ALTERNATIVES!=="1"){
   await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__npcApplyRegression&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});const again=await page.evaluate(id=>window.__npcApplyRegression.check(id),"npc-apply-"+fixture.job);for(const k of ["equipped","skills","focus","deity","rec","stats","talents","gear","dust","kafra","jewels","count"])assert.deepEqual(again[k],result[k],"reload "+k);
   if(fixedValue)assert.equal(await page.evaluate(key=>window.__npcApplyRegression.fixedWeapon(key),weaponKey),fixedValue,"reload fixed weapon");

 }
 if(process.env.NPC_PREVIEW_DIR&&fixture.job==="creator"&&fixture.mode==="raid"&&!fixture.missingPrimary&&!fixture.refineShort){
   fs.mkdirSync(process.env.NPC_PREVIEW_DIR,{recursive:true});
   await page.screenshot({path:path.join(process.env.NPC_PREVIEW_DIR,"npc-confirmed.png")});
   await page.locator("#lm-close").click();
   await page.setViewportSize({width:1024,height:1366});
   await page.evaluate(()=>window.__npcApplyRegression.previewEquipment());
   await page.locator('#charpanel [data-slot="garment"]').click();
   await page.screenshot({path:path.join(process.env.NPC_PREVIEW_DIR,"creator-garment-correct.png")});
   await page.locator('#charpanel [data-slot="armor"]').click();
   await page.screenshot({path:path.join(process.env.NPC_PREVIEW_DIR,"creator-armor-correct.png")});
 }
 assert.deepEqual(errors,[]);console.log("PASS native NPC default apply",JSON.stringify(fixture));
 }catch(error){failures.push({fixture,error:String(error)});console.error("NPC FAILURE",JSON.stringify(failures.at(-1)));if(process.env.NPC_MATRIX!=="1"&&process.env.NPC_ALTERNATIVES!=="1"&&process.env.NPC_FIXED!=="1")throw error;}
 finally{await ctx?.close()}
 }
 console.log("NPC MATRIX SUMMARY",JSON.stringify({total:fixtures.length,passed:fixtures.length-failures.length,fixedTested,fixedUnavailable,failures}));
 assert.equal(failures.length,0);
 if(process.env.NPC_FIXED_SMOKE==="1"&&!process.env.NPC_SHARD)assert.ok(fixedTested>0,"fixed weapon smoke must actually select a weapon");
}finally{await browser?.close()}
