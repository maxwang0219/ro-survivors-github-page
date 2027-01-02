import {canonicalStockSkill,exactVerifiedStock,verifiedItemSkills} from "./verified-stock.js";
import {retireMixedFlow} from './cloud-profile.js';
import {requestManualLeijiAdviceSync} from "./standalone-leiji-advice-sync.js";
import {localRunBuild,localRunTeamBuild,teamBuildSignature,localLearningEvidence,localMvpEvidenceStage} from "./standalone-local-learning.js";
try{retireMixedFlow(globalThis.localStorage)}catch{}
// Custom published edition. Portable exports remain separate from cloud preferences.
import { skillDamageFactor as squadDamageFactor } from "./standalone-skill-damage.js";
import { LOADOUT_JOBS } from "./standalone-loadout-data.js";
import { STRICT_SKILL_ROLL } from "./reward-order.js";

const loadoutGearSkills=new Map();
for(const job of LOADOUT_JOBS){
  for(const mode of Object.values(job.modes||{})){
    for(const ids of Object.values(mode.gear||{})){
      for(const id of ids||[]){
        if(!loadoutGearSkills.has(id))loadoutGearSkills.set(id,new Set());
        if(mode.skill)loadoutGearSkills.get(id).add(mode.skill);
        if(mode.gearSkill)loadoutGearSkills.get(id).add(mode.gearSkill);
      }
    }
  }
}

const $=id=>document.getElementById(id);
const fmt=n=>Number(n).toLocaleString("zh-TW",{maximumFractionDigits:2});
const pct=n=>fmt(n*100)+"%";
const key="ro.custom.tools.v1.";
export function readPref(k, fallback={}) {
  try { return JSON.parse(localStorage.getItem(key+k)) ?? fallback; } catch {return fallback}
}
export function writePref(k,v){
  try {
    const text=JSON.stringify(v);
    if(localStorage.getItem(key+k)!==text)localStorage.setItem(key+k,text);
    return true;
  } catch {return false}
}
// Record only the active party, never the full editor roster or character names.
export function scoreParty(config){
  const count=config?.enabled?Math.max(1,Math.min(5,Math.trunc(config.count)||1)):1;
  const members=(Array.isArray(config?.members)?config.members:[]).slice(0,count-1).filter(Boolean);
  const tank=config?.stance===true;
  const key=members.map(r=>[r.job,r.role,r.stance?1:0].join("/")).sort().join(",");
  return {count,members,tank,key:(tank?"T:":"")+key};
}
export function trainingLearningEnabled(){return readPref("learning",true)!==false}
function el(tag,parent,text,cls){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!=null)node.textContent=text;
  parent?.append(node);return node;
}
const note=(p,t)=>el("p",p,t,"pt-note");
function btn(p,text,fn,active=false){
  const b=el("button",p,text,"inv-chip"+(active?" active":""));b.type="button";b.onclick=fn;return b;
}
function popup(title){
  const box=el("dialog",document.body,null,"pt-modal"),top=el("header",box);
  el("strong",top,title);btn(top,"關閉",()=>box.close());
  const body=el("section",box);box.onclose=()=>box.remove();box.showModal();
  return {body,close:()=>box.close()};
}
const saleLevels=[15,16,17,18,19,20];
export function saleThreshold(){
  const value=readPref("stageSale",STRICT_SKILL_ROLL);
  return saleLevels.includes(value)?value:STRICT_SKILL_ROLL;
}
function stageSaleSettings(body){
  const block=el("div",body,null,"pt-block");
  el("b",block,"關卡自動出售 · 保留技能下限");
  const row=el("div",block,null,"pt-wrap");
  row.style.display="grid";
  row.style.gridTemplateColumns="repeat(3,minmax(0,1fr))";
  row.setAttribute("role","group");
  row.setAttribute("aria-label","保留技能下限");
  let saved=saleThreshold(),draft=saved;
  const buttons=saleLevels.map(level=>btn(row,level+"%",()=>{draft=level;render()}));
  const message=note(block,"");
  message.setAttribute("aria-live","polite");
  const actions=el("div",block,null,"pt-wrap");
  const save=btn(actions,"儲存門檻",()=>{
    if(!writePref("stageSale",draft)){
      message.textContent="儲存失敗，請檢查本機可用空間。";
      return;
    }
    saved=draft;
    render("已儲存。");
  },true);
  btn(actions,"恢復預設",()=>{draft=STRICT_SKILL_ROLL;render()});
  note(block,"門檻隨雲端同步，適用各角色新取得的關卡裝備。百分比門檻不處理無技能裝備。「各部位門檻及保留」可設定只保留 T4 聖物。");
  function render(prefix=""){
    buttons.forEach((b,i)=>{
      const on=saleLevels[i]===draft;
      b.classList.toggle("active",on);
      b.setAttribute("aria-pressed",String(on));
    });
    save.disabled=draft===saved;
    message.textContent=prefix+(save.disabled?"目前":"尚未儲存，目前 "+saved+"%。變更後")+"保留 "+draft+"% 以上，最高技能低於 "+draft+"% 自動出售。";
  }
  render();
}

const attrs={str:"STR",vit:"VIT",agi:"AGI",int:"INT",dex:"DEX",luk:"LUK",cd:"冷卻",flee:"迴避",crit:"爆擊",area:"範圍",pierce:"貫穿",armor:"護甲",discovery:"尋寶",spd:"移速",hp:"HP",basic:"普攻"};
const fixed={str:1,agi:1,int:1,vit:1,dex:1,luk:1,cd:.01,flee:.01,crit:.01,area:.01,pierce:.01,armor:.4,discovery:.03,spd:.01,hp:5,basic:.05};
const skillRolls=i=>i?.unid?[]:(i?.affixes??[]).filter(a=>a.stat==="skill"&&a.skill);
export function rank(item){
  const v=Math.max(0,...skillRolls(item).map(x=>x.value));
  return v>=.20?"👑":v>=.19?"⭐":"";
}
function protectedJewel(key){
  if(!key)return false;
  // Unknown socket data stays protected. The last segment is the quality.
  return typeof key!=="string" || !/^(?:[rgob]\.[^.]+|y\.[^.]+\.[^.]+)\.[0-3]$/.test(key);
}
export function protectedGear(item){
  return !!(favorite(item.uid)||matchesKeep(item)||loadoutProtected(item)||item.safe || item.locked || item.cardLocked || item.jewelLocked || item.socketLocked || item.refine>0 || item.jewels?.some(protectedJewel) ||
    (item.tier===4 && item.quality===5 && rank(item)==="👑"));
}
export function passes(item,filters){
  if(!filters.length)return true;
  if(item.unid)return false;
  return filters.every(k=>{
    if(k==="no_card")return !item.cards?.some(Boolean);
    if(k==="has_card")return !!item.cards?.some(Boolean);
    if(k==="no_jewel")return !item.jewels?.some(Boolean);
    if(k==="has_jewel")return !!item.jewels?.some(Boolean);
    return item.affixes?.some(x=>x.stat===k||(k==="flee"&&x.stat==="dodge"));
  });
}
export function saleMatches(item,quality,tier,below,opts={}){
  if(protectedGear(item)||item.owner||item.cards?.some(Boolean))return false;
  if(item.unid&&!opts.unid)return false;
  const rolls=skillRolls(item);
  if(item.unid)return (quality===""||(item.quality??0)===+quality)&&(!tier||item.tier===+tier);
  return (quality===""||(item.quality??0)===+quality)&&(!tier||item.tier===+tier)&&
    (!below||(opts.noSkill&&rolls.length===0)||(rolls.length>0&&rolls.every(x=>x.value>0&&x.value<below/100-Number.EPSILON)));
}
function select(parent,title,entries,value){
  const label=el("label",parent,title+" "),s=el("select",label);
  for(const [v,t] of entries)s.add(new Option(t,v));
  if(value!=null)s.value=value;
  return s;
}
const statRows={atk:"近戰 ATK",atkRanged:"遠程 ATK",matk:"MATK",maxHp:"HP",def:"DEF",armor:"護甲",str:"STR",agi:"AGI",vit:"VIT",int:"INT",dex:"DEX",luk:"LUK",haste:"冷卻",critChance:"爆擊",critMult:"爆傷",doubleChance:"雙重詠唱",flee:"迴避",damageReduction:"減傷",damageMult:"傷害",bossEliteMult:"首領傷害",areaMult:"範圍",discovery:"尋寶",speedMult:"移速"};
const asPct=["critChance","critMult","doubleChance","flee","damageReduction","damageMult","bossEliteMult","areaMult","discovery","speedMult"];
export function overflow(stats){
  return Object.entries({critChance:["爆擊",1],doubleChance:["雙重詠唱",1],damageReduction:["常駐減傷",.6],flee:["常駐迴避",.5],stunChance:["擊暈",1]}).flatMap(([k,[n,v]])=>stats[k]>=v?[n+" 已達 "+pct(v)+(stats[k]>v?"，超出 "+pct(stats[k]-v):"")]:[]);
}
export function duplicates(items,keep,blocked,score){
  if(!Number.isInteger(keep)||keep<1||keep>5)return [];
  const groups=new Map();
  for(const item of new Map(items.map(i=>[i.uid,i])).values()){
    if(!item.uid||item.unid||item.owner||!skillRolls(item).length||item.affixes.some(a=>!Number.isFinite(a.value)))continue;
    const key=JSON.stringify([item.itemId,item.tier,item.quality,item.cards?.length,
      item.affixes.map(a=>[a.stat,a.skill||""]).sort()]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  const result=[];
  for(const rows of groups.values()){
    if(rows.length<=keep)continue;
    const best=i=>Math.max(...skillRolls(i).map(a=>a.value));
    rows.sort((a,b)=>best(b)-best(a)||score(b)-score(a));
    for(const i of rows.slice(keep))if(!blocked.has(i.uid)&&saleMatches(i,"","",0)&&!i.jewels?.some(Boolean))result.push(i);
  }
  return result;
}
export function planSnapshot(c){
  const fitted=[];
  for(const uid of Object.values(c.equipped).filter(Boolean)){
    const i=c.inventory.find(x=>x.uid===uid);
    if(!i)throw Error("配裝缺件");
    fitted.push({uid,itemId:i.itemId,cards:[...i.cards],jewels:[...(i.jewels||[])]});
  }
  return {gear:{...c.equipped},fitted};
}
export function fitPlan(stash,gear,fitted,rules){
  const inventory=stash.inventory.slice(),cards={...stash.cards},jewels={...stash.jewels};
  const need=new Set(Object.values(gear).filter(Boolean));
  function change(pool,key,amount){
    if(key==null)return;
    const n=(pool[key]??0)+amount;
    if(!Number.isSafeInteger(n)||n<0)throw Error("卡片或寶石不足，請確認是否裝在其他裝備上。");
    if(n)pool[key]=n;else delete pool[key];
  }
  for(const row of fitted){
    const idx=inventory.findIndex(i=>i.uid===row.uid),i=inventory[idx];
    if(!i||!need.delete(row.uid)||i.itemId!==row.itemId||i.unid||row.cards.length!==i.cards.length||
       row.jewels.length>rules.holes(i))throw Error("裝備或插槽已變更。");
    for(const key of i.cards)change(cards,key,1);
    for(const key of i.jewels||[])change(jewels,key,1);
    inventory[idx]={...i,cards:[...row.cards],jewels:[...row.jewels]};
  }
  if(need.size)throw Error("套組不完整。");
  for(const row of fitted){
    for(const key of row.cards){
      if(key!=null&&!rules.card(row.itemId,key))throw Error("卡片位置不符。");
      change(cards,key,-1);
    }
    for(const key of row.jewels){
      if(key!=null&&!rules.gem(row.itemId,key))throw Error("寶石位置不符。");
      change(jewels,key,-1);
    }
  }
  return {...stash,inventory,cards,jewels};
}
export function makeTools(api){
  function ratings(p,item){
    if(item.unid)return;
    const list=item.affixes??[];
    if(!list.length)return;
    const panel=el("div",p,null,"pt-ratings");
    for (const x of list){
      const skill=x.stat==="skill",limit=skill ? .20:fixed[x.stat]*api.tier(item);
      if(!Number.isFinite(limit))continue;
      const text=skill?api.skill(x.skill):attrs[x.stat];
      const format=skill||fixed[x.stat]<.1?pct:fmt;
      el("div",panel,(skill?rank(item):"")+text+"　"+format(x.value)+" / "+format(limit)+(skill?" 上限":" 固定"));
    }
  }
  function comparison(p,c,item,slots){
    const panel=el("div",p,null,"pt-comparison");
    ratings(panel,item);if(!item.unid)note(panel,"本職智慧評分 "+fmt(smartScore(item,api.score(item,c),api.skills(c))));
    if(!item.unid&&(slots.length||api.equipped(c,item.uid)))btn(panel,"卡片／寶石替換試算",()=>simulateFit(c,item,slots,api));
    if(protectedGear(item)&&!item.safe)note(panel,"保護中 · 收藏、保留規則、更換裝備員流派、T4 聖物皇冠、精煉或傳說寶石");
    if(!slots.length||item.unid)return;
    for(const slot of slots){
      const copy={...c,equipped:{...c.equipped}};
      if(!api.equip(copy,item.uid,slot))continue;
      const old=c.inventory.find(i=>i.uid===c.equipped[slot]),before=api.stats(c),after=api.stats(copy);
      const details=el("details",panel);details.open=slot===slots[0];
      el("summary",details,"換下 "+(old?api.name(old):"空欄位")+" · 能力比較");
      const table=el("div",details,null,"pt-table");
      function diff(label,v,w,f){
        if(!Number.isFinite(v+w)||Math.abs(w-v)<1e-7)return;
        el("span",table,label);el("span",table,f(v)+" → "+f(w));el("b",table,(w>v?"+":"")+f(w-v),w>v?"pt-good":"pt-bad");
      }
      for(const [k,n] of Object.entries(statRows))diff(n,before[k],after[k],asPct.includes(k)?pct:fmt);
      const left=api.mods(c),right=api.mods(copy);
      for(const id of new Set([...Object.keys(left),...Object.keys(right)])){
        diff(api.skill(id),left[id]?.dmg||0,right[id]?.dmg||0,pct);
      }
      if(!table.children.length)note(details,"主要能力相同");
      for(const line of overflow(after))el("div",details,line,"pt-bad");
      const options=[...new Set([...skillRolls(item).map(x=>x.skill),...skillRolls(old).map(x=>x.skill),...api.skills(c)])].filter(id=>api.skillsDB[id]?.create);
      if(!options.length)continue;
      const s=select(details,"技能試算",options.map(id=>[id,api.skill(id)])),out=note(details,"");
      function update(){
        const id=s.value,skill=api.skillsDB[id],tags=skill.tags||[];
        let cd;try {cd=skill.create().cooldown()}catch{}
        if(!(cd>0)||["buff","control","orbit"].includes(skill.type)){out.textContent="這個技能無法以固定冷卻估算。";return}
        const field=tags.includes("magic")||tags.includes("magical")?"powerMagic":tags.includes("ranged")?"powerRanged":"powerMelee";
        const model=(stats,mods)=>{
          const mod=mods[id]??{},secs=cd*api.haste(stats.haste)*Math.max(.01,1-(mod.cd||0));
          const hit=100*stats[field]*stats.damageMult*(1+(mod.dmg||0));
          return [hit,secs,hit/secs];
        };
        const [x,y,z]=model(before,left),[u,v,w]=model(after,right);
        out.textContent="單擊 "+fmt(x)+" → "+fmt(u)+" · 冷卻 "+fmt(y)+" → "+fmt(v)+" 秒 · 估算 DPS "+fmt(z)+" → "+fmt(w)+"。以初階技能單次基傷 100 試算，未計詠唱、多段、爆擊和敵方防禦。";
      }
      s.onchange=update;update();
    }
  }
  function study(c,applyTalent){
    const {body,close}=popup("角色養成");
    const ids=api.allowed(c);
    const limits={readCaps:true},stats=api.stats(c,limits),mods=api.mods(c);
    const alertLines=overflow({...stats,...limits});
    el("b",body,"裝備分析 · 目前配置");
    const power=Math.max(stats.powerMelee||0,stats.powerMagic||0,stats.powerRanged||0);
    const output=100*power*stats.damageMult/api.haste(stats.haste);
    const tiles=el("div",body,null,"sr-grid");
    for(const [k,v] of [["清怪輸出指數",output*(stats.areaMult||1)],["頭目輸出指數",output*(stats.bossEliteMult||1)],["有效生命估算",stats.maxHp/(1-stats.damageReduction)/(1-stats.flee)],["裝備分數",c.inventory.filter(i=>Object.values(c.equipped).includes(i.uid)).reduce((s,i)=>s+api.score(i,c),0)]]){
      el("strong",el("div",tiles,k),fmt(v));
    }
    note(body,"指數按最高攻擊倍率、傷害、冷卻及範圍或頭目倍率估算。有效生命只計減傷與迴避。");
    for(const text of alertLines)el("div",body,text,"pt-bad");
    if(!alertLines.length)note(body,"目前未偵測到常駐效果溢出。");
    btn(body,"背包卡片推薦",()=>{close();guide(c,"建議","",undefined,true)});
    const savedGear=readPref("sets."+c.id),savedTalents=readPref("skills."+c.id);
    const compare=el("details",body,null,"sr-fold");
    el("summary",compare,"毒刃／拳刃 · 套組比較");
    note(compare,"以同名配裝與天賦估算。尚未儲存的部分沿用目前設定，未套用到角色。");
    const cols=el("div",compare,null,"sr-grid");
    for(const name of ["毒刃","拳刃"]){
      const col=el("div",cols);
      el("strong",col,name);
      try{
        const hero=api.preview(c,savedGear[name],savedTalents[name]);
        const s=api.stats(hero),mods=api.mods(hero);
        const scores=api.allowed(hero).map(id=>{
          const skill=api.skillsDB[id],tags=skill.tags||[],bonus=mods[id]||{};
          let cd;try{cd=skill.create().cooldown()}catch{}
          if(!(cd>0)||["buff","control","orbit"].includes(skill.type))return null;
          const mult=tags.includes("magic")||tags.includes("magical")?s.powerMagic:tags.includes("ranged")?s.powerRanged:s.powerMelee;
          return {name:api.skill(id),dps:100*mult*s.damageMult*(1+(bonus.dmg||0))/(cd*api.haste(s.haste)*Math.max(.01,1-(bonus.cd||0)))}
        }).filter(Boolean).sort((a,b)=>b.dps-a.dps);
        const chosen=scores.find(x=>(name==="毒刃"?/毒刃/:/無影之牙|音速投擲|拳刃/).test(x.name));
        el("div",col,(savedGear[name]?"已存配裝":"目前配裝")+" · "+(savedTalents[name]?"已存配點":"目前配點"));
        el("div",col,chosen?chosen.name+" 預估 "+fmt(chosen.dps)+" DPS":"未解鎖對應技能或武器不符");
        el("div",col,"HP "+fmt(s.maxHp)+" · 迴避 "+pct(s.flee));
      }catch(e){note(col,e.message)}
    }
    if(api.trial)trialPanel(body,c,api);
    const duel=el("div",body,null,"pt-block");
    el("b",duel,"技能比較與木樁試打");
    if(ids.length){
      const options=ids.map(id=>[id,api.skill(id)]);
      const first=select(duel,"技能 A",options,ids.includes("venom_knife")?"venom_knife":ids[0]);
      const second=select(duel,"技能 B",options,ids.find(id=>id!==first.value&&/音速|無影|拳刃/.test(api.skill(id)))||ids.find(id=>id!==first.value)||first.value);
      const table=note(duel,"");
      function estimate(id){
        const def=api.skillsDB[id],tags=def.tags||[],mod=mods[id]||{};
        let cd;try{cd=def.create().cooldown()}catch{}
        if(!(cd>0)||["buff","control","orbit"].includes(def.type))return "不適用";
        const scale=tags.includes("magic")||tags.includes("magical")?stats.powerMagic:tags.includes("ranged")?stats.powerRanged:stats.powerMelee;
        return fmt(100*scale*stats.damageMult*(1+(mod.dmg||0))/(cd*api.haste(stats.haste)*Math.max(.01,1-(mod.cd||0))));
      }
      const draw=()=>table.textContent="預估 DPS　A "+estimate(first.value)+" ／ B "+estimate(second.value);
      first.onchange=second.onchange=draw;draw();
      note(duel,"估算以基傷 100、單段命中為基準。試打使用目前裝備與天賦，分別測試初階技能對固定波利木樁的輸出，不發獎勵。");
      const bar=el("div",duel,null,"pt-wrap"),out=el("div",duel),status=note(duel,"");
      for(const sec of [30,60])btn(bar,sec+" 秒試打",async()=>{
        const controls=[first,second,...bar.children];
        controls.forEach(b=>b.disabled=true);out.replaceChildren();
        try{
          for(const id of new Set([first.value,second.value])){
            status.textContent="準備試打…";
            const result=await api.simulate(c,id,sec,(time,damage)=>{
              status.textContent=api.skill(id)+" · "+fmt(time)+" / "+sec+" 秒 · "+fmt(damage)+" 傷害";
              return body.isConnected;
            });
            if(!result)return;
            el("p",out,api.skill(id)+" · "+result.hits+" 次命中 · "+fmt(result.dps)+" DPS","pt-good");
          }
          status.textContent="試打完成，含實際命中及觸發效果。";
        }catch(e){status.textContent="無法試打："+e.message}
        finally{controls.forEach(b=>b.disabled=false)}
      });
    }else note(duel,"請先裝備武器並學習攻擊技能。");
    const key="skills."+c.id,sets=readPref(key);
    const block=el("div",body,null,"pt-block");
    el("b",block,"技能與天賦配置");
    note(block,"只套用相同職業及專精的配點。更換專精請先至職業頁重置。");
    for(const label of ["清怪","打王","毒刃","拳刃","自訂"]){
      const row=el("div",block,null,"pt-wrap");el("b",row,label);
      const old=sets[label];
      btn(row,"儲存",()=>{
        if(old&&!confirm("覆蓋「"+label+"」？"))return;
        const {job,advancedJob,spec,secondarySpec,talents}=c;
        sets[label]={job,advancedJob,spec,secondarySpec,talents:{...talents},skills:ids.map(id=>api.skill(id))};
        if(!writePref(key,sets))return alert("無法儲存配置");
        close();study(c,applyTalent)
      });
      if(old){
        if(applyTalent)btn(row,"套用",()=>{if(confirm("使用「"+label+"」取代目前配點？")&&applyTalent(old))close()},true);
        note(block,old.skills.join("、")||"未學習技能")
      }
    }
  }
  function plans(c,save){
    const {body,close}=popup("配裝方案"),k="sets."+c.id,sets=readPref(k);
    note(body,"配裝包含裝備、卡片及寶石，啟用雲端後隨進度同步。缺件或材料不足時不套用。舊方案需重新儲存才會記住插槽。");
    for(const title of ["清怪","打王","生存","毒刃","拳刃","刷寶"]){
      const block=el("div",body,null,"pt-block"),snapshot=sets[title],stored=snapshot?.gear??snapshot;
      el("b",block,title);
      note(block,stored?Object.values(stored).filter(Boolean).map(id=>{const i=c.inventory.find(x=>x.uid===id);return i?api.name(i):"缺件"}).join("、")||"空裝":"尚未儲存");
      btn(block,"儲存目前配裝",()=>{
        if(stored&&!confirm("覆蓋「"+title+"」配裝？"))return;
        sets[title]=planSnapshot(c);if(!writePref(k,sets))return alert("本機空間不足");
        close();plans(c,save);
      });
      if(stored)btn(block,"套用",()=>{
        const tmp={...c,equipped:{}};
        for(const [slot,uid] of Object.entries(stored))if(uid&&!api.equip(tmp,uid,slot))return alert("裝備缺少、已被穿戴或不符合職業。");
        if(Object.entries(stored).some(([s,u])=>u&&tmp.equipped[s]!==u))return alert("裝備位置衝突");
        if(save(tmp.equipped,snapshot.fitted))close();
      },true);
    }
  }
  function inventory({hero,options,grid,apply,sell,save,visible,receipt,buyBack,applyTalent}){
    const {body,close}=popup("背包工具");
    const top=el("div",body,null,"pt-wrap");
    btn(top,options.loved?"♥ 顯示全部":"♡ 只看收藏",()=>{options.loved=!options.loved;close();apply()},options.loved);
    btn(top,"各部位門檻及保留",()=>{limits(api)});
    btn(top,"背包分析",()=>capacity(hero,api));
    btn(top,"配裝試算",()=>buildLab(hero,api,save,close));
    btn(top,"實戰紀錄及收益",()=>analytics(hero,api));
    btn(top,"版本及裝置",()=>deviceInfo());

    btn(top,"裝備願望清單",()=>wishPanel(hero,api));
    const presetRow=el("div",body,null,"pt-wrap");
    const strict=toggle(body,"嚴格保留 · T4 紅色聖物且技能 +20%",policies().strict19!==false);
    note(body,"手動關卡、遠征、節慶活動及自動練功結算時，只留 T4 紅色聖物技能 +20%；低於 +20% 或無技能的其他新掉落裝備一律出售。原有背包、劇情獎勵、卡片和材料不受影響。");
    const regular=el("div",body);
    regular.hidden=strict.checked;
    const applyPreset=(patch)=>{
      const next={slots:{},items:[],skills:[],pair:[],perfect:false,foreign:false,...policies(),...patch};
      if(!writePref("saleRules",next))return alert("設定未儲存");
      policy=next;strict.checked=next.strict19!==false;regular.hidden=strict.checked;
    };
    btn(presetRow,"極嚴（只留 T4 聖物 +20%）",()=>applyPreset({strict19:true,t4Only:true}));
    btn(presetRow,"依詞綴組合過濾",()=>applyPreset({strict19:false,t4Only:false,requirePair:Boolean(policies().pair?.length)}));
    btn(presetRow,"寬鬆練等（≥15% 保留）",()=>applyPreset({strict19:false,t4Only:false,requirePair:false}));
    strict.onchange=()=>{
      const next={slots:{},items:[],skills:[],pair:[],perfect:false,foreign:false,...policies(),strict19:strict.checked};
      if(!writePref("saleRules",next)){strict.checked=!strict.checked;alert("設定未儲存");return}
      policy=next;regular.hidden=strict.checked;
    };
    const guard=toggle(regular,"自售前保留評分高於現裝的裝備",readPref("compare."+hero.id,true));
    guard.onchange=()=>{if(!writePref("compare."+hero.id,guard.checked)){guard.checked=!guard.checked;alert("設定未儲存")}};
    note(regular,"預設開啟。比較時扣除卡片與寶石，空部位比對背包同部位最高分。符合願望一律免自售。");
    if(receipt){
      const undo=el("div",body,null,"pt-block");
      btn(undo,"買回上筆 "+receipt.items.length+" 件 · "+fmt(receipt.cost)+" 點",async()=>{
        if(confirm("原價整批買回？已退回的卡片及寶石保留在背包。")&&await buyBack(receipt))close();
      });
      note(undo,"僅限本次開啟遊戲，背包異動後失效。");
    }
    btn(body,"角色養成 · 木樁試打",()=>{close();study(hero,applyTalent)});
    stageSaleSettings(regular);
    const chosen=new Set(options.multi);
    el("b",body,"詞綴與鑲嵌交集 · 需全部符合");
    const socketRow=el("div",body,null,"pt-wrap");
    for(const [id,label] of [["no_card","未插卡"],["has_card","已插卡"],["no_jewel","未鑲寶石"],["has_jewel","已鑲寶石"]]){
      const b=btn(socketRow,label,()=>{chosen.has(id)?chosen.delete(id):chosen.add(id);b.classList.toggle("active",chosen.has(id))},chosen.has(id));
    }
    const row=el("div",body,null,"pt-wrap");
    for(const [id,label] of Object.entries(attrs)){
      const b=btn(row,label,()=>{chosen.has(id)?chosen.delete(id):chosen.add(id);b.classList.toggle("active",chosen.has(id))},chosen.has(id));
    }
    const controls=el("div",body,null,"pt-wrap");
    btn(controls,"套用篩選",()=>{options.multi=[...chosen];close();apply()},true);
    btn(controls,"勾選不符合交集出售",()=>{
      if(!chosen.size)return alert("請先選擇至少一種詞綴條件。");
      const worn=api.worn(),want=[...chosen];
      const rows=visible().filter(i=>!worn.has(i.uid)&&!protectedGear(i)&&!i.unid&&!i.owner&&!i.cards?.some(Boolean)&&!passes(i,want));
      if(!rows.length)return alert("目前篩選沒有符合條件的可出售裝備。");
      close();sell(rows);
    });
    btn(controls,"清除交集",()=>{options.multi=[];close();apply()});
    btn(controls,"配裝方案",()=>{close();plans(hero,save)});
    btn(controls,"卡片建議",()=>{close();guide(hero,"建議")});
    btn(controls,"回頂端",()=>{close();grid.scrollTop=0;grid.closest(".inv-box").scrollTop=0;grid.closest(".panel-body").scrollTop=0});
    const size=select(body,"圖示大小",[[36,"小"],[46,"中"],[56,"大"]],options.size||46);
    size.onchange=()=>{options.size=+size.value;apply()};
    note(body,"長按開啟裝備選單，詳情左右滑可換件。👑 技能達 20%（僅 T4 聖物享皇冠保護）　⭐ 19%。");
    const block=el("div",body,null,"pt-block");
    el("b",block,"快速勾選出售 · 目前篩選的所有頁");
    const keepRow=el("div",block,null,"pt-wrap");
    const keep=select(keepRow,"每組保留",[1,2,3,4,5].map(n=>[n,n+" 件"]),1);
    btn(keepRow,"勾選重複裝備",()=>{
      const skip=new Set(api.worn());
      for(const set of Object.values(readPref("sets."+hero.id)))for(const uid of Object.values(set.gear??set))skip.add(uid);
      try{
        const customRaw=localStorage.getItem("ro-survivors.loadout-custom.v1");
        const customStore=customRaw?JSON.parse(customRaw):{};
        for(const arr of Object.values(customStore))if(Array.isArray(arr))for(const preset of arr)for(const e of Object.values(preset?.equipped??{}))if(e?.uid)skip.add(e.uid);
      }catch{}
      const rows=duplicates(visible(),+keep.value,skip,i=>api.score(i,hero));
      if(!rows.length)return alert("目前篩選沒有可出售的重複裝備。");
      close();sell(rows);
    });
    note(block,"相同裝備、階級、品質、卡槽數及詞綴種類為一組。先保留技能最高者，同值比分數。排除已穿戴、受保護、本角色套組、更換裝備員自定義組合及有鑲嵌的裝備。只勾選，確認後才出售。");
    const picks=el("div",block,null,"pt-wrap");
    const q=select(picks,"品質",[["","全部"],...api.qualities.map((v,i)=>[i,v.name])]);
    const tier=select(picks,"階級",[["","全部"],...[1,2,3,4].map(v=>[v,"T"+v])]);
    const cut=select(picks,"技能低於",[["","不限"],...Array.from({length:20},(_,i)=>[i+1,(i+1)+"%"])],17);
    const extraPicks=el("div",block,null,"pt-wrap");
    const includeNoSkill=toggle(extraPicks,"包含無技能詞條",false);
    const includeUnid=toggle(extraPicks,"包含未鑑定裝備",false);
    note(block,"自動保護 T4 聖物皇冠、精煉及鑲傳說寶石的裝備。其他寶石出售時退回。快速勾選另排除插卡與專屬裝備。");
    const pick=btn(block,"",()=>{const rows=eligible();if(rows.length){close();sell(rows)}},true);
    const eligible=()=>{const worn=api.worn();return visible().filter(i=>!worn.has(i.uid)&&saleMatches(i,q.value,tier.value,+cut.value,{noSkill:includeNoSkill.checked,unid:includeUnid.checked}))};
    function count(){let n=eligible().length;pick.textContent="勾選 "+n+" 件，前往確認";pick.disabled=!n}
    q.onchange=tier.onchange=cut.onchange=includeNoSkill.onchange=includeUnid.onchange=count;count();
  }
  function guide(c,tab="查掉落",query="",jump,bagOnly=false){
    const {body,close}=popup(tab==="建議"||tab==="缺卡"?"卡片建議 · 圖鑑":"關卡手冊");
    const controls=el("div",body,null,"pt-wrap"),search=el("input",body);
    search.placeholder="搜尋名稱、編號、技能或關卡";search.value=query;
    const panel=el("div",body);
    const inserted=new Map();
    for(const gear of c.inventory)for(const card of gear.cards||[]){
      if(card)inserted.set(+card,(inserted.get(+card)||0)+1);
    }
    let selectedSlot="",showOwned=false;
    const sources=[api.gearSources(),api.cardSources()];
    const targets=new Set(readPref("targets",[])),data=readPref("runs."+c.id);
    const rows=[];
    for(const [type,defs] of [api.gear,api.cards].entries())for(const [raw,def] of Object.entries(defs)){
      const id=Number(raw),name=type?api.card(id):api.gearName(id);
      const effects=type?api.effects(def):"";
      const stages=[...new Set((sources[type].get(id)||[]).map(x=>x.stage))];
      const where=stages.map(i=>api.stages[i]?.name||"世界頭目").join("、")||
        (def.starter?"職業初始裝備":def.season?"祭典系列":id===94147?"競技場獎品":id===94148?"已過期":!type&&api.shop.includes(id)?"收藏商店":"一般關卡圖鑑未列出");
      const slot=type?def.compound:"",loose=Number(c.cards?.[id]||0),socketed=inserted.get(id)||0;
      rows.push({id,name,effects,type,where,stages,def,slot,loose,socketed,owned:loose+socketed>0,code:(type?"c":"g")+id});
    }
    const cards=rows.filter(x=>x.type&&x.id!==94148);
    const slots=[...new Set(["weapon","headgear","armor","shield","garment","shoes","accessory",...cards.map(x=>x.slot)])];
    function paint(){
      panel.replaceChildren();
      const q=search.value.trim().toLowerCase();
      [...controls.children].forEach(b=>b.classList.toggle("active",b.textContent===tab));
      if(tab==="刷寶統計"){
        note(panel,"自啟用起計算，依完成結算的場次統計，包含失敗。出現率為至少取得一件的場次比例，含自售前掉落。");
        for(const p of api.stages){
          const r=data[p.id];if(!r||!p.name.toLowerCase().includes(q))continue;
          const box=el("details",panel,null,"pt-block");el("summary",box,p.name+" · "+r.win+"/"+r.n+" 勝");
          note(box,"裝備 "+r.gear+" 件 · 卡片 "+r.card+" 張 · 自售 "+fmt(r.points)+" 點");
          for(const [k,count] of Object.entries(r.hits))note(box,(rows.find(x=>x.code===k)?.name||k)+" · "+count+" 場 / "+pct(count/r.n));
        }
        if(panel.children.length===1)note(panel,"尚無符合的結算紀錄。");
        return;
      }
      const cardMode=tab==="缺卡"||tab==="建議";
      let filtered=(cardMode?cards:rows).filter(x=>(x.name+" "+x.id+" "+x.effects+" "+x.where+" "+(x.type?api.slot(x.slot):"")).toLowerCase().includes(q));
      if(cardMode){
        const missing=tab==="缺卡";
        if(tab==="建議"&&bagOnly)filtered=filtered.filter(x=>x.loose>0);
        if(missing){
          const bar=el("div",panel,null,"pt-wrap");
          btn(bar,"只看缺卡",()=>{showOwned=false;paint()},!showOwned);
          btn(bar,"全部卡片",()=>{showOwned=true;paint()},showOwned);
          note(bar,"已收集 "+cards.filter(x=>x.owned).length+" / "+cards.length+" 種");
          if(!showOwned)filtered=filtered.filter(x=>!x.owned);
        }
        const bar=el("div",panel,null,"pt-wrap pt-card-slots");
        for(const slot of ["",...slots]){
          const count=slot?filtered.filter(x=>x.slot===slot).length:filtered.length;
          const button=btn(bar,(slot?api.slot(slot):"全部")+" "+count,()=>{selectedSlot=slot;paint()},selectedSlot===slot);
          button.dataset.slot=slot;
          button.setAttribute("aria-pressed",String(selectedSlot===slot));
        }
        if(selectedSlot)filtered=filtered.filter(x=>x.slot===selectedSlot);
      }
      if(tab==="追蹤")filtered=filtered.filter(x=>targets.has(x.code));
      if(tab==="建議"){
        btn(panel,bagOnly?"顯示所有推薦":"只看背包可用",()=>{bagOnly=!bagOnly;paint()});
        note(panel,"各部位依職業與技能關聯排序。背包模式優先顯示有空槽的裝備，特殊效果請參考卡片說明。");
        const tags=[...api.skills(c)].flatMap(id=>api.skillsDB[id]?.tags||[]);
        const magic=tags.filter(x=>x==="magic").length>tags.filter(x=>x==="physical").length;
        const ranged=tags.filter(x=>x==="ranged").length>tags.filter(x=>x==="melee").length;
        const toxic=tags.includes("poison")||[...api.skills(c)].some(x=>/poison|venom/.test(x));
        const base=api.stats(c);
        for(const x of filtered){
          const t=x.effects;
          const reasons=[];
          if((magic?/MATK|魔法|INT/:ranged?/DEX|遠程|遠距/:/STR|近戰/).test(t))reasons.push("職業主屬性");
          if(toxic&&/毒|持續傷害/.test(t))reasons.push("毒系");
          if(/傷害|冷卻|攻擊力/.test(t)&&!/受到|承受/.test(t))reasons.push("輸出");
          if(base.critChance<1&&/爆擊/.test(t))reasons.push("爆擊");
          if(base.flee<.5&&/迴避/.test(t))reasons.push("迴避");
          if(/HP|護甲|減傷/.test(t))reasons.push("生存");
          x.reason=reasons.join("、")||"其他效果";
          x.score=reasons.length+(/職業|毒系/.test(x.reason)?2:0);
          if(bagOnly){
            const worn=new Set(Object.values(c.equipped));
            const slotItem=c.inventory.find(item=>worn.has(item.uid)&&api.fitsCard(item,x.id)&&item.cards?.includes(null));
            if(slotItem){
              const cards=slotItem.cards.slice();cards[cards.indexOf(null)]=x.id;
              const next=api.stats({...c,inventory:c.inventory.map(i=>i===slotItem?{...i,cards}:i)});
              const diff=[];
              for(const [key,label] of Object.entries(statRows)){
                const delta=next[key]-base[key];
                if(Number.isFinite(delta)&&Math.abs(delta)>1e-6)diff.push(label+(delta>0?" +":" ")+(asPct.includes(key)?pct(delta):fmt(delta)));
              }
              x.score+=10;
              x.reason+=" · "+api.name(slotItem)+" 有空槽"+(diff.length?" · "+diff.join("、"):"");
            }
          }
        }
      }
      if(cardMode){
        filtered.sort((a,b)=>slots.indexOf(a.slot)-slots.indexOf(b.slot)||
          (tab==="建議"?b.score-a.score||Number(b.loose>0)-Number(a.loose>0):0)||
          (b.def.tier||0)-(a.def.tier||0)||a.id-b.id);
        if(!filtered.length){note(panel,"這個範圍沒有符合的卡片。");return}
      }
      note(panel,"共 "+filtered.length+" 筆 · 點星號追蹤，結算時提醒");
      let pos=0;
      function more(){
        const limit=cardMode?filtered.length:Math.min(pos+30,filtered.length);
        for(;pos<limit;pos++){
          const x=filtered[pos];
          if(cardMode&&x.slot!==filtered[pos-1]?.slot){
            el("h3",panel,api.slot(x.slot)+" · "+filtered.filter(row=>row.slot===x.slot).length+" 種","pt-card-title");
          }
          const block=el("article",panel,null,"pt-block");
          if(cardMode)block.dataset.card=x.id;
          const star=btn(block,targets.has(x.code)?"★":"☆",()=>{
            if(targets.has(x.code))targets.delete(x.code);else targets.add(x.code);
            if(!writePref("targets",[...targets]))return alert("無法儲存追蹤設定");
            star.textContent=targets.has(x.code)?"★":"☆";if(tab==="追蹤")paint();
          });star.setAttribute("aria-label","追蹤 "+x.name);
          el("b",block," "+x.name+" #"+x.id);
          if(cardMode){
            const status=[x.loose?"背包 "+x.loose+" 張":"",x.socketed?"已插卡 "+x.socketed+" 張":""].filter(Boolean).join(" · ");
            note(block,api.slot(x.slot)+" · "+(status||"未取得"));
          }
          if(tab==="建議")el("div",block,x.reason,"pt-good");
          if(x.effects)note(block,x.effects);
          note(block,x.id===94147?"MS008 競技場獎品":x.where);
          if(jump)for(const i of x.stages)if(api.stages[i]&&jump.has(i))btn(block,"查看 "+api.stages[i].name,()=>{close();jump.get(i)()});
        }
        if(pos<filtered.length){const next=btn(panel,"顯示更多",()=>{next.remove();more()})}
      }
      more();
    }
    for(const name of ["查掉落","缺卡","建議","追蹤","刷寶統計"])btn(controls,name,()=>{tab=name;selectedSlot="";showOwned=false;search.value="";paint()});
    search.oninput=paint;paint();
  }
  function finish(game,hero,win,points,received){
    try{logDay(game,hero,win,points,received,api)}catch(err){console.warn("今日統計未更新",err)}
    try{realRun(game,hero,win,api,points)}catch{}
    const data=readPref("runs."+hero.id),id=game.wbRun?.localMvp?localMvpEvidenceStage(game.wbRun.bossKey)??game.stageId:game.stageId;
    const r=data[id]??={n:0,win:0,hits:{},gear:0,card:0,points:0};
    r.n++;r.win+=Number(!!win);r.gear+=game.runLoot.length;r.card+=game.runCards.length;r.points+=points;
    const keys=new Set([...game.runLoot.map(x=>"g"+x.id),...game.runCards.map(x=>"c"+x)]);
    for(const k of keys)r.hits[k]=(r.hits[k]||0)+1;
    if(!writePref("runs."+hero.id,data))console.warn("刷寶統計未儲存");
    return readPref("targets",[]).filter(k=>keys.has(k)).map(k=>k[0]==="g"?api.gearName(+k.slice(1)):api.card(+k.slice(1)));
  }
  function summary(game,hero,report,replay){
    $("pt-replay")?.remove();
    if(!report)return;
    const stats=$("go-stats");
    if(game.alertFeed?.length){
      const details=el("details",null,null,"pt-banner");stats.prepend(details);
      el("summary",details,"本場掉落提示 · "+game.alertFeed.length+" 筆（含自售）");
      for(const line of game.alertFeed)el("div",details,line);
    }
    if(report.tracked?.length){
      const banner=el("div",null,"★ 本局追蹤掉落（含自售） · "+report.tracked.join("、"),"pt-banner");
      stats.prepend(banner);
    }
    const map=new Map(hero.inventory.map(i=>[i.uid,i]));
    for(const img of stats.querySelectorAll("[data-go-loot]")){
      const item=map.get(report.received?.get(+img.dataset.goLoot));if(!item)continue;
      const def=api.gear[item.itemId];if(!api.usable(hero,def)||item.unid)continue;
      const score=i=>i?api.score(i,hero):0;
      const gain=Math.max(...api.slots(def,hero.job).map(s=>score(item)-score(map.get(hero.equipped[s]))));
      if(gain>0){img.classList.add("pt-up");img.after(el("small",null,"↑"+fmt(gain),"pt-good"))}
    }
    if(stats.querySelector(".pt-up"))note(stats.querySelector(".go-loot"),"↑ 可替換部位的裝備分數提升，雙手武器未扣副手。");
    if(replay){const b=btn($("btn-restart").parentElement,"再戰同一關",()=>{b.disabled=true;replay()},true);b.id="pt-replay"}
  }
  return {desk:(c,commands)=>adventureDesk(c,api,{...commands,study:()=>study(c,null),cards:()=>guide(c,"建議")}),inventory,comparison,guide,plans,finish,summary,review:hero=>lootReview(hero,api),analytics:hero=>analytics(hero,api),organize:(hero,openBag)=>organizeInventory(hero,api,openBag),tactics:(hero,openSquad)=>tacticsDesk(hero,openSquad)};
}

export function gestures(grid,detail,active,lock,step){
  let hold, start, origin;
  const clear=()=>{clearTimeout(hold);start=null};
  grid.onpointerdown=e=>{
    clear();
    const cell=e.target.closest("[data-uid]");
    if(!cell||active()||!e.isPrimary||e.button!==0)return;
    delete cell.dataset.held;
    start=[e.clientX,e.clientY];
    hold=setTimeout(()=>{
      if(!cell.isConnected||active())return;
      cell.dataset.held="1";lock(cell.dataset.uid);setTimeout(()=>delete cell.dataset.held,450);clear();
    },550);
  };
  grid.onpointermove=e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>9)clear()};
  grid.onpointerup=grid.onpointercancel=grid.onpointerleave=clear;
  grid.oncontextmenu=e=>{if(e.target.closest("[data-uid]"))e.preventDefault()};
  detail.ontouchstart=e=>{
    origin=!active()&&e.touches.length===1&&!e.target.closest("button,select,input")?e.touches[0]:null;
  };
  detail.ontouchend=e=>{
    if(!origin||active())return;
    const dx=e.changedTouches[0].clientX-origin.clientX,dy=e.changedTouches[0].clientY-origin.clientY;origin=null;
    if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.7)step(dx<0?1:-1);
  };
}

