import assert from "node:assert/strict";
import fs from "node:fs";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import {fileURLToPath} from "node:url";
const repo=fileURLToPath(new URL("../",import.meta.url)),root=repo+"ro-survivors-frontend-2026-12-02/";
const server=spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo});
const url=await new Promise((resolve,reject)=>{let s="";const timer=setTimeout(()=>reject(Error("server timeout")),15000);server.stdout.on("data",d=>{s+=d;const m=s.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});server.once("error",reject)});
let browser;
try{
  const lam=process.env.RO_LAMBDA_CHROMIUM?(await import(process.env.RO_LAMBDA_CHROMIUM)).default:null,chrome=process.env.CHROME_PATH;
  browser=await chromium.launch({headless:true,...(lam?{executablePath:await lam.executablePath(),args:[...lam.args,"--enable-unsafe-swiftshader"]}:chrome?{executablePath:chrome,args:["--enable-unsafe-swiftshader"]}:{args:["--enable-unsafe-swiftshader"]})});
  const context=await browser.newContext({locale:"zh-TW",serviceWorkers:"block"}),page=await context.newPage(),errors=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE",e.message)});
  page.on("console",m=>{if(m.text().startsWith("GEM "))console.log(m.text())});
  const main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+"\nwindow.__gemAudit={skillJewels,Gr,It,we,ao,za,OI,glastAdvancement,hasGlastAdvancement,na,ub,Ae,K5,Lh,ig,Mv,PE,ob,specializationLimit,activeAdvancedTalents,advancedTalentIdsFor,flowSkills,gearRules,Es,Wm,Zt,jt,X5,Xu,vb,Ao,Vo,to,wn,flowWeaponRules,qi,We,jr,Lo};"}));
  const source=fs.readFileSync(root+"standalone-loadout-manager.js","utf8");await page.route("**/standalone-loadout-manager.js",r=>r.fulfill({contentType:"application/javascript",body:source+"\nexport {outfitValue,skillPower,attackPower,waveCast,usesMastery,raidAttackProfile,headOutput,verifyKit,fixedLoadoutWeapon};"}));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__gemAudit&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const data=JSON.parse(fs.readFileSync(repo+"scripts/upstream-equipment-catalog.json","utf8")),recipes=JSON.parse(fs.readFileSync(repo+"scripts/upstream-gem-recipes.json","utf8")),guide=fs.readFileSync(root+"builds.html","utf8"),jobs=JSON.parse(guide.match(/const JOBS = (.*?);\n/)[1]),raids=JSON.parse(guide.match(/const RAID_BUILDS = (.*?);\n/)[1]);
  const getStats=st=>st?.example?.lv99??Object.fromEntries([...st.lv99.matchAll(/(STR|AGI|VIT|INT|DEX|LUK) (\d+)/g)].map(x=>[x[1].toLowerCase(),Number(x[2])]));
  const examples=Object.fromEntries(jobs.map(j=>[j.id,{clear:getStats(j.clear.stats),boss:getStats(j.boss.stats),abyss_03:getStats(raids.abyss_03.jobs[j.id].stats),abbey_03:getStats(raids.abbey_03.jobs[j.id].stats)}]));
  const report=await page.evaluate(async({data,examples,recipes})=>{
    const t=window.__gemAudit;t.Es.ticker.stop();
    const {LOADOUT_JOBS:J}=await import("/standalone-loadout-data.js");
    const {planTalents,raidVariant,stageBuild,rankedFlow,bindKit,alignFocusJewels,recommendedJewelsForSlot,applyBuiltInLoadout,adjustTrainingSockets,bossFocusIds,outfitValue,skillPower,attackPower,waveCast,usesMastery,equipmentFocusValue,reviewManagedEquipment,scoringProfile,waveHeadProfile,waveAttributes,raidAttackProfile,headOutput,headValue,verifyKit,fixedLoadoutWeapon,compatibleWaveSkill}=await import("/standalone-loadout-manager.js");
    const rows=[],selectRows=[],applyRows=[],issues=[]; const official=new Set(data.ids);
    const slotnames=["weapon","shield","acc1","acc2"];
    const storage=()=>{const x=new Map();return {getItem:k=>x.get(k)??null,setItem:(k,v)=>x.set(k,String(v)),removeItem:k=>x.delete(k),key:i=>[...x.keys()][i],get length(){return x.size}}};
    function hero(j,mode,stage,s,extra=""){
      const c={...t.OI(j.baseJob),id:"gem-"+j.id+"-"+mode+"-"+stage+extra,job:j.baseJob,look:{gender:j.gender||"m",hair:1,hairColor:0,cloth:0},level:99,jobLevel:100,talents:{},stats:structuredClone(examples[j.id][mode==="raid"&&s.skill==="venom_knife"?"clear":mode==="raid"?stage:mode]),inventory:[],cards:{},equipped:{}};
      c.advancedJob=t.glastAdvancement(c)?.id;
      for(const [slot,ids] of Object.entries(s.gear)){
        if(!ids.length||slot==="shield"&&s.twoHand)continue;
        const id=ids[0],item={...t.Lh(id,t.ig(id,5)),tier:4,quality:5,refine:10,cards:[],jewels:[],affixes:[]};
        item.cards=s.cards[slot].slice();item.jewels=[null,null];
        c.inventory.push(item);c.equipped[slot]=item.uid;
      }
      return c;
    }
    function contextFor(c,stage,mode,options={}){
      return {storage:storage(),talentsRegistry:t.It,lineage:t.ao,talentSelection:t.Mv,validateTalents:t.PE,canRankTalent:t.ob,specializationLimit:t.specializationLimit,activeAdvancedTalents:t.activeAdvancedTalents,advancedTalentIdsFor:t.advancedTalentIdsFor,
        skillRegistry:t.we,skillJewels:t.skillJewels,flowSkills:t.flowSkills,gearRules:t.gearRules,itemsRegistry:t.Ae,cardsRegistry:t.Zt,stats:t.K5,
        parseJewel:t.na,jewelHoles:t.ub,stageCatalog:t.We,mobTraits:t.jr,...t.flowWeaponRules,unequipHolder:()=>null,gearName:id=>t.to(id,""),flowStage:stage,raidStage:mode==="raid"?stage:undefined,raidTier:mode==="raid"?3:undefined,skillChoices:{},...options};
    }
    const j=J.find(x=>x.id==="assassin_cross"),result=[];
    for(const stage of ["abyss_03","abbey_03"])for(const variant of ["auto","katar","dual"]){
      const dual=variant!=="katar",v=stageBuild(dual?raidVariant(j,1):j,"raid",stage),s=v.modes.raid,c=hero(v,"raid",stage,s,"-"+variant),ctx=contextFor(c,stage,"raid");
      planTalents(ctx,v,"raid",c);const b=bindKit(ctx,c,rankedFlow(ctx,c,v,"raid",s,true),j.id,"raid");
      for(const [slot,uid] of Object.entries(c.equipped)){
        const item=c.inventory.find(i=>i.uid===uid),id=b.slotAffixes[slot][0];item.affixes=[{stat:"cd",value:.04},{stat:"skill",skill:id,value:.2}];
      }
      let account={jewels:{},dust:0,kafra:0};
      for(const a of ["str","agi","vit","int","dex","luk"])account.jewels["g."+a+".4"]=80;
      for(const a of ["crit","critDmg","cd","area"])account.jewels["o."+a+".4"]=80;
      for(const a of ["dr","hp","regen"])account.jewels["b."+a+".4"]=80;
      for(const [id,r] of Object.entries(recipes.jobs[j.id])){
        if(r.dmg)account.jewels["r."+id+".4"]=30;
        for(const util of r.utils)account.jewels["y."+id+"."+util+".4"]=30;
      }
      const api={...ctx,legendaryOnly:true,isOwner:true,makeOwnerItem:()=>null,unequipHolder:()=>null,equipItem:t.X5,
        unsocketCard:t.Xu,socketCard:t.vb,readAccount:()=>account,saveCharacterWithStash:(h,a)=>{account=a},keyFor:k=>k,cardName:t.jt,
        ...(variant==="auto"?{}:{raidWeapon:variant})};
      // Pass canonical katar source; fresh auto should resolve the independent dual kit.
      const res=applyBuiltInLoadout(api,j,"raid",c),plan={stage,focus:res.flow.skill,deity:res.flow.deity,skills:res.flow.skillIds.slice(),editedSkills:false};
      const trace={};adjustTrainingSockets({...api,session:{id:c.id,plan,flowLast:{skills:plan.skills,focus:plan.focus,deity:plan.deity}},trace},c,stage,{raid:3,pace:1},true);
      result.push({stage,variant,selected:res.variant,focus:res.flow.skill,deity:res.flow.deity,skills:res.flow.skillIds,plan,
        spec:c.spec,secondarySpec:c.secondarySpec,slots:Object.fromEntries(Object.entries(c.equipped).map(([k,uid])=>{const it=c.inventory.find(i=>i.uid===uid);return[k,{id:it.itemId,cards:it.cards,gems:it.jewels,affixes:it.affixes}]}))});
    }
    return result;
  },{data,examples,recipes});
  assert.equal(report.length,6);for(const r of report){
    const dual=r.variant!=="katar",focus=dual?"venom_knife":"advanced_create_poison";
    assert.equal(r.selected,dual?1:0);assert.equal(r.focus,focus);assert.equal(r.deity,focus);
    assert.equal(r.plan.focus,focus);assert.equal(r.plan.deity,focus);
    assert.equal(r.slots.weapon.id,dual?1219:1262);
    assert.equal(r.slots.shield?.id,dual?1219:undefined);
    assert.equal(r.slots.armor.cards[0],4386);assert.ok(r.slots.acc1.cards.includes(4384));
    assert.ok(r.slots.weapon.gems.every(k=>k==="r."+focus+".4"));
    if(dual){assert.ok(!r.skills.includes("advanced_create_poison"));assert.deepEqual([r.spec,r.secondarySpec].sort(),[1,2]);assert.ok(r.slots.shield.gems.every(k=>k==="r.venom_knife.4"))}
    else assert.ok(!r.skills.includes("venom_knife"));
  }
  const website=await context.newPage(),guideErrors=[];website.on("pageerror",e=>guideErrors.push(e.message));
  await website.goto(url+"builds.html#assassin_cross/raid/abyss_03",{waitUntil:"domcontentloaded"});
  const audit=website.locator("[data-equipment-focus-audit]"),sockets=website.locator("[data-socket-review]");
  await audit.waitFor();assert.match(await audit.innerText(),/雙刀毒刃（預設）.*毒刃/);
  assert.match(await sockets.innerText(),/副手短劍/);assert.match(await sockets.innerText(),/毒刃傷害/);
  assert.match(await sockets.innerText(),/迪塔勒泰晤勒斯/);
  assert.doesNotMatch(await sockets.innerText(),/毒液製作/);
  assert.match(await website.locator("[data-deity-dual]").innerText(),/毒刃/);
  assert.match(await website.locator("[data-deity-katar]").innerText(),/毒液製作/);
  await website.locator("[data-assassin-raid-variant=katar]").first().click();
  assert.match(await audit.innerText(),/拳刃（備選）.*毒液製作/);
  assert.match(await sockets.innerText(),/毒液製作傷害/);
  assert.doesNotMatch(await sockets.innerText(),/副手短劍/);
  assert.match(website.url(),/\/katar$/);
  await website.reload();await audit.waitFor();assert.match(await audit.innerText(),/拳刃（備選）/);
  await website.locator("[data-assassin-raid-variant=dual]").first().click();
  assert.match(await audit.innerText(),/雙刀毒刃（預設）/);
  await website.locator("#jump-sim-btn").click();assert.match(website.url(),/\/dual$/);
  await website.goto(url+"builds.html#creator/clear",{waitUntil:"domcontentloaded"});
  const families=website.locator("[data-weapon-family-audit]");
  await families.waitFor();assert.match(await families.innerText(),/單手錘/);assert.match(await families.innerText(),/雙手斧/);
  await families.locator('details[data-weapon-family="양손도끼"] summary').click();
  assert.match(await families.innerText(),/強酸火煙瓶/);assert.match(await families.innerText(),/卡片：/);assert.match(await families.innerText(),/寶石：/);
  await website.goto(url+"builds.html#sniper/clear",{waitUntil:"domcontentloaded"});
  const ai=website.locator("[data-ai-variant-kit]");await ai.locator("summary").click();
  assert.match(await ai.innerText(),/幻影箭/);assert.match(await ai.innerText(),/卡片：/);
  assert.deepEqual(guideErrors,[]);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({native:report.map(r=>({stage:r.stage,variant:r.variant,focus:r.focus,selected:r.selected})),guide:true,errors}));
}finally{await browser?.close();server.kill()}
