import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
const root=new URL("../",import.meta.url);
const main=readFileSync(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",root),"utf8");
const server=spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:root});
const url=await new Promise((ok,err)=>{let s="";const timer=setTimeout(()=>err(Error("Server timeout")),15000);server.stdout.on("data",d=>{s+=d;const m=s.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);ok(m[0])}});server.once("error",err)});
let browser;
try{
 const lam=process.env.RO_LAMBDA_CHROMIUM?(await import(process.env.RO_LAMBDA_CHROMIUM)).default:null;
 browser=await chromium.launch({headless:true,...(lam?{executablePath:await lam.executablePath(),args:[...lam.args,"--enable-unsafe-swiftshader"]}:process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,args:["--enable-unsafe-swiftshader"]}:{args:["--enable-unsafe-swiftshader"]})});
 const page=await browser.newPage({locale:"zh-TW",serviceWorkers:"block",viewport:{width:1000,height:850}});
 const errors=[];page.on("pageerror",error=>{errors.push(error.message);console.error("PAGE",error.stack)});
 await page.route("**/*",route=>route.request().url().startsWith(url)?route.continue():route.abort());
 await page.route("**/cloud-save-config.json",r=>r.fulfill({json:{}}));
 await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+`
 window.customVaultTest={
  seed(){
   const heroes=["first","second"].map((id,slot)=>({...OI("swordsman"),id,slot,name:"測試劍士",starterGiven:true,job:"swordsman",level:35,jobLevel:20,record:II(),createdAt:Date.now(),look:{gender:"m",hair:1,hairColor:0,cloth:0},equipped:slot?{weapon:"gear-1"}:{weapon:"gear-0"}}));
   sd(heroes);
   const inventory=Array.from({length:10025},(_,i)=>({...Lh(1105,ig(1105,5)),uid:"gear-"+i,quality:5,tier:4,refine:10,affixes:[{stat:"skill",skill:"bash",value:.2}],safe:i%2===0}));
   inventory[2].cards[0]=4115;
   jw(xa(Ir),{inventory,cards:{4115:13},jewels:{"g.str.4":7},materials:{1:200},kafra:999,kafraBag:{byHero:{first:["gear-3"],second:["gear-4"]},cards:{4115:2}}});
   st("first");return Pt().inventory.length;
  },
  open(){Es.ticker.stop();Gt.hide();Be.lang="zh-TW";LG("first",{warehouse:true,onBack(){}})},
  read(){return Pt()},
  batch(ids,withdraw){return kafraMoveGearBatch(st("first"),ids,withdraw)},
  async persisted(){await progressSaved();return Pt().inventory.length}
 };`}));
 await page.goto(url,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.customVaultTest&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
 // Reopen a real IndexedDB split save from the previous published client.
 await page.evaluate(async()=>{
   const {progressStorage:store}=await import("./save-storage.js");
   const {saveKey}=await import("./save-slots.js");
   for(const [part,uid] of [["warehouse","vault"],["reserve","reserved"]]){
     store.setItem(saveKey("ro-survivors."+part+".v1"),JSON.stringify([{uid,itemId:2311,tier:4,quality:5,refine:10,affixes:[],cards:[4386,4386],locked:true}]));
   }
   await store.flush();
 });
 for(let n=0;n<2;n++){
   await page.reload();
   await page.waitForFunction(()=>window.customVaultTest&&!document.querySelector("#sp-play").disabled);
   const restored=await page.evaluate(async()=>{
     const {progressStorage:store}=await import("./save-storage.js");
     const {saveKey}=await import("./save-slots.js");
     const {decodeLocal}=await import("./tower-storage.js");
     const key="ro-survivors.account.v1";
     return [store.getItem(saveKey("ro-survivors.warehouse.v1")),store.getItem(saveKey("ro-survivors.reserve.v1")),
       JSON.parse(decodeLocal(key,store.getItem(saveKey(key)))).inventory.filter(x=>["vault","reserved"].includes(x.uid))];
   });
   assert.deepEqual(restored,[null,null,["vault","reserved"].map(uid=>({uid,itemId:2311,tier:4,quality:5,refine:10,affixes:[],cards:[4386,4386],locked:true}))]);
 }
 assert.equal(await page.evaluate(()=>customVaultTest.seed()),10025);
 const before=await page.evaluate(()=>customVaultTest.read());
 const invalid=await page.evaluate(()=>customVaultTest.batch(["gear-0","gear-5"],true));
 assert.equal(invalid,false);assert.deepEqual(await page.evaluate(()=>customVaultTest.read()),before);
 await page.evaluate(()=>customVaultTest.open());
 await page.getByRole("button",{name:"批次提出裝備"}).click();
 await page.getByRole("button",{name:"選取本頁"}).click();
 await page.getByRole("button",{name:"提出所選裝備"}).click();
 await page.locator("#kafra-dialog").waitFor({state:"detached"});
 const after=await page.evaluate(()=>customVaultTest.read());
 assert.equal(after.inventory.length,10025);
 assert.deepEqual(after.inventory,before.inventory);
 assert.equal(after.kafra,before.kafra);assert.deepEqual(after.cards,before.cards);assert.deepEqual(after.jewels,before.jewels);assert.deepEqual(after.materials,before.materials);
 assert.equal(after.kafraBag.byHero.first.length,65);assert.deepEqual(after.kafraBag.byHero.second,["gear-4"]);
 const selected=after.kafraBag.byHero.first.filter(id=>id!=="gear-3");
 assert.equal(await page.evaluate(ids=>customVaultTest.batch(ids,false),selected),true);
 assert.deepEqual(await page.evaluate(()=>customVaultTest.read()),before);
 assert.equal(await page.evaluate(()=>customVaultTest.persisted()),10025);
 await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.customVaultTest&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
 assert.deepEqual(await page.evaluate(()=>customVaultTest.read()),before);
 assert.deepEqual(errors,[]);
 console.log("Custom warehouse: 10,025 gear, 64-piece UI batch, invalid equipped batch rollback, intact sockets, per-character indexes, tokens, reload verified.");
}finally{await browser?.close();server.kill()}
