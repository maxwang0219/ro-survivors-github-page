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
  capture(){window.__oldHero=this.hero()},
 prepare(useOld=false){
 const hero=useOld?window.__oldHero:this.hero(),run=this.saved(),e=xI(run);
 window.__settlement=prepareAtomicSettlement(hero,e);
 return this.state();
},state(){return {cards:this.stash().cards[4115]||0,runs:this.hero().record.runs,checkpoint:!!this.saved()}},
 commit:()=>window.__settlement.commit(),
 async external(which){if(which==="hero"){const rows=Tn();rows[0].record.runs+=10;sd(rows)}else{const stash=Pt();stash.cards[4115]=(stash.cards[4115]||0)+4;Yo(stash)}await outfitStorage.flush()},
 fault(which){
   const prototype=IDBObjectStore.prototype,method=which==="checkpoint"?"delete":"put",original=prototype[method];
   const key=saveKey(which==="account"?Ir:which==="roster"?Cw:which==="achievement"?Mw:which==="pet"?bw:Sw+"mvp-checkpoint-fixture");
   window.__failHits=0;window.__restore=()=>prototype[method]=original;
   prototype[method]=function(...args){if(args[method==="delete"?0:1]===key){window.__failHits++;throw new DOMException("Synthetic IndexedDB fault","QuotaExceededError")}return original.apply(this,args)};
 },restore:()=>window.__restore?.(),checkpoint:()=>Ts(true),saved:()=>Ah("mvp-checkpoint-fixture"),stash:()=>Pt(),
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

try {
for(const which of ["account","roster","achievement","pet","checkpoint"]){
 const page=await open();
 const result=await page.evaluate(async which=>{
  const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";
  w.collect({kind:"card",ref:4115,quality:6},undefined,true);t.checkpoint();await t.flush();
  const before=t.prepare();t.fault(which);
  let rejected=false;try{await t.commit()}catch{rejected=true}finally{t.restore()}
  const failed=t.state(),hits=window.__failHits;
  // Same prepared result can be retried, even when two callers race.
  await Promise.all([t.commit(),t.commit()]);
  const retry=t.state();await t.commit();const repeat=t.state();
  return {before,failed,rejected,hits,retry,repeat};
 },which);
 assert.deepEqual(result.before,{cards:0,runs:0,checkpoint:true});
 assert.equal(result.rejected,true);assert.equal(result.hits,1);
 assert.deepEqual(result.failed,result.before);
 assert.deepEqual(result.retry,{cards:1,runs:1,checkpoint:false});assert.deepEqual(result.repeat,result.retry);
 await page.reload({waitUntil:"domcontentloaded"});await ready(page);
 assert.deepEqual(await page.evaluate(()=>window.__auditMvp.state()),result.retry);
 console.log(JSON.stringify({which,...result}));await page.context().close();
}

for(const mode of ["stale-character","changed-after-prepare","new-account-before-prepare"]){
 const page=await open();
 const result=await page.evaluate(async mode=>{
  const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";
  w.collect({kind:"card",ref:4115,quality:6},undefined,true);t.checkpoint();await t.flush();t.capture();
  if(mode==="changed-after-prepare"){t.prepare();await t.external("account")}
  else await t.external(mode==="stale-character"?"hero":"account");
  let rejected=false;try{if(mode!=="changed-after-prepare")t.prepare(true);await t.commit()}catch{rejected=true}
  return {rejected,...t.state()};
 },mode);
 const expected=mode==="stale-character"?{rejected:true,cards:0,runs:10,checkpoint:true}:mode==="changed-after-prepare"?{rejected:true,cards:4,runs:0,checkpoint:true}:{rejected:false,cards:5,runs:1,checkpoint:false};
 assert.deepEqual(result,expected);console.log(JSON.stringify({mode,...result}));await page.context().close();
}
}finally{for(const ctx of contexts)await ctx.close().catch(()=>{});await browser.close()}
