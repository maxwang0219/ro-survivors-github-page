import fs from "node:fs";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import assert from "node:assert/strict";
const root=process.cwd()+"/ro-survivors-frontend-2026-12-02/";
const python=process.env.RO_MVP_PYTHON||"python3";
const server=spawn(python,["serve_local.py","--no-browser","--port","0"],{cwd:process.cwd()});
const url=await new Promise((resolve,reject)=>{let s="";const timer=setTimeout(()=>reject(Error("server timeout")),15000);server.stdout.on("data",d=>{s+=d;const m=s.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});server.stderr.on("data",d=>console.error(String(d)));server.once("exit",code=>reject(Error("server exited "+code)));server.once("error",reject)});
let browser;
try {
 browser=await chromium.launch({headless:true,channel:"chrome",args:["--enable-unsafe-swiftshader"]});
 const page=await browser.newPage({locale:"zh-TW",viewport:{width:1280,height:900},serviceWorkers:"block"});
 await page.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
 await page.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
 const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
 const main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8").replace("boss.maxHp=Math.round(boss.maxHp*balance.hp);","boss.__testNative={hp:boss.maxHp,damage:boss.damage};boss.maxHp=Math.round(boss.maxHp*balance.hp);");
 await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+`
window.__localMvpTest={app:Es,world:()=>W,defense:(w,b,n)=>limitFuryDamage(w,b,n),lobby:()=>ce,hideSplash:()=>Gt.hide(),make(id){const c={...OI("knight"),id,name:"MVP測試",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};io(c);return st(id)},async town(id){$uP0Q=true;await os(id);$uP0Q=true;syncOwnerNpcs?.()},async direct(c,key){const r=createLocalMvpRun(key,{random:()=>.05});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace:WORLD_BOSS_PACE},BOSSES[key].stage);return r;},catalog:()=>localMvpCatalog((key,b)=>!!pt[b.stage]&&!!Xe[key]&&!!Ec[key]&&!!Uy[key]&&!!huntLayouts[b.stage]?.bosses?.some(x=>x.id===key)),close:()=>cl(),collect:(g,r)=>collectWorldBossRewards(g,r,null),finish:(won)=>Pc(won,false),character:id=>st(id),progress(c){let exp=c.exp;for(let i=1;i<c.level;i++)exp+=Zr(i);return exp}};`}));
 await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__localMvpTest&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const result=await page.evaluate(async()=>{
   const t=window.__localMvpTest;t.app.ticker.stop();t.hideSplash();
   const c=t.make("mvp-test");const x=await t.town(c.id);return {catalog:t.catalog().map(x=>[x.key,x.available]),lobby:!!t.lobby()};
 });
 console.log("town",result);assert.equal(result.lobby,true);assert.deepEqual(result.catalog,[["maya",true],["phreeoni",true]]);
 await page.waitForFunction(()=>window.__localMvpTest.lobby()?.npcs?.some(x=>x.id==="local-mvp"),undefined,{timeout:15000});
 await page.evaluate(()=>window.__localMvpTest.lobby().npcs.find(x=>x.id==="local-mvp").onTalk());
 console.log("menu",await page.locator("#npc-text").innerText());
 await page.locator("#npc-options button").filter({hasText:"蟻后"}).click();
 assert.match(await page.locator("#npc-text").innerText(),/30 分鐘/);
 assert.match(await page.locator("#npc-text").innerText(),/10%/);
 assert.match(await page.locator("#npc-text").innerText(),/5,000,000 Base EXP/);
 await page.screenshot({path:"../mvp-test-temp/mvp-npc-detail.png"});
 await page.locator("#local-mvp-pace").selectOption("5");
 await page.locator("#npc-options button").filter({hasText:"虛擬隊友"}).click();
 await page.locator("#local-mvp-squad .squad-count button").last().click();
 assert.equal(await page.locator("#local-mvp-squad .squad-member").count(),4);
 assert.match(await page.locator("#npc-text").innerText(),/依出戰人數調整/);
 await page.locator("#npc-options button").filter({hasText:"返回副本王"}).click();
 assert.equal(await page.locator("#local-mvp-pace").inputValue(),"5");
 assert.match(await page.locator("#npc-text").innerText(),/5 人/);assert.match(await page.locator("#npc-text").innerText(),/HP ×75 · ATK ×13.5 · DEF ×7.5/);assert.match(await page.locator("#npc-text").innerText(),/5,000,000 Base EXP/);
 await page.locator("#npc-options button").filter({hasText:"開始挑戰"}).click();
 await page.waitForFunction(()=>window.__localMvpTest.world()?.stageId==="ant_nest"&&window.__localMvpTest.world()?.soloSquad?.members?.length===4,undefined,{timeout:120000});
 const maya=await page.evaluate(async()=>{
   const t=window.__localMvpTest,w=t.world();await w.world3d.whenReady();w.god=true;w.weapons.length=0;
   const step=(n=1)=>{for(let i=0;i<n;i++){w.state="playing";w.tick(.05)}};
   for(let i=0;i<60&&!w.bosses.length;i++)step();
   const b=w.bosses[0],r=w.wbRun;if(!b||!r?.localMvp)throw Error("Local native boss failed to spawn");
      const members=w.soloSquad?.members||[],squad=members.map(m=>({job:m.job,role:m.role,hp:m.hp}));
   w.spawnHold=true;w.fadeMobs();w.player.x=b.x-70;w.player.y=b.y;
   const hp0=b.hp;for(let i=0;i<900;i++){step();if(b.hp<hp0)break;}
   const teamDamage=hp0-b.hp;
   const initial={pace:r.pace,id:b.def.id,maxHP:b.maxHp,native:b.__testNative,attack:b.damage,defenseHit:t.defense(w,b,300),balance:r.balance,phase:r.phase(),limit:w.script.runLength,stage:w.stageId,squad,teamDamage};
   const brain=w.bossBrains.get(b);
   b.hp=b.maxHp*.64;b.hiddenUntil=b.busyUntil=b.castLockUntil=0;step(3);const p2=r.phase(),native2=brain.phase,share2=b.worldShare;
   b.hp=b.maxHp*.31;b.hiddenUntil=b.busyUntil=b.castLockUntil=0;step(3);const p3=r.phase(),native3=brain.phase,share3=b.worldShare;
   const baseBefore=w.charExp.base,progressBefore=t.progress(t.character("mvp-test"));b.hp=1;b.hiddenUntil=0;step(2);const bossBaseExp=w.charExp.base-baseBefore;const win=r.over(),reward=r.lastHitReward;
   t.collect(w,r);const before=JSON.stringify([w.runLoot,w.runCards,w.groundLoot]);t.collect(w,r);const after=JSON.stringify([w.runLoot,w.runCards,w.groundLoot]);
   const body=document.querySelector("#wb-hud")?.textContent,otherBaseExp=w.charExp.base-bossBaseExp;await t.finish(true);const savedBaseExp=t.progress(t.character("mvp-test"))-progressBefore;return {bossBaseExp,savedBaseExp,otherBaseExp,baseBefore,killTime:r.victoryGameSeconds,initial,p2,p3,native2,native3,share2,share3,win,reward,same:before===after,participation:r.participation,body};
 });
 console.log("maya",maya);assert.equal(maya.initial.id,"maya");assert.equal(maya.initial.pace,5);assert.equal(maya.bossBaseExp,Math.max(0,Math.min(5000000,Math.floor(maya.killTime/5/60*500000))-Math.ceil(maya.baseBefore)));assert.equal(maya.savedBaseExp,Math.round(maya.bossBaseExp+maya.otherBaseExp));assert.equal(maya.initial.maxHP,maya.initial.native.hp*75);assert.equal(maya.initial.attack,Math.round(maya.initial.native.damage*13.5));assert.equal(maya.initial.defenseHit,40);assert.deepEqual(maya.initial.balance,{count:5,hp:75,attack:13.5,defense:7.5,baseExpCap:5000000});assert.equal(maya.initial.squad.length,4);assert.ok(maya.initial.teamDamage>0,"virtual teammates must actually damage the boss");assert.equal(maya.initial.limit,1800);assert.equal(maya.p2,2);assert.equal(maya.p3,3);assert.ok(maya.share2<.66&&maya.share3<.33);assert.ok(maya.native2>=1&&maya.native3>=2);assert.equal(maya.win,"defeated");assert.equal(maya.same,true);assert.ok([4146,2234,2235,2615].includes(maya.reward));assert.ok(maya.participation);
 // Fresh browser context, no real data, second boss through native battle.
 const page2=await browser.newPage({locale:"zh-TW",serviceWorkers:"block"}); await page2.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
 await page2.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+`
window.__localMvpTest={app:Es,world:()=>W,defense:(w,b,n)=>limitFuryDamage(w,b,n),hideSplash:()=>Gt.hide(),make(){const c={...OI("knight"),id:"phr-mvp-test",name:"MVP測試",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:50,jobLevel:50};io(c);return st(c.id)},async direct(c,key){const r=createLocalMvpRun(key,{random:()=>.05});armWorldBossRun(r);await Zi(c,undefined,{...An,bank:1,pace:WORLD_BOSS_PACE},BOSSES[key].stage);return r;},collect:(g,r)=>collectWorldBossRewards(g,r,null),finish:(won)=>Pc(won,false),character:id=>st(id),progress(c){let exp=c.exp;for(let i=1;i<c.level;i++)exp+=Zr(i);return exp},close:()=>cl()};`}));
 await page2.goto(url,{waitUntil:"domcontentloaded"});await page2.waitForFunction(()=>window.__localMvpTest&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
 const phr=await page2.evaluate(async()=>{const t=window.__localMvpTest;t.app.ticker.stop();t.hideSplash();const r=await t.direct(t.make(),"phreeoni"),w=t.world();await w.world3d.whenReady();w.god=true;w.weapons.length=0;const step=()=>{w.state="playing";w.tick(.05)};for(let i=0;i<60&&!w.bosses.length;i++)step();const b=w.bosses[0];const initial={id:b.def.id,maxHp:b.maxHp,native:b.__testNative,attack:b.damage,defenseHit:t.defense(w,b,300),balance:r.balance,limit:w.script.runLength,squad:w.soloSquad?.members?.length??0};const brain=w.bossBrains.get(b);b.hp=b.maxHp*.65;b.hiddenUntil=b.busyUntil=b.castLockUntil=0;step();step();step();const p2=r.phase(),native2=brain.phase;b.hp=b.maxHp*.32;b.hiddenUntil=b.busyUntil=b.castLockUntil=0;step();step();step();const p3=r.phase(),native3=brain.phase;const baseBefore=w.charExp.base,progressBefore=t.progress(t.character("phr-mvp-test"));b.hp=1;b.hiddenUntil=0;step();step();const bossBaseExp=w.charExp.base-baseBefore;const before=t.character("phr-mvp-test").cards?.[4121]||0;await t.finish(true);const after=t.character("phr-mvp-test").cards?.[4121]||0;return {bossBaseExp,baseBefore,killTime:r.victoryGameSeconds,savedBaseExp:t.progress(t.character("phr-mvp-test"))-progressBefore,initial,p2,p3,native2,native3,win:r.over(),reward:r.lastHitReward,participation:r.participation,before,after};});
 console.log("phreeoni",phr);assert.equal(phr.initial.id,"phreeoni");assert.equal(phr.bossBaseExp,Math.max(0,Math.min(5000000,Math.floor(phr.killTime/2/60*500000))-Math.ceil(phr.baseBefore)));assert.equal(phr.initial.maxHp,phr.initial.native.hp*10);assert.equal(phr.initial.attack,Math.round(phr.initial.native.damage*3.75));assert.equal(phr.initial.defenseHit,120);assert.deepEqual(phr.initial.balance,{count:1,hp:10,attack:3.75,defense:2.5,baseExpCap:5000000});assert.equal(phr.savedBaseExp,Math.round(phr.baseBefore+phr.bossBaseExp));assert.equal(phr.initial.squad,0);assert.equal(phr.initial.limit,1800);assert.equal(phr.p2,2);assert.equal(phr.p3,3);assert.ok(phr.native2>=1&&phr.native3>=2);assert.equal(phr.win,"defeated");assert.equal(phr.reward,4121);assert.ok(phr.participation);assert.equal(phr.after,phr.before+1);assert.equal(errors.length,0);
 console.log("Local MVP native browser test PASS");
}finally{await browser?.close();server.kill();}
