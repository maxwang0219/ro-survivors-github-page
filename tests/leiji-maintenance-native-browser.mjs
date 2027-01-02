import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),url="http://localhost/",main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");
const hook=`
window.__maintenanceNative={
 id:"maintenance-native-test",other:"maintenance-native-other",
 async setup(){
  cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
  const create=(id,slot)=>({...OI("swordsman"),id,name:id,slot,job:"swordsman",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50});
  if(!st(this.id))io(create(this.id,0));if(!st(this.other))io(create(this.other,1));await outfitStorage.flush();
  let hero=st(this.id),other=st(this.other);const itemId=flowWeaponRules.equipmentCatalog().find(id=>{const d=Ae[id];return d?.slot==="weapon"&&Ao(hero,d)&&!Du(id)&&!d.starter&&!!au(d)&&!Vo(d)});if(!itemId)throw Error("no native T4 weapon");
  const def=Ae[itemId],item={uid:"maint-worn",itemId,tier:4,quality:5,refine:0,ilvl:72,affixes:[],cards:Array(ig(itemId,5)).fill(null),jewels:[null,null]};
  hero.inventory.push(item);hero.equipped={weapon:item.uid};io(hero);await outfitStorage.flush();hero=st(this.id);
  const choices=flowSkills(hero),skills=[...choices.keys()].slice(0,5),focus=skills.find(id=>choices.get(id).deity);if(!focus)throw Error("no legal focus");
  const {stockSkillFormula}=await import("../skill-attribute-fit.js"),pool=gearRules.pool(itemId,hero.job,4);
  const strSkill=id=>stockSkillFormula(id).primary.includes("str")&&stockSkillFormula(id).kind==="single";
  const skill=pool.find(id=>id===focus&&strSkill(id))||pool.find(strSkill);
  if(!skill)throw Error("No legal native STR weapon skill for duplicate-maintenance fixture");
  // This tests exact duplicate maintenance, not the newly distinct missing-main
  // cleanup. A completely rolled native STR kit must include its attack axis.
  const account=Pt(),worn=account.inventory.find(i=>i.uid===item.uid);
  worn.affixes=[{stat:"str",value:4},{stat:"agi",value:4},{stat:"cd",value:.04},{stat:"spd",value:.04},{stat:"skill",skill,value:.2}];
  const base={...worn,refine:0,cards:worn.cards.slice(),jewels:[null,null]};
  const names=["maint-duplicate-a","maint-duplicate-b","maint-duplicate-c","maint-locked","maint-safe","maint-reserved","maint-foreign-worn"];
  for(const uid of names)account.inventory.push({...structuredClone(base),uid,...(uid==="maint-locked"?{locked:true}:uid==="maint-safe"?{safe:true}:{})});
  account.kafra=50000;account.dust=1000;account.jewels={};account.materials={};
  for(let n=1;n<=10;n++){const material=pb(au(def),n);account.materials[material]=(account.materials[material]||0)+1;}
  account.kafraBag={byHero:{[this.other]:["maint-reserved"]}};Yo(account);await outfitStorage.flush();
  other=st(this.other);other.equipped={weapon:"maint-foreign-worn"};io(other);await outfitStorage.flush();
  this.plan={stage:"prontera",rounds:2,skills,focus,deity:focus,strategy:"boss",distance:"auto",targets:[],viewMode:4,autoRevive:false};
  this.session={id:this.id,round:1,plan:structuredClone(this.plan),difficulty:{...An,pace:1}};
  const spec=waveAttributes({skillRegistry:we},resolveLoadoutJobId(st(this.id)),"clear",{skill:focus,deity:focus,skillIds:skills,primaryStats:[],secondaryStats:[]});this.desired=recommendedJewelsForSlot(spec,"clear","weapon",skillJewels,focus);
  return {focus,skill,itemId,desired:this.desired,weights:$wQ5Z(),before:this.stock()};
 },
 stock(){const a=Pt(),h=st(this.id);return {kafra:a.kafra,dust:a.dust,materials:structuredClone(a.materials),jewels:structuredClone(a.jewels),items:a.inventory.filter(i=>i.uid?.startsWith("maint-")).map(i=>({uid:i.uid,refine:i.refine??0,jewels:i.jewels,locked:!!i.locked,safe:!!i.safe})),equipped:h.equipped,foreign:st(this.other).equipped,reserved:a.kafraBag?.byHero?.[this.other]??[]}},
 async run(selected,random){
  $uP0Q=true;verifiedTrainingUser="isolated-owner";if(!trainingAuthorityStart(this.session,false,{maintenance:trainingMaintenancePolicy(selected),maintenanceSelection:selected}))throw Error("authority rejected");
  const task=trainingAuthorityTask,prior=Math.random;let calls=0;
  if(random)Math.random=()=>calls++===0?0:0.999999;
  try{const result=await runNativeLeijiMaintenance(this.session,task,()=>true);await outfitStorage.flush();return {result,stock:this.stock(),calls,policy:leijiAuthority.snapshot().maintenance}}finally{Math.random=prior;revokeTrainingAuthority()}
 },
 async ownedGemNoBudget(){
  const a=Pt(),item=a.inventory.find(i=>i.uid==="maint-worn"),key=this.desired[0];item.jewels[0]=null;a.jewels={[key]:1};a.kafra=0;a.dust=0;Yo(a);await outfitStorage.flush();
  return await this.run({craft:true},false);
 },
 async reservedRollback(){
  const a=Pt(),main=a.inventory.find(i=>i.uid==="maint-worn"),key=this.desired[0],old="maint-rollback-old";
  main.jewels=[null,null];a.jewels={[key]:1};a.kafra=5000;a.dust=500;a.materials={};
  const bare={...structuredClone(main),refine:0,jewels:[null,null]};
  for(const uid of [old,"maint-rollback-dup-a","maint-rollback-dup-b","maint-rollback-dup-c"])a.inventory.push({...structuredClone(bare),uid});
  for(let n=1;n<=10;n++){const k=pb(au(Ae[main.itemId]),n);a.materials[k]=(a.materials[k]||0)+1}
  Yo(a);await outfitStorage.flush();
  const account=localLeijiHash(["account-v1",verifiedTrainingUser,[saveKey(Ir),saveKey(Cw)]]),hash=x=>localLeijiHash(x),base={account,hero:this.other,common:hash("common"),generation:"synthetic-prior",ruleset:"test",stage:"prontera",mode:"clear",locked:false,manualOverride:false};
  const snapshot=x=>({...base,build:hash("build-"+x),context:hash("context-"+x),anchor:hash("anchor-"+x)}),before=snapshot("before"),after=snapshot("after"),receipt={token:hash("token"),candidateId:"synthetic-rollback",type:"flow",status:"trial",before,after,restoreRef:{changes:[{kind:"gear",prior:old,next:"maint-foreign-worn"},{kind:"gem",uid:"maint-foreign-worn",prior:key,next:"g.str.4"}]},startedAt:1,baseline:Array.from({length:5},(_,i)=>({evidenceRun:hash("run"+i)})),samples:[]};
  const learningKey="ro.device.ai-learning.v1",prev=localStorage.getItem(learningKey),learning=JSON.parse(prev||'{"v":1,"settings":{},"groups":[],"trials":{},"results":[]}');learning.autonomousTrials={...(learning.autonomousTrials??{}),[this.other]:receipt};localStorage.setItem(learningKey,JSON.stringify(learning));
  try{
   const reservations=currentRollbackReservations();if(reservations.jewels[key]!==1||!reservations.gear.includes(old))throw Error("valid local receipt unreadable: "+JSON.stringify(reservations));
   const state=nativeTrainingState(this.id),gear=state.account.inventory.find(i=>i.uid===old),protectedRefine=trainingNativeGearProtected(state,gear,"refine"),protectedSell=trainingNativeGearProtected(state,gear,"warehouseSell"),stock=stockPreview(state.account.inventory,smartStockOptions(state.account));
   const excluded=!stock.excess.some(x=>x.item.uid===old)&&!stock.offstats.some(x=>x.item.uid===old)&&!stock.tradeoffs.some(x=>x.item.uid===old);
   const prior=Math.random;Math.random=()=>.999999;
   try{const result=await this.run({craft:true,warehouse:true},false),receiptStill=!!localLeijiTrial(st(this.other),{account},localStorage);return {result,reservations,protectedRefine,protectedSell,excluded,receiptStill,old,key};}finally{Math.random=prior;}
  }finally{if(prev===null)localStorage.removeItem(learningKey);else localStorage.setItem(learningKey,prev);}
 },
 async launch(){
  const a=Pt(),item=a.inventory.find(i=>i.uid==="maint-worn");item.refine=0;a.materials={};for(let n=1;n<=10;n++){const k=pb(au(Ae[item.itemId]),n);a.materials[k]=(a.materials[k]||0)+1}a.kafra=0;a.dust=0;Yo(a);await outfitStorage.flush();
  $uP0Q=true;verifiedTrainingUser="isolated-owner";const selected={refine:true};await startTrainingSession(this.session,false,{maintenance:trainingMaintenancePolicy(selected),maintenanceSelection:selected});Es.ticker.stop();
  if(!W?._m7Q)throw Error("actual native training launch failed");return {stock:this.stock(),round:W._m7Q.round,epoch:leijiAuthority.snapshot().context.runEpoch,phase:leijiAuthority.snapshot().phase};
 },
 async settle(){W.time=600;W.kills=1;W.player.dead=false;W.state="over";await Pc(true);await outfitStorage.flush();return {phase:leijiAuthority.snapshot().phase,stock:this.stock()}},
 status(){return {round:W?._m7Q?.round,epoch:leijiAuthority.snapshot().context?.runEpoch,phase:leijiAuthority.snapshot().phase,stock:this.stock()}},
 stop(){W?._m7Q?.button?.click()},
 async revoked(){
  $uP0Q=true;verifiedTrainingUser="isolated-owner";const a=Pt();a.materials={...a.materials,[pb(au(Ae[a.inventory.find(i=>i.uid==="maint-worn").itemId]),1)]:4};const item=a.inventory.find(i=>i.uid==="maint-worn");item.refine=0;Yo(a);await outfitStorage.flush();const before=this.stock();
  if(!trainingAuthorityStart(this.session,false,{maintenance:trainingMaintenancePolicy({refine:true})}))throw Error("authority rejected");
  const task=trainingAuthorityTask,original=outfitStorage.commitLoadout.bind(outfitStorage);outfitStorage.commitLoadout=async(changes,check,keys)=>{revokeTrainingAuthority();return original(changes,check,keys)};
  try{const result=await runNativeLeijiMaintenance(this.session,task,()=>true);await outfitStorage.flush();return {result,before,after:this.stock()}}finally{outfitStorage.commitLoadout=original;revokeTrainingAuthority()}
 }
};`;
let browser;try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader"]});const page=await browser.newPage({locale:"zh-TW",serviceWorkers:"block"}),errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="warning"&&/maintenance|save/i.test(m.text()))console.warn(m.text())});
 await page.route("**/*",r=>r.request().url().startsWith(url)?(p=>!p.includes("..")&&fs.existsSync(root+p)&&fs.statSync(root+p).isFile()?r.fulfill({path:root+p}):r.fulfill({status:404,body:""}))(decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html"):r.abort());await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+hook}));
 await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__maintenanceNative&&!document.querySelector("#sp-play").disabled,undefined,{timeout:60000});
 const setup=await page.evaluate(()=>window.__maintenanceNative.setup());console.log("setup",setup);assert.equal(setup.desired.length,2);assert.equal(setup.weights[4]/setup.weights.reduce((n,x)=>n+x,0),.7);
 const refine=await page.evaluate(()=>window.__maintenanceNative.run({refine:true},false));console.log("refine",refine);assert.equal(refine.result.ok,true);assert.equal(refine.result.summary.refined,10);assert.equal(refine.stock.items.find(i=>i.uid==="maint-worn").refine,10);assert.deepEqual(refine.stock.materials,{});
 const craft=await page.evaluate(()=>window.__maintenanceNative.run({craft:true},true));console.log("craft",craft);assert.equal(craft.result.ok,true);assert.equal(craft.result.summary.gemsFilled,2);assert.equal(craft.result.summary.legendary,2);assert.equal(craft.result.summary.craftAttempts,3);assert.deepEqual(craft.stock.items.find(i=>i.uid==="maint-worn").jewels,setup.desired);assert.equal(craft.stock.dust,700);assert.equal(craft.stock.kafra,47000);assert.equal(Object.values(craft.stock.jewels).reduce((n,x)=>n+x,0),1);
 const sell=await page.evaluate(()=>window.__maintenanceNative.run({warehouse:true},false));console.log("sell",sell);assert.equal(sell.result.ok,true);assert.equal(sell.result.summary.warehouseSold,2);assert.equal(sell.stock.kafra,craft.stock.kafra+sell.result.summary.earned);for(const uid of ["maint-worn","maint-locked","maint-safe","maint-reserved","maint-foreign-worn"])assert.ok(sell.stock.items.some(x=>x.uid===uid),uid);assert.equal(sell.stock.items.filter(x=>x.uid.startsWith("maint-duplicate-")).length,1);assert.deepEqual(sell.stock.foreign,{weapon:"maint-foreign-worn"});assert.deepEqual(sell.stock.reserved,["maint-reserved"]);
 const revoked=await page.evaluate(()=>window.__maintenanceNative.revoked());console.log("revoked",revoked.result);assert.equal(revoked.result.ok,false);assert.deepEqual(revoked.before,revoked.after);
 const noBudget=await page.evaluate(()=>window.__maintenanceNative.ownedGemNoBudget());console.log("owned-no-budget",noBudget);assert.equal(noBudget.result.ok,true);assert.equal(noBudget.result.summary.gemsFilled,1);assert.equal(noBudget.result.summary.craftAttempts,0);assert.equal(noBudget.stock.dust,0);assert.equal(noBudget.stock.kafra,0);assert.deepEqual(noBudget.stock.items.find(i=>i.uid==="maint-worn").jewels,setup.desired);
 const rollback=await page.evaluate(()=>window.__maintenanceNative.reservedRollback());console.log("reserved rollback",rollback);assert.equal(rollback.result.result.ok,true);assert.equal(rollback.protectedRefine,true);assert.equal(rollback.protectedSell,true);assert.equal(rollback.excluded,true);assert.equal(rollback.receiptStill,true);assert.equal(rollback.result.result.summary.craftAttempts,2);assert.equal(rollback.result.result.summary.gemsFilled,2);assert.equal(rollback.result.stock.jewels[rollback.key],1);assert.equal(rollback.result.stock.items.find(i=>i.uid===rollback.old).refine,0);
 const launch=await page.evaluate(()=>window.__maintenanceNative.launch());console.log("actual training",launch);assert.equal(launch.phase,"battle");assert.equal(launch.stock.items.find(i=>i.uid==="maint-worn").refine,10);assert.deepEqual(launch.stock.materials,{});assert.equal(launch.stock.kafra,0);assert.equal(launch.stock.dust,0);
 const settled=await page.evaluate(()=>window.__maintenanceNative.settle());assert.equal(settled.phase,"settlement");await page.waitForFunction(()=>window.__maintenanceNative.status().round===2,undefined,{timeout:30000});const next=await page.evaluate(()=>window.__maintenanceNative.status());assert.equal(next.phase,"battle");assert.notEqual(next.epoch,launch.epoch);assert.equal(next.stock.items.find(i=>i.uid==="maint-worn").refine,10);assert.deepEqual(next.stock.materials,{});await page.evaluate(()=>window.__maintenanceNative.stop());assert.deepEqual(errors,[]);console.log("native maintenance passed");
}finally{await browser?.close()}
