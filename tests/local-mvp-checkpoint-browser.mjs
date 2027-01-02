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
  make(nearLevel=false){const c={...OI("knight"),id:"mvp-checkpoint-fixture",name:"MVP checkpoint test",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};if(nearLevel)c.exp=Zr(c.level)-1;io(c);return st(c.id)},
  async begin(key="maya",pace=WORLD_BOSS_PACE){const c=this.hero()||this.make(),r=createLocalMvpRun(key,{random:()=>.05,pace});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace},BOSSES[key].stage);return r},
  async ordinary(){await Zi(this.hero()||this.make(),undefined,{...An,bank:1,pace:1},"prontera");return W},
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
  const page=await open();
  const result=await page.evaluate(async()=>{
    const t=window.__auditMvp;await t.begin("maya");const w=t.world();await w.world3d.whenReady();
    const pre=t.checkpoint();w.god=true;w.weapons.length=0;
    for(let i=0;i<20;i++){w.state="playing";w.tick(.05)}w.state="playing";
    const post=t.checkpoint();await t.flush();
    return {local:!!w.wbRun?.localMvp,world:!!w.script.worldRun,length:w.script.runLength,pre,post,saved:!!t.saved()};
  });
  assert.deepEqual(result,{local:true,world:true,length:1800,pre:false,post:false,saved:false});
  await page.reload({waitUntil:"domcontentloaded"});await ready(page);
  assert.equal(await page.evaluate(()=>!!window.__auditMvp.saved()),false);
  const ordinary=await page.evaluate(async()=>{
    const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";
    const saved=t.checkpoint();await t.flush();return {saved,stage:t.saved()?.stage};
  });
  assert.deepEqual(ordinary,{saved:true,stage:"prontera"});
  await page.reload({waitUntil:"domcontentloaded"});await ready(page);
  assert.deepEqual(await page.evaluate(async()=>{
    const t=window.__auditMvp,w=await t.resume();await w.world3d.whenReady();
    return {stage:w.stageId,local:!!w.wbRun?.localMvp,saved:!!t.saved()};
  }),{stage:"prontera",local:false,saved:true});
  await page.context().close();

  const retreatPage=await open();
  const retreat=await retreatPage.evaluate(async()=>{
    const t=window.__auditMvp,r=await t.begin("phreeoni"),w=t.world();await w.world3d.whenReady();w.god=true;w.weapons.length=0;
    for(let i=0;i<20;i++){w.state="playing";w.tick(.05)}
    const before=t.stash().cards[4115]||0,prizeBefore=t.stash().cards[4121]||0;
    w.collect({kind:"card",ref:4115,quality:6},undefined,true);
    await t.finish(false,true);await t.flush();
    const once=t.stash().cards[4115]||0;
    await t.finish(false,true);await t.flush();
    return {ordinary:once-before,repeated:(t.stash().cards[4115]||0)-once,prize:(t.stash().cards[4121]||0)-prizeBefore,over:r.over(),reward:r.lastHitReward,saved:!!t.saved()};
  });
  assert.deepEqual(retreat,{ordinary:1,repeated:0,prize:0,over:null,reward:null,saved:false});
  await retreatPage.context().close();

  // Deterministic reward-path regression through native Game and IndexedDB.
  // Actual boss endurance/clear tests are separate, not represented by this forced
  // HP fixture. Test all local game speeds, native reward ids and level progression.
  const victory=[];
  for(const [key,reward] of [["maya",4146],["phreeoni",4121]])for(const pace of [2,3,5]){
    const victoryPage=await open();
    const v=await victoryPage.evaluate(async({key,pace,reward})=>{
      const t=window.__auditMvp;t.make(true);const r=await t.begin(key,pace),w=t.world();await w.world3d.whenReady();w.god=true;w.weapons.length=0;
      const step=()=>{w.state="playing";w.tick(.05)};for(let i=0;i<60&&!w.bosses.length;i++)step();
      const b=w.bosses[0];if(!b)throw Error("boss missing");
      const base=t.progress(t.hero()),account=t.stash().cards[reward]||0,exp=w.charExp.base,beforeLevel=t.hero().level;
      b.hp=1;b.hiddenUntil=b.busyUntil=b.castLockUntil=0;step();step();
      const earned=w.charExp.base-exp;
      await t.finish(true,false);await t.flush();
      const first={exp:t.progress(t.hero())-base,card:(t.stash().cards[reward]||0)-account};
      const afterLevel=t.hero().level;
      await t.finish(true,false);await t.flush();
      return {earned,initialExp:exp,killTime:r.victoryGameSeconds,pace:r.pace,first,repeatExp:t.progress(t.hero())-base-first.exp,repeatCard:(t.stash().cards[reward]||0)-account-first.card,reward:r.lastHitReward,over:r.over(),saved:!!t.saved(),base,account,beforeLevel,afterLevel};
    },{key,pace,reward});
    const budget=Math.min(5000000,Math.floor(v.killTime/pace/60*500000)),expected=Math.max(0,budget-Math.ceil(v.initialExp));
    assert.equal(v.earned,expected);
    assert.equal(v.pace,pace);
    assert.equal(v.first.exp,Math.round(expected+v.initialExp));
    assert.equal(v.first.card,1);
    assert.equal(v.repeatExp,0);assert.equal(v.repeatCard,0);
    assert.equal(v.reward,reward);assert.equal(v.over,"defeated");assert.equal(v.saved,false);
    assert.ok(v.afterLevel>v.beforeLevel,"fixture must exercise actual character level progression");
    await victoryPage.reload({waitUntil:"domcontentloaded"});await ready(victoryPage);
    const reloaded=await victoryPage.evaluate(({base,account,reward})=>{
      const t=window.__auditMvp;return {exp:t.progress(t.hero())-base,card:(t.stash().cards[reward]||0)-account,level:t.hero().level,saved:!!t.saved()};
    },{base:v.base,account:v.account,reward});
    assert.deepEqual(reloaded,{...v.first,level:v.afterLevel,saved:false});
    victory.push({key,pace,v,reloaded});await victoryPage.context().close();
  }
  const unrelatedPage=await open();
  await unrelatedPage.evaluate(async()=>{const t=window.__auditMvp,w=await t.ordinary();await w.world3d.whenReady();w.state="playing";w.collect({kind:"card",ref:4115,quality:6},undefined,true);t.checkpoint();await t.flush();});
  await unrelatedPage.reload({waitUntil:"domcontentloaded"});await ready(unrelatedPage);
  const unrelated=await unrelatedPage.evaluate(async()=>{const t=window.__auditMvp,old=t.saved();await t.begin("phreeoni");const w=t.world();await w.world3d.whenReady();w.collect({kind:"card",ref:4115,quality:6},undefined,true);await t.finish(false,true);await t.flush();return {saved:JSON.stringify(old)===JSON.stringify(t.saved()),cards:t.stash().cards[4115]||0}});
  assert.deepEqual(unrelated,{saved:true,cards:1});await unrelatedPage.context().close();
  console.log(JSON.stringify({mvpNoCheckpoint:result,ordinary,retreat,victory,unrelated}));
} finally{
  for(const ctx of contexts)await ctx.close().catch(()=>{});
  await browser.close();
}
