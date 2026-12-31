import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const origin="http://127.0.0.1:8917/";
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const hook=`
window.__auditMvp={
  app:Es,world:()=>W,hideSplash:()=>Gt.hide(),hero:()=>st("mvp-checkpoint-fixture"),
  make(){const c={...OI("knight"),id:"mvp-checkpoint-fixture",name:"MVP checkpoint test",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};io(c);return st(c.id)},
  async begin(key="maya"){const c=this.hero()||this.make(),r=createLocalMvpRun(key,{random:()=>.05});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace:WORLD_BOSS_PACE},BOSSES[key].stage);return r},
  async ordinary(){await Zi(this.hero()||this.make(),undefined,{...An,bank:1,pace:1},"prontera");return W},
  receipt(){const h=this.hero(),a=this.stash();return {exp:this.progress(h),points:a.kafra,uids:a.inventory.map(i=>i.uid).sort(),cards:a.cards[4115]||0,runs:h.record.runs}},
 gearFixture(){const item=Object.values(Ae).find(i=>!i.starter&&!Du(i.id)&&i.id&&i.slot==="armor");if(!item)throw Error("gear fixture unavailable");W.runLoot.push({id:item.id,tier:4,quality:5,affixes:[{stat:"skill",skill:"bash",value:.2}],ilvl:50},{id:item.id,tier:4,quality:5,affixes:[],ilvl:50});const prior=prepareAtomicSettlement;prepareAtomicSettlement=(...args)=>{const p=prior(...args);window.__expectedReceipt={uid:[...p.result.received.values()],points:p.result.autoSale.points,exp:p.result.exp};return p}},
 expectedReceipt:()=>window.__expectedReceipt,
 attachTraining(){const game=W,id=Ht.id,ids=game.freshChoices().map(c=>c.id),focus=ids.find(id=>we[id]?.kind==="weapon"&&we[id].create);game.grantSkills([focus,...ids.filter(id=>id!==focus)].slice(0,game.maxSkills-game.slots.length));$uP5Q(game,{id,round:1,plan:{stage:game.stageId,rounds:2,skills:game.slots.slice(),focus,deity:focus,strategy:"boss",targets:[],viewMode:4},difficulty:{...An,pace:1}});if(!game._m7Q)throw Error("training not attached");return game._m7Q.report?.rounds||0},
 training(){return {rounds:W._m7Q?.report?.rounds||0,timer:!!W._m7Q?.timer,round:W._m7Q?.round}},
 abandon:()=>V1(st("mvp-checkpoint-fixture"),Ah("mvp-checkpoint-fixture")),
 state(){return {cards:this.stash().cards[4115]||0,runs:this.hero().record.runs,saved:!!this.saved(),pending:!!pendingBattleSettlements.get(W),merit:JSON.parse(localStorage.getItem("ro-survivors.artifact-exchange.v1")||"{}").merit||0,outbox:outfitStorage.hasSettlementEffects}},
 fault(which){
   const p=IDBObjectStore.prototype,method=which==="checkpoint"?"delete":"put",prior=p[method];
   const key=saveKey(which==="account"?Ir:which==="roster"?Cw:Sw+"mvp-checkpoint-fixture");
   window.__faultHits=0;window.__restore=()=>p[method]=prior;
   p[method]=function(...args){if(args[method==="delete"?0:1]===key){window.__faultHits++;throw new DOMException("Fixture quota exceeded","QuotaExceededError")}return prior.apply(this,args)};
 },
 faultLocal(){const p=Storage.prototype,prior=p.setItem;window.__faultHits=0;window.__restore=()=>p.setItem=prior;
   p.setItem=function(key,value){if(key==="ro-survivors.artifact-exchange.v1"){window.__faultHits++;throw new DOMException("Fixture local quota","QuotaExceededError")}return prior.call(this,key,value)};
 },
 restore:()=>window.__restore?.(),
 beginFinish(win,quit){window.__finish=this.finish(win,quit)},
 finishPromise:()=>window.__finish,
 retry(){document.querySelector("#npc-options button:last-child").click()},
 checkpoint:()=>Ts(true),saved:()=>Ah("mvp-checkpoint-fixture"),stash:()=>Pt(),
  finish:(win,quit)=>Pc(win,quit),progress(c){let exp=c.exp;for(let i=1;i<c.level;i++)exp+=Zr(i);return exp},
  async resume(){const c=this.hero(),save=this.saved();await Zi(c,save,save.difficulty,save.stage);return W},flush:()=>outfitStorage.flush()
};
`;
const browser=await chromium.launch({headless:true,...process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"},args:["--enable-unsafe-swiftshader"]});
const contexts=[];
async function open(){
  const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"});contexts.push(ctx);
  await ctx.route("**/*",async r=>{
    const url=r.request().url();
    if(!url.startsWith(origin))return r.abort();
    const p=new URL(url).pathname.slice(1)||"index.html";
    if(p.includes(".."))return r.abort();
    if(p==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
    const f=path.resolve(root,decodeURIComponent(p));
    const rel=path.relative(root,f);
    if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404,body:"fixture missing"});
    const type={".js":"application/javascript",".json":"application/json",".html":"text/html;charset=utf-8",".css":"text/css",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".svg":"image/svg+xml",".mp3":"audio/mpeg",".ogg":"audio/ogg",".wav":"audio/wav"}[path.extname(f)];
    return r.fulfill({path:f,...type?{contentType:type}:{}});
  });
  await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  const page=await ctx.newPage();await page.goto(origin,{waitUntil:"domcontentloaded"});
  await ready(page);return page;
}
async function ready(page){
  await page.waitForFunction(()=>window.__auditMvp&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  await page.evaluate(()=>{const t=window.__auditMvp;t.app.ticker.stop();t.hideSplash()});
}

try{
 for(const which of ["account","roster","checkpoint","local-effect"]){
  const page=await open();
  const before=await page.evaluate(async which=>{
   const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";w.collect({kind:"card",ref:4115,quality:6},undefined,true);
   w.charExp.base+=42;w.time=181;t.checkpoint();await t.flush();const before=t.state();
   which==="local-effect"?t.faultLocal():t.fault(which);t.beginFinish(which==="local-effect",which!=="local-effect");return before;
  },which);
  await page.waitForFunction(()=>!document.querySelector("#npc-dialog").classList.contains("hidden")&&document.querySelector("#npc-name").textContent.includes("結算"),undefined,{timeout:20000});
  const failed=await page.evaluate(()=>{const t=window.__auditMvp;const state=t.state();return {...state,faultHits:window.__faultHits}});
  if(which==="local-effect")assert.deepEqual(failed,{cards:1,runs:1,saved:false,pending:true,merit:0,outbox:true,faultHits:1});
  else assert.deepEqual(failed,{...before,pending:true,faultHits:1});
  const after=await page.evaluate(async()=>{const t=window.__auditMvp;t.restore();t.retry();await t.finishPromise();await t.flush();return t.state()});
  assert.deepEqual(after,{cards:1,runs:1,saved:false,pending:false,merit:which==="local-effect"?20:0,outbox:false});
  await page.reload({waitUntil:"domcontentloaded"});await ready(page);assert.deepEqual(await page.evaluate(()=>window.__auditMvp.state()),after);
  console.log(JSON.stringify({which,before,failed,after}));await page.context().close();
 }


 const receiptPage=await open();
 const baseline=await receiptPage.evaluate(async()=>{const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";w.collect({kind:"card",ref:4115,quality:6},undefined,true);w.charExp.base+=42;w.time=181;t.gearFixture();t.checkpoint();await t.flush();const before=t.receipt();t.fault("account");t.beginFinish(true,false);return before});
 await receiptPage.waitForFunction(()=>!document.querySelector("#npc-dialog").classList.contains("hidden")&&document.querySelector("#npc-name").textContent.includes("結算"),undefined,{timeout:20000});
 assert.deepEqual(await receiptPage.evaluate(()=>window.__auditMvp.receipt()),baseline);
 const expected=await receiptPage.evaluate(()=>window.__auditMvp.expectedReceipt());
 assert.equal(expected.uid.length,1);assert.ok(expected.points>0);assert.equal(expected.exp,42);
 const receipt=await receiptPage.evaluate(async()=>{const t=window.__auditMvp;t.restore();t.retry();await t.finishPromise();await t.flush();return t.receipt()});
 assert.deepEqual(receipt.uids.filter(uid=>!baseline.uids.includes(uid)),expected.uid);
 assert.equal(receipt.exp-baseline.exp,expected.exp);assert.equal(receipt.points-baseline.points,expected.points);
 assert.equal(receipt.cards-baseline.cards,1);assert.equal(receipt.runs-baseline.runs,1);
 await receiptPage.reload({waitUntil:"domcontentloaded"});await ready(receiptPage);assert.deepEqual(await receiptPage.evaluate(()=>window.__auditMvp.receipt()),receipt);
 console.log("exact settlement receipt",JSON.stringify(expected));await receiptPage.context().close();
 const resumed=await open();
 await resumed.evaluate(async()=>{const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";w.collect({kind:"card",ref:4115,quality:6},undefined,true);w.time=181;t.checkpoint();await t.flush();t.faultLocal();t.beginFinish(true,false)});
 await resumed.waitForFunction(()=>window.__auditMvp.state().outbox&&!document.querySelector("#npc-dialog").classList.contains("hidden"),undefined,{timeout:20000});
 await resumed.evaluate(()=>window.__auditMvp.restore());resumed.on("dialog",d=>d.accept());await resumed.reload({waitUntil:"domcontentloaded"});await ready(resumed);
 assert.deepEqual(await resumed.evaluate(()=>window.__auditMvp.state()),{cards:1,runs:1,saved:false,pending:false,merit:20,outbox:false});
 await resumed.reload({waitUntil:"domcontentloaded"});await ready(resumed);assert.equal(await resumed.evaluate(()=>window.__auditMvp.state().merit),20);
 console.log("replayed durable local outbox after reload");await resumed.context().close();
 const abandon=await open();
 await abandon.evaluate(async()=>{const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";w.collect({kind:"card",ref:4115,quality:6},undefined,true);t.checkpoint();await t.flush()});
 await abandon.reload({waitUntil:"domcontentloaded"});await ready(abandon);
 const abandoned=await abandon.evaluate(async()=>{const t=window.__auditMvp,r=await t.abandon();return {exp:r.exp,...t.state()}});
 assert.equal(abandoned.cards,1);assert.equal(abandoned.runs,1);assert.equal(abandoned.saved,false);
 console.log("saved run abandonment",JSON.stringify(abandoned));await abandon.context().close();
 const leiji=await open();
 await leiji.evaluate(async()=>{const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";t.attachTraining();w.collect({kind:"card",ref:4115,quality:6},undefined,true);w.time=181;t.checkpoint();await t.flush();t.fault("account");t.beginFinish(true,false)});
 await leiji.waitForFunction(()=>!document.querySelector("#npc-dialog").classList.contains("hidden")&&document.querySelector("#npc-name").textContent.includes("結算"),undefined,{timeout:20000});
 assert.deepEqual(await leiji.evaluate(()=>window.__auditMvp.training()),{rounds:0,timer:false,round:1});
 const training=await leiji.evaluate(async()=>{const t=window.__auditMvp;t.restore();t.retry();await t.finishPromise();return {state:t.state(),training:t.training()}});
 assert.equal(training.state.cards,1);assert.equal(training.state.runs,1);assert.equal(training.training.rounds,1);assert.equal(training.training.timer,true);
 console.log("Leiji settlement",JSON.stringify(training));await leiji.context().close();
}finally{for(const ctx of contexts)await ctx.close().catch(()=>{});await browser.close()}
