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
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.text().startsWith("GEM "))console.log(m.text())});
  const main=fs.readFileSync(root+"build/main-B5fPZH1M.js","utf8");
  await page.route("**/build/main-B5fPZH1M.js",r=>r.fulfill({contentType:"application/javascript",body:main+"\nwindow.__gemAudit={skillJewels,Gr,It,we,ao,za,OI,glastAdvancement,hasGlastAdvancement,na,ub,Ae,K5,Lh,ig,Mv,PE,ob,specializationLimit,activeAdvancedTalents,advancedTalentIdsFor,flowSkills,gearRules,Es,Wm,Zt,jt,X5,Xu,vb};"}));
  await page.goto(url,{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>window.__gemAudit&&!document.querySelector("#sp-play").disabled,undefined,{timeout:120000});
  const data=JSON.parse(fs.readFileSync(repo+"scripts/upstream-gem-recipes.json","utf8")),guide=fs.readFileSync(root+"builds.html","utf8"),jobs=JSON.parse(guide.match(/const JOBS = (.*?);\n/)[1]),raids=JSON.parse(guide.match(/const RAID_BUILDS = (.*?);\n/)[1]);
  const getStats=st=>st?.example?.lv99??Object.fromEntries([...st.lv99.matchAll(/(STR|AGI|VIT|INT|DEX|LUK) (\d+)/g)].map(x=>[x[1].toLowerCase(),Number(x[2])]));
  const examples=Object.fromEntries(jobs.map(j=>[j.id,{clear:getStats(j.clear.stats),boss:getStats(j.boss.stats),abyss_03:getStats(raids.abyss_03.jobs[j.id].stats),abbey_03:getStats(raids.abbey_03.jobs[j.id].stats)}]));
  const report=await page.evaluate(async({data,examples})=>{
    const t=window.__gemAudit;t.Es.ticker.stop();
    const {LOADOUT_JOBS:J}=await import("/standalone-loadout-data.js");
    const {planTalents,raidVariant,stageBuild,rankedFlow,bindKit,alignFocusJewels,recommendedJewelsForSlot,applyBuiltInLoadout,adjustTrainingSockets,bossFocusIds}=await import("/standalone-loadout-manager.js");
    const native=t.skillJewels.official,rows=[],selectRows=[],applyRows=[],issues=[];
    const slotnames=["weapon","shield","acc1","acc2"];
    const storage=()=>{const x=new Map();return {getItem:k=>x.get(k)??null,setItem:(k,v)=>x.set(k,String(v)),removeItem:k=>x.delete(k),key:i=>[...x.keys()][i],get length(){return x.size}}};
    function hero(j,mode,stage,s,extra=""){
      const c={...t.OI(j.baseJob),id:"gem-"+j.id+"-"+mode+"-"+stage+extra,job:j.baseJob,look:{gender:j.gender||"m",hair:1,hairColor:0,cloth:0},level:99,jobLevel:100,talents:{},stats:structuredClone(examples[j.id][mode==="raid"?stage:mode]),inventory:[],cards:{},equipped:{}};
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
        parseJewel:t.na,jewelHoles:t.ub,flowStage:stage,raidStage:mode==="raid"?stage:undefined,raidTier:mode==="raid"?3:undefined,skillChoices:{},...options};
    }
    function check(c,jid,mode,s,pairs,tag){
      const actual=data.jobs[jid][s.skill],fail=[];
      for(const [slot,gems] of Object.entries(pairs)){
        if(gems.length!==2)fail.push(slot+" expected two sockets");
        const red=slot==="weapon"||slot==="shield",isSkill=slotnames.includes(slot);
        for(const key of gems){
          const g=t.na(key);
          if(!g){fail.push(slot+" invalid "+key);continue}
          if(isSkill){
            if(g.color==="r"||g.color==="y"){
              if(g.what!==s.skill||g.color!==(red?"r":"y")||!native.canUse(c,g)||!native.canCraft(c,g))fail.push(slot+" wrong native skill "+key+" (focus "+s.skill+")");
            }else if(g.color!=="g")fail.push(slot+" incorrect color "+key);
            else if(actual&&(red?actual.dmg:actual.utils.length))fail.push(slot+" native focus recipe wrongly replaced "+key);
            else if(!(s.gemPrimaryStats||s.primaryStats||[]).includes(key.split(".")[1]))fail.push(slot+" incompatible green "+key);
          }else if(slot.startsWith("head")&&g.color!=="o")fail.push(slot+" wrong head gem "+key);
          else if(["armor","garment","shoes"].includes(slot)&&!["b","g"].includes(g.color))fail.push(slot+" wrong body gem "+key);
        }
      }
      if(fail.length)issues.push({tag,jid,mode,focus:s.skill,fail});
      return fail;
    }
    // Compare exact upstream job/recipe table against current native catalog.
    for(const j of J){
      const c=hero(j,"clear","ice_dun03",j.modes.clear);
      const entries=Object.fromEntries([...new Set([...native.groupsFor(c,"r"),...native.groupsFor(c,"y")].flatMap(g=>g.entries).map(r=>r.what))].map(id=>{const r=native.lookup(id);return[id,{dmg:!!r.dmg,utils:r.utils}]}));
      const norm=o=>JSON.stringify(Object.entries(o).sort(([a],[b])=>a.localeCompare(b)));
      if(norm(entries)!==norm(data.jobs[j.id]))issues.push({jid:j.id,tag:"native catalog mismatch"});
    }
    for(const j0 of J)for(const [mode,stage] of [["clear","ice_dun03"],["boss","world_boss"],["raid","abyss_03"],["raid","abbey_03"]])for(const dual of mode==="raid"&&j0.id==="assassin_cross"?[false,true]:[false]){
      const j=stageBuild(dual?raidVariant(j0,1):j0,mode,stage),s=j.modes[mode],c=hero(j,mode,stage,s),ctx=contextFor(c,stage,mode);
      planTalents(ctx,j,mode,c);
      const aligned=alignFocusJewels(ctx,c,s,mode),pairs=Object.fromEntries(Object.keys(c.equipped).map(slot=>[slot,recommendedJewelsForSlot(aligned,mode,slot,t.skillJewels)]));
      check(c,j.id,mode,aligned,pairs,"default/"+stage);
      rows.push({job:j.id,mode,stage,dual,focus:s.skill,pairs});
    }
    // Exercise every advertised clear/raid mode, including manual and copy
    // choices, plus the actual selectable boss focus skills.
    for(const j0 of J)for(const mode of ["clear","raid","boss"])for(const dual of mode==="raid"&&j0.id==="assassin_cross"?[false,true]:[false]){
      const stage=mode==="raid"?"abyss_03":"ice_dun03";
      const j=dual?raidVariant(j0,1):j0,s=j.modes[mode];
      const picks=mode==="clear"?["","ai2","ai3","custom"]:mode==="raid"?["","second","clear-kit","custom"]:["",...(bossFocusIds(j.id).length>1?["ai2"]:[]),...(bossFocusIds(j.id).length>2?["ai3"]:[]),...bossFocusIds(j.id).map(id=>"custom:"+id)];
      for(const pick of [...new Set(picks)]){
        if(j.id==="assassin_cross"&&mode==="raid"&&!dual&&pick==="clear-kit")continue;
        const key=j.id+"/"+mode,c=hero(j,mode,stage,s,"-"+pick),ctx=contextFor(c,stage,mode,{skillChoices:{[key]:pick.startsWith("custom:")?"custom":pick},raidCustom:{[key]:{skills:s.skillIds,focus:s.skill}}});
        const tree=mode==="raid"&&(pick==="clear-kit"||j.id==="champion"&&pick==="second")?"clear":mode;
        planTalents(ctx,j,tree,c);
        if(pick.startsWith("custom:")){
          const id=pick.slice(7),options=t.flowSkills(c),current=rankedFlow({...ctx,skillChoices:{}},c,j,mode,s,true),list=current.skillIds.slice();
          if(!options.get(id)?.deity){selectRows.push({job:j.id,mode,pick,unavailable:"weapon/talent"});continue}
          if(!list.includes(id)){if(list.length>=5){const pool=t.gearRules.pool(s.gear.weapon[0],c.job,4);let n=list.findLastIndex(k=>!pool.includes(k));if(n<0)n=list.length-1;list.splice(n,1)}list.unshift(id)}
          ctx.raidCustom[key]={skills:list,focus:id};
        }
        try{
          const a=rankedFlow(ctx,c,j,mode,s,true),b=alignFocusJewels(ctx,c,bindKit(ctx,c,a,j.id,mode),mode);
          const pairs=Object.fromEntries(Object.keys(c.equipped).map(slot=>[slot,recommendedJewelsForSlot(b,mode,slot,t.skillJewels)]));
          check(c,j.id,mode,b,pairs,"choice/"+pick);selectRows.push({job:j.id,mode,dual,pick,focus:b.skill,pairs});
        }catch(error){if(mode!=="boss")issues.push({jid:j.id,mode,pick,dual,tag:"choice",error:error.message});else selectRows.push({job:j.id,mode,pick,unavailable:error.message})}
      }
    }
    // Actual NPC application and next-run correction on isolated complete
    // equipment sets, no game account/storage or network operations.
    for(const j0 of J)for(const [mode,stage] of [["clear","ice_dun03"],["boss","world_boss"],["raid","abyss_03"],["raid","abbey_03"]])for(const dual of mode==="raid"&&j0.id==="assassin_cross"?[false,true]:[false]){
      const j=stageBuild(dual?raidVariant(j0,1):j0,mode,stage),s=j.modes[mode],c=hero(j,mode,stage,s),ctx=contextFor(c,stage,mode);
      planTalents(ctx,j,mode,c);
      let spec;
      try{spec=bindKit(ctx,c,rankedFlow(ctx,c,j,mode,s,true),j.id,mode)}
      catch(error){issues.push({jid:j.id,mode,stage,dual,tag:"NPC setup",error:error.message});continue}
      for(const [slot,uid] of Object.entries(c.equipped)){
        const item=c.inventory.find(i=>i.uid===uid),id=spec.slotAffixes?.[slot]?.[0]||spec.gearSkill;
        item.affixes=[{stat:"cd",value:.04},id==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:id,value:.2}];
      }
      let account={jewels:{},dust:0,kafra:0};
      for(const a of ["str","agi","vit","int","dex","luk"])account.jewels["g."+a+".4"]=80;
      for(const a of ["crit","critDmg","cd","area"])account.jewels["o."+a+".4"]=80;
      for(const a of ["dr","hp","regen"])account.jewels["b."+a+".4"]=80;
      for(const [id,r] of Object.entries(data.jobs[j.id])){
        if(r.dmg)account.jewels["r."+id+".4"]=30;
        for(const util of r.utils)account.jewels["y."+id+"."+util+".4"]=30;
      }
      const api={...ctx,legendaryOnly:true,isOwner:true,makeOwnerItem:()=>null,unequipHolder:()=>null,equipItem:(h,uid,slot)=>{h.equipped[slot]=uid},
        unsocketCard:t.Xu,socketCard:t.vb,readAccount:()=>account,saveCharacterWithStash:(h,a)=>{account=a},keyFor:k=>k,cardName:t.jt,
        raidVariant:mode==="raid"&&j.id==="assassin_cross"?Number(dual):undefined,confirmedHands:mode==="raid"&&j.id==="assassin_cross"?Number(dual):undefined,raidWeapon:mode==="raid"&&j.id==="assassin_cross"?(dual?"dual":"katar"):undefined};
      try{
        const res=applyBuiltInLoadout(api,j,mode,c);
        const pairs=Object.fromEntries(Object.entries(c.equipped).map(([slot,uid])=>[slot,c.inventory.find(x=>x.uid===uid).jewels.slice(0,2)]));
        const a=check(c,j.id,mode,res.flow,pairs,"NPC/"+stage);
        // Seed one incorrect gem from another skill in the main hand.
        const main=c.inventory.find(x=>x.uid===c.equipped.weapon),old=main.jewels[0],bad=old==="r.bash.4"?"r.fire_wall.4":"r.bash.4";
        account.jewels[old]=(account.jewels[old]||0)+1;main.jewels[0]=bad;
        const plan={stage,focus:res.flow.skill,deity:res.flow.deity,skills:res.flow.skillIds.slice(),editedSkills:false};
        const trace={};
        const swapped=adjustTrainingSockets({...api,session:{id:c.id,plan,flowLast:{skills:plan.skills,focus:plan.focus,deity:plan.deity}},trace},c,stage,mode==="raid"?{raid:3,pace:1}:{easy:0,pace:1},mode==="raid");
        const final=alignFocusJewels({...api,session:{plan}},c,{...res.flow,...trace.spec,skill:plan.focus,skillIds:plan.skills},mode);
        const actual=Object.fromEntries(Object.entries(c.equipped).map(([slot,uid])=>[slot,c.inventory.find(x=>x.uid===uid).jewels.slice(0,2)]));
        const b=check(c,j.id,mode,final,actual,"LeiJi/"+stage);
        if(actual.weapon[0]===bad||!(account.jewels[bad]>0))issues.push({jid:j.id,mode,stage,dual,tag:"LeiJi old gem",swapped,note:trace.note,actual:actual.weapon,bad});
        applyRows.push({job:j.id,mode,stage,dual,npcFocus:res.flow.skill,leijiFocus:plan.focus,swapped,npc:pairs,leiji:actual,npcIssues:a,leijiIssues:b});
        console.log("GEM "+applyRows.length+" "+j.id+"/"+mode+"/"+stage+"/"+dual+" "+JSON.stringify({npc:res.flow.skill,leiji:plan.focus,swapped,issues:a.length+b.length,note:trace.note}));
      }catch(error){issues.push({jid:j.id,mode,stage,dual,tag:"apply",error:String(error.stack||error)});console.log("GEM failure "+j.id+"/"+mode+" "+error.message)}
    }
    return {rows,selectRows,applyRows,issues};
  },{data,examples});
  if(process.env.RO_GEM_AUDIT_OUTPUT)fs.writeFileSync(process.env.RO_GEM_AUDIT_OUTPUT,JSON.stringify(report,null,2));
  console.log(JSON.stringify({staticProfiles:report.rows.length,choices:report.selectRows.length,applied:report.applyRows.length,issues:report.issues,errors}));
  assert.equal(report.rows.length,70);
  assert.equal(report.issues.length,0);
  assert.equal(report.applyRows.length,70);
  assert.deepEqual(errors,[]);
  const website=await context.newPage(),guideErrors=[];website.on("pageerror",e=>guideErrors.push(e.message));
  await website.goto(url+"builds.html",{waitUntil:"domcontentloaded"});
  await website.locator("[data-jump=sniper]").click();await website.locator("[data-mode=clear]").click();
  await website.locator("[data-ai-gem-focus]").waitFor();
  assert.match(await website.locator("[data-ai-gem-focus]").innerText(),/幻影箭/);
  await website.locator("[data-job=ninja]").click();
  assert.match(await website.locator("[data-socket-review]").innerText(),/上游尚無此技能寶石配方/);
  assert.match(await website.locator("[data-socket-review]").innerText(),/綠 · DEX/);
  assert.deepEqual(guideErrors,[]);
}finally{await browser?.close();server.kill()}
