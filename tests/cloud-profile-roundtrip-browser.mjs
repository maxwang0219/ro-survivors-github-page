
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
const root=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/",import.meta.url));
const origin="http://127.0.0.1:8910";
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
const account="ro-survivors.account.v1",chars="ro-survivors.characters.v1",id="qaHero",
 squadKey="ro.custom.tools.v1.squad."+id,planKey="leiji.plan.v1."+id;
const hero={id,job:"alchemist",advancedJob:"creator",slot:0,level:97,jobLevel:100,record:{runs:20,totalKills:1200},equipped:{}};
const data={[chars]:[hero],[account]:{inventory:[],kafra:120, cards:{},jewels:{}}};
async function pageFor(viewport){
 const ctx=await browser.newContext({viewport,serviceWorkers:"block",locale:"zh-TW"});
 await ctx.route("**/*",async route=>{
  const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
  if(u.pathname==="/")return route.fulfill({contentType:"text/html",body:"<!doctype html><body>Isolated QA</body>"});
  const f=path.resolve(root,"."+u.pathname);
  if(!f.startsWith(root+path.sep)&&!f.startsWith(root))return route.abort();
  try{return route.fulfill({contentType:f.endsWith(".js")?"text/javascript":"application/octet-stream",body:await readFile(f)})}catch{return route.abort()}
 }); const page=await ctx.newPage();await page.goto(origin+"/");return page;
}
try{
 const ipad=await pageFor({width:768,height:1024}),desktop=await pageFor({width:1440,height:900});
 const source=await ipad.evaluate(async({data,id,squadKey,planKey})=>{
  const {withProfile}=await import("/cloud-profile.js"),{encodeCloud}=await import("/cloud-state.js");
  const {planTeam}=await import("/play-tools.js"),{LOADOUT_JOBS}=await import("/standalone-loadout-data.js");
  const creator=LOADOUT_JOBS.find(j=>j.id==="creator");
  const bad=[{job:"high_priest",role:"heal",kit:"raid"},{job:"paladin",role:"tank",stance:true,kit:"raid"},{job:"sniper",role:"strike",kit:"boss"},{job:"gunslinger",role:"strike",kit:"boss"}];
  const good=[{job:"high_priest",role:"heal",kit:"safe"},{job:"paladin",role:"tank",stance:true,kit:"safe"},{job:"lord_knight",role:"cover",kit:"safe"},{job:"sniper",role:"strike",kit:"safe"}];
  const sample=(members,at,loss,teamMode)=>({auto:true,job:"creator",mode:"raid",stage:"abbey_03",squad:5,cardDifficulty:"副本等級 3",seconds:600,at,teamMode,win:!loss,deaths:+loss,revives:+loss,shieldMiss:0,allyDown:loss?20:1,activeSkills:["acid_terror","mammonite"],distance:"auto",party:members.map(m=>[m.job,m.role,m.stance?1:0].join("/")).sort().join(","),kitLog:members.map((m,i)=>[m.job,m.role,m.kit,i===0?(loss?20:1):0,0,0,0,0,0])});
  const rows=[...Array.from({length:5},(_,i)=>sample(bad,20-i,true,"raid")),...Array.from({length:5},(_,i)=>sample(good,10-i,false,"auto"))];
  const config=planTeam({enabled:true,count:5,strategy:"raid",members:bad,locks:[false,false,false,false],adapt:true},creator,"raid",{stage:"abbey_03",difficulty:"副本等級 3",raid:true,rows,safetyOnly:true}).config;
  if(config.playerCheckBeforeNextTeam!==true)throw Error("native marker not created");
  localStorage.setItem(squadKey,JSON.stringify(config));
  const skills=["acid_terror","mammonite"];
  localStorage.setItem(planKey,JSON.stringify({stage:"abbey_03",skills,focus:skills[0],deity:skills[0],strategy:"boss",playerRecommendations:{abbey_03:{skills,focus:skills[0],deity:skills[0]}}}));
  const warnings=[],save=withProfile({format:"ro-survivors-save",version:1,data},localStorage,warnings),encoded=await encodeCloud(save,JSON.parse,"iPad");
  return {warnings,wire:save.customV1,config,payload:encoded.payload,hash:encoded.hash}
 },{data,id,squadKey,planKey});
 assert.deepEqual(source.warnings,[]);assert.equal(source.config.playerCheckBeforeNextTeam,true);
 assert.ok(!Object.hasOwn(source.wire.find(x=>x[0]==="squad")[2],"playerCheckBeforeNextTeam"));
 const restored=await desktop.evaluate(async({source,data,account,chars,planKey,squadKey})=>{
  const {checkedCloud,fingerprint}=await import("/cloud-state.js"),{withProfile,profileChanges}=await import("/cloud-profile.js"),
   {replaceCustom}=await import("/save-transfer.js"),{progressStorage}=await import("/save-storage.js"),{saveChestPreset}=await import("/ui-session.js");
  const skills=["acid_terror","crazy_uproar"],local={stage:"local-mvp:maya",skills,focus:skills[0],deity:skills[0],targets:[{id:"p_area",slot:"potion"}],playerRecommendations:{"local-mvp:maya":{skills,focus:skills[0],deity:skills[0]}}};
  saveChestPreset(local,"QA chest");local.targets=local.targets.map(t=>t.id);localStorage.setItem(planKey,JSON.stringify(local));
  const old={[account]:{inventory:[],kafra:99},[chars]:data[chars]};await progressStorage.replace(new Map(Object.entries(old).map(([k,v])=>[k,JSON.stringify(v)])),()=>true);
  const checked=await checkedCloud(source.payload,JSON.parse),previous=new Map(Object.entries(old).map(([k,v])=>[k,JSON.stringify(v)]));
  await replaceCustom(previous,checked.data,()=>true,profileChanges(checked,localStorage),progressStorage,localStorage);
  const plan=JSON.parse(localStorage.getItem(planKey)),squad=JSON.parse(localStorage.getItem(squadKey));
  return {plan,squad,points:JSON.parse(progressStorage.getItem(account)).kafra,hash:await fingerprint(withProfile({format:"ro-survivors-save",version:1,data},localStorage))}
 },{source,data,account,chars,planKey,squadKey});
 assert.equal(restored.points,120);assert.equal(restored.plan.stage,"abbey_03");assert.ok(restored.plan.playerRecommendations["local-mvp:maya"]);
 assert.equal(restored.plan.chestFavorites[0].name,"QA chest");assert.equal(restored.squad.members.length,4);assert.equal(restored.hash,source.hash);
 await desktop.reload();
 const persisted=await desktop.evaluate(async({account,planKey,squadKey})=>{const {progressStorage}=await import("/save-storage.js");return {points:JSON.parse(progressStorage.getItem(account)).kafra,plan:JSON.parse(localStorage.getItem(planKey)),squad:JSON.parse(localStorage.getItem(squadKey))}},{account,planKey,squadKey});
 assert.equal(persisted.points,120);assert.deepEqual(persisted.plan,restored.plan);assert.deepEqual(persisted.squad,restored.squad);
 console.log("PASS actual Chromium two contexts (iPad-sized and Windows), native adaptive squad, roundtrip fingerprint, IndexedDB/localStorage reload, local player seed and chest preset");
 const rollback=await desktop.evaluate(async({account,chars,data})=>{
  const {replaceCustom}=await import("/save-transfer.js"),{progressStorage}=await import("/save-storage.js");
  const previous=new Map([[account,progressStorage.getItem(account)],[chars,progressStorage.getItem(chars)]]);
  localStorage.setItem("qa-one","original larger value");localStorage.setItem("qa-two","previous");
  const prefs={getItem:k=>localStorage.getItem(k),setItem(k,v){if(k==="qa-two"||k==="qa-one"&&v==="original larger value")throw new DOMException("artificial failure","QuotaExceededError");localStorage.setItem(k,v)},removeItem:k=>localStorage.removeItem(k)};
  let failure=false;try{await replaceCustom(previous,{...data,[account]:{...data[account],kafra:42}},()=>true,[["qa-one","short"],["qa-two","new"]],progressStorage,prefs)}catch(e){failure=/復原不完整/.test(e.message)}
  return {failure,points:JSON.parse(progressStorage.getItem(account)).kafra}
 },{account,chars,data});
 assert.deepEqual(rollback,{failure:true,points:120});console.log("PASS actual IndexedDB core rollback despite injected localStorage quota error and failed optional rollback");
 const switched=await desktop.evaluate(async({account})=>{
  const {replaceCustom}=await import("/save-transfer.js"),{progressStorage}=await import("/save-storage.js"),{selectSaveSlot,savePrefix}=await import("/save-slots.js");
  const first=selectSaveSlot("qa","A").id,second=selectSaveSlot("qa","B").id;
  const a=JSON.stringify({inventory:[],kafra:99}),incoming={inventory:[],kafra:42},b=JSON.stringify(incoming);
  await progressStorage.replace(new Map([[first+account,a],[second+account,b]]),()=>true);selectSaveSlot("qa","A");
  let count=0;const proxy={getItem:k=>progressStorage.getItem(k),keys:()=>progressStorage.keys(),replace:async(x,check)=>{await progressStorage.replace(x,check);if(++count===1)selectSaveSlot("qa","B")}};
  localStorage.setItem("qa-shared","original");let rejected=false;
  try{await replaceCustom(new Map([[account,a]]),{[account]:incoming},()=>true,[["qa-shared","new"]],proxy,localStorage)}catch{rejected=true}
  return {rejected,slot:savePrefix()===second,a:JSON.parse(progressStorage.getItem(first+account)).kafra,b:JSON.parse(progressStorage.getItem(second+account)).kafra,shared:localStorage.getItem("qa-shared")};
 },{account});
 assert.deepEqual(switched,{rejected:true,slot:true,a:99,b:42,shared:"original"});console.log("PASS actual IndexedDB isolated account switch after commit; neither unrelated account nor preferences overwritten");
 console.log("PASS all cloud-profile focused browser scenarios");
}finally{await browser.close()}

