import assert from "node:assert/strict";
import fs from "node:fs";import path from "node:path";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),url="http://localhost/";
let browser;
try{
  const lambda=process.env.RO_LAMBDA_CHROMIUM?(await import(process.env.RO_LAMBDA_CHROMIUM)).default:null,chrome=process.env.CHROME_PATH;
  browser=await chromium.launch({headless:true,...(lambda?{executablePath:await lambda.executablePath(),args:[...lambda.args,"--enable-unsafe-swiftshader"]}:chrome?{executablePath:chrome,args:["--enable-unsafe-swiftshader","--no-sandbox"]}:{args:["--enable-unsafe-swiftshader","--no-sandbox"]})});
  const main=await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  const hook=`
window.__focusCapTest={
  async start(){
    cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-owner";
    const id='focus-cap-test';
    if(!st(id)){const c={...OI('swordsman'),id,name:'專注等級測試',slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};io(c)}
    const native=flowSkills(st(id)),focus=[...native].find(([k,v])=>v.deity&&we[k]?.kind==='weapon'&&we[k].create)?.[0];
    const skills=[...new Set([...native].filter(([k,v])=>v.starting).map(([k])=>k).concat([focus],[...native].filter(([k,v])=>we[k]?.create).map(([k])=>k)))].slice(0,5);
    const plan={stage:'prontera',rounds:1,skills,focus,focusCap:11,deity:focus,strategy:'boss',targets:[],viewMode:4};
    await startTrainingSession({id,round:1,plan,difficulty:{...An,pace:1}});Es.ticker.stop();
    if(!W?._m7Q)throw Error('authorized training not attached');
    W.grantSkills(skills.filter(k=>!W.slots.includes(k)));
    if(W.slots.length!==W.maxSkills||!W.slots.includes(focus))throw Error('cannot construct native five-skill loadout');
    return {id,focus,skills:W.slots.slice()};
  },
  run(){
    const game=W,plan=game._m7Q.plan,focus=plan.focus,others=plan.skills.filter(id=>id!==focus);
    // Use genuine upgrade rolls from the game, not a fabricated skill rank.
    const rank=id=>game.skillLevel(id);
    const weapon=game.weapons.find(w=>w.id===focus);
    for(let tries=0;rank(focus)<10&&tries<500;tries++){const upgrade=weapon.rollUpgrade(game);if(upgrade)weapon.applyUpgrade(upgrade)}
    if(rank(focus)<10)throw Error("native focus skill cannot reach 10: "+focus+" rank "+rank(focus));
    const before=game.upgradeChoices().find(c=>c.id===focus);
    if(!before)throw Error('native focus card unavailable');
    const near=game.upgradeChoices().filter(c=>others.includes(c.id)).slice(0,2);
    let chosen=$pX.z7(game,[...near,before]);if(chosen.id!==focus)throw Error('focus lost before target');
    game.pendingLevelUps=1;game.choose(chosen);
    if(rank(focus)!==11)throw Error('target was not reached');
    const base=Object.fromEntries(others.map(id=>[id,rank(id)]));
    const picked=[];
    for(let i=0;i<24;i++){
      const hand=game.rollChoices();
      if(!hand.some(c=>others.includes(c.id)))throw Error('native hand did not contain another configured skill');
      chosen=$pX.z7(game,hand);
      if(chosen.id===focus)throw Error('focus exceeded stop level despite alternatives');
      picked.push(chosen.id);game.pendingLevelUps=1;game.choose(chosen);
    }
    const after=Object.fromEntries(others.map(id=>[id,rank(id)]));
    const capRank=rank(focus);
    plan.focusCap=0;
    const unlimited=game.upgradeChoices().find(c=>c.id===focus);
    if(!unlimited||$pX.z7(game,[unlimited,...game.upgradeChoices().filter(c=>others.includes(c.id)).slice(0,2)]).id!==focus)throw Error('upstream infinite mode not preserved');
    game.pendingLevelUps=1;game.choose(unlimited);
    return {focus,capRank,unlimitedRank:rank(focus),base,after,picked,actualEligible:[...game.leijiUpgradeIds]};
  },
  open(){
    const id='focus-cap-test',hero=st(id),skills=Object.keys(we).filter(k=>we[k]?.kind==='weapon'&&we[k].create).slice(0,8).map(id=>({id,name:Wm(id),deity:true}));
    cl();ve('gameover');ve('pause');Gt.hide();
    $pX.z6({id,stages:[{id:'prontera',name:'南門'},{id:'payon',name:'斐揚'}],chestGroups:[],skills,fixed:[],max:5,osirisEquipped:false,reviveCost:1,revives:0,balance:0,start(p){window.__started=p}});
  }
};
`;
  const context=await browser.newContext({viewport:{width:390,height:844},locale:"zh-TW",isMobile:true,hasTouch:true,serviceWorkers:"block"});
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await context.route("**/*",async r=>{if(!r.request().url().startsWith(url))return r.abort();const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});const full=path.resolve(root,f),rel=path.relative(root,full);if(rel.startsWith("..")||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:""});return r.fulfill({path:full})});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.__focusCapTest&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const setup=await page.evaluate(()=>window.__focusCapTest.start());console.log("native setup",setup);
  const result=await page.evaluate(()=>window.__focusCapTest.run());console.log("native rotation",result);
  assert.equal(result.capRank,11);assert.equal(result.unlimitedRank,12);assert.equal(result.picked.length,24);
  assert.equal(Object.values(result.after).reduce((a,b)=>a+b,0)-Object.values(result.base).reduce((a,b)=>a+b,0),24);
  assert.equal(new Set(result.picked).size,setup.skills.length-1);
  await page.evaluate(()=>window.__focusCapTest.open());
  const dialog=page.locator("#leiji-plan");
  await dialog.waitFor({state:"visible"});
  const cap=dialog.getByRole("spinbutton",{name:"專注技能停止等級"});
  assert.equal(await cap.inputValue(),"0");
  await cap.fill("30");
  await dialog.getByRole("button",{name:"記住此關設定"}).click();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("leiji.plan.v1.focus-cap-test")).profiles.prontera.focusCap),30);
  await dialog.getByRole("button",{name:"取消"}).click();
  await dialog.waitFor({state:"detached"});
  await page.evaluate(()=>window.__focusCapTest.open());
  await dialog.waitFor({state:"visible"});assert.equal(await cap.inputValue(),"30");
  if(process.env.RO_FOCUS_SCREENSHOT){await cap.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.RO_FOCUS_SCREENSHOT})}
  console.log(JSON.stringify({setup,result,savedCap:30,errors}));
  assert.deepEqual(errors,[]);
}finally{await browser?.close();}
