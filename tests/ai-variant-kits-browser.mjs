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
    const result=[];
    const targets=[["paladin","boss"],["sniper","clear"],["champion","clear"],["champion","boss"],["assassin_cross","boss"],["whitesmith","clear"],["star_gladiator","boss"],["gunslinger","boss"]];
    for(const [job,mode] of targets){
      const j=J.find(x=>x.id===job),stage=mode==="boss"?"world_boss":"ice_dun03",s=j.modes[mode],c=hero(j,mode,stage,s),ctx=contextFor(c,stage,mode);
      planTalents(ctx,j,mode,c);const b=bindKit(ctx,c,rankedFlow(ctx,c,j,mode,s,true),j.id,mode);
      for(const [slot,uid] of Object.entries(c.equipped)){const it=c.inventory.find(i=>i.uid===uid),id=b.slotAffixes[slot][0];it.affixes=[{stat:"cd",value:.04},id==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:id,value:.2}]}
      let account={jewels:{},dust:0,kafra:0};
      for(const a of ["str","agi","vit","int","dex","luk"])account.jewels["g."+a+".4"]=80;
      for(const a of ["crit","critDmg","cd","area"])account.jewels["o."+a+".4"]=80;
      for(const a of ["dr","hp","regen"])account.jewels["b."+a+".4"]=80;
      for(const [id,r] of Object.entries(recipes.jobs[j.id])){if(r.dmg)account.jewels["r."+id+".4"]=30;for(const util of r.utils)account.jewels["y."+id+"."+util+".4"]=30}
      const api={...ctx,legendaryOnly:true,isOwner:true,makeOwnerItem:()=>null,unequipHolder:()=>null,equipItem:t.X5,unsocketCard:t.Xu,socketCard:t.vb,readAccount:()=>account,saveCharacterWithStash:(h,a)=>{account=a},keyFor:k=>k,cardName:t.jt};
      const res=applyBuiltInLoadout(api,j,mode,c),kit=res.flow;
      const gear=Object.fromEntries(Object.entries(c.equipped).map(([slot,uid])=>{const x=c.inventory.find(i=>i.uid===uid);return[slot,{id:x.itemId,name:t.to(x.itemId,""),cards:x.cards,cardNames:x.cards.map(k=>t.jt(k)),jewels:x.jewels,affix:kit.slotAffixes[slot][0],inactive:kit.inactiveAffixes.includes(slot)}]}));
      result.push({job,mode,guide:s.skill,focus:kit.skill,deity:kit.deity,skills:kit.skillIds,primary:kit.primaryStats,secondary:kit.secondaryStats,gear});
    }
    return result;
  },{data,examples,recipes});
  assert.equal(report.length,8);assert.deepEqual(errors,[]);if(process.env.RO_AI_VARIANT_OUTPUT)fs.writeFileSync(process.env.RO_AI_VARIANT_OUTPUT,JSON.stringify(report,null,2));console.log(report.map(r=>[r.job,r.mode,r.guide,r.focus]));}finally{await browser?.close();server.kill()}
