import assert from "node:assert/strict";
import fs from "node:fs";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const url="http://localhost/",main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");

// Isolated browser fixture: actual native manual and LeiJi game launch +
// gameover settlement, with deterministic legal loot in place of combat RNG.
// No production login, user data, server sync, or paid service.
const hook=`
window.stockSettlementAudit={
 async setup(){
  cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser="isolated-warehouse";
  const row=RO_VERIFIED_LOADOUTS["champion/clear"],id="stock-settlement-fixture",otherId="stock-reservation-other";
  if(st(id))throw Error("expected fresh save context");
  const hero={...OI(row.baseJob),id,name:"庫存測試",slot:0,job:row.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:row.spec??0,secondarySpec:row.secondarySpec??1,talents:{...row.talents},stats:{...row.attributes},inventory:[],cards:{},equipped:{},starterGiven:true};
  hero.advancedJob=glastAdvancement(hero)?.id??"champion";hero.talents=PE(Object.entries(hero.talents),hero.job,hero.jobLevel,Mv(hero,[hero.spec,hero.secondarySpec]));
  const roll=g=>[...g.roll.map(a=>({...a})),g.affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:g.affix,value:.2}];
  const gear=(uid,g,affixes=roll(g))=>({...Lh(g.id,ig(g.id,5)),uid,quality:5,tier:4,ilvl:95,affixes});
  for(const [slot,g] of Object.entries(row.gear)){
   const item={...gear("worn-"+slot,g),refine:10,cards:g.cards.slice(),jewels:g.jewels.slice()};
   hero.inventory.push(item);hero.equipped[slot]=item.uid;
  }
  const weapon=row.gear.weapon,accessory=row.gear.acc1;
  if(weapon.id!==1813||accessory.id!==2678||weapon.affix!=="finger_offensive"||
     !gearRules.pool(weapon.id,hero.job,4).includes(weapon.affix))throw Error("native fixture legal pool mismatch");
  const base=[{stat:"skill",skill:weapon.affix,value:.2},{stat:"str",value:4},{stat:"agi",value:4}];
  const fast=gear("fast",weapon,[...base,{stat:"cd",value:.04},{stat:"crit",value:.04}]);
  const area=gear("area",weapon,[...base,{stat:"area",value:.04},{stat:"crit",value:.04}]);
  const pair=gear("pair-old",accessory),reserved=gear("bag-reserved",weapon);
  hero.inventory.push(fast,area,pair,reserved);
  const stash={inventory:hero.inventory,cards:{},kafra:50000,dust:0,materials:{},unlocks:[],jewels:{},
    kafraBag:{byHero:{[otherId]:["bag-reserved"]}}};
  const other={...OI(row.baseJob),id:otherId,name:"Stock reservation",slot:1,job:row.baseJob,look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:2,level:99,jobLevel:100,spec:row.spec??0,secondarySpec:row.secondarySpec??1,inventory:[],equipped:{},cards:{},starterGiven:true};
  Yo(stash);sd([hero,other]);await outfitStorage.flush();
  this.id=id;this.row=row;
  const loot=(g,affixes=roll(g),quality=5)=>({id:g.id,quality,tier:4,ilvl:95,affixes});
  this.drops=[
   loot(weapon,[...base,{stat:"flee",value:.04},{stat:"armor",value:1.6}]),
   loot(weapon),
   loot(accessory),
   loot(accessory),
   loot(weapon,[{stat:"skill",skill:weapon.affix,value:.2},{stat:"int",value:4}]),
   loot(weapon,roll(weapon),4),
   {id:2527,quality:5,tier:4,ilvl:95,affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"int",value:4},{stat:"dex",value:4},{stat:"cd",value:.04},{stat:"spd",value:.04}]},
   {id:2527,quality:5,tier:4,ilvl:95,affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"str",value:4},{stat:"agi",value:4},{stat:"cd",value:.04},{stat:"spd",value:.04}]},
   {id:2527,quality:5,tier:4,ilvl:95,affixes:[{stat:"skill",skill:"acid_terror",value:.2},{stat:"agi",value:4},{stat:"vit",value:4},{stat:"cd",value:.04},{stat:"spd",value:.04}]}
  ];
  this.expectedCredit=Kd({...Lh(accessory.id,ig(accessory.id,5)),quality:5,tier:4,ilvl:95,affixes:roll(accessory)})
     +Kd({...Lh(weapon.id,ig(weapon.id,5)),quality:5,tier:4,ilvl:95,affixes:this.drops[4].affixes})
     +Kd({...Lh(weapon.id,ig(weapon.id,4)),quality:4,tier:4,ilvl:95,affixes:this.drops[5].affixes})
     +Kd({...Lh(2527,ig(2527,5)),quality:5,tier:4,ilvl:95,affixes:this.drops[6].affixes})
     +Kd({...Lh(2527,ig(2527,5)),quality:5,tier:4,ilvl:95,affixes:this.drops[8].affixes});
  return this.read();
 },
 read(){const a=Pt();return {inventory:structuredClone(a.inventory),kafra:a.kafra,cards:a.cards,jewels:a.jewels,bag:a.kafraBag,record:st(this.id)?.record}},
 async launch(kind){
   const hero=st(this.id),row=this.row;
   if(kind==="manual")await Zi(hero,undefined,{...An,pace:1,bank:1},"prontera");
   else {
    $uP0Q=true;verifiedTrainingUser="isolated-warehouse";
    const plan={stage:"prontera",rounds:1,skills:row.skills,focus:row.focus,deity:row.deity,strategy:"boss",distance:"auto",targets:[],viewMode:4,autoRevive:false};
    const session={id:this.id,round:1,plan,difficulty:{...An,pace:1}};
    const selected={};
    await startTrainingSession(session,false,{maintenance:trainingMaintenancePolicy(selected),maintenanceSelection:selected});
   }
   Es.ticker.stop();
   if(!W||Boolean(W._m7Q)!==(kind==="leiji"))throw Error("actual native battle launch mismatch "+JSON.stringify({owner:$uP0Q,hasGame:!!W,training:!!W?._m7Q,authority:leijiAuthority.snapshot().phase,validStage:$uP6Q(st(this.id)).some(i=>i.id==="prontera"),skills:[...flowSkills(st(this.id)).keys()],dialog:[...document.querySelectorAll("dialog[open]")].map(x=>x.textContent.slice(0,180))}));
   return {before:this.read(),training:!!W._m7Q,expectedCredit:this.expectedCredit};
 },
 async finish(){
   W.runLoot.push(...structuredClone(this.drops));W.time=600;W.kills=1;W.player.dead=false;W.state="over";
   await Pc(true);await outfitStorage.flush();await progressSaved();return this.read();
 }
};
`;
const signature=i=>JSON.stringify([i.itemId,i.quality,i.tier,i.affixes.map(a=>[a.stat,a.skill??"",a.value]).sort()]);
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:"chrome"}),args:["--enable-unsafe-swiftshader"]});
 for(const kind of ["manual","leiji"]){
  const page=await browser.newPage({locale:"zh-TW",serviceWorkers:"block",viewport:{width:1000,height:850}}),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>r.request().url().startsWith(url)?(p=>!p.includes("..")&&fs.existsSync(root+p)&&fs.statSync(root+p).isFile()?r.fulfill({path:root+p}):r.fulfill({status:404,body:""}))(decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html"):r.abort());
  await page.route("**/cloud-save-config.json",r=>r.fulfill({json:{}}));
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+hook}));
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.stockSettlementAudit&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
  await page.evaluate(()=>stockSettlementAudit.setup());
  const launch=await page.evaluate(kind=>stockSettlementAudit.launch(kind),kind);
  const result=await page.evaluate(()=>stockSettlementAudit.finish());
  assert.equal(launch.training,kind==="leiji");
  const prev=new Set(launch.before.inventory.map(i=>i.uid)),current=new Set(result.inventory.map(i=>i.uid));
  for(const id of prev)assert.ok(current.has(id),kind+" lost "+id);
  const added=result.inventory.filter(i=>!prev.has(i.uid));
  assert.equal(added.length,4,kind+" must keep two distinct weapon rolls, second accessory and matching STR acid gear only");
  assert.ok(added.some(i=>i.itemId===2527&&i.affixes.some(a=>a.stat==="str")));
  assert.ok(!added.some(i=>i.itemId===2527&&i.affixes.some(a=>a.stat==="int")));
  assert.equal(added.filter(i=>i.itemId===1813).length,2);
  assert.ok(added.some(i=>i.itemId===1813&&i.affixes.some(a=>a.stat==="flee")));
  const pair=result.inventory.find(i=>i.uid==="pair-old");
  assert.equal(result.inventory.filter(i=>!i.refine&&signature(i)===signature(pair)).length,2);
  assert.deepEqual(result.bag,launch.before.bag);
  assert.deepEqual(result.cards,launch.before.cards);assert.deepEqual(result.jewels,launch.before.jewels);
  assert.equal(result.kafra-launch.before.kafra,launch.expectedCredit);
  assert.equal(new Set(result.inventory.map(i=>i.uid)).size,result.inventory.length);
  await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.stockSettlementAudit&&!document.querySelector("#sp-play").disabled,null,{timeout:120000});
  const restored=await page.evaluate(()=>{stockSettlementAudit.id="stock-settlement-fixture";return stockSettlementAudit.read()});
  assert.deepEqual(restored,result,kind+" durable reload");
  assert.deepEqual(errors,[]);
  console.log(kind+" native settlement: unique tradeoff+reference retained, paired second copy retained, third duplicate+known mismatch+low quality sold, exact credited value and reload verified.");
  await page.close();
 }
}finally{await browser?.close()}