const statusKeys={
  HP:"maxHp", "Daño":"damageMult", Celeridad:"haste", Velocidad:"speedMult", DEF:"def", Armadura:"armor",
  "Daño recibido":"damageReduction", "Crítico":"critChance", "Perforación":"pierceChance", Flee:"flee",
  "Área":"areaMult", EXP:"expMult", Zeny:"zenyMult", Descubrimiento:"discovery", "Daño crítico":"critMult",
  "Doble casteo":"doubleChance", "Daño a jefes y élites":"bossEliteMult","Daño a jefes y no-muertos":"bossUndeadMult",
  "Alcance cuerpo a cuerpo":"reachMult","Daño con poca vida":"lowHpDamage","Regeneración":"regen",
  "Aturdir al golpear":"stunChance","Robo de vida":"lifesteal","Rapidez de casteo":"castHaste",Revivir:"revives"
};
const multipliers=new Set(["damageMult","speedMult","areaMult","expMult","zenyMult","bossEliteMult","bossUndeadMult","reachMult"]);
const units={maxHp:"",def:"",armor:"",haste:" 點",castHaste:" 點",regen:" HP/s",critMult:" 倍",revives:" 次"};

// Each step uses a fresh, read-only loadout and the same stat computation as the totals.
export function statusSources(hero,api) {
  const equipped=new Set(Object.values(hero.equipped));
  const gear=hero.inventory.filter(i=>equipped.has(i.uid));
  const empty={...hero,pet:null,talents:{},equipped:{},inventory:[],pvpWeapon:null,pvpShield:null};
  const plain=gear.map(i=>({...i,cards:[],jewels:[]}));
  const dressed={...hero,pet:null,talents:{},inventory:plain};
  const steps=[["基礎與職業",{...empty,stats:api.base()}],["點數",empty],
    ["裝備",{...dressed,inventory:plain.map(i=>({...i,refine:0}))}],
    ["精煉",dressed],["天賦",{...dressed,talents:hero.talents}],
    ["卡片",{...hero,pet:null,inventory:gear.map(i=>({...i,jewels:[]}))}],
    ["寶石",{...hero,pet:null,inventory:gear}],["寵物",hero]];
  const results=steps.map(([name,c])=>{
    const stats=api.stats(c);
    return [name,{...stats,pierceChance:stats.pierceChance+api.pierce(c)}];
  });
  return key=>{
    const field=statusKeys[key],unit=units[field]??"%";
    const scale=field==="damageReduction"?-100:unit==="%"||field==="haste"||field==="castHaste"?100:1;
    const rows=[];
    let last=0;
    for(const [name,stats] of results){
      const value=(stats[field]??0)-(multipliers.has(field)?1:0);
      const current=Math.round(value*scale*100);
      const diff=(current-last)/100;
      if(diff)rows.push([name,(last!==0||name!=="基礎與職業" ? diff>0?"+":"":"")+fmt(diff)+unit]);
      last=current;
    }
    return rows;
  };
}
export function renderStatusEffects(strip,values,hero,api){
  const opened=new Set([...strip.querySelectorAll("details[open]")].map(e=>e.dataset.key));
  strip.replaceChildren();
  const header=el("div",strip,null,"status-heading");
  el("strong",header,"效果加成");
  const toggle=btn(header,"全部展開",()=>{const open=!allOpen();for(const item of items)item.open=open;sync()});
  toggle.setAttribute("aria-controls","cp-effect-list");
  const list=el("div",strip);list.id="cp-effect-list";
  const groups=["攻擊與施法","防禦與回復","探索與成長"].map(title=>{
    const section=el("section",list);el("h3",section,title);return section;
  });
  let breakdown;
  const items=[];
  const allOpen=()=>items.every(item=>item.open);
  function sync(){
    toggle.textContent=allOpen()?"全部收合":"全部展開";
    toggle.setAttribute("aria-expanded",String(allOpen()));
    for(const item of items){
      if(!item.open||item.childElementCount>1)continue;
      breakdown??=statusSources(hero,api);
      const key=item.dataset.key;
      const rows=breakdown(key);
      const body=el("div",item,null,"effect-body");
      if(!rows.length)el("div",body,"目前無加成");
      for(const [source,value] of rows){
        const line=el("div",body,null,"effect-source");
        el("span",line,source);el("b",line,value);
      }
      const hint=api.hint(key);
      if(hint)el("small",body,hint);
    }
    info.hidden=!items.some(item=>item.open);
  }
  for(const [key,value] of values){
    const group=["HP","DEF","Armadura","Daño recibido","Flee","Regeneración","Revivir","Robo de vida"].includes(key)?1:
      ["Velocidad","EXP","Zeny","Descubrimiento"].includes(key)?2:0;
    const item=el("details",groups[group],null,"effect-row");
    item.dataset.key=key;
    const summary=el("summary",item);
    el("span",summary,api.name(key));el("b",summary,value==="-0%"?"0%":value);
    item.open=opened.has(key);item.ontoggle=sync;items.push(item);
  }
  const info=el("p",strip,"來源依序計算，含遞減與上限。多項共同產生的效果計入後加入的來源。總值依遊戲顯示位數取整。","pt-note");
  sync();
}

