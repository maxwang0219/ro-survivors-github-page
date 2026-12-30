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
    const catalog=t.flowWeaponRules.weaponCatalog(),result=[];
    const modeStages=[["clear","ice_dun03"],["boss","world_boss"],["raid","abyss_03"],["raid","abbey_03"]];
    const tags=id=>t.we[id]?.tags||[];
    const candidateName=id=>t.to(id,"");

    const coreSlots=["weapon","shield","head_top","head_mid","head_low","armor","garment","shoes","acc1","acc2"];
    function makeSet(j,mode,stage,s,id,withShield){
      const c=hero(j,mode,stage,s,"-"+id+"-"+withShield);
      planTalents(contextFor(c,stage,mode),j,mode,c);
      // Native equip rather than setting equipped UIDs manually.
      const original={...c.equipped},newGear={...s.gear,weapon:[id],shield:withShield?[2110]:[]};
      const newCards={...s.cards,weapon:s.cards.weapon.slice(),shield:withShield?((s.cards.shield.length===2?s.cards.shield:[4128,4138]).slice()):[]};
      const item=(itemId,slot)=>({...t.Lh(itemId,t.ig(itemId,5)),tier:4,quality:5,refine:10,affixes:[],cards:newCards[slot].slice(),jewels:[null,null]});
      const oldIds=new Set([original.weapon,original.shield]);c.inventory=c.inventory.filter(x=>!oldIds.has(x.uid));
      const w=item(id,"weapon");c.inventory.push(w);
      c.equipped={};
      if(!t.X5(c,w.uid,"weapon"))return null;
      if(withShield){
        const sh=item(2110,"shield");c.inventory.push(sh);
        if(!t.X5(c,sh.uid,"shield")||!c.equipped.weapon)return null;
      }
      for(const slot of coreSlots.slice(2))if(original[slot]&&!t.X5(c,original[slot],slot))return null;
      return {c,s:{...s,gear:newGear,cards:newCards,twoHand:t.Vo(t.Ae[id])||!withShield}};
    }
    function finalize(j,mode,stage,c,s,focus,skillIds){
      const ctx=contextFor(c,stage,mode),opts=t.flowSkills(c);
      if(!opts.get(focus)?.deity||!skillIds.every(k=>opts.has(k)))return null;
      try{
        const kit=bindKit(ctx,c,{...s,skill:focus,deity:focus,skillIds,slots5:skillIds.map(k=>t.Wm(k))},j.id,mode);
        if(kit.skill!==focus||kit.deity!==focus||kit.skillIds.some(k=>!opts.has(k)))return null;
        for(const [slot,uid] of Object.entries(c.equipped)){
          const it=c.inventory.find(x=>x.uid===uid),affix=kit.slotAffixes[slot]?.[0];if(!affix)return null;
          if(!t.gearRules.pool(it.itemId,c.job,4).includes(affix))return null;
          it.affixes=[{stat:"cd",value:.04},affix==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:affix,value:.2}];
          it.jewels=recommendedJewelsForSlot(kit,mode,slot,t.skillJewels).slice(0,t.ub(4,5));
          if(it.jewels.some(k=>!t.na(k)))return null;
          const expected=slot.startsWith("head")?"headgear":slot.startsWith("acc")?"accessory":slot;
          if(it.cards.length!==t.ig(it.itemId,5)||it.cards.some(k=>t.Zt[k]?.compound!==expected))return null;
        }
        const score=equipmentFocusValue(ctx,t.K5(c),kit,mode,scoringProfile(mode,ctx.scoringParty,null),j.id);
        if(!score)return null;
        const gear=Object.fromEntries(Object.entries(c.equipped).map(([slot,uid])=>{const it=c.inventory.find(x=>x.uid===uid);return [slot,{id:it.itemId,name:candidateName(it.itemId),cards:it.cards,cardNames:it.cards.map(k=>t.jt(k)),jewels:it.jewels,affix:kit.slotAffixes[slot][0],inactive:kit.inactiveAffixes.includes(slot)}]}));
        return {focus:kit.skill,deity:kit.deity,skills:kit.skillIds,primary:kit.primaryStats,secondary:kit.secondaryStats,gear,score};
      }catch{return null}
    }
    for(const j0 of J)for(const [mode,stage] of modeStages){
      // Assassin's two independent fixed kits are already verified separately.
      const j=stageBuild(j0,mode,stage),base=j.modes[mode],c0=hero(j,mode,stage,base,"-base"),ctx=contextFor(c0,stage,mode);
      planTalents(ctx,j,mode,c0);
      const baseFocus=base.skill,baseW=t.Ae[base.gear.weapon[0]];
      const baseLegal=t.flowSkills(c0),baseBound=bindKit(ctx,c0,base,j.id,mode);
      for(const [slot,uid] of Object.entries(c0.equipped)){
        const it=c0.inventory.find(x=>x.uid===uid),k=baseBound.slotAffixes[slot][0];
        it.affixes=[{stat:"cd",value:.04},k==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:k,value:.2}];it.jewels=recommendedJewelsForSlot(baseBound,mode,slot,t.skillJewels);
      }
      const baseScore=equipmentFocusValue(ctx,t.K5(c0),baseBound,mode,scoringProfile(mode,null,null),j.id);
      const families={},weapons=[];
      for(const id of catalog.filter(k=>official.has(k))){
        const def=t.Ae[id];if(!t.Ao(c0,def))continue;
        const two=t.Vo(def);
        let combo=makeSet(j,mode,stage,base,id,!two);
        if(!combo&&!two)combo=makeSet(j,mode,stage,base,id,false);
        if(!combo)continue;
        const {c,s}=combo,opts=t.flowSkills(c),entry={id,name:candidateName(id),wtype:def.wtype,twoHand:two,shield:!!c.equipped.shield,
          baseFocusLegal:!!opts.get(baseFocus)?.deity,missing:base.skillIds.filter(k=>!opts.has(k)),candidateFocuses:[]};
        const familyKey=def.wtype+"|"+(two?"2h":c.equipped.shield?"1h+shield":"1h");
        const f=families[familyKey]??={wtype:def.wtype,twoHand:two,shield:!!c.equipped.shield,legal:0,focusLegal:0,complete:0,compatible:0,weapons:[],alternativeFocuses:new Set(),best:null,bestSafe:null,bestSameAll:null};
        f.legal++;f.weapons.push({id,name:entry.name});
        const focuses=Array.from(opts).filter(([k,o])=>o?.deity&&skillPower(ctx,k)).map(([k])=>k).filter(k=>
          mode==="boss"?bossFocusIds(j.id).includes(k)||base.skillIds.includes(k):base.skillIds.includes(k)||tags(k).includes("area")||tags(k).includes("multi")||t.we[k]?.type==="aoe");
        focuses.forEach(k=>f.alternativeFocuses.add(k));
        entry.candidateFocuses=focuses;
        if(entry.baseFocusLegal){
          f.focusLegal++;
          const chosen=base.skillIds.filter(k=>opts.has(k)&&compatibleWaveSkill(ctx,baseFocus,k));
          if(!chosen.includes(baseFocus))chosen.unshift(baseFocus);
          const allowed=[...opts.keys()].filter(k=>!chosen.includes(k)&&compatibleWaveSkill(ctx,baseFocus,k)).sort((a,b)=>Number(!skillPower(ctx,b))-Number(!skillPower(ctx,a)));
          // For the alternate weapon never invent a new damage family just to fill a slot.
          for(const k of allowed){if(chosen.length>=5)break;chosen.push(k)}
          const kit=finalize(j,mode,stage,c,s,baseFocus,chosen);
          if(kit){
            f.compatible++;
            if(entry.missing.length===0)f.complete++;
            kit.id=id;kit.name=entry.name;kit.gain=baseScore?100*Math.expm1(kit.score.value-baseScore.value):null;
            kit.hpRatio=baseScore?kit.score.hp/baseScore.hp:null;kit.lifeRatio=baseScore?kit.score.life/baseScore.life:null;
            if(!f.best||kit.score.value>f.best.score.value)f.best=kit;
            if(kit.hpRatio>=.95&&kit.lifeRatio>=.95&&(!f.bestSafe||kit.score.value>f.bestSafe.score.value))f.bestSafe=kit;
            if(entry.missing.length===0&&(!f.bestSameAll||kit.score.value>f.bestSameAll.score.value))f.bestSameAll=kit;
          }
        }
        weapons.push(entry);
      }
      const rows=Object.values(families).map(f=>({...f,alternativeFocuses:[...f.alternativeFocuses]}));
      const allTypes=[...new Set(Object.values(t.Ae).filter(x=>official.has(x.id)&&x.slot==="weapon"&&t.Ao(c0,x)).map(x=>x.wtype+"|"+(t.Vo(x)?"2h":"1h")))];
      result.push({job:j.id,jobName:j.name,mode,stage,allTypes,baseFocus,baseWeapon:{id:baseW.id,name:candidateName(baseW.id),wtype:baseW.wtype,twoHand:t.Vo(baseW)},baseScore,families:rows,weapons});
      console.log("GEM "+result.length+" "+j.id+"/"+mode+"/"+stage+" "+JSON.stringify(rows.map(f=>({type:f.wtype,hand:f.twoHand?"2h":f.shield?"1h+shield":"1h",legal:f.legal,focus:f.focusLegal,full:f.compatible,best:f.best?.name}))));
    }
    return result;
  },{data,examples,recipes});
  assert.equal(report.length,68);assert.ok(report.every(r=>r.families.length));assert.deepEqual(errors,[]);
  if(process.env.RO_WEAPON_AUDIT_OUTPUT)fs.writeFileSync(process.env.RO_WEAPON_AUDIT_OUTPUT,JSON.stringify(report,null,2));
  console.log(JSON.stringify({profiles:report.length,weaponTrials:report.reduce((n,r)=>n+r.weapons.length,0),families:report.reduce((n,r)=>n+r.families.length,0),fullKits:report.reduce((n,r)=>n+r.families.reduce((m,f)=>m+f.compatible,0),0),errors}));
}finally{await browser?.close();server.kill()}
