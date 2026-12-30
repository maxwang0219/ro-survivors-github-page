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
    const slotNames={weapon:"weapon",shield:"shield",head_top:"head_top",head_mid:"head_mid",head_low:"head_low",armor:"armor",garment:"garment",shoes:"shoes",acc1:"acc",acc2:"acc"};
    const acquired=new Set(t.We.filter(z=>z.tier===4).flatMap(z=>[...z.monsters,...z.minis.map(m=>m.id),z.mvp.id].flatMap(id=>(t.qi[id]||[]).map(v=>v.id))));
    const info=id=>{const x=t.Ae[id];return {id,name:t.to(id,""),slot:x.slot,wtype:x.wtype,bonus:t.wn(x.bonuses||[]).join(" · "),t4:acquired.has(id),official:official.has(id)}};
    function check(c,jid,mode,s,tag){
      const opts=t.flowSkills(c),fail=[],equip={},inactive=[];
      if(s.skill!==s.deity||!s.skillIds.includes(s.skill)||!opts.get(s.skill)?.deity||s.skillIds.some(id=>!opts.has(id)))fail.push("focus/deity/skills not unlocked");
      if(mode!=="boss"&&s.skillIds.some(id=>!compatibleWaveSkill({skillRegistry:t.we},s.skill,id)))fail.push("mixed attributes");
      const test={...c,equipped:{}};
      for(const [slot,uid] of Object.entries(c.equipped)){
        const item=c.inventory.find(i=>i.uid===uid),def=t.Ae[item.itemId],dual=slot==="shield"&&def.slot==="weapon";
        if(!official.has(item.itemId))fail.push(slot+" upstream definition mismatch "+item.itemId);
        if(!t.Ao(c,def)||!(def.slot===slotNames[slot]||dual)||!t.X5(test,uid,slot)||test.equipped[slot]!==uid)fail.push(slot+" illegal equip "+item.itemId);
        const pool=t.gearRules.pool(item.itemId,c.job,4),affix=item.affixes?.find(a=>a.stat==="skill"||a.stat==="basic"),a=affix?.stat==="basic"?"basic":affix?.skill;
        if(!affix||!pool.includes(a)||affix.value<.2||!item.affixes.some(a=>a.stat==="cd"&&a.value>=.04))fail.push(slot+" illegal affix "+a);
        if(a!=="basic"&&!s.skillIds.includes(a))inactive.push({slot,affix:a,available:pool.filter(id=>s.skillIds.includes(id))});
        const expected=pool.includes(s.skill)?s.skill:s.skillIds.find(id=>pool.includes(id));
        if(expected&&a!==expected)fail.push(slot+" expected "+expected+" got "+a);
        equip[slot]={...info(item.itemId),affix:a,expected:expected||"no selected affix",tier:item.tier,quality:item.quality};
      }
      if(JSON.stringify(test.equipped)!==JSON.stringify(c.equipped))fail.push("equip conflict");
      if(fail.length)issues.push({tag,jid,mode,focus:s.skill,fail});
      return {equip,fail,inactive};
    }
    function outfitRank(c,j,mode,s,ctx){
      const effective=waveAttributes(ctx,j.id,mode,s),base=t.K5(c);
      const profile=scoringProfile(mode,ctx.scoringParty,null),power=skillPower(ctx,s.skill);
      const metric=x=>equipmentFocusValue(ctx,x,effective,mode,profile,j.id);
      const baseMetric=metric(base),oldScore=baseMetric.value,rankings={};let evaluated=0;
      for(const [slot,uid] of Object.entries(c.equipped)){
        const old=c.inventory.find(x=>x.uid===uid),oldDef=t.Ae[old.itemId],ranked=[];
        // No change of weapon type/hand layout or user's dual-dagger binding.
        for(const def of Object.values(t.Ae)){
          if(def.id===old.itemId||!official.has(def.id)||!acquired.has(def.id)||def.slot!==oldDef.slot)continue;
          if(def.slot==="weapon"&&(def.wtype!==oldDef.wtype||t.Vo(def)!==t.Vo(oldDef)||j.id==="assassin_cross"&&oldDef.wtype==="단검"))continue;
          if(!t.Ao(c,def)||t.ig(def.id,5)!==old.cards.length)continue;
          const pool=t.gearRules.pool(def.id,c.job,4),aid=pool.includes(s.skill)?s.skill:s.skillIds.find(id=>pool.includes(id));
          const oldAff=old.affixes.find(a=>a.stat==="skill"||a.stat==="basic");
          if(!pool.includes(oldAff?.stat==="basic"?"basic":oldAff?.skill))continue;
          const next={...old,itemId:def.id,uid:"candidate-"+slot+"-"+def.id},trial={...c,equipped:{...c.equipped},inventory:c.inventory.concat(next)};
          delete trial.equipped[slot];
          if(!t.X5(trial,next.uid,slot)||trial.equipped[slot]!==next.uid||Object.entries(c.equipped).some(([k,v])=>k!==slot&&trial.equipped[k]!==v))continue;
          const options=t.flowSkills(trial);
          if(!s.skillIds.every(id=>options.has(id))||!options.get(s.skill)?.deity)continue;
          const stats=t.K5(trial),rating=metric(stats);if(!rating)continue;const gain=rating.value-oldScore; evaluated++;
          ranked.push({...info(def.id),gain:100*Math.expm1(gain),hp:stats.maxHp/base.maxHp,life:rating.life/baseMetric.life,dr:stats.damageReduction,
            attack:attackPower(stats,power),haste:stats.haste,area:stats.areaMult,crit:stats.critChance,cast:stats.castSpeed});
        }
        ranked.sort((a,b)=>b.gain-a.gain);
        rankings[slot]={current:info(old.itemId),candidates:ranked.length,top:ranked.slice(0,4),safe:ranked.filter(x=>x.hp>=.95&&x.life>=.95&&x.gain>1).slice(0,3)};
      }
      return {evaluated,base:{score:oldScore,maxHp:base.maxHp,life:baseMetric.life,power,attack:attackPower(base,power),haste:base.haste,area:base.areaMult,crit:base.critChance,dr:base.damageReduction,cast:base.castSpeed},rankings};
    }
    for(const j0 of J)for(const [mode,stage] of [["clear","ice_dun03"],["boss","world_boss"],["raid","abyss_03"],["raid","abbey_03"]])for(const dual of mode==="raid"&&j0.id==="assassin_cross"?[false,true]:[false]){
      const j=stageBuild(dual?raidVariant(j0,1):j0,mode,stage),s=j.modes[mode],c=hero(j,mode,stage,s),ctx=contextFor(c,stage,mode);
      planTalents(ctx,j,mode,c);
      const bound=bindKit(ctx,c,s,j.id,mode),pairs=Object.fromEntries(Object.keys(c.equipped).map(slot=>[slot,recommendedJewelsForSlot(bound,mode,slot,t.skillJewels)]));
      for(const [slot,uid] of Object.entries(c.equipped)){
        const item=c.inventory.find(x=>x.uid===uid),id=bound.slotAffixes[slot][0];item.affixes=[{stat:"cd",value:.04},id==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:id,value:.2}];item.jewels=pairs[slot];
      }
      const checked=check(c,j.id,mode,bound,"guide/"+stage);
      rows.push({job:j.id,mode,stage,dual,focus:bound.skill,deity:bound.deity,skills:bound.skillIds,...checked,rank:outfitRank(c,j,mode,bound,ctx)});
      console.log("GEM guide "+rows.length+" "+j.id+"/"+mode+"/"+stage+" "+JSON.stringify({focus:bound.skill,fail:checked.fail,eval:rows.at(-1).rank.evaluated}));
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
          for(const [slot,uid] of Object.entries(c.equipped)){const item=c.inventory.find(x=>x.uid===uid),id=b.slotAffixes[slot][0];item.affixes=[{stat:"cd",value:.04},id==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill:id,value:.2}];item.jewels=pairs[slot]}
          const checked=check(c,j.id,mode,b,"choice/"+pick);selectRows.push({job:j.id,mode,dual,pick,focus:b.skill,deity:b.deity,skills:b.skillIds,...checked});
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
      for(const [id,r] of Object.entries(recipes.jobs[j.id])){
        if(r.dmg)account.jewels["r."+id+".4"]=30;
        for(const util of r.utils)account.jewels["y."+id+"."+util+".4"]=30;
      }
      const api={...ctx,legendaryOnly:true,isOwner:true,makeOwnerItem:()=>null,unequipHolder:()=>null,equipItem:t.X5,
        unsocketCard:t.Xu,socketCard:t.vb,readAccount:()=>account,saveCharacterWithStash:(h,a)=>{account=a},keyFor:k=>k,cardName:t.jt,
        raidVariant:mode==="raid"&&j.id==="assassin_cross"?Number(dual):undefined,confirmedHands:mode==="raid"&&j.id==="assassin_cross"?Number(dual):undefined,raidWeapon:mode==="raid"&&j.id==="assassin_cross"?(dual?"dual":"katar"):undefined};
      try{
        const res=applyBuiltInLoadout(api,j,mode,c);
        const baselineMetric=equipmentFocusValue(ctx,t.K5(c),res.flow,mode,scoringProfile(mode,null,null),j.id);
        const initial=structuredClone(c),lockedUid=c.equipped.head_low;
        // An actual owned alternative inventory: match slot/type, card count,
        // affix tier and cooldown. No generated items in production review.
        for(const [slot,uid] of Object.entries(c.equipped)){
          const old=c.inventory.find(x=>x.uid===uid),def=t.Ae[old.itemId],wanted=res.flow.slotAffixes?.[slot]?.[0];
          if(!wanted)continue;
          for(const id of acquired){
            const d=t.Ae[id];if(id===old.itemId||!official.has(id)||!d||d.slot!==def.slot||
              d.slot==="weapon"&&(d.wtype!==def.wtype||t.Vo(d)!==t.Vo(def))||
              !t.Ao(c,d)||t.ig(id,5)!==old.cards.length||!t.gearRules.pool(id,c.job,4).includes(wanted))continue;
            const it={...old,uid:"audit-alt-"+slot+"-"+id,itemId:id,cards:old.cards.map(()=>null),jewels:old.jewels.map(()=>null)};
            c.inventory.push(it);
          }
        }
        // Explicit lock must survive both automatic entry points.
        const locked=c.inventory.find(x=>x.uid===lockedUid);if(locked)locked.locked=true;
        const inventoryBefore=c.inventory.length;
        const reviewed=structuredClone(c);
        const gearReview=reviewManagedEquipment(api,reviewed,j.id,mode,res.flow,scoringProfile(mode,null,null),null);
        const afterMetric=equipmentFocusValue(ctx,t.K5(reviewed),res.flow,mode,scoringProfile(mode,null,null),j.id);
        if(reviewed.equipped.head_low!==lockedUid||reviewed.inventory.length!==inventoryBefore||afterMetric.life<baselineMetric.life*.95-1e-8||
          afterMetric.hp<baselineMetric.hp*.95-1e-8||afterMetric.value<baselineMetric.value-1e-8)
           issues.push({tag:"owned gear safety",jid:j.id,mode,stage,dual});
        // NPC with complete owned alternative pool; the actual second apply
        // calls the same final review, not directly injecting the result.
        const npc2=applyBuiltInLoadout(api,j,mode,c);


        const pairs=Object.fromEntries(Object.entries(c.equipped).map(([slot,uid])=>[slot,c.inventory.find(x=>x.uid===uid).jewels.slice(0,2)]));
        const a=check(c,j.id,mode,npc2.flow,"NPC/"+stage);
        // Restore the first actual outfit, carrying identical current sockets
        // back to those exact UIDs. Thus LeiJi encounters a genuine available
        // better owned item rather than the already optimized NPC result.
        for(const [slot,uid] of Object.entries(initial.equipped)){
          const now=c.equipped[slot];if(now===uid)continue;
          const worn=c.inventory.find(x=>x.uid===now),old=c.inventory.find(x=>x.uid===uid);
          if(!worn||!old||old.cards.some(Boolean)||old.jewels?.some(Boolean))throw Error("audit restore occupied "+slot);
          old.cards=worn.cards.slice();old.jewels=worn.jewels.slice();
          worn.cards=worn.cards.map(()=>null);worn.jewels=worn.jewels.map(()=>null);c.equipped[slot]=uid;
        }
        const beforeLeiji=structuredClone(c.equipped);
        // Seed one incorrect gem from another skill in the main hand.
        const main=c.inventory.find(x=>x.uid===c.equipped.weapon),old=main.jewels[0],bad=old==="r.bash.4"?"r.fire_wall.4":"r.bash.4";
        account.jewels[old]=(account.jewels[old]||0)+1;main.jewels[0]=bad;
        const plan={stage,focus:res.flow.skill,deity:res.flow.deity,skills:res.flow.skillIds.slice(),editedSkills:false};
        const trace={};
        const swapped=adjustTrainingSockets({...api,session:{id:c.id,plan,flowLast:{skills:plan.skills,focus:plan.focus,deity:plan.deity}},trace},c,stage,mode==="raid"?{raid:3,pace:1}:{easy:0,pace:1},mode==="raid");
        const final=alignFocusJewels({...api,session:{plan}},c,{...res.flow,...trace.spec,skill:plan.focus,skillIds:plan.skills},mode);
        const actual=Object.fromEntries(Object.entries(c.equipped).map(([slot,uid])=>[slot,c.inventory.find(x=>x.uid===uid).jewels.slice(0,2)]));
        const b=check(c,j.id,mode,final,"LeiJi/"+stage);
        if(actual.weapon[0]===bad||!(account.jewels[bad]>0))issues.push({jid:j.id,mode,stage,dual,tag:"LeiJi old gem",swapped,note:trace.note,actual:actual.weapon,bad});
        applyRows.push({job:j.id,mode,stage,dual,npcFocus:res.flow.skill,leijiFocus:plan.focus,swapped,npc:a,leiji:b,npcDeity:res.flow.deity,leijiDeity:plan.deity,npcSkills:res.flow.skillIds,leijiSkills:plan.skills,gearReview,baselineMetric,afterMetric,npcNote:npc2.cardNote,leijiNote:trace.note,leijiChanged:Object.keys(beforeLeiji).filter(k=>beforeLeiji[k]!==c.equipped[k]),initialGear:initial.equipped});
        console.log("GEM "+applyRows.length+" "+j.id+"/"+mode+"/"+stage+"/"+dual+" "+JSON.stringify({npc:res.flow.skill,leiji:plan.focus,swapped,issues:a.fail.length+b.fail.length,note:trace.note}));
      }catch(error){issues.push({jid:j.id,mode,stage,dual,tag:"apply",error:String(error.stack||error)});console.log("GEM failure "+j.id+"/"+mode+" "+error.message)}
    }
    return {rows,selectRows,applyRows,issues};
  },{data,examples,recipes});
  if(process.env.RO_EQUIPMENT_AUDIT_OUTPUT)fs.writeFileSync(process.env.RO_EQUIPMENT_AUDIT_OUTPUT,JSON.stringify(report,null,2));
  console.log(JSON.stringify({staticProfiles:report.rows.length,choices:report.selectRows.length,applied:report.applyRows.length,issues:report.issues,errors}));
  assert.equal(report.rows.length,70);
  assert.equal(report.issues.length,0);
  assert.equal(report.applyRows.length,70);
  assert.deepEqual(errors,[]);
  assert.ok(report.applyRows.some(x=>x.npcNote.includes("全身裝備依")));
  assert.ok(report.applyRows.some(x=>x.leijiChanged.length&&x.leijiNote.includes("全身裝備依")));
  const website=await context.newPage(),guideErrors=[];website.on("pageerror",e=>guideErrors.push(e.message));
  await website.goto(url+"builds.html",{waitUntil:"domcontentloaded"});
  await website.locator("[data-jump=creator]").click();await website.locator("[data-mode=clear]").click();
  const section=website.locator("[data-equipment-focus-audit]");await section.waitFor();
  assert.match(await section.innerText(),/強酸火煙瓶/);
  await section.locator("details").first().locator("summary").click();
  assert.match(await section.innerText(),/上游合法備用（不生效）/);
  await website.locator("[data-job=assassin_cross]").click();
  assert.match(await section.innerText(),/毒刃/);
  assert.deepEqual(guideErrors,[]);
}finally{await browser?.close();server.kill()}
