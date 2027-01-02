import assert from "node:assert/strict";
import {readFileSync,existsSync,statSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=new URL("../",import.meta.url);
const main=readFileSync(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",root),"utf8");
const url="http://localhost/",assetRoot=fileURLToPath(new URL("ro-survivors-frontend-2026-12-02/",root));
let browser;
try{
 const lam=process.env.RO_LAMBDA_CHROMIUM?(await import(process.env.RO_LAMBDA_CHROMIUM)).default:null;
 browser=await chromium.launch({headless:true,...(lam?{executablePath:await lam.executablePath(),args:[...lam.args,"--enable-unsafe-swiftshader"]}:process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,args:["--enable-unsafe-swiftshader"]}:{args:["--enable-unsafe-swiftshader"]})});
 const page=await browser.newPage({locale:"zh-TW",serviceWorkers:"block",viewport:{width:1000,height:850}});
 const errors=[];page.on("pageerror",error=>{errors.push(error.message);console.error("PAGE",error.stack)});
 await page.route("**/*",route=>route.request().url().startsWith(url)?(p=>!p.includes("..")&&existsSync(assetRoot+p)&&statSync(assetRoot+p).isFile()?route.fulfill({path:assetRoot+p}):route.fulfill({status:404,body:""}))(decodeURIComponent(new URL(route.request().url()).pathname.slice(1))||"index.html"):route.abort());
 await page.route("**/cloud-save-config.json",r=>r.fulfill({json:{}}));
 await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+`
 window.archStock={
 seed(){
 const heroes=["first","second"].map((id,slot)=>({...OI("swordsman"),id,slot,name:slot?"測試二號":"測試一號",starterGiven:true,job:"swordsman",level:35,jobLevel:20,record:II(),createdAt:Date.now(),look:{gender:"m",hair:1,hairColor:0,cloth:0},equipped:{}}));sd(heroes);
 const item=(uid,extra={})=>({...Lh(1105,ig(1105,5)),uid,tier:4,quality:5,ilvl:60,refine:10,affixes:[{stat:"skill",skill:"bash",value:.2},{stat:"str",value:4},{stat:"agi",value:4},{stat:"cd",value:.04}],...extra});
 const inventory=[item("discard-gem",{cards:[4115,4115],jewels:["g.str.4","g.str.4"]}),item("sale-gem",{safe:true,cards:[4115],jewels:["g.str.4"]}),item("foreign-bag"),item("explicit-lock",{locked:true}),{...Lh(1101),uid:"starter-first",owner:"first"},item("ordinary",{refine:0,affixes:[]})];
 Yo({...Pt(),inventory,cards:{4115:3},jewels:{"g.str.4":3},kafra:999,kafraBag:{byHero:{second:["foreign-bag"]}}});st("first");return Pt();
 },
 open(){Es.ticker.stop();Gt.hide();Be.lang="zh-TW";LG("first",{warehouse:true,onBack(){}})},
 read(){return Pt()},
 withdraw(uid){return kafraMoveGearBatch(st("first"),[uid],true)},
 sell(uid,force){return sellStashItems(new Set([uid]),new Map(),"first",force)},
 protect(uid){return protectedGear(Pt().inventory.find(x=>x.uid===uid))},
 failWrite(){this.oldCommit=outfitStorage.commitLoadout;outfitStorage.commitLoadout=async()=>{throw Error("synthetic durable failure")}},
 restoreWrite(){outfitStorage.commitLoadout=this.oldCommit},
 async persisted(){await progressSaved();return Pt();}
 };`}));
 await page.goto(url,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.archStock&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
 await page.evaluate(()=>archStock.seed());await page.evaluate(()=>archStock.persisted());
 const before=await page.evaluate(()=>archStock.read());
 assert.equal(await page.evaluate(()=>archStock.withdraw("foreign-bag")),false);
 assert.deepEqual(await page.evaluate(()=>archStock.read()),before);
 await page.evaluate(()=>archStock.open());
 await page.locator('#charpanel [data-tab="inv"]').click();
 await page.locator('#cp-inventory [data-uid="discard-gem"]').click();
 assert.equal(await page.locator('#cp-discard').count(),1);
 await page.evaluate(()=>archStock.failWrite());
 await page.locator('#cp-discard').click();
 await page.locator('#npc-options button.primary').click();
 await page.waitForFunction(()=>document.querySelector("#npc-dialog:not(.hidden) #npc-text")?.textContent?.includes("裝備資料已變更"));
 assert.deepEqual(await page.evaluate(()=>archStock.read()),before);
 await page.locator('#npc-options button.primary').click();
 await page.evaluate(()=>archStock.restoreWrite());
 await page.locator('#cp-discard').click();
 await page.locator('#npc-options button.primary').click();
 await page.waitForFunction(()=>!archStock.read().inventory.some(i=>i.uid==="discard-gem"));
 const disposed=await page.evaluate(()=>archStock.persisted());
 assert.deepEqual(disposed.cards,{4115:5});assert.deepEqual(disposed.jewels,{"g.str.4":5});assert.equal(disposed.kafra,before.kafra);
 for(const [uid,force] of [["explicit-lock",true],["foreign-bag",true],["starter-first",false],["starter-first",true]]){
   await assert.rejects(()=>page.evaluate(([uid,force])=>archStock.sell(uid,force),[uid,force]));
   assert.deepEqual(await page.evaluate(()=>archStock.read()),disposed);
 }
 await page.locator('#cp-inventory [data-uid="sale-gem"]').click();
 await page.locator('#cp-force-sell').click();
 assert.match(await page.locator('#npc-text').innerText(),/皇冠／精煉／非本職/);
 assert.doesNotMatch(await page.locator('#npc-text').innerText(),/鎖定／皇冠/);
 await page.locator('#npc-options button.primary').click();
 await page.waitForFunction(()=>!archStock.read().inventory.some(i=>i.uid==="sale-gem"));
 const sold=await page.evaluate(()=>archStock.persisted());
 assert.deepEqual(sold.cards,{4115:6});assert.deepEqual(sold.jewels,{"g.str.4":6});assert.ok(sold.kafra>disposed.kafra);
 await page.locator('#pt-open').click();
 page.on("dialog",d=>d.accept());
 await page.evaluate(()=>archStock.failWrite());
 await page.getByRole('button',{name:/買回上筆/}).click();
 await page.waitForTimeout(100);
 assert.deepEqual(await page.evaluate(()=>archStock.read()),sold);
 await page.evaluate(()=>archStock.restoreWrite());
 await page.getByRole('button',{name:/買回上筆/}).click();
 await page.waitForFunction(()=>archStock.read().inventory.some(i=>i.uid==="sale-gem"));
 const restored=await page.evaluate(()=>archStock.persisted());
 assert.equal(restored.kafra,disposed.kafra);assert.deepEqual(restored.cards,{4115:6});assert.deepEqual(restored.jewels,{"g.str.4":6});
 assert.deepEqual(restored.inventory.find(i=>i.uid==="sale-gem").cards,before.inventory.find(i=>i.uid==="sale-gem").cards.map(()=>null));assert.deepEqual(restored.inventory.find(i=>i.uid==="sale-gem").jewels,[]);
 await page.reload();await page.waitForFunction(()=>window.archStock&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
 assert.deepEqual(await page.evaluate(()=>archStock.read()),restored);
 assert.deepEqual(errors,[]);
 console.log("Native manual inventory: foreign withdrawal refused, protected starter/locked/foreign sales rejected, discard restored every card and legendary gem, force-sale wording and refund, buyback durable failure/retry and exact reload.");
}finally{await browser?.close()}
