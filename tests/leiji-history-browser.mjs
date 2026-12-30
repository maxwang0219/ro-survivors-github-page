import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
const repo=fileURLToPath(new URL("../",import.meta.url));
const server=spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo});
const url=await new Promise((resolve,reject)=>{
  let output="";const timer=setTimeout(()=>reject(Error("server unavailable")),15000);
  server.stdout.on("data",chunk=>{output+=chunk;const m=output.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});
  server.once("error",reject);
});
let browser;
try{
  const chrome=process.env.CHROME_PATH;
  const lambda=process.env.RO_LAMBDA_CHROMIUM? (await import(process.env.RO_LAMBDA_CHROMIUM)).default:null;
  browser=await chromium.launch({headless:true,...(lambda?{executablePath:await lambda.executablePath(),args:[...lambda.args,"--enable-unsafe-swiftshader"]}:chrome?{executablePath:chrome,args:["--enable-unsafe-swiftshader"]}:{args:["--enable-unsafe-swiftshader"]})});
  const main=await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  const hook=`
window.__trainingHistoryTest={
  async start(id='receipt-test',round=1,next=null){
    cl();Gt.hide();Es.ticker.stop();
    if(!st(id)){const c={...OI('swordsman'),id,name:'掛機測試',slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};io(c)}
    await Zi(st(id),undefined,{...An,pace:1},'prontera');
    const plan={stage:'prontera',rounds:6,skills:[],targets:[],strategy:'boss',viewMode:4,autoRevive:false};
    $uP5Q(W,next||{id,round,plan,difficulty:{...An,pace:1}});
    if(!W._m7Q)throw Error('no actual training session');
    W.state='playing';
    return W._m7Q.round;
  },
  drops(){
    W.runLoot=[
      {id:1219,tier:4,quality:5,ilvl:60,affixes:[{stat:'str',value:4},{stat:'skill',skill:'sonic_blow',value:.2}]},
      {id:2353,tier:4,quality:5,ilvl:60,affixes:[{stat:'vit',value:4},{stat:'skill',skill:'sonic_blow',value:.19}]},
      {id:1370,tier:4,quality:5,ilvl:60,affixes:[{stat:'skill',skill:'sonic_blow',value:.18}]}
    ];W.runCards=[4145,4145,4440];W.runJewels=['g.str.4'];W.runEggs=[];W.runBalls=[];
    return {weapon:to(1219,''),armor:to(2353,''),sold:to(1370,''),card:jt(4145)};
  },
  settle(){Pc(true);if(!W._m7Q?.timer)throw Error('not between rounds');return $pX.z3(W._m7Q)},
  async manual(){
    cl();Gt.hide();Es.ticker.stop();
    const id='manual-cutoff',c={...OI('swordsman'),id,name:'手動門檻測試',slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};
    io(c);const h=st(id),old={...Lh(2353,ig(2353,5)),tier:4,quality:5,ilvl:60,affixes:[{stat:'skill',skill:'sonic_blow',value:.19}]};h.inventory.push(old);io(h);
    await Zi(st(id),undefined,{...An,pace:1},'prontera');if(W._m7Q)throw Error('unexpected automation');
    this.drops();W.state='playing';
    const before=Pt(),previous=new Set(before.inventory.map(x=>x.uid));Pc(true);
    const after=Pt(),newGear=after.inventory.filter(x=>!previous.has(x.uid));
    return {oldKept:after.inventory.some(x=>x.uid===old.uid),allOldKept:before.inventory.every(x=>after.inventory.some(y=>y.uid===x.uid)),
      newGear:newGear.map(x=>x.affixes),points:after.kafra-before.kafra,cardDifference:(after.cards[4145]||0)-(before.cards[4145]||0)};
  },
  async advance(){const next=$pX.z3(W._m7Q);next.round++;return this.start(next.id,next.round,next)},
  pause(){W.state='paused';gt('pause')},
  noQueue(id='receipt-test'){return !W?._m7Q&&!$uP1Q(id)},
  snapshot(){return {cards:st('receipt-test').cards,book:JSON.parse(localStorage.getItem('ro.results.v2.receipt-test')||'null')}},
  openHistory(id='receipt-test'){
    cl();ve('gameover');ve('pause');Gt.hide();
    $pX.z6({id,lootView:trainingLootView(),stages:[{id:'prontera',name:'南門'}],chestGroups:[],skills:[],fixed:[],max:5,osirisEquipped:false,reviveCost:1,revives:0,balance:0,start(){}});
  }
};
`;
  const viewport=process.env.RO_TABLET==="1"?{width:820,height:1180}:{width:390,height:844};
  const context=await browser.newContext({viewport,locale:"zh-TW",isMobile:true,hasTouch:true,serviceWorkers:"block"});
  const page=await context.newPage();
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"text/javascript",body:main+hook}));
  const boot=async()=>{await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__trainingHistoryTest&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000})};
  await boot();
  await page.evaluate(()=>window.__trainingHistoryTest.start());
  const names=await page.evaluate(()=>window.__trainingHistoryTest.drops());
  // Both loot tabs should be flat and MVP gold, while retained equipment
  // categories remain clickable. Use native dropdown and actual settlement.
  await page.locator(".run-loot-trigger").click();
  const loot=page.locator(".run-loot-panel[open]");
  const liveCard=loot.locator('[data-card-id="4145"]');
  assert.match(await liveCard.innerText(),/★ MVP.*× 2/s);
  assert.equal(await liveCard.evaluate(e=>e.tagName),"DIV");
  assert.equal(await liveCard.evaluate(e=>getComputedStyle(e).color),"rgb(255, 225, 150)");
  assert.equal(await loot.locator('details[data-card-id]').count(),0);
  assert.match(await loot.innerText(),/預計保留 · 1 件/);
  assert.match(await loot.innerText(),/預計自售 · 2 件/);
  await loot.getByRole("button",{name:"關閉"}).click();
  const first=await page.evaluate(()=>window.__trainingHistoryTest.settle());
  console.log("first actual settled",first.report.kept,first.report.sold,first.report.cardCount);
  assert.equal(first.report.rounds,1);assert.equal(first.report.cardCount,3);assert.equal(first.report.kept,1);assert.equal(first.report.sold,2);
  await page.evaluate(()=>window.__trainingHistoryTest.advance());
  await page.evaluate(()=>window.__trainingHistoryTest.drops());
  const second=await page.evaluate(()=>window.__trainingHistoryTest.settle());
  console.log("second actual settled",second.report.kept,second.report.sold);assert.equal(second.report.rounds,2);assert.equal(second.report.cards[4145].qty,4);
  await page.evaluate(()=>window.__trainingHistoryTest.advance());
  await page.locator(".run-loot-trigger").click();
  await loot.getByRole("button",{name:"已結算"}).click();
  const settledCard=loot.locator('[data-card-id="4145"]');
  assert.match(await settledCard.innerText(),/★ MVP.*× 4/s);
  assert.equal(await settledCard.evaluate(e=>e.tagName),"DIV");
  assert.equal(await settledCard.evaluate(e=>getComputedStyle(e).color),"rgb(255, 225, 150)");
  assert.equal(await settledCard.locator("small").count(),0);
  assert.equal(await loot.locator('details[data-card-id]').count(),0);
  const keptWeapon=loot.locator('details[data-gear-slot="weapon"]');
  await keptWeapon.locator("summary").click();await keptWeapon.locator(".rl-kept-item").first().waitFor();
  if(process.env.RO_LOOT_SCREENSHOT)await page.screenshot({path:process.env.RO_LOOT_SCREENSHOT});
  await loot.getByRole("button",{name:"關閉"}).click();
  // Round 3 is not yet settled. Stop button must cancel and show only rounds 1–2.
  await page.locator(".term-pause").click();
  page.once("dialog",d=>d.accept());
  await page.locator(".term-exit").click();
  const modal=page.locator("#leiji-stopped");
  await modal.waitFor({state:"visible"});assert.match(await modal.innerText(),/已結算 2／6 場/);
  assert.match(await modal.innerText(),/卡片 6 張/);
  const weapon=modal.locator('details[data-gear-slot="weapon"]');await weapon.locator("summary").click();await weapon.locator(".rl-kept-item").first().waitFor();
  assert.match(await weapon.innerText(),/音速投擲 \+20%/);assert.match(await weapon.innerText(),/STR \+4/);
  assert.equal(await modal.locator('details[data-gear-slot="armor"]').count(),0);
  const armor=modal.locator('details[data-gear-slot="sold/armor"]');await armor.locator("summary").click();await armor.locator(".rl-kept-item").first().waitFor();
  assert.match(await armor.innerText(),/音速投擲 \+19%/);
  const card=modal.locator('div[data-card-id="4145"]');assert.equal(await modal.locator('details[data-card-id]').count(),0);
  assert.match(await card.innerText(),/× 4/);assert.match(await card.innerText(),/冷卻縮減/);assert.equal(await card.locator("span").evaluate(e=>getComputedStyle(e).color),"rgb(138, 87, 0)");
  const sold=modal.locator('details[data-gear-slot="sold/weapon"]');
  await sold.locator("summary").click();await sold.locator(".rl-kept-item").first().waitFor();assert.match(await sold.innerText(),/音速投擲 \+18%/);
  const prior=await page.evaluate(()=>window.__trainingHistoryTest.snapshot());
  assert.equal(prior.book.recent[0].rounds,2);assert.equal(prior.book.recent[0].kept,2);assert.equal(prior.book.recent[0].sold,4);assert.equal(prior.cards[4145],4);
  assert.equal(await page.evaluate(()=>window.__trainingHistoryTest.noQueue()),true);
  if(process.env.RO_RECEIPT_SCREENSHOT)await page.screenshot({path:process.env.RO_RECEIPT_SCREENSHOT});
  await modal.getByRole("button",{name:"關閉"}).click();
  await page.evaluate(()=>window.__trainingHistoryTest.openHistory());
  const history=page.locator("#leiji-plan .sr-book");
  await history.waitFor({state:"visible"});
  const receipt=history.locator(".sr-fold").first().locator(":scope > .sr-fold").first();
  await receipt.locator(":scope > summary").click();
  await receipt.locator('details[data-gear-slot="weapon"] summary').click();await receipt.locator('details[data-gear-slot="weapon"] .rl-kept-item').first().waitFor();
  assert.match(await receipt.innerText(),/音速投擲 \+20%/);
  assert.match(await receipt.innerText(),/卡片 6 張/);
  // A reload must still provide the same detail, not just the cumulative count.
  await boot();await page.evaluate(()=>window.__trainingHistoryTest.openHistory());
  await history.waitFor({state:"visible"});
  await receipt.locator(":scope > summary").click();
  await receipt.locator('details[data-gear-slot="weapon"] summary').click();await receipt.locator('details[data-gear-slot="weapon"] .rl-kept-item').first().waitFor();
  assert.match(await receipt.innerText(),/STR \+4/);
  assert.match(await receipt.innerText(),/卡片 6 張/);
  if(process.env.RO_HISTORY_SCREENSHOT)await page.screenshot({path:process.env.RO_HISTORY_SCREENSHOT});
  // Direct stop during the between-round countdown must not credit the same receipt again.
  await page.evaluate(()=>{document.querySelector("#leiji-plan")?.remove();return window.__trainingHistoryTest.start("receipt-between")});
  await page.evaluate(()=>window.__trainingHistoryTest.drops());
  await page.evaluate(()=>window.__trainingHistoryTest.settle());
  await page.locator("#leiji-stop").click();
  await modal.waitFor({state:"visible"});assert.match(await modal.innerText(),/已結算 1／6 場/);assert.match(await modal.innerText(),/卡片 3 張/);
  assert.equal(await page.evaluate(()=>window.__trainingHistoryTest.noQueue("receipt-between")),true);
  await modal.getByRole("button",{name:"關閉"}).click();
  // The exact same function also handles a manually played expedition.
  const manual=await page.evaluate(()=>window.__trainingHistoryTest.manual());
  assert.equal(manual.oldKept,true);
  assert.equal(manual.allOldKept,true);
  assert.equal(manual.newGear.length,1);
  assert.ok(manual.newGear[0].some(x=>x.stat==="skill"&&x.value===.2));
  assert.ok(manual.points>0);
  assert.equal(manual.cardDifference,2);
  const retained=page.locator("#go-stats .go-items img[data-go-loot]");
  assert.equal(await retained.count(),1);
  assert.equal(await retained.getAttribute("data-go-loot"),"0");
  console.log("actual manual +20 cutoff",JSON.stringify(manual));
  // Huge exact roll lists exceed the inline budget; recover the same device archive after reload.
  await page.evaluate(async()=>{
    const m=await import("/ui-session.js");
    const report={stage:"prontera",label:"長時間掛機測試",rounds:200,token:"big-200",date:Date.now(),kept:5000,sold:0,gear:{weapon:{20:5000}},cards:{},cardCount:0};
    for(let i=0;i<5000;i++)m.recordRetainedGear(report,"weapon","weapon",{id:1219,tier:4,quality:5,affixes:[{stat:"str",value:i/1000},{stat:"skill",skill:"sonic_blow",value:.2}]});
    const session={id:"large-test",report};m.persistTrainingReport(session);
    if(!await session.historyPending)throw Error("archive failed");
    const small=JSON.parse(localStorage.getItem("ro.results.v2.large-test"));
    if(small.recent[0].keptDetails)throw Error("inline budget was not enforced");
    const original=Storage.prototype.setItem;
    try{Storage.prototype.setItem=function(k,v){if(k==="ro.results.v2.quota-test")throw new DOMException("simulated full storage","QuotaExceededError");return original.call(this,k,v)};
      const quota={id:"quota-test",report:{...report,token:"quota",kept:1,gear:{weapon:{20:1}},keptDetails:{weapon:{[Object.keys(report.keptDetails.weapon)[0]]:1}}}};
      m.persistTrainingReport(quota);if(!await quota.historyPending)throw Error("quota fallback archive failed");
    }finally{Storage.prototype.setItem=original}
  });
  await boot();
  const restored=await page.evaluate(async()=>{
    const m=await import("/ui-session.js"),b=await m.readTrainingHistory("large-test");
    const q=await m.readTrainingHistory("quota-test");
    return [m.retainedGearDetails(b.recent[0],"weapon").recorded,m.retainedGearDetails(q.recent[0],"weapon").recorded];
  });
  assert.deepEqual(restored,[5000,1]);
  console.log(JSON.stringify({manualStop:true,historyReopen:true,afterReload:true,largeArchive:restored[0],quotaFallback:restored[1],betweenStop:true,errors}));
  assert.deepEqual(errors,[]);
}finally{await browser?.close();server.kill()}