// Enhanced inventory and stage analytics
const favoriteKey="favorites";
let stars,policy,loadoutUids;
function favorites(){return stars??=new Set(readPref(favoriteKey,[]))}
export function policies(){return policy??=readPref("saleRules",{})}
function savedLoadoutUids(){
  if(loadoutUids)return loadoutUids;
  const set=new Set();
  try{
    const custom=JSON.parse(globalThis.localStorage?.getItem?.("ro-survivors.loadout-custom.v1")||"null");
    if(custom&&typeof custom==="object")for(const arr of Object.values(custom))if(Array.isArray(arr))for(const preset of arr)for(const e of Object.values(preset?.equipped??{}))if(e?.uid)set.add(e.uid);
    const applied=JSON.parse(globalThis.localStorage?.getItem?.("ro-survivors.loadout-protected.v1")||"null");
    if(applied&&typeof applied==="object")for(const arr of Object.values(applied))if(Array.isArray(arr))for(const uid of arr)if(uid)set.add(uid);
  }catch{}
  return loadoutUids=set;
}
export function explicitLoadoutProtected(item){return !!(item?.uid&&savedLoadoutUids().has(item.uid))}
export function loadoutProtected(item){
  if(!item)return false;
  if(explicitLoadoutProtected(item))return true;
  if(exactVerifiedStock(item))return true;
  if(item.tier===4){
    const skills=new Set([...(loadoutGearSkills.get(item.itemId)??[]),...verifiedItemSkills(item.itemId)].map(canonicalStockSkill));
    if(item.affixes?.some(a=>a.stat==="skill"&&skills.has(canonicalStockSkill(a.skill))&&a.value>=.19-1e-6))return true;
  }
  return false;
}
if(typeof window!=="undefined")for(const event of ["storage","ro-save-replaced","ro-local-save-replaced","ro-prefs-applied","ro-loadout-updated"])window.addEventListener?.(event,()=>{stars=policy=loadoutUids=null});
export function matchesKeep(i,r=policies()){
  const aff=i.affixes||[];
  return !!(r.items?.includes(i.itemId)||aff.some(a=>a.stat==="skill"&&r.skills?.includes(a.skill))||
    (r.pair?.length&&passes(i,r.pair)&&(!r.minRoll||skillRolls(i).some(x=>x.value>=r.minRoll/100))));
}
export const SELL_BELOW_RELIC=-2;
export function saleRule(i,slot,foreign,skills,base,r=policies()){
  if(i.jewels?.some(Boolean)||i.safe||i.locked||i.cardLocked||i.jewelLocked||i.socketLocked||i.owner||i.unid||i.refine||i.cards?.some(Boolean)||loadoutProtected(i))return 0;
  if(r.t4Only===true&&Number.isInteger(i.tier)&&i.tier>=1&&i.tier<=4&&
      Number.isInteger(i.quality)&&i.quality>=0&&i.quality<=5&&(i.tier<4||i.quality<5))return SELL_BELOW_RELIC;
  const v=skillRolls(i);
  if(matchesKeep(i,r)||
    r.perfect&&v.some(x=>x.value>=.2&&skills.has(x.skill))||i.tier===4&&i.quality===5&&rank(i)==="👑")return 0;
  if(r.requirePair===true&&r.pair?.length&&!passes(i,r.pair))return -1;
  if(r.foreign&&foreign&&v.length&&v.every(x=>x.skill&&x.value>0&&x.value<=.2))return -1;
  return r.slots?.[slot]||base;
}
export function transfers(from,to,slots,can){
  const moved={cards:[],jewels:[]};
  for(const key of Object.keys(moved)){
    const left=from[key]||[],right=to[key]||[],holes=key==="cards"?right.length:slots;
    const empty=Array.from({length:holes},(_,j)=>j).filter(j=>right[j]==null);
    left.forEach((v,i)=>{if(v!=null&&empty.length&&can(key,v))moved[key].push({v,i,j:empty.shift()})});
  }
  return moved
}
export function transferDialog(from,to,slots,can,label,commit){
  const moves=transfers(from,to,slots,can);
  if(!moves.cards.length&&!moves.jewels.length)return false;
  const {body,close}=popup("更換裝備"),checks={};
  note(body,label("item",from)+" → "+label("item",to));
  for(const k of ["cards","jewels"]){
    checks[k]=toggle(body,k==="cards"?"轉移卡片":"轉移寶石",false);
    checks[k].disabled=!moves[k].length;
    note(body,moves[k].map(x=>label(k,x.v)+" → 第 "+(x.j+1)+" 孔").join("、")||"沒有可轉移的項目");
  }
  note(body,"只填入空孔。未選取、位置不符或沒有空孔的項目會留在舊裝備。");
  btn(body,"確認更換",()=>{close();commit(moves,checks.cards.checked,checks.jewels.checked)},true);
  return true
}
function toggle(p,text,value){
  const label=el("label",p,null,"plus-option"),box=el("input",label);box.type="checkbox";box.checked=!!value;el("span",label,text);return box
}
const parts={weapon:"武器",head:"頭部",armor:"護甲",shield:"盾牌／副手",garment:"披肩",shoes:"鞋子",acc:"飾品"};
export function groupSlot(s){return s?.startsWith("head")?"head":s==="accessory"?"acc":s}
function filterBox(p,placeholder,paint){
  const input=el("input",p,null,"plus-search");input.type="search";input.placeholder=placeholder;
  input.oninput=()=>paint(input.value.trim().toLowerCase());return input
}
function multiList(p,title,rows,values,change){
  const d=el("details",p,null,"pt-block"),summary=el("summary",d),chosen=new Set(values||[]);
  const search=filterBox(d,"搜尋名稱或編號",()=>draw()),list=el("div",d,null,"pt-wrap");
  function draw(){
    summary.textContent=title+" · "+chosen.size;
    const q=search.value.trim().toLowerCase();list.replaceChildren();
    const matched=rows.filter(([id,name])=>(id+" "+name).toLowerCase().includes(q));
    matched.sort(([a],[b])=>Number(chosen.has(b))-Number(chosen.has(a)));
    for(const [id,name] of matched.slice(0,60))btn(list,name,()=>{if(chosen.has(id))chosen.delete(id);else chosen.add(id);draw();change?.()},chosen.has(id));
    if(matched.length>60)note(list,"共 "+matched.length+" 項，請輸入名稱縮小範圍。");
  }
  draw();return chosen
}
function limits(api){
  const {body,close}=popup("各部位門檻與保留規則"),r=policies(),slots={};
  if(r.strict19!==false)note(body,"嚴格保留已開啟。以下設定不會改變關卡結算，指定保留仍適用手動販售。可在背包工具關閉嚴格保留。");
  const relic=toggle(body,"關卡結算只保留 T4 聖物",r.t4Only===true);
  note(body,"啟用後，新掉落的 T1～T3 和 T4 傳說以下裝備直接出售，包含無技能、20% 詞綴、指定保留、願望及升級候選。T4 聖物沿用技能門檻。不清理已有背包。");
  note(body,"留白沿用全身門檻。優先保留規則也會阻止手動販售。");
  const grid=el("div",body,null,"plus-grid");
  for(const [k,n] of Object.entries(parts))slots[k]=select(grid,n,[[0,"全身"],...saleLevels.map(v=>[v,v+"%"])],r.slots?.[k]||0);
  const skills=multiList(body,"保留指定技能",Object.keys(api.skillsDB).map(k=>[k,api.skill(k)||k]),r.skills);
  const items=multiList(body,"保留指定裝備",Object.keys(api.gear).filter(k=>api.gear[k]?.slot).map(k=>[+k,api.gearName(+k)+" #"+k]),r.items);
  const pair=multiList(body,"保留符合所選屬性的裝備（選 1～2 種，需全部符合）",Object.entries(attrs),r.pair);
  const minRoll=select(body,"上述屬性的最低技能加成",[[0,"不限"],...saleLevels.map(v=>[v,v+"%"])],r.minRoll||0);
  const requirePair=toggle(body,"不符合上述屬性組合時自動出售（不含 T4 皇冠與保護裝）",r.requirePair===true);
  const perfect=toggle(body,"保留本職業 20% 技能",r.perfect);
  const other=toggle(body,"自售其他職業限定的技能裝備，忽略百分比門檻",r.foreign);
  note(body,"傳說寶石、收藏、精煉、T4 聖物皇冠及手動保護優先。未鑑定裝備不適用聖物篩選。");
  btn(body,"儲存規則",()=>{
    if(pair.size>2||(!pair.size&&+minRoll.value))return alert("請選一至兩種屬性，或將最低技能加成設為不限。");
    if(requirePair.checked&&!pair.size)return alert("啟用「不符合屬性組合自動出售」時，請先選擇至少一種屬性。");
    if(other.checked&&!r.foreign&&!confirm("其他職業限定裝備可能包含高詞綴，確定要自動出售嗎？"))return;
    if(relic.checked&&!r.t4Only&&!confirm("所有角色的手動與掛機結算都會出售低於 T4 聖物的新掉落裝備，即使符合指定保留條件。確定啟用？"))return;
    const next={...r,t4Only:relic.checked,slots:Object.fromEntries(Object.entries(slots).map(([k,v])=>[k,+v.value])),skills:[...skills],items:[...items],pair:[...pair],minRoll:+minRoll.value,requirePair:requirePair.checked,perfect:perfect.checked,foreign:other.checked};
    if(!writePref("saleRules",next))return alert("儲存失敗");policy=next;close()
  },true)
}
export function buildSignature(character){
  const byUid=new Map((character?.inventory??[]).map(item=>[item.uid,item]));
  const equipment=Object.entries(character?.equipped??{}).sort(([a],[b])=>a.localeCompare(b)).map(([slot,uid])=>{
    const item=byUid.get(uid);if(!item)return [slot,null];
    return [slot,item.itemId,item.tier??0,item.quality??0,item.refine??0,
      (item.affixes??[]).map(x=>[x.stat,x.skill??"",Number(x.value)||0]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))||String(a[1]).localeCompare(String(b[1]))),
      item.cards??[],item.jewels??[]];
  });
  const payload=JSON.stringify(["machine-v2",character?.job??character?.jobId??"",character?.advancedJob??null,character?.level??null,character?.jobLevel??null,character?.spec??"",character?.secondarySpec??null,equipment,Object.entries(character?.stats??{}).sort(([a],[b])=>a.localeCompare(b)),character?.pet??null,character?.sealedSkills??[],character?.mount??null,
    Object.entries(character?.talents??{}).sort(([a],[b])=>a.localeCompare(b)),
    Object.entries(character?.skills??{}).sort(([a],[b])=>a.localeCompare(b))]);
  let hash=2166136261;
  for(let i=0;i<payload.length;i++){hash^=payload.charCodeAt(i);hash=Math.imul(hash,16777619)}
  return (hash>>>0).toString(16).padStart(8,"0");
}
export function realRun(game,hero,win,api,points){
  const sums=[];
  for(const [key,map] of game.dmgLog||[]){
    const value=[...map.values()].reduce((a,b)=>a+b,0);
    if(value>0)sums.push([String(key),value]);
  }
  const total=sums.reduce((n,x)=>n+x[1],0),k="combat."+hero.id;
  const localMvp=!!game._m7Q&&game.wbRun?.localMvp===true&&game.localMvpTraining?.run===game.wbRun,stage=localMvp?localMvpEvidenceStage(game.wbRun.bossKey):game.stageId;
  const row={at:Date.now(),stage,win,seconds:game.time,dps:total/Math.max(1,game.time),total,sums:sums.sort((a,b)=>b[1]-a[1])};
  if(trainingLearningEnabled()){
    let loadout=null,plan=null;
    try{loadout=JSON.parse(localStorage.getItem("leiji.loadout.v1."+hero.id)||"null")}catch{}
    try{plan=JSON.parse(localStorage.getItem("leiji.plan.v1."+hero.id)||"null")}catch{}
    const flow=readPref("flow."+hero.id,null);
    if(flow?.jobId&&flow?.mode)loadout=flow;
    if(game._m7Q&&Number.isSafeInteger(game.kills)&&game.kills>=0)row.kills=game.kills;
    if(game._m7Q&&game.abbeyControl>0)row.control=Math.max(0,Math.round(10*(game.abbeyControl-Math.max(0,game.abbeyControlEnd-game.time)))/10);
    if(game._m7Q&&game.abbeyMeat>0)row.meat=Math.round(game.abbeyMeat);
    const runState=game._m7Q??{};
    if(game._m7Q&&typeof game.basicAttack==="string")row.basicId=game.basicAttack.slice(0,64);
    if(game._m7Q&&Array.isArray(game.slots))row.activeSkills=game.slots.filter(id=>typeof id==="string"&&id.length<=64).slice(0,5);
    const pickCount=values=>values.map(Number).find(value=>Number.isSafeInteger(value)&&value>=0&&value<=100);
    const paid=Math.max(0,(game.perksMax?.revive??0)-(game.perksLeft?.revive??0));
    const revives=game.trapAt===-2?pickCount([runState.reviveCount]):
      Number.isInteger(game.revivesUsed)?game.revivesUsed+paid:pickCount([runState.reviveCount,runState.revivesUsed,game.reviveCount]);
    const explicit=pickCount([game.deaths,game.deathCount,runState.deaths,runState.deathCount].filter(v=>v!=null));
    const deaths=revives===undefined?explicit:Math.max(explicit??0,revives+Number(!!game.player?.dead));
    const d=game.difficulty??{};
    if(game._m7Q && deaths!==undefined){
      row.cardDifficulty=d.raid!=null?"副本等級 "+d.raid:game.raid?"固定":d.easy===1?"簡單":"普通";
      row.stageTitle=localMvp?"MVP · "+game.wbRun.bossKey:String(api?.stageName?.(game.stageId)||game.stageId);
    }
    const live=game.soloSquad;
    const party=scoreParty({enabled:!!live,count:1+(live?.members?.length||0),members:live?.members,stance:!!live?.selfTank||d.raidTank===true});
    if(party.key)row.party=party.key;
    Object.assign(row,{job:String(loadout?.jobId??hero.job??hero.jobId??""),mode:String(game._m7Q&&game.raid?"raid":loadout?.mode??""),build:localRunTeamBuild(game)||localRunBuild(game)||buildSignature(hero),
      auto:Boolean(game._m7Q),distance:["melee","ranged","auto"].includes(plan?.distance)?plan.distance:"auto",
      squad:party.count,
      ...(revives===undefined?{}:{revives}),...(deaths===undefined?{}:{deaths})});
  }
  if(row.auto&&row.mode==="raid"&&game.raidLosses&&trainingLearningEnabled())row.rx=game.raidLosses.slice(0,6);
  if(row.auto){
    // XP, sales and real battle duration are valid for solo and team runs.
    // Missing measurements aren't zeros and mustn't distort efficiency.
    const measuredCount=(field,value)=>{
      if(Number.isFinite(value)&&value>=0&&Number.isSafeInteger(Math.round(value)))row[field]=Math.round(value);
    };
    measuredCount("baseXP",game.charExp?.base);
    measuredCount("salePoints",points);
    const elapsed=Number.isFinite(game.teamStarted)&&game.teamStarted>0?Date.now()-game.teamStarted:NaN;
    if(elapsed>=0)measuredCount("elapsed",Math.max(1,elapsed/1000));
    if(!game.raid)row.shieldMiss=0;
    else if(Number.isSafeInteger(game.raid.teamShieldMiss)&&game.raid.teamShieldMiss>=0)row.shieldMiss=game.raid.teamShieldMiss;
    if(!row.cardDifficulty)row.cardDifficulty=game.difficulty?.raid!=null?"副本等級 "+game.difficulty.raid:game.raid?"固定":game.difficulty?.easy===1?"簡單":"普通";
  }
  if(row.auto&&game.soloSquad?.members?.length){
    const {job,mode}=teamFlow(hero),cfg=readPref("squad."+hero.id,null);
    if(job){row.job=job.id;row.mode=game.raid?"raid":mode==="raid"?"clear":mode}
    row.teamMode=teamStrategy(cfg);
    row.kitLog=game.soloSquad.members.map(m=>[m.job,m.role,m.build?.kit||"auto",m.falls||0,Math.round(m.dealt||0),Math.round(m.healed||0),m.crits||0,m.avoided||0,m.resets||0]);
    row.allyDown=game.soloSquad.members.reduce((n,m)=>n+(m.falls||0),0);
    row.mvpSeconds=Math.round(game.teamBossTime||0);
  }
  if(localMvp){row.mode="boss";row.cardDifficulty="MVP ×"+game.wbRun.pace;row.mvpSeconds=win?Math.round(game.wbRun.victoryGameSeconds||game.time):0;}
  if(row.auto){
    const key=row.job+"/"+row.mode;
    const stats={};
    if(["high_wizard/raid","ninja/raid"].includes(key)&&game.flowPulses){
      stats.p={};stats.h={};
      for(const [id,[ticks,hits]] of Object.entries(game.flowPulses)){stats.p[id]=ticks;stats.h[id]=hits}
    }
    if(key==="stalker/raid"){
      stats.k={back_stab:game.flowStabs||0};
      if(hero.talents?.["rogue.0.s1af"])stats.r={back_stab:game.flowStabResets||0};
    }
    if(key==="sniper/clear"){
      stats.k={detecting:game.flowMarks||0};
      if(hero.talents?.["hunter.0.kill_order"])stats.r={detecting:game.flowMarkResets||0};
    }
    if(key==="star_gladiator/boss"||key==="high_wizard/raid"){
      const id=key==="star_gladiator/boss"?"warmth_sun":"meteor_storm";
      stats.b={[id]:game.dmgLog?.get(id)?.get("Quemadura (talento)")||0};
    }
    if(row.mode==="raid"&&game.raidCasts&&trainingLearningEnabled()){
      const raid={};
      for(const [id,t] of Object.entries(game.raidCasts)){
        if(t?.casts>=3&&row.activeSkills?.includes(id)&&t.hits>0)raid[id]=Math.min(999,Math.round(10*t.hits/t.casts));
      }
      if(Object.keys(raid).length)stats.raid=raid;
      if(Number.isFinite(game.raidHpBalance))stats.hpBalance=Math.round(game.raidHpBalance*100);
    }
    if(Object.keys(stats).length)row.pulseStats=stats;
  }
  const history=readPref(k,[]);
  // Only tag runs played with this build. Old unclassified rows stay in the report.
  if(row.job==="assassin_cross"&&["clear","raid"].includes(row.mode)){
    const hands=["weapon","shield"].map(slot=>hero.equipped?.[slot]);
    const dual=hands[0]&&hands[0]!==hands[1]&&hands.every(uid=>uid&&hero.inventory?.some(i=>i.uid===uid&&(i.itemId===1219||i.itemId===1265)));
    if(row.mode!=="raid"||dual||hero.inventory?.some(i=>i.uid===hands[0]&&i.itemId===1262))row.vk=dual?1:0;
  }
  writePref(k,[row,...(Array.isArray(history)?history:[])].slice(0,trainingLearningEnabled()?30:10))
}
export function leijiEvidence(hero,storage=globalThis.localStorage){
  const read=(k,def)=>{try{return JSON.parse(storage?.getItem(k)||"null")??def}catch{return def}};
  const rows=read(key+"combat."+hero.id,[]),results=read("ro.results.v2."+hero.id,{});
  return {format:"ro-leiji-evidence-v1",exportedAt:new Date().toISOString(),job:hero.advancedJob||hero.job,
    recentRuns:Array.isArray(rows)?rows.slice(0,30):[],stageTotals:Array.isArray(results.stages)?results.stages:[],
    deviceLearning:localLearningEvidence(hero.id,storage)};
}
// One manual download per device, not one download per character. No account or hero IDs.
export function leijiEvidenceAll(heroes,storage=globalThis.localStorage){
  const seen=new Set(),characters=[];
  for(const hero of Array.isArray(heroes)?heroes:[]){
    if(!hero?.id||seen.has(hero.id))continue;
    seen.add(hero.id);
    const record=leijiEvidence(hero,storage),d=record.deviceLearning;
    if(!record.recentRuns.length&&!record.stageTotals.length&&!d.groups.length&&!d.results.length&&!d.gemGroups.length&&!d.gemTrial)continue;
    characters.push({character:characters.length+1,...record});
  }
  return {format:"ro-leiji-evidence-all-v1",exportedAt:new Date().toISOString(),characters};
}
function downloadLeijiEvidence(data,prefix){
  const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=prefix+new Date().toISOString().replace(/[:.]/g,"-")+".json";a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function analytics(hero,api){
  const {body}=popup("實戰分析與刷寶效率");
  const limits={readCaps:true},stats=api.stats(hero,limits),warnings=overflow({...stats,...limits});
  el("b",body,"素質檢查");note(body,warnings.length?warnings.join("、")+"。可優先換下超額詞綴，再比較輸出及生存。":"目前未偵測到爆擊、迴避、減傷等常駐屬性溢出。");

  el("b",body,"雷基結論 · 獨立雲端同步");
  const syncButton=el("button",body,"立即同步雷基結論");syncButton.type="button";syncButton.className="inv-chip active pt-leiji-export";
  const syncStatus=el("div",body,"只同步已驗證的配裝結論；不會匯入、覆蓋或備份遊戲存檔。","pt-note");
  syncStatus.setAttribute("role","status");
  syncButton.onclick=async()=>{
    syncButton.disabled=true;syncStatus.textContent="正在同步雷基結論…";
    try{
      const result=await requestManualLeijiAdviceSync();
      const notices={idle:"目前無法同步，請確認遊戲已開啟。",busy:"自動同步正在進行，稍後再試。",offline:"未連線，已保留本機結論。",login:"請先登入遊戲雲端帳號。","no-roster":"角色資料尚未就緒，請稍後再試。","daily-budget":"今日免費同步額度已達上限，結論保留本機；明日會自動重試。","changed-account":"帳號已切換，請重新同步。",invalid:"同步資料驗證未通過，未覆蓋本機結論。","local-error":"本機雷基資料無法讀取。",unavailable:"同步暫時無法使用，請稍後再試。"};
      syncStatus.textContent=result.status==="ok"?(result.sent||result.received?"同步完成 · 上傳 "+result.sent+" 筆，更新本機 "+result.received+" 筆":"已是最新雷基結論，沒有新增變更。"):notices[result.status]||notices.unavailable;
    }catch{syncStatus.textContent="同步暫時無法使用，請稍後再試。";}
    finally{syncButton.disabled=false;}
  };
  el("b",body,"最近 10 場實戰 · 遊戲內時間");
  const exportButton=el("button",body,"匯出雷基分析 JSON");exportButton.type="button";exportButton.className="inv-chip active pt-leiji-export";
  exportButton.onclick=()=>downloadLeijiEvidence(leijiEvidence(hero),"ro-leiji-analysis-");
  if(typeof api.characters==="function"){
    const all=el("button",body,"匯出全角色雷基分析 JSON");all.type="button";all.className="inv-chip pt-leiji-export";
    all.onclick=()=>downloadLeijiEvidence(leijiEvidenceAll(api.characters()),"ro-leiji-all-analysis-");
  }
  note(body,"僅匯出本角色最近 30 場詳細紀錄、關卡累計與本機 AI 證據；不匯出背包或存檔，也不寫入雲端。");
  const savedRows=readPref("combat."+hero.id,[]),rows=(Array.isArray(savedRows)?savedRows:[]).slice(0,10);
  if(!rows.length)note(body,"更新後完成關卡即可查看。");
  rows.forEach((r,i)=>{
    const d=el("details",body,null,"pt-block");d.open=i===0;
    el("summary",d,(api.stageName(r.stage)||r.stage)+" · "+fmt(Math.round(r.dps))+" DPS");
    if(r.rx)note(d,raidReason(raidRecord([r])));
    note(d,new Date(r.at).toLocaleString()+" · "+(r.win?"勝利":"未通關")+" · "+fmt(r.seconds)+" 秒");
    for(const [k,v] of r.sums)note(d,(api.skillsDB[k]?api.skill(k):k)+" · "+pct(v/r.total)+" · "+fmt(Math.round(v)));
  });
  const data=JSON.parse(localStorage.getItem("ro.results.v2."+hero.id)||"{}"),rate=r=>(r.sales-r.cost)*36e5/r.time;
  el("b",body,"各關卡每小時收益 · 實際掛機時間");
  const stages=(data.stages||[]).filter(r=>r.time>0).sort((a,b)=>rate(b)-rate(a));
  if(!stages.length)note(body,"完成自動練功後顯示。");
  for(const r of stages)note(body,r.label+" · "+r.rounds+" 場 · 淨收入 "+fmt(rate(r))+" 點／時 · 保留 "+fmt(r.kept*36e5/r.time)+" 件／時 · 卡片 "+fmt(r.cardCount*36e5/r.time)+" 張／時");
  const learningRow=el("label",body,null,"pt-note");
  const learningToggle=document.createElement("input");learningToggle.type="checkbox";learningToggle.checked=trainingLearningEnabled();learningToggle.style.marginRight="8px";
  learningRow.append(learningToggle,document.createTextNode("允許配裝與雷基累積本機實戰校準資料（隨現有雲端存檔同步）"));
  learningToggle.onchange=()=>{if(writePref("learning",learningToggle.checked))note(body,learningToggle.checked?"已開啟；之後完成的關卡會記錄職業、流派、裝備指紋、速度與隊伍設定。":"已關閉；往後只保留原有實戰分析，不再新增校準欄位。");else learningToggle.checked=!learningToggle.checked};
  const swapRow=el("label",body,null,"pt-note");
  const swap=document.createElement("input");swap.type="checkbox";swap.checked=!!readPref("autoSockets",true);
  swapRow.append(swap,document.createTextNode(" 雷基連戰調整卡片、寶石、同款裝備詞條與預設技能（本機）"));
  swap.onchange=()=>{if(!writePref("autoSockets",swap.checked))swap.checked=!swap.checked};
  const refill=el("label",body,null,"pt-note");
  const check=document.createElement("input");check.type="checkbox";check.checked=!!readPref("flowSupply",true);
  refill.append(check,document.createTextNode(" 配裝 NPC 與雷基自動補發缺少的推薦裝備、卡片（限指定帳號）"));
  check.onchange=()=>{if(!writePref("flowSupply",check.checked))check.checked=!check.checked};
  const craftRow=el("label",body,null,"pt-note");
  const craft=document.createElement("input");craft.type="checkbox";craft.checked=!!readPref("autoLegendary",true);
  craftRow.append(craft,document.createTextNode(" 雷基缺石時自動製作傳說寶石（本機）"));
  craft.onchange=()=>{if(!writePref("autoLegendary",craft.checked))craft.checked=!craft.checked};
  note(body,"連戰時優先用庫存，缺石時按商人單價逐次扣粉塵與卡普拉點，直到傳說或材料不足，可能用盡材料。非傳說成品及舊石回背包，無法補齊則保留原石。");
  note(body,"需開啟實戰校準並套用內建流派。同關卡、難度與隊伍的歷史紀錄供分析；反覆死亡可提醒防禦，但不同配裝或規則的無死亡紀錄不能證明可減少防禦。只有本機同配置校準驗證後才試換防禦卡片。卡片只用現有庫存。");
  note(body,"校準用來比較各流派實際通關率、DPS 和速度，不會自動替換裝備或技能。每角色最多保留最近 30 場，合併到既有雲端自訂資料中。");
  btn(body,"清除這個角色的校準紀錄",()=>{
    if(!confirm("清除這個角色的實戰校準資料？原有實戰分析數值會保留。"))return;
    const saved=readPref("combat."+hero.id,[]),current=(Array.isArray(saved)?saved:[]).map(row=>{const copy={...row};for(const key of ["job","mode","build","auto","distance","squad","revives","deaths","stageTitle","cardDifficulty","control","meat","activeSkills","basicId","vk","party","pulseStats","kitLog","teamMode","allyDown","shieldMiss","mvpSeconds","baseXP","salePoints","elapsed"])delete copy[key];return copy}).slice(0,10);
    if(writePref("combat."+hero.id,current)){note(body,"已清除校準欄位；保留原有傷害分析記錄。")}else alert("清除失敗，請確認裝置儲存空間。")
  });
}
export function favorite(uid){return favorites().has(uid)}
function flipStar(uid){
  const next=new Set(favorites());if(next.has(uid))next.delete(uid);else next.add(uid);
  if(writePref(favoriteKey,[...next]))stars=next;else alert("收藏未儲存")
}
export function quick(item,focus,lock,refresh){
  const {body,close}=popup("裝備快捷操作");
  btn(body,"查看裝備",()=>{close();focus()});
  btn(body,favorite(item.uid)?"取消收藏":"加入收藏",()=>{flipStar(item.uid);close();refresh()});
  btn(body,item.safe?"解除保護":"保護裝備",()=>{close();lock()});
}
export function markFavorite(parent,item,refresh){
  const b=btn(parent,favorite(item.uid)?"♥":"♡",()=>{flipStar(item.uid);refresh()});b.classList.add("plus-star");b.setAttribute("aria-label","收藏裝備");b.setAttribute("aria-pressed",String(favorite(item.uid)));
}
function buildLab(c,api,save,exit){
  const {body,close}=popup("配裝試算 · 確認後套用");
  const selectSkill=select(body,"優先技能",[["","綜合分數"],...[...api.skills(c)].map(k=>[k,api.skill(k)])],"");
  note(body,"依指定技能加成優先，同值比較裝備分數。排除其他角色穿戴及未鑑定物品，雙手與副手會分別試算。");
  const skills=api.skills(c);
  const cards=toggle(body,"用庫存卡片填空孔",false),gems=toggle(body,"用庫存寶石填空孔",false);
  note(body,"智慧評分以職業裝備分數加上本職技能與常用屬性權重估算。選填只使用正分的庫存，不拔除或覆蓋。");
  const out=el("div",body);
  const score=i=>[skillRolls(i).reduce((a,b)=>a+(b.skill===selectSkill.value?Math.round(b.value*10000):0),0),smartScore(i,api.score(i,c),skills,selectSkill.value)];
  function draw(){
    out.replaceChildren();
    const own=new Set(Object.values(c.equipped)),worn=api.worn(),bySlot=new Map();
    for(const i of c.inventory){
      const d=api.gear[i.itemId];
      if(!d||!api.usable(c,d)||i.unid||i.owner&&i.owner!==c.id||worn.has(i.uid)&&!own.has(i.uid))continue;
      const v=score(i);
      for(const k of api.slots(d,c.job)){
        if(!bySlot.has(k))bySlot.set(k,[]);
        bySlot.get(k).push({i,v});
      }
    }
    const candidates=[];
    for(const handed of [true,false])for(const reverse of [false,true]){
      const test={...c,equipped:{}},total=[0,0];
      const keys=[...bySlot.keys()];if(reverse)keys.reverse();
      for(const k of keys){
        if(handed&&k==="shield"||test.equipped[k])continue;
        for(const {i,v} of bySlot.get(k).sort((a,b)=>b.v[0]-a.v[0]||b.v[1]-a.v[1])){
          if(k==="weapon"&&api.twoHand(i)!==handed)continue;
          if(api.equip(test,i.uid,k)){total[0]+=v[0];total[1]+=v[1];break}
        }
      }
      if(handed&&!test.equipped.weapon)continue;
      candidates.push({test,total})
    }
    const {test,total}=candidates.sort((a,b)=>b.total[0]-a.total[0]||b.total[1]-a.total[1])[0];
    el("b",out,"建議配裝 · "+fmt(total[1])+" 分"+(selectSkill.value?" · 技能 +"+fmt(total[0]/100)+"%":""));
    for(const [k,uid] of Object.entries(test.equipped)){
      const i=c.inventory.find(x=>x.uid===uid);
      note(out,api.slot(api.gear[i.itemId].slot)+" · "+api.name(i)+" · "+fmt(score(i)[1])+" 分"+(uid===c.equipped[k]?"（已穿戴）":""));
    }
    if(!Object.keys(test.equipped).length)return note(out,"沒有可用裝備");
    const {snapshot,added}=proposeSockets(test,api,cards.checked,gems.checked);
    const next=api.preview(c,snapshot);
    for(const line of added)note(out,line);
    delta(out,c,next,api);
    const lost=Object.keys(c.equipped).filter(k=>c.equipped[k]&&!test.equipped[k]);
    if(lost.length)note(out,"將卸下："+lost.map(k=>api.name(c.inventory.find(i=>i.uid===c.equipped[k]))).join("、"));
    const trial=el("div",out,null,"pt-block");bench(trial,c,next,api);
    btn(out,"套用建議配裝",()=>{
      if(!confirm("套用上方配裝？原裝備回到背包，原有卡片和寶石留在各自裝備。新增鑲嵌 "+added.length+" 個。"))return;
      if(save(snapshot.gear,added.length?snapshot.fitted:undefined)){close();exit()}
    },true)
  }
  cards.onchange=gems.onchange=selectSkill.onchange=draw;draw()
}
function delta(parent,c,copy,api){
  const a=api.stats(c),b=api.stats(copy),box=el("div",parent,null,"pt-table");
  const line=(label,x,y,f)=>{if(x===y||!Number.isFinite(x)||!Number.isFinite(y))return;el("span",box,label);el("span",box,f(x)+" → "+f(y));el("b",box,(y>x?"+":"")+f(y-x),y>x?"pt-good":"pt-bad")};
  for(const [k,label] of Object.entries(statRows))line(label,a[k],b[k],asPct.includes(k)?pct:fmt);
  const m=api.mods(c),n=api.mods(copy);
  for(const id of new Set([...Object.keys(m),...Object.keys(n)]))line(api.skill(id),m[id]?.dmg||0,n[id]?.dmg||0,pct);
  if(!box.children.length)note(parent,"主要面板數值相同。觸發與特殊效果請參考詞綴。");
  for(const text of overflow(b))note(parent,text)
}
function simulateFit(hero,item,slots,api){
  const {body}=popup("卡片／寶石試算");
  note(body,"只比較穿戴這件裝備時的數值，沒有消耗或移動道具。");
  const slot=Object.keys(hero.equipped).find(k=>hero.equipped[k]===item.uid);
  const c={...hero,equipped:{...hero.equipped}};
  if(!slot&&!api.equip(c,item.uid,slots[0]))return note(body,"此裝備目前無法穿戴。");
  const clone={...item,cards:[...item.cards],jewels:Array.from({length:api.holes(item)},(_,i)=>item.jewels?.[i]??null)};
  const copy={...c,inventory:c.inventory.map(i=>i===item?clone:i)};
  for(const k of ["cards","jewels"]){
    const isCard=k==="cards",pool=isCard?hero.cards:api.gems();
    const choices=Object.keys(pool||{}).filter(id=>pool[id]>0&&(isCard?api.fitsCard(item,+id):api.fitsGem(item,id)));
    clone[k].forEach((v,i)=>{
      const entries=[["","空孔"],...[...new Set([...(v?[String(v)]:[]),...choices])].map(id=>[id,isCard?api.card(+id):api.gemLabel(id)])];
      const b=select(body,(isCard?"卡片":"寶石")+" "+(i+1),entries,v??"");
      b.onchange=()=>{const next=b.value?(isCard?+b.value:b.value):null;
        if(next&&clone[k].filter((x,j)=>i!==j&&x===next).length>=((pool[next]||0)+(item[k]||[]).filter(x=>x===next).length)){b.value=clone[k][i]??"";return alert("持有數量不足")}
        clone[k][i]=next;result.replaceChildren();delta(result,c,copy,api)};
    })
  }
  const result=el("div",body);note(result,"選擇替換項目後顯示差異。")
}
export function cardCategories(drops,monsters) {
  const ranks=new Map();
  for(const [mob,card] of Object.entries(drops)){
    const boss=monsters[mob]?.boss;
    const rank=boss==="mvp"?2:boss==="mini"?1:0;
    if(rank)ranks.set(+card,Math.max(rank,ranks.get(+card)||0));
  }
  // Phreeoni is an MVP card even when source drop metadata is incomplete.
  ranks.set(4121, 2);
  // Arena prize variants of Baphomet.
  ranks.set(94147,2);
  ranks.set(94148,2);
  return ranks;
}
export function filterRows(host,selector,entries,kind){
  if(!host)return;
  if(!entries.length){if(kind==="card")document.getElementById("cp-card-filters")?.previousElementSibling?.closest(".plus-filter")?.remove();return}
  const panel=el("div",null,null,"plus-filter");
  const box=filterBox(panel,kind==="card"?"搜尋卡片名稱或效果":"搜尋技能、寶石或屬性",draw);
  const level=kind==="card"?select(panel,"類別",[["","全部"],["0","一般卡"],["1","小王卡"],["2","MVP卡"]],""):
    select(panel,"品質",[["","全部"],...[...new Set(entries.map(x=>x.grade))].map(x=>[x,x])],"");
  const rows=[...host.querySelectorAll(selector)];
  const text=entries.map(o=>o.text.toLowerCase());
  function draw(){rows.forEach((row,i)=>{row.hidden=!(text[i]?.includes(box.value.trim().toLowerCase())&&(kind==="card"?!level.value||entries[i].rank===Number(level.value):!level.value||entries[i].grade===level.value))})}
  level.onchange=draw;
  const before=kind==="card"?document.getElementById("cp-card-filters"):host;
  const old=before.parentElement.querySelector(":scope > .plus-filter");if(old){box.value=old.querySelector("input").value;level.value=old.querySelector("select").value;old.remove()}before.before(panel);draw();
}
function capacity(hero,api){
  const {body}=popup("背包分析"),groups=new Map(),repeats=new Map();
  for(const i of hero.inventory){
    const slot=groupSlot(api.gear[i.itemId]?.slot);if(!slot)continue;
    const label=parts[slot]||api.slot(slot),r=groups.get(label)||Array(6).fill(0);r[i.quality||0]++;groups.set(label,r);
    const key=[i.itemId,i.tier,i.quality,...(i.affixes||[]).map(x=>x.skill||x.stat).sort()].join("/");
    repeats.set(key,(repeats.get(key)||0)+1);
  }
  note(body,hero.inventory.length+" 件 · 同品項、階級、品質及詞綴種類重複 "+[...repeats.values()].reduce((a,b)=>a+b-1,0)+" 件");
  for(const [name,r] of groups){el("b",body,name+" · "+r.reduce((a,b)=>a+b,0));note(body,r.map((n,i)=>n?["普通","優良","稀有","史詩","傳說","聖物"][i]+" "+n:"").filter(Boolean).join("　"))}
}

function organizeInventory(hero,api,openBag){
  const {body,close}=popup("背包整理預覽");
  const groups=new Map();
  for(const item of hero.inventory){
    const def=api.gear[item.itemId];
    if(!def)continue;
    const key=[item.itemId,item.tier,item.quality,...(item.affixes||[]).map(x=>x.skill||x.stat).sort(),JSON.stringify(item.cards||[]),JSON.stringify(item.jewels||[])].join("/");
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(item);
  }
  const duplicates=[...groups.values()].filter(items=>items.length>1).sort((a,b)=>b.length-a.length);
  el("b",body,"背包概況");
  note(body,hero.inventory.length+" 件裝備 · "+duplicates.reduce((n,items)=>n+items.length-1,0)+" 件同階級、品質及詞綴組合的重複裝備");
  note(body,"這裡只提供檢視清單，不會自動出售、拆卡、拔寶石或更動已穿戴裝備。整理前可先檢查保護與收藏標記。");
  if(!duplicates.length)note(body,"目前沒有相同詞綴組合的重複裝備。");
  for(const items of duplicates.slice(0,30)){
    const sorted=[...items].sort((a,b)=>api.score(b,hero)-api.score(a,hero));
    const block=el("details",body,null,"pt-block");
    el("summary",block,api.name(sorted[0])+" · "+items.length+" 件");
    for(const item of sorted){
      const worn=api.equipped(hero,item.uid),parts=["T"+item.tier,api.qualities[item.quality]?.name||"",api.score(item,hero)+" 分",worn?"已穿戴":"",protectedGear(item)?"已保護":"",item.cards?.some(Boolean)?"已插卡":"",item.jewels?.some(Boolean)?"已鑲寶石":""].filter(Boolean);
      note(block,parts.join(" · "));
    }
  }
  if(duplicates.length>30)note(body,"另有 "+(duplicates.length-30)+" 組，請到背包查看完整清單。");
  if(openBag)btn(body,"開啟角色背包",()=>{close();openBag()},true);
}

function tacticsDesk(hero,openSquad){
  const {body,close}=popup("副本戰術教官");
  el("b",body,hero.name+" · Base Lv "+hero.level+" ／ Job Lv "+hero.jobLevel);
  note(body,"依關卡挑選隊伍人數與坦克、奶媽、輔助、協防、後援職責。虛擬隊友等級依目前角色，不額外提高等級。");
  const priorities=[
    ["高壓頭目", "坦克承受主要傷害；奶媽優先維持隊伍；主攻與協防集中處理頭目。"],
    ["長時間遠征", "保留奶媽與協防位；坦克姿態可提高承傷穩定度，後援補足隊伍輸出。"],
    ["快速清場", "以主攻、協防及後援為主；遇到高傷害關卡再加入坦克與奶媽。"]
  ];
  for(const [title,description] of priorities){const block=el("div",body,null,"pt-block");el("b",block,title);note(block,description)}
  note(body,"實際裝備、天賦與卡片依隊友職業及目前版本資料配置；可在設定畫面逐位調整。");
  if(openSquad)btn(body,"在此設定隊伍",()=>{openSquad(body)},true);
}

async function deviceInfo(){
  const {body}=popup("版本資訊及裝置狀態");
  const {version}=await import("./local-archive.js");
  el("b",body,"自訂版 "+version);
  note(body,"本版 · 招式自動試配、冒險者管理中心、智慧保留與評分、裝備願望、配裝和木樁比較、缺卡排程、自動省電、存檔檢查與差異。");
  note(body,"前版 · 背包寶石快捷操作、戰鬥中斷恢復、自訂配置跨裝置同步。");
  note(body,"收藏與保留優先。↑ 代表該部位有較高分裝備，未計算換裝造成的副手變化。");
  const line=note(body,"測量畫面更新速度…");
  let n=0;const start=performance.now();
  function sample(now){if(!line.isConnected)return;n++;if(now-start<1200)requestAnimationFrame(sample);else line.textContent="選單更新約 "+Math.round(1000*n/(now-start))+" FPS · "+innerWidth+" × "+innerHeight}
  requestAnimationFrame(sample);
  if(navigator.hardwareConcurrency)note(body,"瀏覽器回報 "+navigator.hardwareConcurrency+" 個邏輯核心");
  try{
    const v=await navigator.storage.estimate();
    note(body,"網站儲存用量約 "+fmt(v.usage/1048576)+" MiB ／ 配額 "+fmt(v.quota/1048576)+" MiB");
  }catch{note(body,"瀏覽器未提供儲存估計值。")}
}

// Use the same scale in the bag and at settlement. Never mutate an item to score it.
export function smartScore(item,base,skills,preferred=""){
  let score=Number.isFinite(base)?base:0;
  const weight={cd:500,flee:240,dodge:240,crit:300,pierce:260,area:90,spd:90,str:2,int:2,dex:2,agi:2,luk:2,vit:2,armor:1,hp:.05};
  for(const a of item.affixes||[]){
    if(!Number.isFinite(a.value))continue;
    if(a.stat==="skill")score+=a.value*(a.skill===preferred?1200:skills.has(a.skill)?500:0);
    else score+=a.value*(weight[a.stat]||0);
  }
  return Math.round(score*100)/100
}
export function wishHit(i,w){
  return !i.unid&&(!w.id||i.itemId===w.id)&&(!w.attr||passes(i,[w.attr]))&&
    (!w.skill&&!w.min||skillRolls(i).some(a=>(!w.skill||a.skill===w.skill)&&a.value>=w.min/100-1e-9))
}
function wishPanel(c,api){
  const {body}=popup("裝備願望清單"),key="wishes."+c.id;
  const list=readPref(key,[]);
  note(body,"一般模式符合全部條件時，結算會提醒並免自售。嚴格模式不適用。每位角色最多 30 筆。");
  const all=Object.keys(api.gear).filter(k=>api.gear[k]?.slot&&!api.gear[k].starter).map(k=>[k,api.gearName(+k)+" #"+k]);
  const query=filterBox(body,"搜尋裝備名稱或編號",()=>{
    item.replaceChildren(new Option("不限",""));
    for(const [k,n] of all)if(n.includes(query.value.trim()))item.add(new Option(n,k))
  });
  const item=select(body,"裝備",[["","不限"],...all],"");
  const skill=select(body,"技能",[["","不限"],...[...api.skills(c)].map(k=>[k,api.skill(k)])],"");
  const min=select(body,"技能下限",[[0,"不限"],...Array.from({length:11},(_,k)=>[k+10,k+10+"%"])],0);
  const attr=select(body,"屬性",[["","不限"],...Object.entries(attrs)],"");
  btn(body,"加入願望",()=>{
    const w={id:+item.value,skill:skill.value,min:+min.value,attr:attr.value};
    if(!Object.values(w).some(Boolean)||list.length>=30)return alert("請至少選一項條件，最多 30 筆。");
    if(list.some(x=>JSON.stringify(x)===JSON.stringify(w)))return;
    update([...list,w])
  },true);
  const out=el("div",body);
  function update(next){
    if(!writePref(key,next))return alert("儲存失敗");
    list.splice(0,list.length,...next);draw()
  }
  function draw(){
    out.replaceChildren();
    list.forEach((w,i)=>{
      const line=el("div",out,null,"pt-block");
      note(line,[w.id&&api.gearName(w.id),w.skill&&api.skill(w.skill),w.min&&w.min+"% 以上",attrs[w.attr]].filter(Boolean).join(" · "));
      btn(line,"移除",()=>update(list.filter((_,j)=>i!==j)))
    })
  }
  draw()
}
export function lootReview(hero,api){
  const wishes=readPref("wishes."+hero.id,[]),enabled=readPref("compare."+hero.id,true),skills=api.skills(hero);
  const best=new Map(),worn=new Set(Object.values(hero.equipped));
  const score=i=>smartScore(i,api.score({...i,cards:i.cards.map(()=>null),jewels:[]},hero),skills);
  const slots=i=>{const d=api.gear[i.itemId];return d&&api.usable(hero,d)?api.slots(d,hero.job):[]};
  function index(i){
    if(i.unid||i.owner&&i.owner!==hero.id)return;
    const actual=Object.keys(hero.equipped).filter(k=>hero.equipped[k]===i.uid);
    const keys=actual.length?actual:slots(i);
    if(!keys.length)return;
    const v=score(i);
    for(const k of keys){
      const b=best.get(k);
      if(!b||worn.has(i.uid)||!b.worn&&v>b.value)best.set(k,{value:v,worn:worn.has(i.uid)})
    }
  }
  if(enabled){
    const busy=api.worn?.()||new Map();
    for(const i of hero.inventory)if(!busy.has(i.uid)||worn.has(i.uid))index(i);
  }
  return (i,selling)=>{
    if(wishes.some(w=>wishHit(i,w)))return "wish";
    if(!enabled||!selling)return "";
    const v=score(i);
    const better=slots(i).some(k=>!best.has(k)||v>best.get(k).value);
    if(better)index(i);
    return better?"upgrade":""
  }
}

function proposeSockets(test,api,card,gem){
  const snapshot=planSnapshot(test),pool={cards:{...test.cards},jewels:{...api.gems()}},added=[];
  for(const row of snapshot.fitted){
    const i=test.inventory.find(x=>x.uid===row.uid);
    for(const type of ["cards","jewels"]){
      const isCard=type==="cards";
      if(isCard?!card:!gem)continue;
      const n=isCard?i.cards.length:api.holes(i);
      for(let j=0;j<n;j++){
        if(row[type][j]!=null)continue;
        let best=null,high=0;
        for(const [k,num] of Object.entries(pool[type])){
          if(!(num>0)||!(isCard?api.fitsCard(i,+k):api.fitsGem(i,k)))continue;
          const value=api.socketScore(test,i,isCard?+k:k,isCard);
          if(value>high){high=value;best=isCard?+k:k}
        }
        if(best==null)continue;
        pool[type][best]--;row[type][j]=best;
        added.push(api.name(i)+" · 第 "+(j+1)+" 孔 → "+(isCard?api.card(best):api.gemLabel(best)))
      }
    }
  }
  return {snapshot,added}
}
function bench(out,hero,next,api){
  const shared=new Set(api.allowed(next)),skills=api.allowed(hero).filter(x=>shared.has(x));
  el("b",out,"訓練場 · 目前與建議配裝");
  if(!skills.length)return note(out,"兩套配裝沒有共通的可試打技能。");
  const pick=select(out,"共通技能",skills.map(k=>[k,api.skill(k)]),skills[0]);
  const status=el("div",out,null,"pt-note");
  note(out,"對固定波利各試打 30 秒，不含寵物，不發獎勵。暴擊與觸發效果會使結果浮動。");
  const button=btn(out,"比較兩套 DPS",async()=>{
    button.disabled=pick.disabled=true;
    try{
      const values=[];
      for(const [label,c] of [["目前",hero],["建議",next]]){
        const r=await api.simulate(c,pick.value,30,(sec,damage)=>{
          status.textContent=label+" · "+sec+" / 30 秒 · 傷害 "+fmt(Math.round(damage));return out.isConnected
        });
        if(!r)return;
        values.push(r.dps)
      }
      status.textContent=api.skill(pick.value)+" · 目前 "+fmt(values[0])+" → 建議 "+fmt(values[1])+" DPS（差額 "+fmt(values[1]-values[0])+"）"
    }catch(e){status.textContent=e.message}
    finally{button.disabled=pick.disabled=false}
  })
}

// Use the device's calendar day, including games that finish after midnight.
const calendarDay=(now=new Date())=>[now.getFullYear(),now.getMonth()+1,now.getDate()].join("-");
export function todayTotals(previous,day,run){
  const row=previous?.day===day?{...previous}:{day,rounds:0,wins:0,seconds:0,idleMs:0,sales:0,relics:0,perfect:0,mini:0,mvp:0,cards:0};
  if(!run)return row;
  row.rounds++;row.wins+=Number(!!run.win);
  for(const k of ["seconds","idleMs","sales","mini","mvp","cards"])if(Number.isFinite(run[k])&&run[k]>0)row[k]+=Math.round(run[k]);
  for(const i of run.kept){
    if(i.tier===4&&i.quality===5)row.relics++;
    if(skillRolls(i).some(a=>a.value>=.20-1e-9))row.perfect++;
  }
  return row
}
function logDay(game,c,win,sales,received,api){
  const k="today."+c.id,counts={mini:0,mvp:0};
  for(const id of game.runCards){
    const rank=api.cardRank?.(+id);
    if(rank===2)counts.mvp++;else if(rank===1)counts.mini++
  }
  const kept=game.runLoot.filter((i,n)=>received?.has(n)&&api.gear[i.id]?.slot);
  const run={...counts,kept,win,sales,seconds:game.time,idleMs:api.activeTime?.(game),cards:game.runCards.length};
  if(!writePref(k,todayTotals(readPref(k),calendarDay(),run)))console.warn("今日統計未儲存")
}
function duration(seconds){
  const n=Math.round(seconds);
  return (n>=3600?Math.floor(n/3600)+"時":"")+Math.floor(n%3600/60)+"分"+String(n%60).padStart(2,"0")+"秒"
}
function readLoadoutRecord(id){
  try{return JSON.parse(localStorage.getItem("leiji.loadout.v1."+id))}catch{return null}
}
function applyTouch(){
  const prefs=readPref("display",{})||{};
  const root=document.documentElement;
  root.dataset.roSize=["large","xl"].includes(prefs.size)?prefs.size:"normal";
  root.classList.toggle("ro-dim",!!prefs.dim);
  root.classList.toggle("ro-eco",!!prefs.eco);
}
function touchSettings(body){
  const wrap=el("details",body,null,"pt-block");
  el("summary",wrap,"平板顯示與掛機省電");
  const prefs=readPref("display",{})||{};
  const save=()=>{if(writePref("display",prefs))applyTouch();else note(wrap,"裝置無法儲存顯示設定")};
  const size=el("select",el("label",wrap,"介面及文字 "));
  for(const [id,title] of [["normal","標準"],["large","放大"],["xl","特大"]])el("option",size,title).value=id;
  size.value=prefs.size||"normal";size.onchange=()=>{prefs.size=size.value;save()};
  for(const [key,label] of [["dim","掛機畫面調暗"],["eco","掛機省電（一般畫面上限 15 FPS）"]]){
    const line=el("label",wrap,null,"plus-option"),input=el("input",line);input.type="checkbox";input.checked=!!prefs[key];
    line.append(label);input.onchange=()=>{prefs[key]=input.checked;save()};
  }
}
if(typeof document!=="undefined"&&document.documentElement?.dataset)applyTouch();
function adventureDesk(hero,api,commands){
  const {body,close}=popup("冒險者管理中心");
  body.classList.add("adv-center");
  const today=todayTotals(readPref("today."+hero.id),calendarDay());
  const worn=hero.inventory.filter(i=>api.equipped(hero,i.uid));
  const owned=new Set(hero.inventory.flatMap(i=>i.cards||[]));
  const catalog=[...api.cardSources().keys()].filter(id=>api.cards[id]);
  const found=catalog.filter(id=>owned.has(id)||hero.cards?.[id]>0).length;
  const summary=el("div",body,null,"adv-summary");
  el("b",summary,hero.name+" · Base Lv "+hero.level+" ／ Job Lv "+hero.jobLevel);
  el("div",summary,"穿戴 T4 聖物 "+worn.filter(i=>i.tier===4&&i.quality===5).length+"／"+worn.length+" 件　·　關卡卡片 "+found+"／"+catalog.length+" 種");
  const shortcuts=el("div",body,null,"adv-actions ro-shortcuts");
  const open=(label,fn)=>btn(shortcuts,label,()=>{close();fn()});
  if(commands.solo&&commands.openNpc){
    open("一鍵配裝",()=>commands.openNpc("loadout-manager"));
    if(commands.queue)open("雷基掛機",commands.queue);
    open("遠征挑戰",()=>commands.openNpc("captain"));
    if(commands.team){
      const team=el("div",body);team.hidden=true;
      btn(shortcuts,"虛擬隊友",()=>{team.hidden=!team.hidden;if(!team.hidden)commands.team(team)});
    }
  }
  if(commands.bag)open("角色背包",commands.bag);
  const dailyTime=today.idleMs||0;
  note(summary,"今日通關率 "+(today.rounds?Math.round(100*today.wins/today.rounds)+"%":"—")+" · 掛機 "+duration(dailyTime/1000));
  const state=$("google-cloud-save");
  if(state)note(summary,state.textContent+" "+(state.dataset?.synced||""));
  const rec=readLoadoutRecord(hero.id);
  if(rec?.label)note(summary,"最近套用 · "+displayFlowLabel(rec));
  touchSettings(body);
  el("b",body,"今日冒險 · "+new Date().toLocaleDateString("zh-TW"));
  const stats=el("div",body,null,"adv-totals");
  for(const [label,value] of [
    ["通關／結算",today.wins+"／"+today.rounds+" 場"],["平均遊戲時間",today.rounds?duration(today.seconds/today.rounds):"—"],
    ["掛機時間",duration(today.idleMs/1000)],["自售收入",fmt(today.sales)+" 點"],
    ["保留 T4 聖物",today.relics+" 件"],["保留 20% 技能裝",today.perfect+" 件"],
    ["小王卡片",today.mini+" 張"],["MVP 卡片",today.mvp+" 張"]
  ]){
    const box=el("div",stats);el("span",box,label);el("b",box,value)
  }
  note(body,"自更新後按本機日期及角色統計單人結算。掛機時間以實際經過時間計算，裝備可同時符合兩項。");
  const actions=el("div",body,null,"adv-actions");
  btn(actions,"裝備分析",()=>capacity(hero,api));
  btn(actions,"刷寶統計",()=>analytics(hero,api));
  btn(actions,"角色養成",commands.study);
  if(commands.queue&&!commands.solo)btn(actions,"掛機管理",()=>{close();commands.queue()});
  btn(actions,"卡片圖鑑",commands.cards);
  btn(actions,"系統資訊",deviceInfo);
  const trigger=$("google-cloud-save");
  if(trigger){
    btn(actions,"存檔管理",()=>{
      if(!confirm("離開普隆德拉，回到選角畫面開啟存檔管理？"))return;
      close();commands.saves()
    });
    if(trigger.textContent&&trigger.textContent!=="Google 雲端存檔"&&trigger.textContent!=="雲端存檔")note(body,"雲端存檔 · "+trigger.textContent)
  }
  return body.closest("dialog")
}

// A trial works on isolated character and equipment copies. The only output is a preview.
export function trialTalents(c,id,rules,weights){
  const steps=trialSteps(c,id,rules,weights);
  let step=steps.next();
  while(!step.done)step=steps.next();
  return step.value
}
function* trialSteps(c,id,rules,weights=new Map()){
  const nodes=rules.nodes(c),limit=rules.limit(c);
  const branches=limit===2?[[0,1],[0,2],[1,2]]:limit===1?[[0],[1],[2]]:[[]];
  const match=t=>t.learn===id||t.start?.skill===id||t.mod?.skill===id||t.mod?.also?.includes(id);
  const direct=nodes.filter(match),focus=new Set(direct.map(t=>t.job+":"+t.branch));
  const paths=[...new Set(direct.map(t=>t.path).filter(Boolean))];
  const plans=[];
  for(const specs of branches){
    const seed={...c,spec:specs[0],secondarySpec:specs[1],talents:{}};
    const allowed=rules.selection(seed);
    const pool=nodes.filter(t=>t.advanced?Array.isArray(allowed)&&allowed.includes(t.id):!limit||t.job!==c.job||specs.includes(t.branch));
    const unlock=direct.filter(t=>t.learn===id||t.advanced&&t.mod?.skill===id);
    if(unlock.length&&!unlock.some(t=>pool.includes(t)))continue;
    for(const path of paths.length?paths:[null]){
      const hero={...seed,talents:{}};
      const priority=new Map();
      function need(t,n){
        if(!t||priority.get(t.id)>=n)return;
        priority.set(t.id,n);
        for(const key of [t.req,t.req2])if(key)need(pool.find(p=>p.id===key),n+1)
      }
      for(const t of pool){
        if(t.path&&paths.includes(t.path)&&t.path!==path)continue;
        const own=match(t),same=focus.has(t.job+":"+t.branch);
        const value=t.learn===id?1000:own?800:t.path&&t.path===path?720:
          (same?200:0)+(t.stat||t.gearStat?100:0)+(c.talents[t.id]?25:0)+(weights.get(t.id)||0);
        need(t,value)
      }
      const ordered=pool.filter(t=>priority.has(t.id)).sort((a,b)=>priority.get(b.id)-priority.get(a.id)||a.row-b.row);
      for(const job of new Set(ordered.map(t=>t.job))){
        const group=ordered.filter(t=>t.job===job);
        const budget=rules.budget?.(hero,job)??Infinity;
        for(let spent=0;spent<budget;spent++){
          if(spent%4===0)yield;
          const t=group.find(t=>(hero.talents[t.id]||0)<t.maxRank&&rules.can(hero,t,allowed));
          if(!t)break;
          hero.talents[t.id]=(hero.talents[t.id]||0)+1
        }
      }
      if(unlock.length&&!unlock.some(t=>hero.talents[t.id]))continue;
      plans.push(hero)
    }
  }
  return plans
}
export function trialSockets(c,chosen,id,api,extra){
  const worn=new Set(Object.values(c.equipped));
  const old=new Map(c.inventory.filter(i=>worn.has(i.uid)).map(i=>[i.uid,i]));
  const used=new Set(),missing=[],pool=new Map(),inventory=[];
  const put=(key,n)=>{if(key&&n>0)pool.set(key,(pool.get(key)||0)+n)};
  if(extra)for(const [key,n] of Object.entries(api.gems()))if(api.trial.gemSkill(key)===id)put(key,n);
  for(const i of old.values())for(const key of i.jewels||[])if(api.trial.gemSkill(key)===id)put(key,1);
  const selected=new Set(Object.values(chosen.equipped));
  for(const [slot,uid] of Object.entries(chosen.equipped)){
    const i=chosen.inventory.find(v=>v.uid===uid);
    const from=old.get(uid)||(!selected.has(c.equipped[slot])&&old.get(c.equipped[slot]));
    const cards=Array(i.cards.length).fill(null),jewels=Array(api.holes(i)).fill(null);
    if(from)used.add(from.uid);
    for(const card of from?.cards||[]){
      if(!card)continue;
      const j=cards.indexOf(null);
      if(j>=0&&api.fitsCard(i,card))cards[j]=card;
      else missing.push(api.card(card))
    }
    for(const key of from?.jewels||[]){
      if(!key||api.trial.gemSkill(key)===id)continue;
      const j=jewels.indexOf(null);
      if(j>=0&&api.fitsGem(i,key)&&!api.trial.gemSkill(key))jewels[j]=key;
      else missing.push(api.gemLabel(key))
    }
    if(!old.has(uid)){
      for(const key of i.jewels||[])if(api.trial.gemSkill(key)===id)put(key,1)
    }
    inventory.push({...i,cards,jewels})
  }
  for(const i of old.values())if(!used.has(i.uid)){
    for(const k of i.cards.filter(Boolean))missing.push(api.card(k));
    for(const k of (i.jewels||[]).filter(Boolean))if(api.trial.gemSkill(k)!==id)missing.push(api.gemLabel(k))
  }
  for(const i of inventory){
    const keys=[...pool.keys()].filter(k=>api.fitsGem(i,k)).sort((a,b)=>api.trial.grade(b)-api.trial.grade(a));
    for(const key of keys){
      while(pool.get(key)>0&&i.jewels.includes(null)){
        i.jewels[i.jewels.indexOf(null)]=key;pool.set(key,pool.get(key)-1)
      }
    }
  }
  for(const i of inventory){
    if(old.has(i.uid))continue;
    const src=chosen.inventory.find(x=>x.uid===i.uid);
    for(const k of src.cards)if(k&&i.cards.includes(null)&&api.fitsCard(i,k))i.cards[i.cards.indexOf(null)]=k;
    for(const k of src.jewels||[])if(k&&!api.trial.gemSkill(k)&&i.jewels.includes(null)&&api.fitsGem(i,k))i.jewels[i.jewels.indexOf(null)]=k
  }
  return {hero:{...chosen,inventory},missing}
}

export function trialGear(c,id,api){
  const own=new Set(Object.values(c.equipped)),busy=api.worn(),groups=new Map(),skill=api.skillsDB[id],focus=new Set([id]);
  for(const i of c.inventory){
    const d=api.gear[i.itemId];
    if(!d?.slot||i.unid||i.owner&&i.owner!==c.id||busy.has(i.uid)&&!own.has(i.uid)||!api.usable(c,d))continue;
    const base=api.score({...i,jewels:[],cards:i.cards.map(()=>null)},c);
    const score=smartScore(i,base,focus,id),roll=skillRolls(i).filter(a=>a.skill===id).reduce((n,a)=>n+a.value,0);
    for(const k of api.slots(d,c.job)){
      if(k==="weapon"&&skill.weapons&&!skill.weapons.includes(d.wtype))continue;
      if(k==="shield"&&skill.needsShield&&d.slot!=="shield")continue;
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push({i,score,roll})
    }
  }
  const builds=[];
  for(const bySkill of [true,false]){
    for(const list of groups.values())list.sort((a,b)=>(bySkill?b.roll-a.roll:0)||b.score-a.score);
    for(const two of [true,false]){
      const hero={...c,equipped:{}};
      for(const k of ["weapon",...[...groups.keys()].filter(k=>k!=="weapon")]){
        if(two&&k==="shield")continue;
        for(const {i} of groups.get(k)||[]){
          if(k==="weapon"&&!!api.twoHand(i)!==two)continue;
          if(api.equip(hero,i.uid,k))break
        }
      }
      if((two&&!hero.equipped.weapon)||api.trial.missingWeapon(hero))continue;
      builds.push(hero)
    }
  }
  return builds
}
function trialIndex(c,id,api){
  const s=api.stats(c),tags=api.skillsDB[id].tags||[],m=api.mods(c)[id]||{};
  const power=tags.some(x=>x==="magic"||x==="magical")?s.powerMagic:tags.includes("ranged")?s.powerRanged:s.powerMelee;
  return power*s.damageMult*(1+(m.dmg||0))/(api.haste(s.haste)*Math.max(.05,1-(m.cd||0)))
}
function describeTrial(parent,c,plan,api){
  const {hero,missing}=plan,detail=el("details",parent,null,"sr-fold");
  const entries=Object.entries(hero.talents),r=api.trial;
  const specs=[hero.spec,hero.secondarySpec].filter(Number.isInteger).map(k=>r.branch(c.job,k));
  el("summary",detail,(specs.join("＋")||"天賦")+" · 查看天賦與裝備");
  const inner=el("div",detail,null,"sr-body");
  for(const job of new Set(entries.map(([k])=>r.node(k).job))){
    const list=entries.filter(([k])=>r.node(k).job===job);
    el("b",inner,r.job(job)+" · "+list.reduce((n,[,v])=>n+v,0)+" 點");
    note(inner,list.map(([k,v])=>r.node(k).name+" "+v).join("、"))
  }
  for(const [k,uid] of Object.entries(hero.equipped)){
    const i=hero.inventory.find(x=>x.uid===uid);
    const part=({head_top:"頭上",head_mid:"頭中",head_low:"頭下",acc1:"飾品一",acc2:"飾品二"})[k]||parts[k]||api.slot(api.gear[i.itemId].slot);
    const title=part+" · "+api.name(i)+(c.equipped[k]===uid?"（原裝）":"");
    el("b",inner,title);
    note(inner,skillRolls(i).map(a=>api.skill(a.skill)+" "+pct(a.value)).join("、")||"無技能詞綴");
    note(inner,"卡片 · "+(i.cards.filter(Boolean).map(k=>api.card(k)).join("、")||"無"));
    note(inner,"寶石 · "+(i.jewels.filter(Boolean).map(k=>api.gemLabel(k)).join("、")||"無"))
  }
  if(missing.length)note(inner,"未帶入（孔位、部位或技能不符） · "+missing.join("、"))
}
function trialPanel(parent,c,api){
  const ids=[...new Set([...api.skills(c),...api.allowed(c)])].filter(k=>api.skillsDB[k]?.create&&api.skillsDB[k].type!=="buff"&&api.trial.available(c,k));
  if(!ids.length)return;
  const box=el("div",parent,null,"pt-block");
  el("b",box,"指定招式 · 自動試配");
  note(box,"每招獨立試配天賦、專精和背包裝備。優先帶入身上同部位卡片與相容屬性寶石，技能寶石只用符合招式的現有寶石。全程不換裝、不扣點。");
  const options=ids.map(k=>[k,api.skill(k)]);
  const a=select(box,"招式 A",options,ids.includes("venom_knife")?"venom_knife":ids[0]);
  const b=select(box,"招式 B",[["","只測 A"],...options],ids.find(k=>k!==a.value&&/音速|無影/.test(api.skill(k)))||"");
  const extra=toggle(box,"可用背包未鑲嵌的對應技能寶石",true);
  note(box,"依技能加成與面板初選，每招最多試打 3 套。固定波利、初階單招、每套 30 秒，不帶寵物出戰。結果受暴擊與觸發機率影響。");
  const bar=el("div",box,null,"pt-wrap"),status=note(box,""),out=el("div",box);
  let cancelled=false;
  const stop=btn(bar,"停止",()=>{cancelled=true;status.textContent="已停止"});stop.hidden=true;
  const run=btn(bar,"自動試配並試打",async()=>{
    cancelled=false;stop.hidden=false;run.disabled=a.disabled=b.disabled=extra.disabled=true;out.replaceChildren();
    const active=()=>!cancelled&&box.isConnected;
    try{
      const scores=[];
      for(const id of new Set([a.value,b.value].filter(Boolean))){
        const name=api.skill(id),result=el("div",out,null,"pt-block");
        el("b",result,name);status.textContent=name+" · 篩選裝備與天賦…";
        await new Promise(r=>requestAnimationFrame(r));if(!active())return;
        const candidates=[],seen=new Set(),gear=trialGear(c,id,api);
        const weights=new Map(),seed=gear[0]||c;
        const probe={...seed,talents:{},inventory:seed.inventory.filter(i=>Object.values(seed.equipped).includes(i.uid))};
        const base=trialIndex(probe,id,api);
        for(const t of api.trial.nodes(c)){
          if(!(t.stat||t.gearStat)||t.advanced)continue;
          const gain=trialIndex({...probe,talents:{[t.id]:t.maxRank}},id,api)/Math.max(.0001,base)-1;
          if(gain>0)weights.set(t.id,Math.min(300,100+gain*500/t.maxRank))
        }
        const steps=trialSteps(c,id,api.trial,weights);
        let start=performance.now(),step=steps.next();
        status.textContent=name+" · 比對專精與配點…";
        while(!step.done){
          if(performance.now()-start>14){
            await new Promise(r=>requestAnimationFrame(r));if(!active())return;
            start=performance.now()
          }
          step=steps.next()
        }
        const plans=step.value;
        if(!api.trial.missingWeapon(c))gear.push(c);
        for(const next of gear){
          const fit=trialSockets(c,next,id,api,extra.checked);
          for(const plan of [...plans,c]){
            const hero={...fit.hero,talents:{...plan.talents},spec:plan.spec,secondarySpec:plan.secondarySpec};
            const key=JSON.stringify([hero.equipped,hero.talents,hero.spec,hero.secondarySpec]);
            if(seen.has(key)||!api.allowed(hero).includes(id))continue;
            seen.add(key);candidates.push({...fit,hero,index:trialIndex(hero,id,api)})
          }
        }
        candidates.sort((x,y)=>y.index-x.index);
        const hit=async(hero,label)=>api.simulate(hero,id,30,(sec,dmg)=>{
          status.textContent=name+" · "+label+" · "+sec+"/30 秒 · "+fmt(dmg)+" 傷害";return active()
        });
        let current=null;
        if(api.allowed(c).includes(id)&&!api.trial.missingWeapon(c)){
          current=await hit(c,"目前配置");if(!active()||!current)return
        }
        note(result,current?"目前配置 · "+fmt(current.dps)+" DPS":"目前配置未解鎖或武器不符");
        let best=null;
        for(const [i,fit] of candidates.slice(0,3).entries()){
          const r=await hit(fit.hero,"候選 "+(i+1)+"/"+Math.min(3,candidates.length));if(!active()||!r)return;
          if(!best||r.dps>best.dps)best={...fit,...r}
        }
        if(!best){note(result,"沒有可用組合，請確認職業、天賦點數或武器。");continue}
        el("strong",result,"試配最高 "+fmt(best.dps)+" DPS · "+best.hits+" 次命中","pt-good");
        if(current?.dps)note(result,"相對目前 "+(best.dps>current.dps?"+":"")+pct(best.dps/current.dps-1)+(current.dps>=best.dps?" · 建議保留現裝":""));
        scores.push({name,dps:best.dps});describeTrial(result,c,best,api)
      }
      status.textContent="試打完成，未更動角色。"+(scores.length===2?scores.map(x=>x.name+" "+fmt(x.dps)).join(" ／ ")+" DPS":"");
    }catch(e){status.textContent="試配中斷 · "+e.message}
    finally{stop.hidden=true;run.disabled=a.disabled=b.disabled=extra.disabled=false}
  },true);
  for(const field of [a,b,extra])field.onchange=()=>{out.replaceChildren();status.textContent=""}
}

export const teamModes={auto:"AI 自動配團",speed:"極速清怪流",safe:"穩定生存流",balance:"攻守平衡流",raid:"特殊副本推圖流",manual:"手動自訂"};
const teamJobs=new Map(LOADOUT_JOBS.map(j=>[j.id,j]));
const teamPools={
  wall:["tank","paladin","lord_knight"],heal:["heal","high_priest"],backup:["reserve","high_priest","soul_linker"],
  wave:["strike","high_wizard","professor","creator","whitesmith"],burst:["strike","sniper","gunslinger","assassin_cross","champion"],
  aid:["aid","gypsy","clown"],cover:["cover","lord_knight","paladin"]
};
function teamJob(hero){
  const id=hero.job==="bard"?(hero.look?.gender==="f"?"gypsy":"clown"):hero.advancedJob;
  return teamJobs.get(id)||LOADOUT_JOBS.find(j=>j.baseJob===hero.job||j.id===hero.job);
}
function teamFlow(hero){
  const job=teamJob(hero);
  let ref=readPref("flow."+hero.id,null);
  if(!ref)try{ref=JSON.parse(localStorage.getItem("leiji.loadout.v1."+hero.id))}catch{}
  return {job,mode:job&&ref?.jobId===job.id&&Object.hasOwn(job.modes,ref.mode)?ref.mode:"clear"};
}
function teamSlot(m){
  if(m.role==="tank"||m.stance)return "wall";
  if(m.role==="reserve")return "backup";
  if(m.role==="strike")return teamPools.wave.includes(m.job)?"wave":"burst";
  return m.role;
}
const teamStrategy=c=>Object.hasOwn(teamModes,c?.strategy)?c.strategy:c?.members?.length?"manual":"auto";
const teamCount=c=>c?.enabled?Math.max(2,Math.min(5,Math.trunc(c.count)||5)):1;
const teamLabel=c=>kitSummary(scoreParty(c).members)||"單人";
const teamType=(mode,raid)=>raid||mode==="raid"?"raid":mode==="clear"?"speed":"balance";
function rate(rows,key,clock="seconds"){
  const valid=rows.filter(r=>Number.isFinite(r[key])&&r[clock]>0);
  if(valid.length<5)return 0;
  return valid.reduce((s,r)=>s+r[key],0)/valid.reduce((s,r)=>s+r[clock],0);
}

// Five new completed runs per decision. Samples are already scoped to one character.
export function displayFlowLabel(record){
  const label=record?.label;
  return record?.mode==="raid"&&record.kind!=="apply-custom"&&typeof label==="string"
    ?label.replace(/大型副本(?:推圖流?|流派?)?/g,"特殊副本推圖流").replace(/深淵湖(?:地下洞穴)?\s*3(?:F| 樓)/g,"深淵湖地下洞穴"):label;
}
export const kitModes={auto:"跟隨配團",clear:"群攻清怪",boss:"單體爆發",raid:"特殊副本推圖流",safe:"生存保護"};
function defaultKit(strategy,mode,raid){
  return strategy==="auto"?(raid?"raid":mode):({safe:"safe",speed:"clear",balance:raid?"raid":"clear",raid:"raid"})[strategy]||mode;
}
export function memberKit(member,config,hero){
  if(Object.hasOwn(kitModes,member.kit)&&member.kit!=="auto")return member.kit;
  const {mode}=teamFlow(hero);
  return defaultKit(teamStrategy(config),mode,false);
}
// Match actual job/role/kit, not array index: members may have been reordered.
function teamKitKey(rows){
  if(!Array.isArray(rows)||!rows.length||rows.some(r=>!Array.isArray(r)||r.length<3))return "";
  return rows.map(r=>[r[0],r[1],r[2]].join("/")).sort().join(",");
}
function currentTeamKitKey(cfg,mode){
  return teamKitKey(scoreParty(cfg).members.map(m=>[m.job,m.role,m.kit&&m.kit!=="auto"?m.kit:defaultKit(cfg.strategy,mode,false)]));
}
function completeTeamSafety(row){
  return typeof row.win==="boolean"&&["deaths","revives","shieldMiss","allyDown"].every(k=>Number.isSafeInteger(row[k])&&row[k]>=0);
}
function teamSafety(rows){
  const sum=k=>rows.reduce((n,r)=>n+r[k],0);
  return [rows.filter(r=>!r.win).length,sum("deaths"),sum("revives"),sum("shieldMiss"),sum("allyDown")];
}
function teamEfficiency(rows){
  const mean=k=>rows.every(r=>Number.isFinite(r[k])&&r[k]>0)?rows.reduce((n,r)=>n+r[k],0)/rows.length:null;
  return {time:mean("seconds"),boss:mean("mvpSeconds"),dps:mean("dps")};
}
function restoreSaferTeam(cfg,job,mode,batch,history){
  if(batch.length!==5||!batch.every(r=>completeTeamSafety(r)&&teamKitKey(r.kitLog)===currentTeamKitKey(cfg,mode))||cfg.autoJob===false||cfg.autoRole===false||cfg.autoTank===false||
    cfg.members.slice(0,cfg.count-1).some((m,i)=>cfg.locks?.[i]||m.manualKit))return false;
  const skills=r=>Array.isArray(r.activeSkills)&&r.activeSkills.length?[...r.activeSkills].sort().join(","):"";
  const control=skills(batch[0]),distance=batch[0].distance,build=batch[0].build;
  if(!control||!batch.every(r=>skills(r)===control&&r.distance===distance&&r.build===build))return false;
  const current=scoreParty(cfg).key+"|"+currentTeamKitKey(cfg,mode),risk=teamSafety(batch),eff=teamEfficiency(batch),groups=new Map();
  for(const r of history){
    if(!completeTeamSafety(r)||skills(r)!==control||r.distance!==distance||r.build!==build||!Array.isArray(r.kitLog)||r.kitLog.length!==cfg.count-1||
      r.kitLog.some(a=>!Array.isArray(a)||!teamJobs.has(a[0])||!Object.hasOwn(squadRoles,a[1])||!Object.hasOwn(kitModes,a[2])||a[2]==="auto")||
      new Set(r.kitLog.map(a=>a[0])).size!==cfg.count-1||r.kitLog.some(a=>a[0]===job.id))continue;
    const k=r.party+"|"+teamKitKey(r.kitLog);
    if(k===current)continue;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(r);
  }
  const candidates=[...groups.values()].filter(a=>a.length>=5).map(a=>a.slice(0,5)).filter(a=>{
    const b=teamSafety(a);
    const rescuesPlayer=b.slice(0,4).every((n,i)=>n<=risk[i])&&b.slice(0,4).some((n,i)=>n<risk[i]);
    const savesTeam=b.every((n,i)=>n<=risk[i])&&b[4]+3<=risk[4]&&b[4]<=risk[4]*.8;
    if(!(b[0]===0&&(rescuesPlayer||savesTeam)))return false;
    // Survival gains must not merely come from making an already safe
    // player fight much longer; allow a rescue from failed/dead runs.
    const e=teamEfficiency(a),rescues=b.slice(0,4).some((n,i)=>n<risk[i]);
    return rescues||(e.time<=eff.time*1.05&&(e.boss==null||eff.boss==null||e.boss<=eff.boss*1.05));
  }).sort((a,b)=>{
    const x=teamSafety(a),y=teamSafety(b);
    for(let i=0;i<4;i++)if(x[i]!==y[i])return x[i]-y[i];
    const u=teamEfficiency(a),v=teamEfficiency(b);
    const speed=(u.boss??u.time)-(v.boss??v.time);
    return speed||u.time-v.time||x[4]-y[4]||(v.dps??0)-(u.dps??0)||b[0].at-a[0].at;
  });
  for(const a of candidates){
    const r=a[0],party=r.party.replace(/^T:/,"").split(",").map(x=>x.split("/"));
    if(party.length!==cfg.count-1||party.some(x=>x.length!==3||!["0","1"].includes(x[2])))continue;
    const rows=r.kitLog.map(([job,role,kit])=>({job,role,kit,stance:party.some(x=>x[0]===job&&x[1]===role&&x[2]==="1")}));
    const trial={...cfg,stance:r.party.startsWith("T:"),members:[...rows,...cfg.members.slice(cfg.count-1)]};
    if(scoreParty(trial).key!==r.party||trial.stance&&rows.some(m=>m.stance)||rows.filter(m=>m.stance).length>1)continue;
    cfg.stance=trial.stance;cfg.members=trial.members;
    return true;
  }
  return false;
}
function tuneMembers(cfg,batch,mode,raid,signal){
  // The observed all-safe experiment can lower ally knockdowns yet increase
  // player deaths and failed clears. Preserve one actual high-output striker.
  const strikes=cfg.members.slice(0,cfg.count-1).map((m,i)=>({m,i,damage:batch.reduce((n,r)=>n+(r.kitLog?.find(x=>x?.[0]===m?.job&&x[1]===m.role)?.[4]??0),0)})).filter(({m,i})=>m?.role==="strike"&&!cfg.locks?.[i]&&!m.manualKit).sort((a,b)=>b.damage-a.damage||a.i-b.i);
  const dedicated=raid&&strikes.length&&(signal==="danger"||signal==="burst"||batch.some(r=>r.shieldMiss>0)||batch.length===5&&batch.every(r=>Number.isFinite(r.mvpSeconds))&&batch.reduce((n,r)=>n+r.mvpSeconds,0)/5>30)?strikes[0].i:-1;
  for(let i=0;i<cfg.count-1;i++){
    const m=cfg.members[i];
    if(!m||cfg.locks?.[i]||m.manualKit)continue;
    const baseline=defaultKit(cfg.strategy,mode,raid);
    let next=baseline;
    const personal=batch.map(r=>r.kitLog?.find(a=>a?.[0]===m.job&&a[1]===m.role)).filter(Boolean);
    const downs=personal.reduce((s,a)=>s+a[3],0);
    const pressure=personal.filter(a=>a[7]>0&&a[3]>0).length;
    if(i===dedicated)next="boss";
    else if(personal.length===5&&(downs>=2||pressure&&signal==="danger"))next=raid&&m.role==="strike"?"raid":"safe";
    else if(signal==="danger"&&m.role!=="strike")next="safe";
    else if(m.role==="strike"&&(signal==="burst"||signal==="danger"&&raid&&batch.length===5&&batch.every(r=>Number.isFinite(r.mvpSeconds)&&r.mvpSeconds>0)&&batch.reduce((n,r)=>n+r.mvpSeconds,0)/5>30))next="boss";
    else if(m.role==="strike"&&signal==="wave")next="clear";
    else if(m.role==="strike"&&signal==="stable"&&baseline!=="safe"&&baseline!=="boss")next=raid?"raid":"clear";
    else if(m.role==="strike"&&baseline==="raid"&&teamSlot(m)==="burst")next="boss";
    else if(m.role==="tank"&&baseline!=="safe")next="raid";
    m.kit=next;
  }
}
export function kitSummary(members){
  return members.map(m=>squadRoles[m.role]+" "+(teamJobs.get(m.job)?.name||m.job)+"·"+kitModes[m.kit||"auto"]+(m.manualKit?"（指定）":"")).join("、");
}
export function planTeam(config,job,mode,options={}){
  const {raid=false,blocked=false,rows=[],stage,difficulty,learning=true,safetyOnly=false,currentBuild}=options;
  const strategy=teamStrategy(config),count=blocked?1:teamCount(config);
  const cfg={...config,enabled:count>1,count,strategy,members:(config?.members||[]).map(m=>({...m}))};
  const originalTeam=scoreParty(config).key+"|"+currentTeamKitKey(config??{},mode);
  const done=reason=>{
    if(safetyOnly&&originalTeam!==scoreParty(cfg).key+"|"+currentTeamKitKey(cfg,mode))cfg.playerCheckBeforeNextTeam=true;
    return {config:cfg,reason,summary:teamModes[strategy]+" · "+count+"人 · "+reason+" · "+teamLabel(cfg)};
  };
  if(blocked){cfg.stance=false;return done("討伐不帶虛擬隊友")}
  if(strategy==="manual"||!job?.modes[mode])return done("保留手動配置");
  if(count===1){cfg.stance=false;return done("單人出戰")}
  const locks=cfg.locks||[],preset=job.modes[mode].squad;
  const policy=strategy==="auto"?teamType(mode,raid):strategy;
  const context=JSON.stringify([job.id,mode,stage,difficulty,raid,count,strategy,locks,cfg.autoJob,cfg.autoRole,cfg.autoTank,cfg.adapt,...(currentBuild!==undefined?[currentBuild]:[])]);
  let signal="",intent=policy,reason="依流派及職業互補",priority=[];
  const same=stage&&context===cfg.context;
  if(!Array.isArray(rows))return done("紀錄無法讀取，保留原隊伍");
  const stageHistory=rows.filter(r=>r?.auto&&r.stage===stage&&r.mode===mode&&r.job===job.id&&r.squad===count&&
    r.cardDifficulty===difficulty&&r.seconds>0&&typeof r.party==="string"&&r.party&&(currentBuild===undefined||!!currentBuild&&r.build===currentBuild));
  const history=stageHistory.filter(r=>r.teamMode===strategy);
  const current=scoreParty(cfg).key;
  const currentKit=currentTeamKitKey(cfg,mode);
  const matchesCurrent=r=>r.party===current&&((!safetyOnly&&currentBuild===undefined)||teamKitKey(r.kitLog)===currentKit);
  const recent=history.filter(r=>matchesCurrent(r)&&r.at>(cfg.reviewed||0));
  if(same&&(!learning||cfg.adapt===false||recent.length<5))
    return done(!learning||cfg.adapt===false?"連戰調整已關閉":"沿用隊伍，樣本 "+recent.length+"/5");
  // The previous team change reset exact player evidence. Once the new team
  // has five comparable runs, give native character adaptation one boundary
  // before considering another team change. Active trials already hold teams.
  const deferPlayer=!!(safetyOnly&&same&&learning&&cfg.adapt!==false&&recent.length>=5&&cfg.playerCheckBeforeNextTeam);
  if(stage){
    cfg.context=context;
    if(!deferPlayer)cfg.reviewed=history[0]?.at||0;
  }else{delete cfg.context;delete cfg.reviewed}
  const batch=(same?recent:history.filter(matchesCurrent)).slice(0,5);
  // Reassess safety between runs; avoid speculative changes to a stable team
  // so the character learner can collect five exact same-context observations.
  if(safetyOnly){
    if(!learning||cfg.adapt===false||batch.length!==5||!batch.every(completeTeamSafety))return done("保持隊伍，等待完整同隊實戰證據");
    const risk=teamSafety(batch);
    if(risk[0]<2&&risk[1]<2&&risk[2]<2&&risk[3]===0&&risk[4]<3){delete cfg.playerCheckBeforeNextTeam;cfg.reviewed=history[0]?.at||0;return done("隊伍安全穩定，保留配置供角色試配");}
  }
  if(stage&&learning&&cfg.adapt!==false&&batch.length===5&&restoreSaferTeam(cfg,job,mode,batch,stageHistory.filter(r=>r.teamMode!=="manual"&&Object.hasOwn(teamModes,r.teamMode)))){
    cfg.reviewed=history[0]?.at||0;return done("近期隊伍安全惡化，回復同關卡較安全的歷史隊伍及個人配裝，重新驗證");
  }
  if(deferPlayer){delete cfg.playerCheckBeforeNextTeam;return done("隊伍已累積五場，先讓雷基試配角色");}
  const sum=k=>batch.reduce((v,r)=>v+(r[k]||0),0);
  if(learning&&cfg.adapt!==false&&batch.length===5){
    const old=history.filter(r=>r.at<batch[4].at).slice(0,5);
    const danger=batch.reduce((v,r)=>v+Math.max(r.revives||0,r.deaths||0),0);
    const bossTime=sum("mvpSeconds")/5,localMvp=mode==="boss"&&String(stage).startsWith("local-mvp:"),bossTimeTarget=localMvp?780:30;
    const loss=raidRecord(batch);
    if(raid&&loss[4]>=2){
      intent="safe";priority=["heal","cover","wall","wave"];signal="danger";reason="毒池倒地，補續航並分散撤離";
    }else if(raid&&(loss[1]+loss[2]>=2||loss[5]>=2)){
      intent="safe";priority=["heal","wall","cover","burst"];signal="danger";reason="王戰重擊或魔法倒地，優先補坦與協防";
    }else if(raid&&loss[0]>=2){
      intent="safe";priority=["heal","wave","wall","aid"];signal="wave";reason="怪群倒地，補清怪與治療";
    }else if(danger>=2||batch.filter(r=>r.win===false).length>=2){
      intent="safe";priority=["heal","wall","cover"];signal="danger";reason="近期死亡、復活或失敗偏多";
    }else if(sum("shieldMiss")>0){
      priority=["burst","heal","wall","burst"];signal="burst";reason="破盾失敗，補單體爆發";
    }else if(sum("allyDown")>=3){
      intent="safe";priority=localMvp?["heal","cover","burst"]:["heal","cover","backup"];signal="danger";reason="隊友頻繁倒地，增加協防及後援";
    }else if(bossTime>bossTimeTarget||old.length===5&&bossTime>(localMvp?120:10)&&bossTime>1.25*old.reduce((v,r)=>v+(r.mvpSeconds||0),0)/5&&old.every(r=>r.mvpSeconds>0)){
      priority=["burst","heal","aid"];signal="burst";reason="MVP 耗時偏長，補單體輸出";
    }else if(batch.every(r=>Number.isFinite(r.kills))&&rate(old,"kills")&&rate(batch,"kills")<rate(old,"kills")*.85){
      priority=["wave","aid","wave"];signal="wave";reason="清怪效率下降超過 15%";
    }else{
      const groups=new Map();
      for(const r of history)if(r.win&&!(r.revives||r.deaths||r.shieldMiss||r.allyDown)){
        if(!groups.has(r.party))groups.set(r.party,[]);
        groups.get(r.party).push(r);
      }
      const yieldRate=(a,k)=>rate(a,k,"elapsed")*3600;
      const sets=[...groups.values()].filter(a=>a.length>=5&&a.every(r=>r.elapsed>0));
      const max=k=>Math.max(1,...sets.map(a=>yieldRate(a,k)));
      const xp=max("baseXP"),money=max("salePoints");
      const value=a=>yieldRate(a,"baseXP")/xp+yieldRate(a,"salePoints")/money;
      sets.sort((a,b)=>value(b)-value(a));
      if(sets.length>1&&value(sets[0])>value(sets[1])*1.05){
        const best=sets[0][0].party.replace(/^T:/,"").split(",").map(s=>s.split("/"));
        priority=best.filter(([id,role])=>teamJobs.has(id)&&Object.hasOwn(squadRoles,role)).map(([job,role])=>teamSlot({job,role}));
        reason="優先採用每小時經驗及售裝收益較高的分工";
      }else if(!danger&&batch.every(r=>r.win&&r.deaths===0&&!r.allyDown)&&strategy!=="safe"){
        priority=raid||policy==="raid"?["heal","burst","wave","aid"]:["wave","burst","aid","wave"];
        signal="stable";reason="連續五場零死亡，增加輸出";
      }
    }
  }
  // Keep a dedicated damage dealer when boss exposure itself is the risk.
  // The individual kit may still become protective if that member actually falls.
  if(raid&&signal==="danger"&&batch.length===5&&batch.every(r=>Number.isFinite(r.mvpSeconds)&&r.mvpSeconds>0)&&batch.reduce((n,r)=>n+r.mvpSeconds,0)/5>30)
    priority=["heal","wall","cover","burst"];
  if(same&&!priority.length){
    tuneMembers(cfg,batch,mode,raid,"");
    return done("依個別倒地紀錄檢查配裝");
  }
  const orders={speed:["wave","wave","aid","burst"],safe:["heal","wall","wave","aid"],
    balance:["heal","wave","burst","aid"],raid:["heal","wall","burst","wave"]};
  const tankHero=["paladin","lord_knight"].includes(job.id);
  const used=new Set([job.id]),filled=[];
  const fixed=i=>locks[i]||cfg.autoJob===false&&cfg.autoRole===false;
  for(let i=0;i<count-1;i++)if(fixed(i)&&cfg.members[i]){
    used.add(cfg.members[i].job);filled.push(teamSlot(cfg.members[i]));
  }
  const autoTank=cfg.autoTank!==false;
  const lockedTank=cfg.members.slice(0,count-1).some((r,i)=>locks[i]&&r.stance);
  if(autoTank)cfg.members.slice(count-1).forEach((m,i)=>{if(!locks[i+count-1])m.stance=false});
  if(autoTank)cfg.stance=!lockedTank&&tankHero&&["safe","raid","balance"].includes(intent)&&!filled.includes("wall");
  if(cfg.stance)filled.push("wall");
  if(job.id==="high_priest")filled.push("heal");
  if(["gypsy","clown"].includes(job.id))filled.push("aid");
  if(teamPools.wave.includes(job.id))filled.push("wave");
  const order=[...priority,...(strategy==="auto"&&mode==="boss"&&!raid&&!priority.length?["burst"]:[]),...orders[intent].filter(k=>!priority.includes(k)),...preset.members.map(teamSlot),"wave","burst","aid","cover","backup","wave","burst"];
  let tank=cfg.stance||lockedTank;
  const held=new Set(filled.filter(k=>k!=="wave"&&k!=="burst"));
  for(let i=0;i<count-1;i++){
    const old=cfg.members[i];
    if(locks[i]&&old)continue;
    let slot;
    while(order.length){
      const k=order.shift(),j=filled.indexOf(k);
      if(j>=0){filled.splice(j,1);continue}
      if(held.has(k))continue;
      if(k==="wall"&&(tank||cfg.members.slice(0,i).some(x=>x.role==="tank")))continue;
      if(!["wave","burst"].includes(k)&&cfg.members.slice(0,i).some(x=>teamSlot(x)===k))continue;
      slot=k;break;
    }
    if(cfg.autoRole===false&&old)slot=teamSlot(old);
    const [role,...pool]=teamPools[slot]||teamPools.burst;
    const preferred=preset.members.filter(r=>teamSlot(r)===slot).map(r=>r.job);
    const chosen=[...preferred,...pool].find(id=>!used.has(id)&&teamJobs.has(id))||pool[0];
    const next={job:cfg.autoJob===false&&old?old.job:chosen,role:cfg.autoRole===false&&old?old.role:role};
    next.stance=autoTank?next.role==="tank"&&!tank:!!old?.stance;
    if(next.stance)tank=true;
    used.add(next.job);if(old?.manualKit){next.kit=old.kit;next.manualKit=true}
    cfg.members[i]=next;
  }
  tuneMembers(cfg,learning&&cfg.adapt!==false&&batch.length===5?batch:[],mode,raid,signal);
  if(cfg.members.some((m,i)=>i<count-1&&m.kit==="safe"&&batch.filter(r=>r.kitLog?.[i]?.[0]===m.job&&r.kitLog[i][3]>0).length>=2))reason+="，個別倒地偏多改生存裝";
  return done(reason);
}
export function prepareTrainingTeam(hero,stage,diff,raid,blocked=false,safetyOnly=false,machine){
  const key="squad."+hero.id,saved=readPref(key,null);
  if(!saved||blocked)return "";
  const {job,mode:preferredMode}=teamFlow(hero),localMvp=String(stage).startsWith("local-mvp:"),mode=localMvp?"boss":raid?"raid":preferredMode==="raid"?"clear":preferredMode;
  const difficulty=localMvp?"MVP ×"+diff.pace:diff.raid!=null?"副本等級 "+diff.raid:raid?"固定":diff.easy===1?"簡單":"普通";
  const result=planTeam(saved,job,mode,{stage,difficulty,raid,rows:readPref("combat."+hero.id,[]),learning:trainingLearningEnabled(),safetyOnly,currentBuild:machine?teamBuildSignature(hero,machine.plan,machine.environment,machine.ruleset):null});
  if(JSON.stringify(saved)!==JSON.stringify(result.config)&&!writePref(key,result.config))return "隊伍未儲存，保留現有設定";
  if(raid)diff.raidTank=result.config.stance===true;
  return teamLabel(saved)===teamLabel(result.config)&&scoreParty(saved).key===scoreParty(result.config).key?result.summary:"原隊伍 "+teamLabel(saved)+" → "+result.summary;
}
export function squadReadiness(config={},level=1){
  const count=Math.max(1,Math.min(5,Number(config.count)||1)),warnings=[],roles=[];
  const tanks=config.stance?["玩家"]:[];
  for(let i=0;i<count-1;i++){
    const m=config.members?.[i],label="隊友 "+(i+1);
    if(!m?.job||!Object.hasOwn(squadRoles,m.role)){warnings.push(label+" 缺職業或分工");continue}
    roles.push(squadRoles[m.role]);
    if(m.stance)tanks.push(label);
  }
  if(count>1&&!tanks.length&&!roles.includes(squadRoles.tank))warnings.push("未設坦職或坦克姿態");
  const ready=!warnings.length;
  const summary=count+" 人 · Base Lv."+level+" · "+(roles.join(" / ")||"無同行隊友")+
    " · 坦克姿態："+(tanks.join("、")||"未開啟")+(count>1?" · 隊友本局等級跟隨玩家":"");
  return {ready,summary,warnings};
}
const squadRoles={tank:"坦克",heal:"奶媽",aid:"輔助",cover:"協防",reserve:"後援",strike:"主攻擊手"};
function squadStyle(id){
  if(["mage","wizard","sage","soul_linker","alchemist"].includes(id))return "magic";
  if(["archer","hunter","bard","gunslinger","ninja"].includes(id))return "ranged";
  if(["priest","acolyte","monk"].includes(id))return "support";
  if(["swordsman","knight","crusader","merchant","blacksmith"].includes(id))return "heavy";
  return "fast";
}
function squadChoice(job,index,jobs){
  if(typeof job==="string"&&job.startsWith("awakened_")&&jobs.some(j=>j.id===job.slice(9)))job=job.slice(9);
  const exact=jobs.find(j=>j.id===job);
  if(exact)return exact.id;
  // Migrate legacy first jobs and classes without a promotion without shifting party slots.
  const previous={swordsman:"knight",mage:"wizard",archer:"hunter",acolyte:"priest",
    merchant:"blacksmith",thief:"assassin",gunslinger:"hunter",ninja:"assassin",
    taekwon:"monk",soul_linker:"sage"};
  if(Object.hasOwn(previous,job))job=previous[job];
  // Earlier rosters derived the bard's appearance from its position.
  return jobs.find(j=>j.base===job&&(!j.gender||j.gender===(index?"f":"m")))?.id;
}
export function soloRoster(config,jobs){
  if(config?.enabled!==true||!Array.isArray(config.members))return [];
  return config.members.slice(0,Number.isInteger(config.count)?Math.min(4,Math.max(0,config.count-1)):4).map((row,i)=>row&&({...row,job:squadChoice(row.job,i,jobs)})).filter(row=>row&&jobs.some(j=>j.id===row.job)&&Object.hasOwn(squadRoles,row.role))
        .map(({job,role,stance,kit,manualKit})=>({job,role,...stance?{stance:true}:{},...kit&&Object.hasOwn(kitModes,kit)?{kit,...manualKit?{manualKit:true}:{}}:{}}));
}
export function squadPanel(parent,hero,jobs,build){
  if(!parent||parent.querySelector(".solo-squad"))return;
  const key="squad."+hero.id, saved=readPref(key,null);
  const slots=soloRoster({...saved,enabled:true,count:5},jobs);
  let loadoutSquad=null;
  try{
    const rec=JSON.parse(localStorage.getItem("leiji.loadout.v1."+hero.id)||"null");
    const jid=rec?.jobId||(hero.job==="bard"?(hero.look?.gender==="f"?"gypsy":"clown"):(hero.advancedJob||hero.job));
    const jobEntry=LOADOUT_JOBS.find(j=>j.id===jid||j.baseJob===hero.job&&(!j.gender||j.gender===(hero.look?.gender||"m")));
    loadoutSquad=rec?.squad||jobEntry?.modes?.[rec?.mode||"clear"]?.squad||null;
  }catch{}
  const defaults=Array.isArray(loadoutSquad?.members)&&loadoutSquad.members.length===4
    ? loadoutSquad.members.map(m=>[m.job,m.role,m.stance===true])
    : [["paladin","tank",true],["high_priest","heal",false],["high_wizard","strike",false],["gypsy","aid",false]];
  const config={...saved,strategy:teamStrategy(saved),locks:Array.from({length:4},(_,i)=>!!saved?.locks?.[i]),enabled:saved?.enabled===true,count:saved?.enabled?Math.max(2,Math.min(5,saved.count||slots.length+1)):1,
    stance:saved?saved.stance===true:loadoutSquad?.selfStance===true,members:defaults.map(([job,role,st],i)=>slots[i]||{job:squadChoice(job,i,jobs)??jobs[0].id,role,stance:st})};
  const preflight=!!parent.querySelector("[data-rounds]");
  const area=el(preflight?"details":"div",parent,null,"solo-squad");
  const summary=preflight?el("summary",area):null;
  if(summary){
    summary.style.cssText="cursor:pointer;min-height:44px;box-sizing:border-box;padding:11px 0;font-weight:700;line-height:1.5;overflow-wrap:anywhere";
    try{area.open=localStorage.getItem("leiji.squad.open")==="1"}catch{}
    area.addEventListener("toggle",()=>{
      try{localStorage.setItem("leiji.squad.open",area.open?"1":"0")}catch{}
    });
  }
  const heading=parent.querySelector("[data-rounds]")?.previousElementSibling;
  if(heading)heading.before(area);
  el("strong",area,"進階二轉隊伍 · Base Lv "+hero.level+" · 人數含自己");
  const formation=select(area,"配團模式",Object.entries(teamModes),config.strategy);
  formation.style.cssText="min-height:40px;max-width:100%;color:#172843;background:#fff;border-radius:8px";
  const options=el("div",area);options.style.cssText="display:flex;flex-wrap:wrap;gap:5px 12px";
  const boxes={};
  function toggle(parent,title,value,change){
    const label=el("label",parent,null,"squad-stance"),input=el("input",label);
    input.type="checkbox";input.checked=value;label.append(title);input.onchange=()=>change(input.checked);return input;
  }
  for(const [field,title] of Object.entries({autoJob:"自動職業",autoRole:"自動分工",autoTank:"自動姿態",adapt:"結算後最佳化"})){
    boxes[field]=toggle(options,title,config[field]!==false,v=>{config[field]=v;refresh()});
  }
  const autoAll=el("button",area,"交由雷基全自動配團","inv-chip");autoAll.type="button";
  autoAll.onclick=()=>{config.strategy="auto";formation.value="auto";config.locks=[false,false,false,false];for(const m of config.members){delete m.manualKit;delete m.kit}for(const [key,box] of Object.entries(boxes)){if(key!=="stance"){config[key]=true;box.checked=true}}refresh()};
  const hint=el("small",area);
  formation.onchange=()=>{
    if(config.strategy==="manual")config.manual={stance:config.stance,members:config.members.map(m=>({...m}))};
    config.strategy=formation.value;
    if(config.strategy==="manual"&&config.manual){
      config.members=config.members.map((m,i)=>config.locks[i]?m:{...config.manual.members[i]});
      config.stance=config.manual.stance;
      const owner=config.members.findIndex((m,i)=>m.stance&&config.locks[i]);
      if(owner!==-1)config.stance=false;
      config.members.forEach((m,i)=>{if(config.stance||owner!==-1&&owner!==i)m.stance=false});
    }
    refresh();
  };
  function refresh(){
    const {job,mode}=teamFlow(hero);
    delete config.context;delete config.reviewed;delete config.playerCheckBeforeNextTeam;
    Object.assign(config,planTeam(config,job,mode).config);
    draw();save();
  }
  function edited(i){delete config.context;delete config.reviewed;draw();save()}
  const group=el("div",area,null,"squad-count");
  function stance(parent,row,name){
    const label=el("label",parent,null,"squad-stance"),input=el("input",label);
    input.type="checkbox";input.checked=row.stance===true;
    label.append(name+"坦克姿態");
    if(row===config)boxes.stance=input;
    input.disabled=row!==config&&config.locks[config.members.indexOf(row)];
    input.onchange=()=>{
      if(input.checked&&config.members.some((m,i)=>m!==row&&config.locks[i]&&m.stance)){
        input.checked=false;hint.textContent="請先解除主坦鎖定。";return;
      }
      if(input.checked){config.stance=false;for(const m of config.members)m.stance=false}
      row.stance=input.checked;config.autoTank=false;boxes.autoTank.checked=false;
      edited(config.members.indexOf(row));
    };
  }
  stance(area,config,"我的");
  el("small",area,"姿態開啟時，傷害 −20%、承傷 −15%、仇恨 ×5。");
  const list=el("div",area),info=el("small",area),readiness=()=>{const r=squadReadiness(config,hero.level);info.textContent=r.summary+(r.warnings.length?"\n\u6AA2\u67E5\uFF1A"+r.warnings.join("\u3001"):"\n\u968A\u4F0D\u57FA\u672C\u7D44\u5408\u5B8C\u6574")};
  const save=()=>{if(!writePref(key,config))info.textContent="設定未儲存，請檢查裝置空間。";else readiness()};
  for(let n=1;n<=5;n++){
    const choice=el("button",group,n+" 人","inv-chip");choice.type="button";
    choice.onclick=()=>{config.count=n;config.enabled=n>1;refresh()};
  }
  function draw(){
    if(summary)summary.textContent="虛擬隊友設定（"+config.count+" 人含自己｜"+teamModes[config.strategy]+"）";
    options.hidden=config.strategy==="manual";options.style.display=options.hidden?"none":"flex";
    boxes.stance.checked=!!config.stance;
    hint.textContent=options.hidden?"手動配置會保留。":"只有勾選「鎖定隊友」才固定該隊友；相同條件每 5 場評估一次。";
    [...group.children].forEach((b,i)=>{b.classList.toggle("active",config.count===i+1);b.setAttribute("aria-pressed",String(config.count===i+1))});
    list.replaceChildren();
    readiness();
    for(let i=0;i<config.count-1;i++){
      const entry=config.members[i],box=el("div",list,null,"squad-member");
      const row=el("div",box,null,"solo-row");
      const job=select(row,"隊友 "+(i+1)+" · 職業",jobs.map(j=>[j.id,j.name]),entry.job);
      const role=select(row,"分工",Object.entries(squadRoles),entry.role);
      const kit=select(box,"個人配裝",Object.entries(kitModes),entry.manualKit?entry.kit:"auto");
      kit.disabled=!!config.locks[i];
      kit.onchange=()=>{
        if(kit.value==="auto"){delete entry.manualKit;delete entry.kit}
        else{entry.manualKit=true;entry.kit=kit.value}
        refresh();
      };
      el("small",box,"目前配裝 · "+kitModes[memberKit(entry,config,hero)]);
      toggle(box,"鎖定隊友",!!config.locks[i],v=>{if(v)entry.kit=memberKit(entry,config,hero);config.locks[i]=v;delete config.context;draw();save()});
      job.disabled=role.disabled=!!config.locks[i];
      stance(box,entry,"");
      const note=el("small",box);
      const desc={tank:"前排吸引敵人並分擔傷害",heal:"治療血量比例最低的成員",aid:"支援全隊，縮短虛擬隊友攻擊間隔",cover:"緩速近敵並分擔傷害",reserve:"後排攻擊，危急時補血",strike:"集中攻擊頭目和菁英"};
      const details=el("details",box,null,"squad-kit");
      if(!build)details.hidden=true;
      const summary=el("summary",details,"查看技能、天賦與配裝");
      function update(){
        note.textContent=desc[entry.role];
        details.open=false;details.replaceChildren(summary);
      }
      job.onchange=()=>{entry.job=job.value;edited(i)};
      role.onchange=()=>{entry.role=role.value;edited(i)};
      update();
      details.ontoggle=()=>{
        if(!details.open||details.childElementCount>1||!build)return;
        const {c,stats,lines,tier,attack}=build(hero,{...entry,raidStage:teamFlow(hero).mode==="raid"?(config.context?.stage||"raid"):undefined,kit:memberKit(entry,config,hero)},i);
        el("strong",details,"Job Lv "+c.jobLevel+" · T"+tier+" · HP "+stats.maxHp+" · 攻擊 "+Math.round(attack)+" · DEF "+Math.round(stats.def));
        el("div",details,Object.entries(c.stats).map(([k,v])=>k.toUpperCase()+" "+v).join(" · "));
        for(const line of lines)el("div",details,line);
      };
    }
  }
  draw();
}
function squadHud(members){
  const hud=globalThis.document?.getElementById?.("hud");
  if(!hud||!members.length||document.getElementById("run-party"))return {};
  const panel=document.createElement("div");
  panel.id="run-party";panel.className="raid-compact squad-live";
  const badge=document.createElement("b");
  badge.style.cssText="align-self:flex-start;background:#102137dc;color:white;padding:0 5px;font-size:11px;border-radius:4px";
  panel.append(badge);
  const rows=members.map(m=>{
    const row=document.createElement("div");
    m.threatRow=row;
    row.className="rp-row";
    row.innerHTML='<b></b><small></small><span></span><i role="progressbar"></i>';
    const [name,job,status,fill]=row.children;
    name.textContent=squadRoles[m.role];job.textContent=m.actor.jobName;
    row.title=name.textContent+" · "+job.textContent;
    panel.append(row);
    let last="";
    return ()=>{
      const dead=!m.hp,percent=dead?Math.floor((3-m.down)*100/3):Math.max(1,Math.round(100*m.hp/m.max));
      const text=dead?(percent?"救援 "+percent+"%":"倒地"):m.action+" "+percent+"%";
      if(last===text)return;
      last=status.textContent=text;
      row.classList.toggle("down",dead);
      row.dataset.health=dead?"down":percent<=30?"low":percent<=60?"wounded":"healthy";
      fill.style.setProperty("--raid-fill",percent+"%");
      fill.setAttribute("aria-label",row.title+(dead?" 救援進度":" 血量"));
      fill.setAttribute("aria-valuenow",percent);
    };
  });
  hud.append(panel);
  let next=0;
  return {remove:()=>panel.remove(),render(game,now){
    const mode=game._m7Q?.plan.viewMode;
    const hide=mode===2||mode===4||game.state==="over";
    if(panel.hidden!==hide)panel.hidden=hide;
    if(hide||now<next)return;
    next=now+150;
    const label="全隊 Lv."+members[0].level;
    if(badge.textContent!==label)badge.textContent=label;
    for(const update of rows)update();
  }};
}
import { critWithBonus } from "./standalone-stealth.js";
import { HIT_DRAIN_FRACTION, NIGHTMARE_CURSE, BLEED_ON_HIT } from "./standalone-card-triggers.js";
import { PUMPKIN, COOKIE_FEAST, GOBLIN_SNOWBALL } from "./standalone-xmas-cards.js";
import { magicWarded } from "./standalone-abyss-lake.js";
import { clockCardDamage, clockGuardDamage } from "./standalone-clock-tower-cards.js";
// All timings are simulation seconds. No browser timers or per-projectile sprites.
export function squadBuff(m,id,values,end){
  (m.effects??=new Map()).set(id,{values,end});
  m.buffDirty=true;
}
export function squadBonuses(m,time){
  if(!m.buffDirty&&m.nextExpiry>time)return m.bonus;
  const out=Object.create(null);
  m.nextExpiry=Infinity;m.buffDirty=false;
  for(const [id,b] of m.effects||[]){
    if(b.end<=time){m.effects.delete(id);continue}
    m.nextExpiry=Math.min(m.nextExpiry,b.end);
    for(const [k,v] of Object.entries(b.values))if(Number.isFinite(v))out[k]=(out[k]||0)+v;
  }
  return m.bonus=out;
}
export function squadRoll(v,bonus,parts,roll=Math.random){
  const chance=Math.min(1,critWithBonus(v,bonus));
  let crits=0;
  for(let i=0;i<parts;i++)if(roll()<chance)crits++;
  return crits;
}
export function squadEnqueue(m,time,interval,count,fn,key){
  const q=m.tasks??=[];
  if(key){
    const old=q.find(t=>t.key===key);
    if(old){old.count=count;old.fn=fn;old.interval=interval;return}
  }
  if(q.length<96)q.push({at:time+interval,interval,count,fn,key});
}
export function squadTick(m,time){
  const q=m.tasks;
  if(!q?.length)return;
  if(!m.hp){q.length=0;return}
  for(let i=q.length-1;i>=0;i--){
    const t=q[i];
    if(time+1e-6<t.at)continue;
    t.at+=t.interval;
    if(t.fn()===false||--t.count<=0)q.splice(i,1);
  }
}
function squadHeal(m,value){
  if(!m.hp||!(value>0))return;
  const amount=Math.min(m.max-m.hp,value);
  m.hp+=amount;m.healed=(m.healed||0)+amount;
}
export function squadReset(m,time,id){
  const index=m.build.rotation.findIndex(r=>r.id===id);
  if(index<0||!(m.ready?.[index]>time)||m.resetAt?.[index]>time)return;
  (m.resetAt??=[])[index]=time+1;
  m.ready[index]=time;m.resets=(m.resets||0)+1;
}
export function squadRecover(m,now,damage,parts){
  const v=m.build.stats;
  let fraction=v.lifesteal||0;
  if(v.ext?.hunterFlyChance)for(let i=0;i<parts;i++)if(Math.random()<v.ext.hunterFlyChance)fraction+=HIT_DRAIN_FRACTION/parts;
  if(!(fraction>0))return;
  if(!(m.drainAt>now)){m.drainAt=now+1;m.drainLeft=m.max*.03}
  const amount=Math.min(m.drainLeft,damage*fraction);
  m.drainLeft-=amount;squadHeal(m,amount);
}
function squadWound(game,m,e,kind,dps,seconds,source){
  if(!(dps>0)||!m.hp)return;
  // Refresh a given caster/target/skill only. Keep other sources independent.
  const stamps=m.dotIds??=new WeakMap();
  if(!stamps.has(e))stamps.set(e,m.dotSerial=(m.dotSerial||0)+1);
  const count=Math.max(1,Math.ceil(seconds*2));
  squadEnqueue(m,game.time,seconds/count,count,()=>{
    if(e.dead||e.removed||e.hp<=0)return false;
    const hp=e.hp;
    game.damageEnemy(e,dps*seconds/count,{final:true,squadMid:m.mid,part:squadRoles[m.role]+" · "+source+" · "+kind});
    m.dealt=(m.dealt||0)+Math.max(0,hp-Math.max(0,e.hp));
  },kind+"/"+source+"/"+stamps.get(e));
}

// One short summary per run, carried by the normal combat record.
export function raidLoss(game,enemy,amount,magic,pool=false){
  if(!game._m7Q||!game.raid||game.coop)return;
  const a=game.raidLosses??=[0,0,0,0,0,0];
  const rank=pool?"mvp":enemy?.def?.boss;
  a[rank==="mvp"?2:rank==="mini"?1:0]++;
  if(pool)a[4]++;
  else if(amount>=game.stats.maxHp*.2)a[3]++;
  if(magic)a[5]++;
}
export function raidRecord(rows){
  const a=[0,0,0,0,0,0];
  for(const r of rows)if(Array.isArray(r?.rx))for(let i=0;i<6;i++){
    const v=r.rx[i];if(Number.isInteger(v)&&v>0&&v<=100)a[i]+=v;
  }
  return a;
}
export function raidReason(a){
  return "倒地 小怪 "+a[0]+"／小王 "+a[1]+"／MVP "+a[2]+" · 重擊 "+a[3]+"／毒池 "+a[4]+"／魔法 "+a[5];
}
// The game supplies the exact telegraph shape and hit predicate. No wall clock timers.
const zones=new WeakMap(), routes=new WeakMap();
export function raidWarning(g,b,shape,seconds,contains){
  if(!g._m7Q||g.coop||!g.raid||!b.def?.boss)return;
  const list=zones.get(g)||[];
  if(list.length>=48)list.splice(0,list.length-47);
  list.push({b,phase:b.tierFury,end:g.time+seconds,shape,contains});
  zones.set(g,list);
}
export function raidExit(g,p,x,y,walk,index=0){
  if(!g._m7Q||g.coop||!g.raid||g.raid.state?.gateAt)return;
  const list=zones.get(g),pools=g.raid.pools,r=g.script?.raidPools?.radius||0;
  if(!list?.length&&!pools?.length)return;
  const now=g.time;
  if(list&&list.checkedAt!==now){list.checkedAt=now;for(let i=list.length-1;i>=0;i--){
    const w=list[i];if(w.end<now||w.b.dead||w.b.removed||w.phase!==w.b.tierFury)list.splice(i,1);
  }
  }
  if(!list?.length&&!pools?.length)return;
  const prev=routes.get(p);
  if(prev&&prev.game===g&&prev.at<=now&&now-prev.at<.12&&prev.last===list?.at(-1)&&prev.pool===pools?.at(-1)){
    if(!prev.goal||Math.hypot(prev.goal[0]-p.x,prev.goal[1]-p.y)>15)return prev.goal;
  }
  const cache={game:g,at:now,last:list?.at(-1),pool:pools?.at(-1)};
  routes.set(p,cache);
  const unsafe=(a,b)=>{
    if(r&&pools)for(const v of pools)if((a-v.x)**2+(b-v.y)**2<(r+12)**2)return true;
    if(list)for(const w of list)if(w.contains(w.shape,a,b))return true;
    return false;
  };
  const dir=Math.atan2(y-p.y,x-p.x);
  if(!unsafe(p.x,p.y)&&!unsafe(p.x+55*Math.cos(dir),p.y+55*Math.sin(dir)))return;
  const base=index?index*2.4:dir;
  for(const step of [55,115,205,315,470,620]){
    let best=-Infinity,goal;
    for(let i=0;i<12;i++){
      const angle=base+i*Math.PI/6,a=p.x+step*Math.cos(angle),b=p.y+step*Math.sin(angle);
      if(unsafe(a,b)||!walk(a,b))continue;
      let score=Math.cos(angle-dir)+.6*Math.cos(angle-base);
      if(index&&Math.hypot(a-g.player.x,b-g.player.y)<64)score-=2;
      if(g.soloSquad?.members)for(const m of g.soloSquad.members)if(m.hp&&m.mid!==index&&Math.hypot(a-m.x,b-m.y)<64)score-=2;
      if(score>best){goal=[a,b];best=score}
    }
    if(goal)return cache.goal=goal;
  }
}
export function raidSpell(game,boss,amount,fn){
  let mask=0;
  fn.raidImpact=(shape,contains)=>{
    if(!game.raid||game.coop||!game.soloSquad?.members)return;
    for(const m of game.soloSquad.members){
      const bit=1<<m.mid;
      if(m.hp&&!(mask&bit)&&contains(shape,m.x,m.y)){
        mask|=bit;m.hit(boss.damage*amount,boss,true);
      }
    }
  };
  return fn;
}


export function squadIncoming(game,m,amount,attacker,stance,magic=false,roll=Math.random){
  const now=game.time,v=m.build?.stats,active=squadBonuses(m,now),ext=v?.ext||{};
  const direct=attacker?.def&&!attacker.dead&&!attacker.removed;
  if(magic&&magicWarded(m,ext,now,roll))return 0;
  if(!magic&&direct&&((v?.flee||active.flee)&&Math.random()<Math.min(.5,1-(1-(v?.flee||0))*(1-(active.flee||0)))||
    active.autoguard&&Math.random()<active.autoguard)){
    m.avoided=(m.avoided||0)+1;return 0;
  }
  const low=m.hp<m.max*.4?(ext.xmasLowHpGuard||0):0;
  const reduction=Math.min(.6,(v?.damageReduction||0)+(active.reduction||0)+low);
  const def=(v?.armor||0)+(v?.def||0)+(active.armor||0);
  let taken=amount*(m.guardUntil>now?.85:1)*(stance?.85:1)*(1-reduction)*100/(100+def);
  if(magic)taken*=1-(ext.magicResist||0);
  if(ext.clockGuard){
    const state={time:now,clockReadyAt:m.clockReadyAt,stats:{ext,maxHp:m.max}};
    taken=clockGuardDamage(state,taken,reduction,.75);m.clockReadyAt=state.clockReadyAt;
  }
  if(!magic&&direct){
    if(ext.nightmareCurseChance&&Math.random()<ext.nightmareCurseChance)game.applyStatus?.(attacker,NIGHTMARE_CURSE);
    if(ext.killerMantisChance&&Math.random()<ext.killerMantisChance)squadWound(game,m,attacker,"流血",m.max*BLEED_ON_HIT.maxHpPerSecond,BLEED_ON_HIT.seconds,"殺人螳螂");
  }
  return Math.max(1,taken);
}
export function startSquad(game,hero,rows,actors,selfTank=false,growth={damage:0,hp:0}){
  // Base gear stays cached. Only the current run contributes level bonuses.
  let runLevel=game.level??1;
  const maxAt=base=>Math.max(1,Math.round(base*(1+growth.hp*Math.max(0,runLevel-1))));
  const members=rows.map(({job,role,hp,down,build,stance=false,returnIn=15,immune=0},index)=>{
    const actor=actors[index],style=squadStyle(build?.c?.job??job),level=game.level??hero.level;
    const baseHp=build?.stats.maxHp??game.stats.maxHp,max=maxAt(baseHp);
    const member={actor,mid:index+1,stance,job,role,level,style,build,baseHp,max,hp:Number.isFinite(hp)?Math.max(0,Math.min(max,hp)):max,down:Number.isFinite(down)?Math.min(3,Math.max(0,down)):0,returnIn:Number.isFinite(returnIn)?Math.min(15,Math.max(0,returnIn)):15,immune:hp>0&&Number.isFinite(immune)?Math.min(3,Math.max(0,immune)):0,action:'集結',cd:index*.24,aid:0,mirror:true,
      falls:0,stuck:0,escapeUntil:0,escapeHeading:null,
      get x(){return actor.x},get y(){return actor.y},
      hit(amount,attacker,magic=false){
        if(!this.hp||this.immune>1e-6||!Number.isFinite(amount)||amount<=0)return;
        this.hp=Math.max(0,this.hp-squadIncoming(game,this,amount,attacker,stance,magic));
        if(!this.hp){this.effects?.clear();this.buffDirty=true;if(this.tasks)this.tasks.length=0;this.targets=this.echo=0}
        if(!this.hp){this.falls=(this.falls||0)+1;this.down=3;this.returnIn=15;actor.hold="dead"}
      }};
    if(!member.hp){actor.hold="dead";member.down||=3}
    game.entityLayer.addChild(actor.p.view);
    actor.update(0);
    return member;
  });
  const player=game.player;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const health=v=>v===player?game.hp/game.stats.maxHp:v.hp/v.max;
  function syncLevel(){
    if(game.level==null||game.level===runLevel)return;
    runLevel=game.level;
    for(const m of members){
      const max=maxAt(m.baseHp);
      // Preserve missing HP and never revive a downed teammate on level-up.
      if(m.hp)m.hp=Math.max(1,m.hp+max-m.max);
      m.max=max;
      m.level=runLevel;
    }
  }
  const hud=squadHud(members);
  let clock=0,tank=null;
  const nearby=[],density=new Map();
  const claims=new Map();
  function resetRoute(m){
    m.heading=m.path=m.turn=m.destination=null;
    m.replan=0;
  }
  function act(m,i,dt){
    const a=m.actor,p=a.p;
    if(!m.hp){a.update(dt);return}
    if(m.immune===3){a.update(dt);return}
    m.cd-=dt;m.aid-=dt;
    const backup=m.role==="reserve",healer=m.role==="heal"||backup,front=m.role==="tank"||m.stance,attack=m.role==="strike",support=m.role==="cover";
    const range=m.style==="ranged"?390:m.style==="magic"?305:m.style==="support"?230:92;
    const strategy=m.build?.kit==="clear"?"crowd":m.build?.kit==="safe"?"safe":game._m7Q?.plan?.strategy||"boss";
    const safeMode=strategy==="safe",crowdMode=strategy==="crowd";
    let target=null,best=Infinity,nearest=null,near=Infinity;
    const ally=healer||support||m.role==="aid"?[player,...members.filter(v=>v.hp&&v!==m)].reduce((a,b)=>health(a)<=health(b)?a:b):player;
    const inRange=[],nearThreats=[],cellCounts=crowdMode?density:null;
    for(const enemy of nearby){
      if(enemy.dead||enemy.removed||enemy.hiddenUntil>game.time)continue;
      const dx=enemy.x-player.x,dy=enemy.y-player.y;
      if(Math.abs(dx)>540||Math.abs(dy)>540)continue;
      const d=Math.hypot(dx,dy);
      if(d>540)continue;
      const personal=dist(enemy,m);
      if(personal<near){nearest=enemy;near=personal}
      if(!front&&personal<220&&nearThreats.length<10)nearThreats.push(enemy);
      const threat=support&&health(ally)<.6&&dist(ally,enemy)<135;
      const shamanBonus=enemy.def?.shaman?420:0;
      const cluster=cellCounts?Math.sqrt(Math.min(12,cellCounts.get(Math.floor(enemy.x/160)+","+Math.floor(enemy.y/160))||1)):1;
      const score=(personal*.6+d*.4)/cluster-(threat?240:0)-shamanBonus-(front&&enemy.def.boss?360:0)-(enemy===m.focus?35:0)-(attack?(enemy.def.boss?(crowdMode?280:600):enemy.elite?250:0):0);
      // Spread comparable trash targets without abandoning priority threats.
      const ordinary=!enemy.def.boss&&!enemy.def.t3&&!enemy.elite&&!shamanBonus&&!threat;
      const cost=score+(ordinary?(claims.get(enemy)||0)*48:0);
      if(cost<best){best=cost;target=enemy}
      if(support&&d<195&&!enemy.def.boss&&inRange.length<7)inRange.push(enemy);
    }
    // Keep normal role scoring (including focus memory) independent of shield duty.
    m.focus=target;
    const bell=game.moonBell;
    const shelter=bell?.open&&!bell.owner.dead?bell:null;
    const boss=bell?.cat||(game.raid?.state?.shield>0?game.raid.boss:null);
    const shield=boss&&!boss.dead&&!boss.removed&&!(boss.hp<=0)&&!(boss.hiddenUntil>game.time);
    const raid=game.raid;
    const dragon=Number.isInteger(raid?.state?.floor)&&!game.coop?raid.boss:null;
    const fighting=dragon&&!dragon.dead&&!dragon.removed&&dragon.hp>0&&!shelter;
    const guard=fighting&&m.stance&&front&&
      ["knight","crusader","swordsman","paladin","lord_knight"].includes(m.build?.c?.job??m.job);
    const trip=Number.isInteger(raid?.state?.floor)&&!game.coop&&game._m7Q?.plan?.focus==="tracking"&&strategy==="boss";
    const gunRaid=fighting&&trip;
    const regroup=trip&&!fighting&&(health(player)<.75||members.some(v=>!v.hp));
    // The leader kites outside the normal 540 search circle. Keep both marksmen
    // attacking from their own legal range, without overriding rescue or retreat.
    const marksman=gunRaid&&m.style==="ranged"&&attack&&!m.rescue;
    const protect=(fighting||regroup)&&healer&&game.hp>0&&health(player)<(trip?.86:.6);
    if(marksman)target=dragon;
    if(guard)target=dragon;
    if(shield)target=boss;
    if(target&&!m.rescue&&!shield&&game._m7Q&&members.length>1)
      claims.set(target,(claims.get(target)||0)+1);
    const side=i%2?1:-1;
    const unit=(from,to)=>{
      const dx=to.x-from.x,dy=to.y-from.y,d=Math.hypot(dx,dy);
      return d?[dx/d,dy/d]:[side,0];
    };

    const retreat=health(m)<(safeMode?.38:.28)&&!front;
    const anchor=retreat?(members.find(v=>v.hp&&v.role==="heal"&&v!==m)||player):ally;
    let x=anchor.x+side*(45+i*14),y=anchor.y+(healer?64:front?-64:20);
    m.action=retreat?"退守":healer?"支援":support?"協防":"集結";
    if(shelter){
      x=shelter.x;y=shelter.y;m.action="避難";nearThreats.length=0;
    }else if(m.rescue){
      x=m.rescue.x;y=m.rescue.y;m.action="施救";
      if(dist(m,m.rescue)<55){x=p.x;y=p.y}
    }else if(guard){
      // Face breath attacks away from the back line.
      const [ux,uy]=unit(player,dragon);
      x=dragon.x+ux*60;y=dragon.y+uy*60;m.action="接敵";
    }else if((shield||marksman)&&fighting&&!retreat&&!protect&&range>160){
      // Stay within the equipped skill's reach; fan out to avoid stacking.
      const [ux,uy]=unit(dragon,player);
      x=dragon.x+ux*range*.76-uy*side*45;
      y=dragon.y+uy*range*.76+ux*side*45;
      m.action=shield?"破盾":"進攻";
    }else if(protect&&dist(m,player)>190){
      x=player.x;y=player.y;m.action="護援";
    }else if(target&&!retreat){
      const [ux,uy]=unit(anchor,target),gap=dist(anchor,target);
      const flank=side*(front?14:range<150?32:64);
      let advance=gap-range*(front?.44:.78);
      if(!shield&&(healer||m.role==="aid"))advance=Math.max(-145,Math.min(65,advance));
      if(!shield&&support)advance=Math.max(-65,Math.min(110,advance));
      x=anchor.x+ux*advance-uy*flank;y=anchor.y+uy*advance+ux*flank;
      m.action=front?"接敵":support?"協防":healer?"支援":"進攻";
      if((!shield||nearest===boss)&&!front&&range>160&&nearest&&near<range*(safeMode?.56:.48)){
        const [rx,ry]=unit(nearest,m);
        x=p.x+rx*95-ry*side*35;y=p.y+ry*95+rx*side*35;m.action="拉開";
      }
    }
    // Keep the healer inside cast range even when the leader is kiting.
    if((fighting||regroup)&&healer&&!m.rescue&&(!retreat||protect)){
      const reach=Math.hypot(x-player.x,y-player.y);
      const leash=trip?145:225;
      if(reach>leash&&(gunRaid||!shield||protect)){
        x=player.x+(x-player.x)*leash/reach;y=player.y+(y-player.y)*leash/reach;
      }
    }
    const radius=Math.hypot(x-player.x,y-player.y);
    if(!shelter&&!shield&&!guard&&radius>405&&!m.rescue){
      x=player.x+(x-player.x)*405/radius;y=player.y+(y-player.y)*405/radius;
    }
    // Regi-style optimized pathing: A* detour around walls + multi-angle crowd/wall steering + smooth heading.
    const walkable=(wx,wy)=>(!game.bounds||wx>=game.bounds.x0&&wx<=game.bounds.x1&&wy>=game.bounds.y0&&wy<=game.bounds.y1)&&(!game.walk||game.walk.lineClear(p.x,p.y,wx,wy));
    const exit=!shelter&&raidExit(game,p,x,y,walkable,m.mid);
    if(exit){[x,y]=exit;m.path=null;m.escapeUntil=0;m.heading=null;m.action="避開範圍攻擊"}
    const destination=shelter||m.rescue||(retreat?anchor:target||anchor);
    if(m.destination!==destination){
      resetRoute(m);
      m.destination=destination;
    }
    let destX=x,destY=y;
    if(game.walk&&Math.hypot(destX-p.x,destY-p.y)>16&&!walkable(destX,destY)){
      if(game.time>=(m.replan||0)||Math.hypot(x-m.pathX,y-m.pathY)>90){
        m.pathX=x;m.pathY=y;
        const dest=game.walk.nearestWalkable(destX,destY);
        m.path=dest?game.walk.pathTo(p.x,p.y,...dest):null;
        m.replan=game.time+(m.rescue ? .3 : m.path?.length ? .75 : .35);
      }
      while(m.path&&m.path.length>1&&(Math.hypot(m.path[0].x-p.x,m.path[0].y-p.y)<12||walkable(m.path[1].x,m.path[1].y)))m.path.shift();
      if(m.path&&m.path.length){destX=m.path[0].x;destY=m.path[0].y}
    }else{m.path=null;m.replan=0}
    const dx=destX-p.x,dy=destY-p.y,len=Math.hypot(dx,dy),walk=len>12;
    let vx=0,vy=0;
    if(walk){
      let steerAngle=Math.atan2(dy,dx);
      const angles=[0,.38,-.38,.78,-.78,1.18,-1.18,1.57,-1.57,2,-2,2.55,-2.55,Math.PI];
      const nearby=!shelter&&game._m7Q&&!m.rescue&&!shield?members.filter(v=>v!==m&&v.hp&&dist(m,v)<44):null;
      let bestSteer=-Infinity,chosen=steerAngle;
      for(const off of angles){
        const cand=steerAngle+off,ca=Math.cos(cand),sa=Math.sin(cand);
        if(!walkable(p.x+ca*10,p.y+sa*10))continue;
        // Repel overlapping party members only while travelling, never during rescue.
        let spacing=0;
        if(nearby)for(const mate of nearby){
          spacing+=Math.max(0,44-Math.hypot(p.x+ca*28-mate.x,p.y+sa*28-mate.y))*.017;
        }
        let sc=2*Math.cos(off)-spacing+(m.heading!=null?.85*Math.cos(cand-m.heading):0);
        if(m.escapeHeading!=null&&game.time<m.escapeUntil)sc+=2.3*Math.cos(cand-m.escapeHeading);
        if(!walkable(p.x+ca*44,p.y+sa*44))sc-=m.path?.length?.5:2.5;
        if(!front&&!exit){
          const avoid=safeMode?135:85;
          for(const w of nearThreats){
            if(w===target)continue;
            const wx=w.x-p.x,wy=w.y-p.y,proj=Math.max(0,Math.min(100,wx*ca+wy*sa)),sep=Math.hypot(wx-ca*proj,wy-sa*proj);
            if(sep<avoid)sc-=2.6*(1-sep/avoid);
          }
        }
        if(sc>bestSteer){bestSteer=sc;chosen=cand}
      }
      if(m.heading!=null&&bestSteer>-Infinity){
        const turn=Math.atan2(Math.sin(chosen-m.heading),Math.cos(chosen-m.heading));
        const clamped=m.heading+Math.max(-.62,Math.min(.62,turn));
        if(walkable(p.x+Math.cos(clamped)*16,p.y+Math.sin(clamped)*16))chosen=clamped;
      }
      m.heading=chosen;
      const stride=Math.min(len,dt*290);
      let nx=p.x+Math.cos(chosen)*stride,ny=p.y+Math.sin(chosen)*stride;
      if(game.walk){
        [nx,ny]=game.walk.resolveSwept(p.x,p.y,nx,ny);
        if(Math.hypot(nx-p.x,ny-p.y)<stride*.2){
          const turn=m.turn||side;
          [nx,ny]=game.walk.resolveSwept(p.x,p.y,p.x-turn*dy/len*stride,p.y+turn*dx/len*stride);
          if(Math.hypot(nx-p.x,ny-p.y)<stride*.2)m.turn=-turn;
        }
      }else if(game.bounds){const b=game.bounds;nx=Math.min(b.x1,Math.max(b.x0,nx));ny=Math.min(b.y1,Math.max(b.y0,ny))}
      vx=(nx-p.x)/stride;vy=(ny-p.y)/stride;
      p.x=nx;p.y=ny;
      const progress=len-Math.hypot(destX-p.x,destY-p.y);
      m.stuck=progress<1.5?m.stuck+dt:Math.max(0,m.stuck-dt*1.5);
      if(m.stuck>=.75){
        m.turn=-(m.turn||side);
        m.escapeHeading=chosen+m.turn*1.18;
        m.escapeUntil=game.time+1.1;
        m.stuck=0;m.path=null;m.replan=0;
      }
    }else{m.heading=null}
    a.update(dt,vx,vy);
    // Sword line Provoke has 170 reach and a six second base cooldown.
    // Let the raid own threat, forced duration and expiry.
    if(guard&&!m.rescue&&raid.provoke&&raid.state.target!==m.mid&&raid.state.until<=raid.state.time&&
       (!gunRaid||(!shield&&!(raid.state.stun>raid.state.time)))&&
       game.time>=(m.provokeAt??0)&&dist(m,dragon)<=170&&
       (!game.walk||game.walk.lineClear(p.x,p.y,dragon.x,dragon.y))){
      raid.provoke(m.mid);
      m.provokeAt=game.time+6;m.action="挑釁";
    }
    if(m.aid<=0&&healer&&(!(m.checkHeal>game.time)||health(player)<.6||health(ally)<.4)){
      m.checkHeal=game.time+.3;
      const leader={hp:game.hp,max:game.stats.maxHp};
      const tank=gunRaid&&leader.hp>leader.max*.85&&members.find(v=>v.stance&&v.hp>0&&health(v)<.35&&dist(m,v)<300);
      const low=tank|| (protect?leader:[leader,...members.filter(b=>b.hp>0)].sort((l,r)=>l.hp/l.max-r.hp/r.max)[0]);
      if(low.hp<low.max*(backup?.42:.94)&&dist(m,low.actor?low:player)<300){
        const amount=Math.ceil(low.max*(m.style==="support"?.16:.12)+m.level*.2+(m.build?.stats.int||0)*.5);
        const effective=Math.min(amount,low.max-low.hp);m.healed=(m.healed||0)+effective;if(low.actor)low.hp=Math.min(low.max,low.hp+amount);else if(game.healFromSquad)game.healFromSquad(amount,m.mid);else game.healPlayer(amount);
        if(low.actor||!game.healFromSquad)game.raid?.supportThreat?.(effective,m.mid);
        m.aid=(backup?5:3.2)*(m.build?.haste??1);m.action="治療";a.face((low.actor?low:player).x,(low.actor?low:player).y);p.attack();return;
      }
    }
    if(shelter||m.rescue)return;
    if(support&&!shield&&inRange.length&&m.aid<=0){
      for(const enemy of inRange)enemy.slowUntil=Math.max(enemy.slowUntil||0,game.time+1.5);
      m.aid=2.5*(m.build?.haste??1);
    }
    if(!target||m.cd>0||dist(m,target)>range+Number(target.def.radius||0)||game.walk&&!game.walk.lineClear(p.x,p.y,target.x,target.y))return;
    a.face(target.x,target.y);
    if(m.build?.rotation){
      const kit=m.build,v=kit.stats,now=game.time,skills=kit.rotation;
      const ready=m.ready??=new Float64Array(skills.length);
      let choice=0,score=-1;
      for(let j=0;j<skills.length;j++){
        if(ready[j]>now)continue;
        const s=skills[j];
        if(s.id==="advanced_martyr"&&health(m)<=.35||s.id==="advanced_berserk"&&health(m)>=.6)continue;
        if(s.effect==="guard"&&health(m)>.8&&!front)continue;
        if(s.effect==="heal"&&health(ally)>.9)continue;
        const priority=s.effect==="guard"||s.effect==="heal"?10:s.effect==="buff"?6:
          (s.focus?4:0)+(s.area&&!target.def.boss?2:0)+(j?1:0);
        if(priority>score){choice=j;score=priority}
      }
      if(score<0){m.cd=.15;return}
      p.attack();
      const s=skills[choice],bless=s.blessings[Math.min(s.blessings.length-1,Math.max(0,Math.floor((m.level-20)/10)+1))];
      const active=squadBonuses(m,now);
      ready[choice]=now+s.cd/(1+(bless?.cd||0)+(active?.haste||0)/100)*(members.some(b=>b.hp&&b.role==="aid")?.9:1);
      m.cd=.35;m.action=s.name;
      if(!s.native&&s.effect==="guard"){squadBuff(m,s.id,{reduction:.15},now+Math.min(5,s.cd*.7));return}
      if(!s.native&&s.effect==="heal"){
        const amount=Math.min((ally===player?game.stats.maxHp:ally.max)*(1-health(ally)),v.int+v.maxHp*.08);
        if(ally!==player)ally.hp+=amount;
        else if(game.healFromSquad)game.healFromSquad(amount,m.mid);else game.healPlayer(amount);
        m.healed=(m.healed||0)+amount;return;
      }
      if(!s.native&&s.effect==="buff"){squadBuff(m,s.id,{damage:.15},now+Math.min(6,s.cd*.8));return}
      const extra=choice&&m.echo>0&&m.echoUntil>now&&s.effect==="hit";
      if(extra)m.echo--;
      const part=squadRoles[m.role]+" · "+a.jobName+" · "+s.name;
      const extension=v.ext||{},combo=new WeakMap();
      const hit=(enemy,scale=1,status={},parts=s.hits)=>{
        const time=game.time;
        if(!m.hp||enemy.dead||enemy.removed||enemy.hiddenUntil>time||enemy.hp<=0)return;
        const buff=squadBonuses(m,time),before=enemy.hp;
        const flags={...s.hit,...bless?.hit,...status,src:s.id,fromX:p.x,fromY:p.y};
        const {poison,burn,bleed,bleedDps,burnDps,...other}=flags;
        if(s.control&&!enemy.def.boss&&!other.slow)other.slow=1.5;
        if(s.id==="detecting"&&!other.mark){other.mark=.1;other.markTime=4}
        if(other.mark||other.freezeChance||other.blind||other.freeze||other.slow||other.stun||other.weaken||other.knock)game.applyStatus?.(enemy,other);
        if(poison)squadWound(game,m,enemy,"中毒",poison*(s.basePower||1)*(1+(v.poisonDmg||0)+(v.dotDmg||0))*(v.poisonIntX||1),3+(flags.poisonTime||0)+(v.poisonTime||0),s.id);
        if(!s.damage)return;
        const n=Math.max(1,Math.min(48,Math.round(parts)*(extra?2:1)));
        const crits=squadRoll(v,(buff.crit||0)+(flags.critBonus??(s.id==="advanced_sharpshot"?.15:0)),n);
        m.crits=(m.crits||0)+crits;
        const mult=1+crits/n*(v.critMult+(buff.trueSight||0)+(flags.critDmg||0)-1);
        const power=s.damage*v.damageMult*(1+(buff.damage||0))*mult*(extension.jobDmg??1)*
          (1+growth.damage*Math.max(0,runLevel-1))*(1+(bless?.dmg||0))*
          (m.boostUntil>time?1.15:1)*(healer&&!backup?.55:1);
        const factor=squadDamageFactor({time,enemies:nearby},enemy,{src:s.id,pierced:enemy!==target});
        let group=combo.get(enemy);
        if(!group){group={};combo.set(enemy,group)}
        game.damageEnemy(enemy,power*factor*scale*(extra?2:1)*clockCardDamage(extension,enemy,s.tags),
          {final:true,squadMid:m.mid,part,combo:group,teamCrit:crits>0,teamSource:s.id,fromX:p.x,fromY:p.y});
        const dealt=Math.max(0,before-Math.max(0,enemy.hp)||0);
        if(!dealt)return;
        m.dealt=(m.dealt||0)+dealt;
        squadRecover(m,time,dealt,n);
        if(crits){
          if(v.critStun&&!enemy.def.boss)enemy.stunUntil=Math.max(enemy.stunUntil||0,time+v.critStun);
          if(extension.xmasPumpkin&&!(m.pumpkinAt>time)){
            const x=enemy.x,y=enemy.y;
            m.pumpkinAt=time+PUMPKIN.cooldown;
            squadEnqueue(m,time,PUMPKIN.delay,1,()=>{
              for(const e of nearby)if(e!==enemy&&!e.dead&&!e.removed&&Math.hypot(e.x-x,e.y-y)<=PUMPKIN.radius){
                const hp=e.hp;
                game.damageEnemy(e,dealt*extension.xmasPumpkin,{final:true,squadMid:m.mid,part:part+" · 南瓜"});
                m.dealt+=Math.max(0,hp-Math.max(0,e.hp));
              }
            });
          }
        }
        if(enemy.dead||enemy.hp<=0){
          if(extension["fin.refresh."+s.id])squadReset(m,time,s.id);
          if(extension.killOrder&&enemy.markOf?.("detecting",time)>0)squadReset(m,time,"detecting");
          if(extension.xmasCookieHeal&&(m.cookie=(m.cookie||0)+1)>=COOKIE_FEAST.kills){
            m.cookie=0;squadHeal(m,m.max*extension.xmasCookieHeal);
          }
          return;
        }
        if(extension.xmasSnowball&&Math.random()<1-(1-extension.xmasSnowball)**n)game.applyStatus?.(enemy,{slow:GOBLIN_SNOWBALL.seconds});
        if(v.stunChance&&!enemy.def.boss&&Math.random()<1-(1-v.stunChance)**n)enemy.stunUntil=Math.max(enemy.stunUntil||0,time+1);
        const dot=1+(v.dotDmg||0);
        if(burn||burnDps)squadWound(game,m,enemy,"燃燒",((burnDps||0)+dealt*(burn||0)/3)*dot,3,s.id);
        if(bleed||bleedDps)squadWound(game,m,enemy,"流血",((bleedDps||0)*(v.powerMelee||1)+dealt*(bleed||0)/3)*dot,3,s.id);
      };
      const bonusHits=(bless?.count||0)+(bless?.bolts||0);
      const pulse=(point,scale=1,status={},line=false,anchor=target)=>{
        const radius=s.radius*(1+(bless?.area||0))+(bless?.splashR||0);
        const dx=point.x-p.x,dy=point.y-p.y,len=Math.max(1,Math.hypot(dx,dy));
        const apply=e=>hit(e,typeof scale==="function"?scale(e):scale,typeof status==="function"?status(e):status);
        if(anchor)apply(anchor);
        let left=Math.min(8,4+(bless?.targets||0));
        for(const e of nearby){
          if(e===anchor||e.dead||e.removed||e.hiddenUntil>game.time)continue;
          if(line===true&&s.id==="advanced_sharpshot"){
            const x=e.x-p.x,y=e.y-p.y,t=(x*dx+y*dy)/len;
            if(t<0||t>(s.native.length||500)*(s.reach+(bless?.reach||0))||Math.abs(x*dy-y*dx)/len>(s.native.width||64))continue;
          }else if(dist(e,point)>radius)continue;
          apply(e);if(!--left)break;
        }
      };
      // One simulation queue per member, serviced by the existing 10 Hz step.
      if(s.native&&!m.unsupported?.has(s.id)){
        const duration=(s.native.duration||5)*(1+(bless?.duration||0));
        const healPlayer=value=>{
          const amount=Math.min(m.max-m.hp,value);
          m.hp+=amount;m.healed=(m.healed||0)+amount;
        };
        const proxy={stats:{...v,maxHp:m.max},get hp(){return m.hp},set hp(value){m.hp=value},
          healPlayer,applyStatus:(e,status)=>game.applyStatus?.(e,status),hidePlayer:seconds=>m.guardUntil=now+seconds};
        try{s.native.cast({game:proxy,enemy:target,point:target,duration,show(){},random:Math.random,
          imitate:()=>{
            const other=skills.find(x=>x!==s&&x.effect==="hit"&&x.damage>0&&x.id!==kit.basic);
            if(!other||!s.damage)return false;
            hit(target,.65*other.damage/s.damage);return true;
          },
          buff:b=>squadBuff(m,s.id,b,now+duration),
          charge:(key,n)=>{if(key==="windWalk"){m.echo=n;m.echoUntil=now+duration}else m.targets=n},
          repeat:(n,delay,fn)=>{
            let index=0;fn(index++);
            if(n>1)squadEnqueue(m,now,delay,n-1,()=>{if(target.dead||target.removed)return false;fn(index++)});
          },
          hit:(e,scale=1,status)=>hit(e,scale*(1+bonusHits/s.hits),status,s.hits+bonusHits),
          area:(point,scale,status)=>pulse(point,scale,status),
          line:(point,status)=>pulse(point,1,status,true),
          field:(point,n,dt,scale,status,delay=0)=>{
            const spot={x:point.x,y:point.y};
            const fire=()=>pulse(spot,scale,status,false,null);
            let left=Math.max(1,Math.round(n*(1+(bless?.duration||0))));
            if(!delay){fire();left--}
            if(left)squadEnqueue(m,now+(delay||dt)-dt,dt,left,fire);
          }
        })}catch(error){
          (m.unsupported??=new Set()).add(s.id);
          console.warn("隊友技能改用簡化判定",s.id,error);
        }
        return;
      }
      const count=Math.min(12,s.hits+bonusHits);
      const radius=s.radius*(1+(bless?.area||0))+(bless?.splashR||0);
      if(s.periodic&&!s.summon){
        const spot={x:target.x,y:target.y};
        const ticks=Math.max(1,Math.min(20,Math.round(count*(1+(bless?.duration||0)))));
        const fire=()=>pulse(spot,1/s.hits,{},false,null);
        fire();if(ticks>1)squadEnqueue(m,now,s.interval,ticks-1,fire);
        return;
      }
      if(s.summon){
        const strike=()=>{
          let best=null,distance=Infinity;
          for(const e of nearby)if(!e.dead&&!e.removed){
            const d=dist(e,m);if(d<distance){best=e;distance=d}
          }
          if(best&&distance<range*s.reach)hit(best,1/Math.max(count,5),{},1);
        };
        strike();squadEnqueue(m,now,1,Math.min(10,Math.round(4*(1+(bless?.duration||0)))),strike,"pet/"+s.id);
        return;
      }
      hit(target,count/s.hits,{},count);
      const pierce=(bless?.pierce||0)+(s.pierce||0);
      if(s.area||bless?.targets||bless?.splash||m.targets>0||s.projectile&&pierce>0){
        let left=Math.min(8,(s.area?3:0)+(bless?.targets||0)+(m.targets>0?1:0)+(bless?.splash?1:0)+(pierce>0?1:0));
        if(m.targets>0)m.targets--;
        const dx=target.x-p.x,dy=target.y-p.y,len=Math.max(1,Math.hypot(dx,dy));
        for(const e of nearby){
          if(e===target||e.dead||e.removed||e.hiddenUntil>game.time)continue;
          if(s.projectile&&!s.area&&pierce>0){
            const x=e.x-p.x,y=e.y-p.y,t=(x*dx+y*dy)/len;
            if(t<len||t>range*(s.reach+(bless?.reach||0))||Math.abs(x*dy-y*dx)/len>24+(e.def.radius||0))continue;
          }else if(dist(e,target)>radius)continue;
          hit(e,bless?.splash||.55);if(--left<=0)break;
        }
      }
      return;
    }
    p.attack();
    m.cd=m.style==="fast"?.48:m.style==="magic"?1.15:.85;
    const kit=m.build,v=kit?.stats;
    m.cd*=(kit?.haste??1)*(members.some(b=>b.hp&&b.role==="aid")?.9:1);
    const base=kit?kit.attack*v.damageMult*(1+Math.min(1,v.critChance)*(v.critMult-1))*(v.ext.jobDmg??1):Math.max(game.stats.atk||0,game.stats.matk||0,1);
    // The engine applies stance once in limitFuryDamage using squadMid.
    const power=base*(1+growth.damage*Math.max(0,runLevel-1))*(kit?.skillFactor??1)*(healer&&!backup?.55:1)*(m.style==="fast"?.66:1);
    const hit=(enemy,scale)=>game.damageEnemy(enemy,power*scale*(kit&&(enemy.def.boss||enemy.elite)?v.bossEliteMult:1),{final:!!kit,squadMid:m.mid,part:squadRoles[m.role]+" · "+a.jobName+(kit?.skillName?" · "+kit.skillName:""),fromX:p.x,fromY:p.y});
    hit(target,1);
    if(m.style==="magic"){
      let left=3;
      for(const enemy of game.enemies)if(enemy!==target&&!enemy.dead&&!enemy.removed&&dist(enemy,target)<86){hit(enemy,.55);if(!--left)break}
    }
  }
  return {members,syncLevel,render:hud.render,dispose:hud.remove,
    regroup(){for(const m of members){m.actor.p.x=player.x;m.actor.p.y=player.y;m.focus=m.rescue=null;resetRoute(m)}},
    step(dt){
      syncLevel();
      if(game.state!=="playing"||player.dead||game.timeStopUntil>game.time)return;
      if(game._m7Q&&game.bosses?.some(b=>b.def?.boss==="mvp"&&!b.dead&&!b.removed&&(b.hiddenUntil??0)<=game.time))
        game.teamBossTime=(game.teamBossTime||0)+dt;
      // Combat time only. Losing proximity resets rescue, never the fallback timer.
      for(const m of members){
        if(m.hp){m.immune=Math.max(0,m.immune-dt);continue}
        const near=dist(player,m)<80||members.some(v=>v.hp&&dist(v,m)<80);
        m.down=near?m.down-dt:3;
        m.returnIn-=dt;
        if(m.down>1e-6&&m.returnIn>1e-6)continue;
        m.hp=Math.max(1,Math.round(m.max*(m.down<=1e-6?.5:.3)));
        m.down=0;m.returnIn=15;m.immune=3;
        m.actor.p.x=player.x;m.actor.p.y=player.y;
        m.actor.hold=null;m.focus=m.rescue=null;resetRoute(m);m.action="回場";
      }
      clock+=dt;if(clock<.099)return;
      const elapsed=clock;clock=0;
      claims.clear();nearby.length=0;density.clear();
      for(const e of game.enemies){
        if(e.dead||e.removed||e.hiddenUntil>game.time)continue;
        const x=e.x-player.x,y=e.y-player.y,d=x*x+y*y;
        if(d>1100*1100)continue;
        nearby.push(e);
        if(d<=540*540){
          const key=Math.floor(e.x/160)+","+Math.floor(e.y/160);
          density.set(key,(density.get(key)||0)+1);
        }
      }
      for(const m of members){
        if(!m.hp)continue;
        squadTick(m,game.time);
        if(game.state!=="playing")return;
        const regen=squadBonuses(m,game.time).regen||0;
        if(regen)squadHeal(m,regen*elapsed);
      }
      for(const m of members){m.previousRescue=m.rescue;m.rescue=null}
      const fallenTeam=members.filter(v=>!v.hp).sort((a,b)=>a.down-b.down||b.returnIn-a.returnIn);
      let available=members.length-fallenTeam.length;
      for(const fallen of fallenTeam){
        if(game.moonBell?.open||game.moonBell?.cat)break;
        if(game.raid?.state?.shield>0&&available<=1)break;
        if(game._m7Q&&fallen.returnIn<fallen.down-1e-6)continue;
        if(dist(player,fallen)>=80){
          let risk=0;
          for(const e of nearby)if(dist(e,fallen)<125){
            risk+=e.def?.boss?4:1;if(risk>=5)break;
          }
          // One helper can maintain several overlapping rescue circles.
          if(members.some(v=>v.rescue&&dist(v,v.rescue)<55&&dist(v,fallen)<80))continue;
          let best=null,score=Infinity;
          for(const v of members){
            if(!v.hp||v.rescue)continue;
            if(!game.coop&&Number.isInteger(game.raid?.state?.floor)&&game._m7Q?.plan?.focus==="tracking"&&game._m7Q.plan.strategy==="boss"&&dist(v,fallen)>=80&&
              ((v.role==="heal"&&health(player)<.75)||(v.stance&&game.raid.boss&&!game.raid.boss.dead)))continue;
            // Hold the boss away from casualties. Nearby allies still rescue passively.
            if(game.raid?.boss&&game.raid.state?.target===v.mid&&dist(v,fallen)>=80)continue;
            const distance=dist(v,fallen);
            const blocked=distance>=80&&game.walk&&!game.walk.lineClear(v.x,v.y,fallen.x,fallen.y);
            if(distance>=80&&risk>=4&&health(v)<.4)continue;
            const cost=risk*(1-health(v))*120+(v.role==="heal"&&health(player)<.55?200:0)+distance+(distance<80?-400:0)+(blocked?240:0)
              -(v.previousRescue===fallen?75:0)+(health(v)<.3?160:0)+(v.role==="tank"||v.stance?180:v.role==="reserve"?-90:0);
            if(cost<score){best=v;score=cost}
          }
          if(best){best.rescue=fallen;available--}
        }
      }

      for(let i=0;i<members.length&&game.state==="playing";i++)act(members[i],i,elapsed);
      tank=members.find(m=>m.hp&&m.stance)||members.find(m=>m.hp&&m.role==="tank")||members.find(m=>m.hp&&m.role==="cover");
    },
    attract(enemy){
      if(!enemy?.def||player.dead)return;
      if(enemy.def.boss||enemy.def.t3){if(!tank?.hp||!tank.stance||game.raid)return}
      else if(!tank?.hp||dist(tank,enemy)>=180){
        let best,range=Math.min(180,dist(player,enemy)/(selfTank?5:1));
        for(const m of members)if(m.hp){const d=dist(m,enemy);if(d<range){best=m;range=d}}
        return best;
      }
      if((selfTank||tank.stance)&&dist(tank,enemy)/(tank.stance?5:1)>=dist(player,enemy)/(selfTank?5:1))return;
      const dx=enemy.x-tank.x,dy=enemy.y-tank.y;
      if(dx*dx+dy*dy<180*180)return tank;
    },
    guard(amount,attacker,magic=false){
      if(!tank?.hp||!Number.isFinite(amount)||amount<=0||dist(tank,player)>200)return amount;
      const share=Math.min(amount*.25,tank.hp);tank.hit(share,attacker,magic);return amount-share;
    },
    selfTank,snapshot(){syncLevel();return members.map(({job,role,hp,down,stance,returnIn,immune,build})=>({job,role,hp,down,stance,...build?.kit?{kit:build.kit}:{},...(!hp?{returnIn}:immune>0?{immune}:{})}))}
  };
}

export function watchedRolls(item,rule){
  if(!rule?.gear||item?.unid)return [];
  return skillRolls(item).filter(a=>Number.isFinite(a.value)&&
    (!rule.skills.length||rule.skills.includes(a.skill))&&rule.pcts.includes(Math.round(a.value*100)));
}
function alertRules(id){
  const r=readPref("alerts."+id,{});
  return {mvp:r.mvp!==false,gear:r.gear===true,skills:Array.isArray(r.skills)?r.skills:[],pcts:Array.isArray(r.pcts)?r.pcts:[19,20]};
}
function alertSkills(parent,hero,jobs,labels,values,save){
  const chosen=new Set(values);
  const box=el("details",parent,null,"pt-block"),summary=el("summary",box);
  const tabs=el("div",box,null,"pt-wrap alert-ranks"),classes=el("div",box,null,"pt-wrap alert-jobs");
  const search=filterBox(box,"搜尋技能名稱或編號",draw);
  const list=el("div",box,null,"pt-wrap alert-skills");
  const current=hero.advancedJob||(hero.job==="bard"&&hero.look?.gender==="f"?"bard:f":hero.job);
  let job=jobs.find(j=>j.id===current),rank=job?.rank||0;
  function draw(){
    summary.textContent="技能複選 · 已選 "+chosen.size;
    const query=search.value.trim().toLowerCase();
    const ids=rank===4?chosen:job?job.skills:labels.keys();
    list.replaceChildren();
    for(const id of ids){
      const name=labels.get(id)||id;
      if(!(id+" "+name).toLowerCase().includes(query))continue;
      const b=btn(list,name,()=>{
        if(chosen.has(id))chosen.delete(id);else chosen.add(id);
        draw();save();
      },chosen.has(id));
      b.setAttribute("aria-pressed",String(chosen.has(id)));
    }
    if(!list.childElementCount)note(list,rank===4&&!chosen.size?"尚未指定技能，目前提示全部技能。":"沒有符合的技能");
  }
  function browse(){
    tabs.replaceChildren();classes.replaceChildren();search.value="";
    ["全部","一轉","二轉","進階二轉","已選"].forEach((title,i)=>{
      btn(tabs,title,()=>{
        rank=i;job=jobs.find(j=>j.rank===i&&j.id===current)||jobs.find(j=>j.rank===i);
        browse();
      },rank===i);
    });
    classes.hidden=!job;
    if(job)for(const j of jobs.filter(j=>j.rank===rank)){
      btn(classes,j.name,()=>{job=j;browse()},job===j);
    }
    const active=classes.querySelector(".active");if(active)classes.scrollTop=active.offsetTop;
    list.scrollTop=0;draw();
  }
  box.ontoggle=()=>{
    const active=classes.querySelector(".active");
    if(box.open&&active)classes.scrollTop=active.offsetTop;
  };
  browse();return chosen;
}
export function alertPanel(parent,hero,catalogue,jobs=[]){
  if(!parent||parent.querySelector(".drop-plan"))return;
  const id=hero.id,r=alertRules(id),box=el("details",parent,null,"pt-block drop-plan"),head=el("summary",box);
  const mvp=toggle(box,"MVP 卡片",r.mvp),gear=toggle(box,"指定技能裝備",r.gear);
  const filters=el("div",box),chips=el("div",filters,null,"pt-wrap");
  const labels=new Map([...catalogue].map(([id,v])=>[id,v.name]));
  const selected=alertSkills(filters,hero,jobs,labels,r.skills,save);
  const preview=note(box,""),help=note(box,"可跨職業複選，含前置職業技能。切換職業只篩選清單，未選技能代表全部。僅在掉落裝備有對應詞綴時提示。極簡與鎖定時也會顯示，含自動販售品。");
  function draw(){
    filters.hidden=!r.gear;
    head.textContent="掉落提示 · "+[r.mvp?"MVP 卡片":"",r.gear?"技能裝備":""].filter(Boolean).join(" ＋ ");
    if(!r.gear&&!r.mvp)head.textContent+="關閉";
    preview.textContent=r.gear?(r.skills.length?r.skills.map(k=>labels.get(k)||k).join("、"):"全部技能")+" · "+(r.pcts.length?r.pcts.join("%、")+"%":"請選擇百分比"):"";
    chips.replaceChildren();
    for(let k=10;k<=20;k++)btn(chips,k+"%",()=>{
      r.pcts=r.pcts.includes(k)?r.pcts.filter(x=>x!==k):[...r.pcts,k].sort((a,b)=>a-b);save();
    },r.pcts.includes(k));
  }
  function save(){
    Object.assign(r,{gear:gear.checked,mvp:mvp.checked,skills:[...selected]});
    draw();if(!writePref("alerts."+id,r))help.textContent="儲存失敗，請檢查裝置空間。";
  }
  mvp.onchange=gear.onchange=save;draw();
  const history=readPref("dropHistory."+id,[]);
  if(Array.isArray(history)&&history.length){
    const past=el("details",box);el("summary",past,"近期提示 · 最近 "+history.length+" 筆");
    for(const text of history)note(past,text);
  }
}
export function startDropAlerts(game,id,api){
  const rule=alertRules(id);
  if(!rule.mvp&&!rule.gear)return;
  const historyKey="dropHistory."+id,session=game._m7Q;
  const feed=game.alertFeed=[];
  function notify(type,text){
    const line="第 "+session.round+" 場 · "+text;
    feed.push(line);
    const old=readPref(historyKey,[]);
    writePref(historyKey,[new Date().toLocaleTimeString()+" · "+line,...Array.isArray(old)?old:[]].slice(0,20));
    let box=document.getElementById("pt-drop-alerts");
    if(!box){
      box=el("div",document.body);box.id="pt-drop-alerts";box.setAttribute("role","status");
    }
    const row=el("div",box,line,type);
    while(box.childElementCount>3)(box.querySelector(".gear")||box.firstElementChild).remove();
    setTimeout(()=>{row.remove();if(!box.childElementCount)box.remove()},type==="mvp"?12000:8000);
  }
  session.dropAlert=(card,item)=>{
    try{
      if(card){
        if(rule.mvp&&api.rank(card)===2)notify("mvp","★ MVP · "+api.card(card));
      }else{
        const rolls=watchedRolls(item,rule);
        if(rolls.length)notify("gear",api.item(item)+" · "+rolls.map(a=>api.skill(a.skill)+" +"+Math.round(100*a.value)+"%").join("、"));
      }
    }catch(error){console.warn("Drop alert unavailable",error)}
  };
}
