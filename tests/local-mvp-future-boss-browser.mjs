import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const origin="http://127.0.0.1:8917/";
const protocol=fs.readFileSync(path.join(root,"standalone-world-boss-protocol.js"),"utf8").replace("export const BOSSES = Object.freeze({","export const BOSSES = Object.freeze({ dark_snake_lord:Object.freeze({stage:'ant_nest',bar:1,card:4330,egg:9148,eggIcon:9148,gear:[{id:2604,weight:1}]}), missing_fixture:Object.freeze({stage:'missing_fixture',bar:1,card:4331,egg:999999,gear:[{id:2234,weight:1}]}),");
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8").replace("const huntLayouts={[ANT_NEST_STAGE]:ANT_NEST_WORLD_LAYOUT,","const huntLayouts={[ANT_NEST_STAGE]:{...ANT_NEST_WORLD_LAYOUT,bosses:[{t:0,id:'dark_snake_lord'}]},");
const hook=`
window.__auditMvp={
  exportPanel(){const hero=this.hero()||this.make();localStorage.setItem("ro.custom.tools.v1.combat."+hero.id,JSON.stringify([{at:1,stage:"prontera",win:true,seconds:60,dps:10,total:600,sums:[["bash",600]]}]));playerTools().analytics(hero);},
  async menu(){const c=this.hero()||this.make();await os(c.id);Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";openLocalMvp(c.id,ce);return {name:bossText("dungeon",S,"dark_snake_lord").name,card:worldBossRewardName(4330,S),egg:worldBossRewardName(9148,S),gear:worldBossRewardName(2604,S),fixed:fixedLocalMvpPlan(c,"dark_snake_lord")};},
  async launch(roll){const c=this.hero()||this.make();cl();Ws();rf();ve("gameover");Es.ticker.stop();const r=createLocalMvpRun("dark_snake_lord",{random:()=>roll});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace:WORLD_BOSS_PACE},BOSSES.dark_snake_lord.stage);return r},
  async settle(){const c=this.hero(),w=W;await w.world3d.whenReady();w.god=true;w.weapons.length=0;for(let i=0;i<60&&!w.wbRun;i++){w.state="playing";w.tick(.05)}const b=w.bosses.find(b=>b.def.id==="dark_snake_lord"),r=w.wbRun;if(!r||!b)throw Error("future native boss not armed "+JSON.stringify({time:w.time,stage:w.stageId,script:w.script.bosses,bosses:w.bosses.map(x=>x.def.id),run:r?.bossKey,armed:worldBossRunArmed(),difficulty:w.difficulty,state:w.state}));const before=Pt(),card=before.cards[4330]||0,gear=before.inventory.filter(x=>x.itemId===2604).length;w.time=60;b.hp=1;w.state="playing";w.tick(.05);w.tick(.05);await Pc(true,false);await outfitStorage.flush();const after=Pt(),result={actualKey:r.bossKey,win:r.over(),reward:r.lastHitReward,card:(after.cards[4330]||0)-card,gear:after.inventory.filter(x=>x.itemId===2604).length-gear,earnedGear:w.runLoot.filter(x=>x.id===2604).length,egg:!!mg("dark_snake_lord"),html:(await import("../standalone-world-boss.js")).worldBossResultHtml(r,S),fixed:!!w.localMvpFixed,saved:!!this.saved()};await Pc(true,false);await outfitStorage.flush();result.duplicate=(Pt().cards[4330]||0)-(after.cards[4330]||0);return result},
  app:Es,world:()=>W,hideSplash:()=>Gt.hide(),hero:()=>st("mvp-checkpoint-fixture"),
  make(){const c={...OI("knight"),id:"mvp-checkpoint-fixture",name:"MVP checkpoint test",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};io(c);return st(c.id)},
  async begin(key="maya"){const c=this.hero()||this.make(),r=createLocalMvpRun(key,{random:()=>.05});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace:WORLD_BOSS_PACE},BOSSES[key].stage);return r},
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
    if(p==="standalone-world-boss-protocol.js")return r.fulfill({contentType:"application/javascript",body:protocol});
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
  const page=await open(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  const detail=await page.evaluate(()=>window.__auditMvp.menu());console.log("CATALOG",JSON.stringify(detail));
  assert.ok(detail.name&&detail.name!=="dark_snake_lord");assert.ok(detail.card&&!detail.card.startsWith("#"));assert.ok(detail.egg&&!detail.egg.startsWith("#"));assert.equal(detail.fixed,null);
  assert.ok(await page.getByRole("button",{name:detail.name,exact:true}).isVisible());
  assert.equal(await page.getByRole("button",{name:"missing_fixture",exact:true}).count(),0);
  await page.getByRole("button",{name:detail.name,exact:true}).click();
  assert.ok(await page.getByRole("button",{name:"開始挑戰",exact:true}).isVisible());
  assert.equal(await page.getByRole("button",{name:/AI/}).count(),0);
  await page.getByRole("button",{name:"開始挑戰",exact:true}).click();
  await page.waitForFunction(()=>!!window.__auditMvp.world(),undefined,{timeout:30000});
  const launched=await page.evaluate(async()=>{const w=window.__auditMvp.world();await w.world3d.whenReady();return {boss:w.script.bosses[0].id,length:w.script.runLength,fixed:!!w.localMvpFixed}});assert.deepEqual(launched,{boss:"dark_snake_lord",length:1800,fixed:false});
  for(const roll of [.05,.99]){
    const result=await page.evaluate(async roll=>{const t=window.__auditMvp;await t.launch(roll);return t.settle()},roll);
    console.log("SETTLEMENT "+roll,JSON.stringify(result));
    assert.equal(result.actualKey,"dark_snake_lord");assert.equal(result.win,"defeated");assert.equal(result.reward,roll<.1?4330:2604);assert.equal(result.card,roll<.1?1:0);assert.ok(result.earnedGear>=(roll<.1?0:1));assert.equal(result.egg,true);assert.equal(result.fixed,false);assert.equal(result.saved,false);assert.equal(result.duplicate,0);assert.ok(result.html.includes(detail.name));assert.ok(result.html.includes(roll<.1?detail.card:detail.gear));assert.ok(!result.html.includes('data-reward="last-hit"'));
  }
  const exportPage=await open();await exportPage.evaluate(()=>window.__auditMvp.exportPanel());
  const allButton=exportPage.getByRole("button",{name:"匯出全角色雷基分析 JSON",exact:true});
  assert.ok(await allButton.isVisible());const pending=exportPage.waitForEvent("download");await allButton.click();const download=await pending,report=JSON.parse(fs.readFileSync(await download.path(),"utf8"));
  assert.equal(report.format,"ro-leiji-evidence-all-v1");assert.equal(report.characters.length,1);assert.equal(report.characters[0].recentRuns.length,1);assert.ok(!JSON.stringify(report).includes("mvp-checkpoint-fixture"));
  console.log("PASS one-click all-character evidence export from the native adventure center");
  assert.deepEqual(errors,[]);console.log("PASS native synthetic new registry boss: catalogue, manual launch, native HP victory, card/gear/egg settlement");
}finally{for(const ctx of contexts)await ctx.close().catch(()=>{});await browser.close()}
