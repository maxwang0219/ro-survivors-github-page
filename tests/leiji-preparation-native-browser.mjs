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
// Isolate the full-flow family for this fixture: the separately tested stat-only
// provider would otherwise correctly prioritize the deliberately empty stats.
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("batchSize:12,maxBatchSize:96,sliceMs:8,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,12))","batchSize:128,maxBatchSize:128,sliceMs:0,yieldTask:()=>new Promise(resolve=>setTimeout(resolve,0))").replace("consider(sc.candidate);","/* fixture isolates full-flow candidate, native stat journey tested separately */");
const hook=`
window.__nativePrepJourney={
 async run(){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   localStorage.removeItem("ro.device.ai-learning.v1");
   const id="isolated-preparation",row=globalThis.RO_VERIFIED_LOADOUTS["lord_knight/clear"],j=LOADOUT_JOBS.find(x=>x.id==="lord_knight");
   const hero={...OI(j.baseJob),id,name:"Isolated Preparation",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:1,secondarySpec:2,talents:{...row.talents},stats:structuredClone(row.attributes),inventory:[],equipped:{},cards:{},starterGiven:true};
   hero.advancedJob=glastAdvancement(hero)?.id;
   for(const [slot,g] of Object.entries(row.gear)){
     const i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,refine:10,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}]};
     if(slot!=="weapon"&&!i.affixes.some(a=>a.stat==="cd"&&a.value>=.04)){const replace=i.affixes.findIndex(a=>a.stat==="armor"||a.stat==="crit");if(replace>=0)i.affixes[replace]={stat:"cd",value:.04};else i.affixes.push({stat:"cd",value:.04});} // only weapon is intentionally missing required roll
     hero.inventory.push(i);hero.equipped[slot]=i.uid;
   }
   const materials=Object.fromEntries([Ut.phracon,Ut.emveretarcon,Ut.oridecon,Ut.elunium].map(k=>[k,1000]));
   Yo({inventory:hero.inventory,cards:{},kafra:100000000,dust:1000000,materials,unlocks:[],jewels:{}});sd([hero]);await outfitStorage.flush();
   const h=st(id),plan={stage:"prontera",rounds:20,skills:row.skills.slice(),focus:"auto_counter",deity:"auto_counter",focusCap:30,strategy:"safe",targets:[],viewMode:4};
   const session={id,round:6,plan,difficulty:{...An,pace:1}};
   if(!trainingAuthorityStart(session))throw Error("owner preflight failed");
   const ctx=nativeLeijiFlowContext({stageId:"prontera"}),spec=waveAttributes(ctx,"lord_knight","clear",{skill:row.focus,skillIds:row.skills,primaryStats:row.primary,secondaryStats:row.secondary});
   const options=[...autonomousFlowCandidates(ctx,h,"clear",plan,{})];const demand=options.find(x=>x.source==="npc"&&x.preparation)??options.find(x=>x.focus===row.focus&&x.preparation)??{reason:"no-demand",options:options.map(x=>({focus:x.focus,source:x.source,reason:x.reason,ready:x.ready}))};
   const before=structuredClone(Pt()),beforeHero=st(id).equipped;
   const duplicate=structuredClone(st(id)),nativeSkills=flowSkills(duplicate),legalSkills=[...new Set([...nativeSkills].filter(([id,v])=>v.starting).map(([id])=>id).concat([row.focus,row.deity],row.skills.filter(id=>nativeSkills.has(id))))].slice(0,5);
   const cloneShield=duplicate.inventory.find(i=>i.uid===duplicate.equipped.shield);cloneShield.cards=[4128,null];cloneShield.safe=false;
   const trialStock={...structuredClone(before),inventory:duplicate.inventory,cards:{4128:1}};
   const {createNativeCatalogueDefinitions}=await import("../standalone-leiji-native-catalog.js"),{createLeijiNativeEvaluator}=await import("../standalone-leiji-native-evaluator.js"),{nativeLeijiPanel,nativeLeijiPanelProjection}=await import("../standalone-leiji-native-analysis.js");
   const definitions=createNativeCatalogueDefinitions({items:Ae,cards:Zt,gearSources:eK,cardSources:sK,gearStages:wikiGearStages,stages:We,stageRewards:pt,jobWeapons:qE,shopItems:ptShop,rewardQuality:Fr,gearRules,permanentCard:c=>c!==94147&&c!==94148});
   const evaluator=createLeijiNativeEvaluator({definitions,items:Ae,cards:Zt,account:trialStock,version:"native-test",heroId:id,job:"lord_knight",allowedSlots:uI,usable:Ao,compound:LE,parseGem:na,canUseGem:(h,g)=>skillJewels.official.canUse(h,g),colorFits:tx,jewelHoles:ub,twoHand:Vo,stats:h=>nativeLeijiPanel(K5(h),yg(h).mods,row.focus),flowSkills,selectedSkills:legalSkills,focus:row.focus,deity:row.deity});
   const draft=evaluator.draftTrial(duplicate,trialStock,{kind:"card",slot:"shield",hole:1,id:"4128",prior:null,legal:true,owned:true,locked:false,unchanged:false});
   const panelWithoutCap=h=>{const x=structuredClone(h);x.equipped={shield:x.equipped.shield};x.stats.vit=1;x.talents={};return nativeLeijiPanel(K5(x),yg(x).mods,row.focus)};
   const basePanel=panelWithoutCap(duplicate),newPanel=draft.ok?panelWithoutCap(draft.draft.hero):null;
   const capPanel=h=>{const x=structuredClone(h);x.stats.vit=99;for(const [slot,card] of [["garment",4174],["armor",4195]]){const i=x.inventory.find(i=>i.uid===x.equipped[slot]);if(Zt[card].compound!==LE(Ae[i.itemId].slot))throw Error("invalid cap fixture card");i.cards[0]=card;}for(const slot of ["armor","garment","shoes"]){const i=x.inventory.find(i=>i.uid===x.equipped[slot]);if(!tx(na("b.dr.4").color,Ae[i.itemId].slot)||!skillJewels.official.canUse(x,na("b.dr.4")))throw Error("invalid cap fixture gem");i.jewels=["b.dr.4","b.dr.4"];}return nativeLeijiPanel(K5(x),yg(x).mods,row.focus)};
   const cappedA=capPanel(duplicate),cappedB=draft.ok?capPanel(draft.draft.hero):null;
   const projection=(a,b)=>b?nativeLeijiPanelProjection(a,b,{focusPower:"powerMelee",diagnosis:{issues:["player-survival"]}}).trialEligible:null;
   const back=draft.ok?evaluator.restoreTrial(draft.draft.hero,draft.draft.account,draft.restoreRef):null;
   const nativeDuplicate={upstreamUnique:Zt[4128].uniquePerCharacter??false,reference:row.gear.shield.cards,requested:demand.preparation?.slots?.find(s=>s.slot==="shield")?.cards,draftOk:draft.ok,reason:draft.reason,drBefore:basePanel.damageReduction,drAfter:newPanel?.damageReduction,projection:projection(basePanel,newPanel),capBefore:cappedA.damageReduction,capAfter:cappedB?.damageReduction,capEligible:projection(cappedA,cappedB),restored:back?.ok&&JSON.stringify(back.draft.hero.inventory)===JSON.stringify(trialStock.inventory)&&JSON.stringify(back.draft.account.cards)===JSON.stringify(trialStock.cards),stockSame:JSON.stringify(before)===JSON.stringify(Pt())};
   if(!demand.preparation)return {error:"no preparation",demand,owner:$wQ0Z(),focus:row.focus,skills:row.skills,gear:row.gear};
   const task=trainingAuthorityFor(session,"preflight");
   task.prepareCandidate={...demand.preparation,key:"native-test",stage:plan.stage,hero:id,level:h.level,jobLevel:h.jobLevel};
   const result=await runNativeLeijiPreparation(session,task,()=>trainingAuthorityFor(session,"preflight")===task);
   await outfitStorage.flush();
   const after=Pt(),fresh=st(id);
   const nextOptions=[...autonomousFlowCandidates(nativeLeijiFlowContext({stageId:"prontera"}),fresh,"clear",plan,{})],demandAgain=nextOptions.find(x=>x.source===demand.source&&x.focus===demand.focus&&x.ready)??nextOptions.find(x=>x.source===demand.source&&x.focus===demand.focus)??{};
   const old=before.inventory.find(i=>i.uid===beforeHero.weapon);
   const oldNow=after.inventory.find(i=>i.uid===beforeHero.weapon);
   const issued=after.inventory.filter(i=>!before.inventory.some(o=>o.uid===i.uid));
   revokeTrainingAuthority();
   return {nativeDuplicate,result,oldSame:JSON.stringify(old)===JSON.stringify(oldNow),equippedSame:JSON.stringify(fresh.equipped)===JSON.stringify(beforeHero),issued,expected:row.gear.weapon,ready:demandAgain.ready===true,again:demandAgain.reason??demandAgain.preparation?.slots.map(s=>[s.slot,s.ready]),afterDust:after.dust,beforeDust:before.dust,afterKafra:after.kafra,beforeKafra:before.kafra,allOld:before.inventory.every(i=>after.inventory.some(j=>JSON.stringify(i)===JSON.stringify(j))),auth:leijiAuthority.snapshot().mode};
 }
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader"]});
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
 await page.waitForFunction(()=>window.__nativePrepJourney&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const s=await page.evaluate(()=>window.__nativePrepJourney.run()); console.log("NATIVE PREPARATION",JSON.stringify(s));
 assert.equal(s.result?.ok,true,s.result?.reason??s.error);assert.equal(s.oldSame,true);assert.equal(s.equippedSame,true);assert.equal(s.allOld,true);assert.equal(s.ready,true);assert.equal(s.auth,"manual");
 assert(s.issued.length>=1);assert(s.issued.every(i=>i.refine===10&&i.affixes.some(a=>a.stat==="cd"&&a.value===.04)&&i.affixes.some(a=>a.stat==="skill"&&a.value===.2)&&i.jewels.length===2&&i.jewels.every(k=>k.endsWith(".4"))));assert(s.afterDust<s.beforeDust);assert(s.afterKafra<s.beforeKafra);
 assert.equal(s.nativeDuplicate.upstreamUnique,false);assert.deepEqual(s.nativeDuplicate.reference,[4128,4128]);assert.deepEqual(s.nativeDuplicate.requested,[4128,4128]);assert.equal(s.nativeDuplicate.draftOk,true,s.nativeDuplicate.reason);assert(s.nativeDuplicate.drAfter>s.nativeDuplicate.drBefore);assert.equal(s.nativeDuplicate.projection,true);assert.equal(s.nativeDuplicate.capBefore,.6);assert.equal(s.nativeDuplicate.capAfter,.6);assert.equal(s.nativeDuplicate.capEligible,false);assert.equal(s.nativeDuplicate.restored,true);assert.equal(s.nativeDuplicate.stockSame,true);
 assert.deepEqual(errors,[]);console.log("PASS native owner preparation through actual authority and durable save, repeat demand is fully stocked");
}finally{await browser?.close()}
