import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
import {execFileSync} from "node:child_process";

const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const origin="http://127.0.0.1:8917/";
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const baseline=execFileSync("git",["-c","safe.directory="+path.resolve(root,".."),"show","92cd09fd:ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js"],{cwd:path.resolve(root,".."),encoding:"utf8",maxBuffer:30*1024*1024});
const legacy=baseline.slice(baseline.indexOf("function Rw("),baseline.indexOf("function Lh(",baseline.indexOf("function Rw("))).replace("function Rw(","function oldSettlement(");
const hook=legacy+"\n"+`
window.__auditMvp={
  app:Es,world:()=>W,hideSplash:()=>Gt.hide(),hero:()=>st("mvp-checkpoint-fixture"),
  make(){const c={...OI("knight"),id:"mvp-checkpoint-fixture",name:"MVP checkpoint test",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};io(c);return st(c.id)},
  async begin(key="maya"){const c=this.hero()||this.make(),r=createLocalMvpRun(key,{random:()=>.05});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace:WORLD_BOSS_PACE},BOSSES[key].stage);return r},
  async ordinary(){await Zi(this.hero()||this.make(),undefined,{...An,bank:1,pace:1},"prontera");return W},
  parity(kind){
 const hero=this.hero(), item=Object.values(Ae).find(i=>!i.starter&&!Du(i.id)&&i.id&&i.slot==="armor");
 if(!item)throw Error("fixture gear missing");
 const snapshot=()=>[ds.getItem(xa(Ir)),ds.getItem(xa(Cw))];
 const stored=snapshot(),original=JSON.stringify(hero);
 const loot=[{id:item.id,tier:4,quality:5,affixes:[{stat:"skill",skill:"bash",value:.2}],ilvl:50},{id:item.id,tier:4,quality:5,affixes:[],ilvl:50}];
 const e={time:23.7,level:10,kills:2,bossKills:0,mvps:[],stage:"prontera",win:kind==="win",loot,cards:[4115,4115],eggs:[],jewels:[],balls:[],baseExp:123456,jobExp:234,killsBy:{poring:2},skipped:kind==="skip"};
 const exclusions=kind==="win"?new Set():null;
 const random=Math.random,now=Date.now;let seed=1;const setRandom=()=>{seed=1;Math.random=()=>((seed=(seed*1664525+1013904223)>>>0)/4294967296);Date.now=()=>1234567890};
 let draft,old,pure;
 try{setRandom();draft=prepareSettlementDraft(hero,e,exclusions);pure=original===JSON.stringify(hero)&&JSON.stringify(stored)===JSON.stringify(snapshot());setRandom();old=oldSettlement(hero,e,exclusions)}
 finally{Math.random=random;Date.now=now}
 const normalize=r=>{const {replaced,...autoSale}=r.autoSale;return {...r,autoSale:{...autoSale,sold:[...r.autoSale.sold],perSlot:[...r.autoSale.perSlot]},received:[...r.received]}};
 const project=h=>({record:h.record,level:h.level,exp:h.exp,jobLevel:h.jobLevel,jobExp:h.jobExp,inventory:h.inventory,cards:h.cards,mvpsDefeated:h.mvpsDefeated,stagesCleared:h.stagesCleared});
 return {pure,expected:project(hero),actual:project(draft.hero),result:normalize(draft.result),legacy:normalize(old)};
},checkpoint:()=>Ts(true),saved:()=>Ah("mvp-checkpoint-fixture"),stash:()=>Pt(),
  finish:(win,quit)=>Pc(win,quit),progress(c){let exp=c.exp;for(let i=1;i<c.level;i++)exp+=Zr(i);return exp},
  async resume(){const c=this.hero(),save=this.saved();await Zi(c,save,save.difficulty,save.stage);return W},flush:()=>ds.flush?.()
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
 for(const kind of ["win","retreat","skip"]){
  const page=await open();const result=await page.evaluate(async kind=>{const t=window.__auditMvp;await t.ordinary();return t.parity(kind)},kind);
  assert.equal(result.pure,true,kind+" pure calculation");
  assert.deepEqual(result.actual,result.expected,kind+" character parity");
  assert.deepEqual(result.result,result.legacy,kind+" settlement parity");
  console.log(JSON.stringify({kind,pure:result.pure,exp:result.result.exp,jobExp:result.result.jobExp,received:result.result.received.length,sold:result.result.autoSale.sold.length,cards:result.actual.cards[4115]}));
  await page.context().close();
 }
}finally{for(const ctx of contexts)await ctx.close().catch(()=>{});await browser.close()}
