// Native owner preflight + durable storage regression with isolated local fixtures.
// No gameplay, real account, user save, official service or network request.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),origin="http://localhost/";
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const hook=`
window.__primaryRepair={
 async run({job,mode,stage,all=false}){
   cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
   const {leijiPrimaryRefinementDemand}=await import("../standalone-loadout-manager.js");
   const {createLeijiNativeEvaluator,exactSocketTransferUIDs}=await import("../standalone-leiji-native-evaluator.js");
   const {verifiedPrimaryFit,verifiedStatRollOrder,nativeLeijiPanel,nativeLeijiPrimaryProjection}=await import("../standalone-leiji-native-analysis.js");
   const {createNativeCatalogueDefinitions}=await import("../standalone-leiji-native-catalog.js");
   const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
   const eq=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
   const id="native-primary-"+job,row=globalThis.RO_VERIFIED_LOADOUTS[job+"/"+mode+(mode==="raid"?"/"+stage:"")],j=LOADOUT_JOBS.find(x=>x.id===job);
   const h={...OI(j.baseJob),id,name:"Isolated",slot:0,job:j.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:98,jobLevel:100,spec:0,secondarySpec:1,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};
   h.advancedJob=glastAdvancement(h)?.id??job;
   const spec=waveAttributes({skillRegistry:we},job,mode,{skill:row.focus,skillIds:row.skills,primaryStats:row.primary,secondaryStats:row.secondary});
   const primary=spec.primaryStats,secondary=spec.secondaryStats,attrs=["str","agi","vit","int","dex","luk"],materials={},pairs={};let refinableCount=0;
   for(const [slot,g] of Object.entries(row.gear)){
     const canRefine=!!au(Ae[g.id]),i={...Lh(g.id,ig(g.id,5)),tier:4,quality:5,ilvl:72,refine:canRefine?10:0,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(a=>({...a})),{stat:"skill",skill:g.affix,value:.2}]};
     if(all||slot==="acc2"){
       const wrong=attrs.filter(k=>!primary.includes(k)&&k!=="vit")[0],correct=[...primary,...secondary.filter(k=>!primary.includes(k))].slice(0,2);
       i.safe=true;i.affixes=[{stat:wrong,value:4},{stat:"vit",value:4},{stat:"cd",value:.04},{stat:"area",value:.04},{stat:"skill",skill:g.affix,value:.2}];
       const spare={...structuredClone(i),uid:"correct-"+slot,safe:false,refine:0,cards:i.cards.map(()=>null),jewels:i.jewels.map(()=>null),affixes:[...correct.map(stat=>({stat,value:4})),{stat:"cd",value:.04},{stat:"area",value:.04},{stat:"skill",skill:g.affix,value:.2}]};
       // Preserve VIT safety in actual single-primary tests.
       if(primary.length===1)spare.affixes[1]={stat:"vit",value:4};
       h.inventory.push(spare);pairs[slot]={old:i.uid,next:spare.uid,canRefine};
       if(canRefine){refinableCount++;for(let n=1;n<=10;n++){const mat=pb(au(Ae[g.id]),n);materials[mat]=(materials[mat]||0)+1}}
     }
     h.inventory.push(i);h.equipped[slot]=i.uid;
   }
   h.talents=PE(Object.entries(h.talents),h.job,h.jobLevel,Mv(h,[h.spec,h.secondarySpec]));
   const plan={stage,rounds:20,skills:row.skills.slice(),focus:row.focus,deity:row.deity,focusCap:30,strategy:"safe",targets:[],viewMode:4};
   Yo({inventory:h.inventory,cards:{},kafra:10000,dust:10000,materials:{},unlocks:[],jewels:{}});sd([h]);await outfitStorage.flush();
   const runPrep=async(extra={},queueOnly=false,changeControl=false)=>{
     const hero=st(id),session={id,round:1,plan:{...plan,...extra},difficulty:{...An,pace:1,...(mode==="raid"?{raid:3}:{})}};
     if(!trainingAuthorityStart(session))throw Error("owner preflight failed");
     const task=trainingAuthorityFor(session,"preflight"),demand=leijiPrimaryRefinementDemand(nativeLeijiFlowContext({stageId:stage}),hero,session.plan,mode);
     if(!demand){revokeTrainingAuthority();return {result:null,demand:null}}
     const beforeQueue=structuredClone(Pt()),equipped=structuredClone(hero.equipped);
     const environment=resolvedGemEnvironment(hero,{artifact:null,perks:null,pet:Zn(hero),seals:hero.sealedSkills??[]}),config=localPartyConfigKey(readPref("squad."+id,null)),ruleset=flowWeaponRules.learningRuleset();
     const queued=await trainingGenericPreflight(hero,session,{stageId:stage,raid:mode==="raid",difficulty:session.difficulty,soloSquad:null,_m7Q:session},environment,config,ruleset,()=>trainingAuthorityFor(session,"preflight")===task);
     const queueConserved=eq(Pt(),beforeQueue)&&eq(st(id).equipped,equipped),queuedSlots=task.prepareCandidate?.slots.map(s=>s.slot)??null;
     if(queueOnly||!task.prepareCandidate){revokeTrainingAuthority();return {result:null,demand:demand.slots.map(s=>s.slot),queued,queuedSlots,queueConserved}}
     // No combat is generated. Advance only the fixture's round to simulate
     // arrival at the existing next owner-authorized preflight boundary.
     session.round=2;if(changeControl)session.plan.lockSkills=true;
     const result=await runNativeLeijiPreparation(session,task,()=>trainingAuthorityFor(session,"preflight")===task);await outfitStorage.flush();revokeTrainingAuthority();
     return {result,demand:demand.slots.map(s=>s.slot),queued,queuedSlots,queueConserved}
   };
   const before=structuredClone(Pt()),beforeEquipped=structuredClone(st(id).equipped),short=await runPrep(),shortConserved=eq(Pt(),before)&&eq(st(id).equipped,beforeEquipped);
   let completed=null,prepared=null,blocked=null;
   if(refinableCount){
     blocked={manual:await runPrep({editedSkills:true},true),locked:await runPrep({lockSkills:true},true),changed:await runPrep({},false,true)};
     Yo({...Pt(),materials});await outfitStorage.flush();
     const funded=structuredClone(Pt());completed=await runPrep();const after=structuredClone(Pt()),fresh=st(id);
     prepared={funded:funded.materials,after:after.materials,oldOrNonrefineSame:funded.inventory.filter(i=>!Object.values(pairs).some(p=>p.next===i.uid&&p.canRefine)).every(i=>eq(i,after.inventory.find(x=>x.uid===i.uid))),onlyRefine:funded.inventory.every(i=>{const x=after.inventory.find(x=>x.uid===i.uid);return !!x&&eq(i,{...x,refine:i.refine})}),equippedSame:eq(fresh.equipped,beforeEquipped),stockSame:eq(after.cards,funded.cards)&&eq(after.jewels,funded.jewels)&&after.kafra===funded.kafra&&after.dust===funded.dust,countSame:after.inventory.length===funded.inventory.length,ready:Object.values(pairs).filter(p=>p.canRefine).every(p=>after.inventory.find(i=>i.uid===p.next)?.refine===10),repeat:leijiPrimaryRefinementDemand(nativeLeijiFlowContext({stageId:stage}),fresh,plan,mode)};
   }
   const sampleSlot=all?"weapon":"acc2",samplePair=pairs[sampleSlot],sample=st(id).inventory.find(i=>i.uid===samplePair.next),pool=gearRules.pool(sample.itemId,h.job,4),other=pool.find(id=>id!==row.focus),second=secondary.find(k=>!primary.includes(k)),irrelevant=attrs.find(k=>!primary.includes(k)&&!secondary.includes(k));
   const rollOrder=(a,b)=>verifiedStatRollOrder(a,b,row.focus,primary,secondary,spec.wavePower);
   const withRoll=(stat,skill)=>({...sample,affixes:[{stat:primary[0],value:4},{stat,value:4},{stat:"cd",value:.04},{stat:"skill",skill,value:.2}]});
   const order=other&&second&&irrelevant?{skillFirst:rollOrder(withRoll(second,other),withRoll(irrelevant,row.focus))>0,secondaryFirst:rollOrder(withRoll(irrelevant,row.focus),withRoll(second,row.focus))>0,wrongSkillRejected:rollOrder(withRoll(second,row.focus),withRoll(second,other))<0}:null;
   const mounted=[];
   for(const [slot,pair] of Object.entries(pairs)){
   const hero=st(id),account=structuredClone(Pt()),old=hero.inventory.find(i=>i.uid===pair.old),next=hero.inventory.find(i=>i.uid===pair.next),refinable=id=>Ae[id]?!!au(Ae[id]):undefined;
   const fit=verifiedPrimaryFit(old,next,row.focus,primary,refinable,secondary,spec.wavePower);
   const defs=createNativeCatalogueDefinitions({items:Ae,cards:Zt,gearSources:eK,cardSources:sK,gearStages:wikiGearStages,stages:We,stageRewards:pt,jobWeapons:qE,shopItems:ptShop,rewardQuality:Fr,gearRules,itemName:id=>kt(Number(id)),cardName:jt,jewelName:id=>na(id)?Yn(na(id)):id,jewelGroups:fw,officialJewels:skillJewels.official,parseJewel:na,permanentCard:id=>id!==94147&&id!==94148});
   const panel=x=>nativeLeijiPanel(K5(x),yg(x).mods,row.focus);
   const evaluator=createLeijiNativeEvaluator({definitions:defs,items:Ae,cards:Zt,account,version:"native-fixture",heroId:id,job,allowedSlots:uI,usable:Ao,compound:LE,parseGem:na,canUseGem:(h,g)=>skillJewels.official.canUse(h,g),colorFits:tx,jewelHoles:ub,twoHand:Vo,stats:panel,flowSkills,selectedSkills:plan.skills,focus:plan.focus,deity:plan.deity,refinable,transferEligible:(h,a,b)=>verifiedPrimaryFit(a,b,row.focus,primary,refinable,secondary,spec.wavePower),equip:(h,uid,slot)=>{const i=h.inventory.find(x=>x.uid===uid),d=i&&Ae[i.itemId];if(!d||!Ao(h,d)||!Lo(h,i)||Jn(h,uid)||!uI(d,h.job).includes(slot))return false;h.equipped[slot]=uid;return true},socketBlockedUids:new Set([old.uid])});
   const candidate=[...evaluator.singles(hero)].find(r=>r.kind==="gear"&&r.slot===slot&&r.uid===next.uid);
   if(!candidate)return {job,short,shortConserved,refinableCount,completed,prepared,fit,error:"no-gear-candidate:"+slot,old,next};
   const projection=evaluator.evaluate(hero,candidate),score=nativeLeijiPrimaryProjection(projection.before,projection.after,{focusPower:spec.wavePower,fit});
   const draft=evaluator.draftTrial(hero,account,candidate);
   if(!draft.ok)return {job,short,shortConserved,refinableCount,completed,prepared,fit,score,error:slot+":"+draft.reason};
   const guard=trainingDraftSafe(hero,draft.draft.hero,draft.draft.account),transfers=exactSocketTransferUIDs(hero,draft.draft.hero,refinable).size;
   let failCommit=false;try{failCommit=await beginLoadout(hero,()=>false)(hero,draft.draft.hero,draft.draft.account)}catch{}
   const rejectedConserved=eq(Pt(),account)&&eq(st(id).equipped,beforeEquipped);
   const commit=guard&&await beginLoadout(hero,()=>true)(hero,draft.draft.hero,draft.draft.account);await outfitStorage.flush();
   const current=st(id),currentAccount=structuredClone(Pt()),inverse=evaluator.restoreTrial(current,currentAccount,draft.restoreRef);
   const reverseGuard=inverse.ok&&trainingDraftSafe(current,inverse.draft.hero,inverse.draft.account);
   const restored=reverseGuard&&await beginLoadout(current,()=>true)(current,inverse.draft.hero,inverse.draft.account);await outfitStorage.flush();
   mounted.push({slot,fit,score,oldRefine:old.refine,nextRefine:next.refine,itemId:old.itemId,canRefine:pair.canRefine,transfers,guard,failCommit,rejectedConserved,commit,reverseGuard,restored,finalConserved:eq(Pt(),account)&&eq(st(id).equipped,beforeEquipped)});
   }
   return {job,refinableCount,short,shortConserved,completed,prepared,mounted,order,blocked};
 }
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
 for(const fixture of [{job:"creator",mode:"raid",stage:"abbey_03",all:true},{job:"champion",mode:"clear",stage:"prontera"},{job:"soul_linker",mode:"raid",stage:"abbey_03"}]){
  const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"}),page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
  await ctx.route("**/*",async r=>{
   if(!r.request().url().startsWith(origin))return r.abort();
   const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
   if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
   const full=path.resolve(root,f),rel=path.relative(root,full);if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});
   return r.fulfill({path:full});
  });
  await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  await page.goto(origin,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.__primaryRepair&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const s=await page.evaluate(f=>window.__primaryRepair.run(f),fixture);
  console.log("NATIVE PRIMARY",JSON.stringify(s));
  assert.equal(s.error,undefined);assert(s.shortConserved);
  if(fixture.all){
   assert(s.refinableCount>0);assert.equal(s.short.queued.reason,"primary-repair-queued");assert.equal(s.short.queueConserved,true);assert.deepEqual(s.short.queuedSlots,s.short.demand);
   for(const r of [s.blocked.manual,s.blocked.locked]){assert.equal(r.queuedSlots,null);assert.equal(r.queueConserved,true);assert.notEqual(r.queued.reason,"primary-repair-queued");}
   assert.equal(s.blocked.changed.queued.reason,"primary-repair-queued");assert.equal(s.blocked.changed.result.reason,"primary-repair-control-changed");
   assert.equal(s.short.result.ok,false);assert.equal(s.short.result.reason,"primary-repair-material-shortage");
   assert.equal(s.completed.queued.reason,"primary-repair-queued");assert.equal(s.completed.queueConserved,true);assert.equal(s.completed.result.ok,true,s.completed.result.reason);assert.equal(s.completed.result.report.refined,s.refinableCount*10);assert.equal(s.completed.result.report.gear,0);
   for(const key of ["oldOrNonrefineSame","onlyRefine","equippedSame","stockSame","countSame","ready"])assert.equal(s.prepared[key],true,key);assert.equal(s.prepared.repeat,null);
  }
  assert.equal(s.mounted.length,fixture.all?10:1);
  assert(s.order,fixture.job+" native rank fixture");for(const [k,v] of Object.entries(s.order))assert.equal(v,true,fixture.job+" "+k);
  for(const a of s.mounted){
   assert.equal(a.fit,true,a.slot);assert.equal(a.score.primaryFitVerified,true,a.slot);assert.equal(a.score.trialEligible,true,a.slot);
   assert.equal(a.oldRefine,a.canRefine?10:0,a.slot);assert.equal(a.nextRefine,a.canRefine?10:0,a.slot);assert.equal(a.transfers,2,a.slot);
   for(const key of ["guard","rejectedConserved","commit","reverseGuard","restored","finalConserved"])assert.equal(a[key],true,a.slot+" "+key);
   assert.equal(a.failCommit,false,a.slot);
  }
  assert.deepEqual(errors,[]);await ctx.close();
 }
 console.log("PASS native exact primary refinement and reversible non-refinable accessory correction (Creator, Champion, Soul Linker)");
}finally{await browser?.close()}
