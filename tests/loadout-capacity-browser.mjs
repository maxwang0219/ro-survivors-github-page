// Isolated browser fixture using actual native equip and durable loadout
// transaction functions. Fully stocked 1h+shield↔2h swaps, no real account.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url)),origin="http://localhost/";
const main=fs.readFileSync(path.join(root,"build/main-B5fPZH1M.js"),"utf8");
const hook=`
window.__capacitySwap={
 id:"capacity-knight",
 async setup(extra){
  cl();Ws();Gt.hide();Es.ticker.stop();
  const row=RO_VERIFIED_LOADOUTS["lord_knight/clear"],variant=RO_KNIGHT_VARIANTS["lord_knight/clear/spear"];
  const hero={...OI("knight"),id:this.id,name:"Capacity Knight",slot:0,job:"knight",look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{weapon:"sword",shield:"shield"},cards:{},starterGiven:true};
  hero.advancedJob=glastAdvancement(hero)?.id??"lord_knight";
  const gear=(g,uid,socket=true)=>({...Lh(g.id,ig(g.id,5)),uid,tier:4,quality:5,refine:10,ilvl:95,
    cards:socket?g.cards.slice():Array(ig(g.id,5)).fill(null),jewels:socket?g.jewels.slice():[],
    affixes:[...g.roll.map(a=>({...a})),{stat:"skill",skill:g.affix,value:.2}]});
  hero.inventory=[gear(row.gear.weapon,"sword"),gear(row.gear.shield,"shield"),gear(variant.gear.weapon,"spear"),
      ...Array.from({length:5999+extra},(_,i)=>gear(row.gear.weapon,"filler"+i,false))];
  const f=hero.inventory.slice(3,1002+extra).map(x=>x.uid);
  const stash={inventory:hero.inventory,cards:{4144:7},kafra:12345,dust:90,materials:{},unlocks:[],jewels:{"g.str.4":4},
    kafraBag:{byHero:{[this.id]:["sword","shield","spear",...f.slice(0,998+extra)],other:[f.at(-1)]},cards:{4144:2}}};
  Yo(stash);sd([hero]);await outfitStorage.flush();st(this.id);await outfitStorage.flush();return this.read();
 },
 read(){
  const h=st(this.id),a=Pt(),counts=sharedStorageCounts(a,new Set(Object.values(h.equipped)));
  return {equipped:h.equipped,counts,bag:structuredClone(a.kafraBag),cards:a.cards,jewels:a.jewels,kafra:a.kafra,dust:a.dust,
    count:a.inventory.length,unique:new Set(a.inventory.map(i=>i.uid)).size,
    inventoryHash:localLeijiHash(a.inventory),uidHash:localLeijiHash(a.inventory.map(i=>i.uid).sort()),
    raw:localLeijiHash([outfitStorage.getItem(saveKey(Ir)),outfitStorage.getItem(saveKey(Cw))])};
 },
 async swap(kind){
  const h=st(this.id),draft=structuredClone(h),account=structuredClone(Pt());
  if(kind==="spear"){
   if(!X5(draft,"spear","weapon")||draft.equipped.shield)throw Error("native two-hand validation failed");
  }else{
   if(!X5(draft,"sword","weapon")||!X5(draft,"shield","shield"))throw Error("native sword+shield validation failed");
  }
  await beginLoadout(h)(h,draft,account);await outfitStorage.flush();return this.read();
 },
 async issue(){
  const h=st(this.id),draft=structuredClone(h),account=structuredClone(Pt()),spare=draft.inventory.find(i=>i.uid==="spear");
  draft.inventory.push({...structuredClone(spare),uid:"newly-issued"});
  if(!X5(draft,"newly-issued","weapon"))throw Error("native new weapon validation failed");
  try{await beginLoadout(h)(h,draft,account);return {accepted:true,result:this.read()}}
  catch(error){return {accepted:false,error:error.message,result:this.read()}}
 }
};
`;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--enable-unsafe-swiftshader","--no-sandbox"]});
 for(const extra of [0,3]){
  const ctx=await browser.newContext({locale:"zh-TW",viewport:{width:1000,height:750},serviceWorkers:"block"}),page=await ctx.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",r=>{
   if(!r.request().url().startsWith(origin))return r.abort();
   const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||"index.html";
   if(f==="build/main-B5fPZH1M.js")return r.fulfill({contentType:"application/javascript",body:main+hook});
   if(f==="cloud-save-config.json")return r.fulfill({json:{}});
   const full=path.resolve(root,f),relative=path.relative(root,full);
   return relative.startsWith("..")||path.isAbsolute(relative)||!fs.existsSync(full)||!fs.statSync(full).isFile()?r.fulfill({status:404,body:""}):r.fulfill({path:full});
  });
  await ctx.addInitScript(()=>localStorage.setItem("ro-survivors:settings",JSON.stringify({lang:"zh-TW",muted:true})));
  const ready=async()=>page.waitForFunction(()=>window.__capacitySwap&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  await page.goto(origin,{waitUntil:"domcontentloaded"});await ready();
  const start=await page.evaluate(extra=>__capacitySwap.setup(extra),extra);
  assert.equal(start.count,6002+extra);assert.equal(start.unique,start.count);
  assert.equal(start.counts.total,6000+extra);assert.equal(start.counts.bag,1000+extra);
  const check=state=>{
   assert.equal(state.uidHash,start.uidHash);assert.equal(state.inventoryHash,start.inventoryHash);
   assert.equal(state.count,start.count);assert.equal(state.unique,start.unique);
   for(const key of ["cards","jewels","kafra","dust"])assert.deepEqual(state[key],start[key]);
   assert.deepEqual(state.bag.byHero.other,start.bag.byHero.other);
  };
  const spear=await page.evaluate(()=>__capacitySwap.swap("spear"));check(spear);
  assert.deepEqual(spear.equipped,{weapon:"spear"});assert.equal(spear.counts.total,6001+extra);assert.equal(spear.counts.bag,1000+extra);
  await page.reload({waitUntil:"domcontentloaded"});await ready();
  assert.deepEqual(await page.evaluate(()=>__capacitySwap.read()),spear);
  const back=await page.evaluate(()=>__capacitySwap.swap("sword"));check(back);
  assert.deepEqual(back.equipped,{weapon:"sword",shield:"shield"});assert.equal(back.counts.total,6000+extra);
  const rejected=await page.evaluate(()=>__capacitySwap.issue());
  assert.equal(rejected.accepted,false);assert.deepEqual(rejected.result,back);
  assert.deepEqual(errors,[]);console.log("native capacity "+extra+": existing A→B→A, durable reload, exact inventory/resources, foreign bag unchanged; new UID rejected at cap.");
  await ctx.close();
 }
}finally{await browser?.close()}
