import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
const repo=fileURLToPath(new URL("../",import.meta.url));
const server=spawn(process.env.RO_MVP_PYTHON||"python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo});
const url=await new Promise((resolve,reject)=>{
  let buf="";const timer=setTimeout(()=>reject(Error("server unavailable")),15000);
  server.stdout.on("data",chunk=>{buf+=chunk;const m=buf.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});
  server.once("error",reject);
});
let browser;
try{
  const lambda=process.env.RO_LAMBDA_CHROMIUM?(await import(process.env.RO_LAMBDA_CHROMIUM)).default:null,chrome=process.env.CHROME_PATH;
  browser=await chromium.launch({headless:true,...(lambda?{executablePath:await lambda.executablePath(),args:[...lambda.args,"--enable-unsafe-swiftshader"]}:chrome?{executablePath:chrome,args:["--enable-unsafe-swiftshader"]}:{args:["--enable-unsafe-swiftshader"]})});
  let main=await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  assert.equal(main.split("function jw(a,e){").length,2);
  const hook=`
window.__localLearningTest={
  id:"local-learning-test",
  async init(){
    cl();Gt.hide();Es.ticker.stop();
    const commit=outfitStorage.commitLoadout.bind(outfitStorage);outfitStorage.commitLoadout=async(changes,check,keys)=>{const ok=await commit(changes,check,keys);if(ok)window.__nativeWrites?.push(...changes.keys());return ok};
    const id=this.id,j=LOADOUT_JOBS.find(j=>j.id==="assassin_cross"),spec=j.modes.clear;
    if(!st(id)){
      let c={...OI("assassin"),id,name:"本機學習測試",slot:0,job:"assassin",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:99,jobLevel:100,stats:{str:99,agi:45,vit:50,int:20,dex:20,luk:30},inventory:[],cards:{4047:4,4419:3},equipped:{}};
      c.advancedJob=glastAdvancement(c)?.id;
      // Synthetic stock covers native legal alternatives; the scorer chooses the candidate.
      io(c);c=st(id);c.cards=Object.fromEntries(Object.entries(Zt).filter(([id,card])=>Number(id)!==4001&&card.compound==="armor"&&!card.uniquePerCharacter).map(([id])=>[id,4]));
      planTalents({talentsRegistry:It,advancedTalentIdsFor,activeAdvancedTalents,lineage:ao,specializationLimit,talentSelection:Mv,canRankTalent:ob,validateTalents:PE},j,"clear",c);
      // Real game items, legal equipped slots and card registry; all cards are already owned.
      for(const slot of ["weapon","shield","armor"]){
        const itemId=spec.gear[slot][0],item={...Lh(itemId,ig(itemId,5)),tier:4,quality:5,refine:10,affixes:[{stat:"cd",value:.04}],cards:spec.cards[slot].slice(),jewels:[]};
        c.inventory.push(item);c.equipped[slot]=item.uid;
      }
      for(const [k,v] of Object.entries(c.cards))if(v<=0)delete c.cards[k];
      io(c);
    }
    const h=st(id),ids=spec.skillIds.slice(),rec={jobId:j.id,mode:"clear",gearSkill:spec.gearSkill,skill:spec.skill,skills:ids,focus:spec.skill,deity:spec.deity};
    localStorage.setItem("leiji.loadout.v1."+id,JSON.stringify(rec));writePref("flow."+id,rec);writePref("learning",true);
    this.plan={stage:"prontera",rounds:20,skills:ids,focus:spec.skill,deity:spec.deity,focusCap:30,targets:[],strategy:"boss",distance:"melee",viewMode:4,autoRevive:false};
    this.diff={...An,pace:1};this.round=1;
    return {job:resolveLoadoutJobId(h),stats:h.stats,level:h.level,jobLevel:h.jobLevel,skills:ids,cards:h.inventory.find(i=>i.uid===h.equipped.armor).cards,stock:h.cards};
  },
  async start(round){
    // Isolated test context owns the synthetic run; no remote account is used.
    cl();Gt.hide();Es.ticker.stop();$uP0Q=true;const h=st(this.id);
    await Zi(h,undefined,this.diff,"prontera");$uP0Q=true;
    $uP5Q(W,{id:this.id,round,plan:structuredClone(this.plan),difficulty:{...this.diff}});
    if(!W._m7Q)throw Error("no native Leiji session");
    W.state="playing";
    return {time:W.time,stage:W.stageId,owner:$wQ0Z(),revision:Jm.get(Ht)===Qr(),job:resolveLoadoutJobId(Ht),plan:W._m7Q.plan};
  },
  async settle({win=true,time=600,deaths=0}={}){
    const m=await import("../standalone-local-learning.js");
    const before=m.localRunBuild(W),hits=12000;
    // Drive the native settlement with controlled completed-run telemetry. Not
    // a simulated DPS victory claim: the test covers transaction/learning.
    W.time=time;W.kills=120;W.revivesUsed=deaths;W.player.dead=!win;W.dmgLog=new Map([["venom_knife",new Map([["physical",hits]])]]);
    window.__localWrites.length=0;window.__nativeWrites=[];await Pc(win);await outfitStorage.flush();const saved=window.__nativeWrites.slice();
    const h=st(this.id),armor=h.inventory.find(i=>i.uid===h.equipped.armor);
    const info=m.localLearningSummary(this.id),history=readPref("combat."+this.id,[]);
    return {before,armor:armor.cards,stock:h.cards,info,historyBuild:history[0]?.build,saved:saved.filter(k=>/ro-survivors[.]((characters|account)[.]v1)/.test(k)),allWrites:saved,pending:!!info.trial};
  },
  analytics(){cl();ve("gameover");ve("pause");Gt.hide();playerTools().analytics(st(this.id))},
  checkHold(){return holdLocalFlowTrial(st(this.id),{plan:this.plan},this.plan.stage,this.diff,flowWeaponRules.learningRuleset())},
  async panel(){
    cl();ve("gameover");ve("pause");Gt.hide();
    const holder=document.createElement("dialog");holder.id="local-learning-test-panel";document.body.append(holder);
    analysisPanel(holder,this.id);holder.showModal();
  }
};
`;
  const context=await browser.newContext({viewport:{width:390,height:844},locale:"zh-TW",isMobile:true,hasTouch:true,serviceWorkers:"block"});
  await context.addInitScript(()=>{window.__localWrites=[];const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){window.__localWrites.push(k);return original.call(this,k,v)};});
  const page=await context.newPage(); await page.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());const errors=[];page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="warning"&&/本機校準/.test(m.text()))console.log("warning",m.text())});
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"text/javascript",body:main+hook}));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__localLearningTest&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const setup=await page.evaluate(()=>window.__localLearningTest.init());console.log("setup",JSON.stringify(setup));assert.equal(setup.job,"assassin_cross");
  // Three real ordinary settlements with identical gear/skill context.
  const observed=[];
  for(let n=1;n<=3;n++){
    const begin=await page.evaluate(n=>window.__localLearningTest.start(n),n);console.log("begin",JSON.stringify(begin));
    const row=await page.evaluate(()=>window.__localLearningTest.settle());observed.push(row);console.log("settle",JSON.stringify(row));
  }
  assert.equal(observed[2].info.groups[0].n,3);assert.equal(observed[2].historyBuild,observed[2].before);
  await page.evaluate(()=>window.__localLearningTest.panel());
  const panel=page.locator("#local-learning-test-panel [data-local-learning]");
  await panel.locator("summary").click();
  const toggle=panel.locator("[data-local-trial-toggle]");assert.equal(await toggle.isChecked(),false);
  await toggle.check();assert.equal(await toggle.isChecked(),true);
  await page.evaluate(()=>{const d=document.querySelector("#local-learning-test-panel");d.close();d.remove()});
  // Existing learned baseline has 3 samples; one more completed round proposes
  // a legal, owned card, paid for by the original settlement transaction.
  await page.evaluate(()=>window.__localLearningTest.start(4));
  const candidate=await page.evaluate(()=>window.__localLearningTest.settle({deaths:0}));console.log("candidate",JSON.stringify(candidate));
  assert.ok(candidate.info.trial,"actual engine did not pick a candidate");
  assert.notDeepEqual(candidate.armor,setup.cards);assert.equal(candidate.historyBuild,candidate.before);
  assert.ok(observed[2].saved.length>0,"did not observe native save writes");assert.equal(candidate.saved.length,observed[2].saved.length,"a trial added a character/account write");
  const hold=await page.evaluate(()=>{const t=window.__localLearningTest;return window.__localLearningTest.checkHold()});
  assert.equal(hold,true,"native flow hold must preserve the candidate");
  await page.evaluate(()=>window.__localLearningTest.start(5));
  const failed=await page.evaluate(()=>window.__localLearningTest.settle({win:false,time:35,deaths:1}));console.log("failed",JSON.stringify(failed));
  assert.deepEqual(failed.armor,setup.cards);assert.equal(failed.info.trial,null);assert.equal(failed.info.results[0].status,"reject");
  assert.deepEqual(failed.stock,setup.stock);assert.equal(failed.saved.length,observed[2].saved.length);
  const cloud=await page.evaluate(async()=>{
    const m=await import("/standalone-local-learning.js"),p=await import("/cloud-profile.js");
    const raw=localStorage.getItem(m.LOCAL_LEARNING_KEY);return {bytes:new TextEncoder().encode(raw).length,cloud:p.isProfileKey(m.LOCAL_LEARNING_KEY)};
  });assert.equal(cloud.cloud,false);assert.ok(cloud.bytes<=96*1024);
  await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__localLearningTest&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const reread=await page.evaluate(async()=>(await import("/standalone-local-learning.js")).localLearningSummary("local-learning-test"));
  assert.equal(reread.results[0].status,"reject");assert.equal(reread.enabled,true);
  await page.evaluate(()=>window.__localLearningTest.analytics());
  const exporter=page.locator("button.pt-leiji-export");const exportBox=await exporter.boundingBox();assert.ok(exportBox.height>=48&&exportBox.width>=280,JSON.stringify(exportBox));const [download]=await Promise.all([page.waitForEvent("download"),exporter.click()]);assert.match(download.suggestedFilename(),/^ro-leiji-analysis-.*[.]json$/);
  await page.evaluate(()=>document.querySelector("dialog.pt-modal[open]")?.close());
  assert.deepEqual(errors,[]);
  if(process.env.RO_LOCAL_LEARN_SCREENSHOT){
    await page.evaluate(()=>window.__localLearningTest.panel());await page.locator("#local-learning-test-panel [data-local-learning] summary").click();
    await page.screenshot({path:process.env.RO_LOCAL_LEARN_SCREENSHOT});
  }
  console.log(JSON.stringify({nativeSettlement:true,baseline:observed[2].saved.length,trial:candidate.saved.length,rollback:failed.saved.length,cloud,errors}));
}finally{await browser?.close();server.kill()}
