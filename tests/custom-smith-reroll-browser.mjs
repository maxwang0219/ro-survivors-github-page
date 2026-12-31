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
 window.smithTest={
  seed(){
   const hero={...OI("swordsman"),id:"smith-test",slot:0,name:"測試劍士",starterGiven:true,job:"swordsman",level:35,jobLevel:20,record:II(),createdAt:Date.now(),look:{gender:"m",hair:1,hairColor:0,cloth:0}};
   sd([hero]);const pool=smithSkillPool(1138,4);
   if(!pool.length)throw Error("empty smith pool");
   const piece={...Lh(1138,ig(1138,5)),uid:"smith-piece",quality:5,tier:4,refine:10,affixes:[{stat:"skill",skill:pool[0],value:.2}],safe:true};
   piece.cards[0]=4115;
   jw(xa(Ir),{inventory:[piece],cards:{4115:2},kafra:500000,kafraBag:{byHero:{["smith-test"]:[piece.uid]}}});
   st("smith-test");return Pt();
  },
  open(){Es.ticker.stop();Gt.hide();Be.lang="zh-TW";WU("smith-test",()=>{})},
  read(){return Pt()}
 };`}));
 await page.goto(url,{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>window.smithTest&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
 const before=await page.evaluate(()=>smithTest.seed());
 await page.evaluate(()=>smithTest.open());
 await page.locator('#smith-modes [data-mode="reroll"]').click();
 await page.locator("#smith-list .cand").first().click();
 const pay=async()=>{await page.locator("#smith-go").click();await page.locator("#npc-options button.primary").click();await page.getByRole("button",{name:"保留原詞綴"}).waitFor()};
 await pay();await page.getByRole("button",{name:"保留原詞綴"}).click();
 const kept=await page.evaluate(()=>smithTest.read());
 assert.deepEqual(kept.inventory,before.inventory);assert.equal(kept.kafra,400000);
 await pay();await page.getByRole("button",{name:"使用新詞綴"}).click();
 const applied=await page.evaluate(()=>smithTest.read());
 assert.equal(applied.kafra,300000);
 const {affixes:oldAffix,...oldGear}=before.inventory[0],{affixes:newAffix,...newGear}=applied.inventory[0];
 assert.deepEqual(newGear,oldGear);assert.equal(newAffix.length,1);
 assert.deepEqual(applied.kafraBag,before.kafraBag);assert.deepEqual(applied.cards,before.cards);
 assert.deepEqual(errors,[]);
 console.log("Native smith reroll: paid once per draw, keep and apply both work, original UID, refine, socket, vault index and loose card inventory intact.");
}finally{await browser?.close();server.kill()}
