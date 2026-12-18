// Custom published edition. Keep UI preferences and local run counters out of portable saves.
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
  const value=readPref("stageSale",19);
  return saleLevels.includes(value)?value:19;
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
  btn(actions,"恢復預設",()=>{draft=19;render()});
  note(block,"只影響本機各角色新取得的關卡裝備。無技能、未鑑定及受保護裝備不自動出售。");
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
  return v>=.20?"👑":v>=.18?"⭐":"";
}
function protectedJewel(key){
  if(!key)return false;
  // Unknown socket data stays protected. The last segment is the quality.
  return typeof key!=="string" || !/^(?:[rgob]\.[^.]+|y\.[^.]+\.[^.]+)\.[0-3]$/.test(key);
}
export function protectedGear(item){
  return !!(item.safe || item.refine>0 || item.jewels?.some(protectedJewel) ||
    (item.tier===4 && item.quality===5 && rank(item)==="👑"));
}
export function passes(item,filters){
  return !filters.length||(!item.unid&&filters.every(k=>item.affixes?.some(x=>x.stat===k||(k==="flee"&&x.stat==="dodge"))));
}
export function saleMatches(item,quality,tier,below){
  if(protectedGear(item)||item.unid||item.owner||item.cards?.some(Boolean))return false;
  const rolls=skillRolls(item);
  return (quality===""||(item.quality??0)===+quality)&&(!tier||item.tier===+tier)&&
    (!below||(rolls.length>0&&rolls.every(x=>x.value>0&&x.value<below/100-Number.EPSILON)));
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
    ratings(panel,item);
    if(protectedGear(item)&&!item.safe)note(panel,"自動保護中 · T4 聖物皇冠、精煉或鑲傳說寶石的裝備不可出售");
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
  function plans(c,save){
    const {body,close}=popup("配裝方案"),k="sets."+c.id,sets=readPref(k);
    note(body,"本機記住裝備，不變更天賦或卡片。缺件或其他角色穿戴中時，不會部分套用。");
    for(const title of ["清怪","打王","生存"]){
      const block=el("div",body,null,"pt-block"),stored=sets[title];
      el("b",block,title);
      note(block,stored?Object.values(stored).filter(Boolean).map(id=>{const i=c.inventory.find(x=>x.uid===id);return i?api.name(i):"缺件"}).join("、")||"空裝":"尚未儲存");
      btn(block,"儲存目前配裝",()=>{
        if(stored&&!confirm("覆蓋「"+title+"」配裝？"))return;
        sets[title]={...c.equipped};if(!writePref(k,sets))return alert("本機空間不足");
        close();plans(c,save);
      });
      if(stored)btn(block,"套用",()=>{
        const tmp={...c,equipped:{}};
        for(const [slot,uid] of Object.entries(stored))if(uid&&!api.equip(tmp,uid,slot))return alert("裝備缺少、已被穿戴或不符合職業。");
        if(Object.entries(stored).some(([s,u])=>u&&tmp.equipped[s]!==u))return alert("裝備位置衝突");
        if(save(tmp.equipped))close();
      },true);
    }
  }
  function inventory({hero,options,grid,apply,sell,save,visible}){
    const {body,close}=popup("背包工具");
    stageSaleSettings(body);
    const chosen=new Set(options.multi);
    el("b",body,"詞綴交集 · 需全部符合");
    const row=el("div",body,null,"pt-wrap");
    for(const [id,label] of Object.entries(attrs)){
      const b=btn(row,label,()=>{chosen.has(id)?chosen.delete(id):chosen.add(id);b.classList.toggle("active",chosen.has(id))},chosen.has(id));
    }
    const controls=el("div",body,null,"pt-wrap");
    btn(controls,"套用篩選",()=>{options.multi=[...chosen];close();apply()},true);
    btn(controls,"清除交集",()=>{options.multi=[];close();apply()});
    btn(controls,"配裝方案",()=>{close();plans(hero,save)});
    btn(controls,"卡片建議",()=>{close();guide(hero,"建議")});
    btn(controls,"回頂端",()=>{close();grid.scrollTop=0;grid.closest(".inv-box").scrollTop=0;grid.closest(".panel-body").scrollTop=0});
    const size=select(body,"圖示大小",[[36,"小"],[46,"中"],[56,"大"]],options.size||46);
    size.onchange=()=>{options.size=+size.value;apply()};
    note(body,"長按可鎖定或解鎖，詳情左右滑可換件。👑 技能達 20%（僅 T4 聖物享皇冠保護）　⭐ 18～19%。");
    const block=el("div",body,null,"pt-block");
    el("b",block,"快速勾選出售 · 目前篩選的所有頁");
    const picks=el("div",block,null,"pt-wrap");
    const q=select(picks,"品質",[["","全部"],...api.qualities.map((v,i)=>[i,v.name])]);
    const tier=select(picks,"階級",[["","全部"],...[1,2,3,4].map(v=>[v,"T"+v])]);
    const cut=select(picks,"技能低於",[["","不限"],...Array.from({length:20},(_,i)=>[i+1,(i+1)+"%"])],17);
    note(block,"自動保護 T4 聖物皇冠、精煉及鑲傳說寶石的裝備。其他寶石出售時退回。快速勾選另排除插卡、專屬與未鑑定裝備。");
    const pick=btn(block,"",()=>{const rows=eligible();if(rows.length){close();sell(rows)}},true);
    const eligible=()=>{const worn=api.worn();return visible().filter(i=>!worn.has(i.uid)&&saleMatches(i,q.value,tier.value,+cut.value))};
    function count(){let n=eligible().length;pick.textContent="勾選 "+n+" 件，前往確認";pick.disabled=!n}
    q.onchange=tier.onchange=cut.onchange=count;count();
  }
  function guide(c,tab="查掉落",query="",jump){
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
        note(panel,"本機自啟用起計算，依完成結算的場次統計，包含失敗。出現率為至少取得一件的場次比例，含自售前掉落。");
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
        note(panel,"各部位依職業與技能關聯排序，包含未取得的卡片。特殊效果請參考卡片說明。");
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
  function finish(game,hero,win,points){
    const data=readPref("runs."+hero.id),id=game.stageId;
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
  return {inventory,comparison,guide,plans,finish,summary};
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
      cell.dataset.held="1";lock(cell.dataset.uid);clear();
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
