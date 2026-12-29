import {standaloneLatestRelease} from "./standalone-news.js";

// The game already reads release.json. The read-only directory shares one fallback request.
let directoryVersion;
export async function showDirectoryVersion(title){
  let version=standaloneLatestRelease()?.version;
  if(!version){
    directoryVersion??=fetch(new URL("./release.json",import.meta.url),{cache:"no-cache"})
      .then(r=>r.ok?r.json():null).then(r=>r?.version).catch(()=>null);
    version=await directoryVersion;
    if(!version)directoryVersion=null;
  }
  if(typeof version==="string"&&version.trim())title.append(" · v"+version.trim().replace(/^v/i,""));
}
import { registerGearPreviewCatalog } from "./stage-guide.js";
// Rebuild from the loaded game on every visit. No saved or generated item list.
const AWAKENED_EXTENDED={
  star_gladiator:{name:"覺醒拳聖",note:"覺醒後沿用原職業的技能與天賦。"},
  soul_linker:{name:"覺醒悟靈士",note:"覺醒後沿用原職業的技能與天賦。"},
  ninja:{name:"覺醒忍者",note:"覺醒擴充職業：通關普隆德拉王城覺醒，基礎 HP ×2.5、傷害成長 ×1.25、技能格 +1、Job 上限 Lv.100（100 點天賦）。"},
  gunslinger:{name:"覺醒神槍手",note:"覺醒擴充職業：通關普隆德拉王城覺醒，基礎 HP ×2.5、傷害成長 ×1.25、技能格 +1、Job 上限 Lv.100（100 點天賦）。"},
};
export function guideJobs({classes,lineage,skillsFor,talents,advancement,advancedSkills}){
  const jobs=[];
  for(const job of classes){
    const ids=new Set(lineage(job.id));
    const skills=new Set([...ids].flatMap(skillsFor));
    for(const talent of Object.values(talents)){
      if(!ids.has(talent.job))continue;
      if(talent.learn)skills.add(talent.learn);
      if(talent.start?.skill)skills.add(talent.start.skill);
    }
    const forms=["m","f"].map(gender=>{
      const character={job:job.id,look:{gender}};
      return {character,next:advancement(character)};
    });
    const split=!!job.nameF||forms[0].next?.id!==forms[1].next?.id;
    const seen=new Set();
    for(const {character,next} of split?forms:forms.slice(0,1)){
      const gender=split?character.look.gender:null;
      const female=gender==="f";
      const base={job:job.id,gender,id:female?job.id+":f":job.id,
        name:female?(job.nameF||job.name+"（女）"):job.name,
        rank:job.rank>=3||ids.size>=3?3:job.base||job.rank===2?2:1,skills:[...skills]};
      jobs.push(base);
      const awakened=AWAKENED_EXTENDED[job.id];
      if(awakened&&!next&&!seen.has(job.id+":awakened")){
        seen.add(job.id+":awakened");
        jobs.push({...base,id:job.id+":awakened",name:awakened.name,gender:null,rank:3,awakened:true,awakenedNote:awakened.note});
      }
      if(!next||seen.has(next.id)||classes.some(c=>c.id===next.id))continue;
      seen.add(next.id);
      const extra=advancedSkills({...character,advancedJob:next.id}).map(s=>s.id);
      jobs.push({...base,id:next.id,name:next.zh||next.name||next.en||next.id,
        gender:forms[0].next?.id===forms[1].next?.id?null:gender,
        ...(awakened?{awakened:true,awakenedNote:awakened.note}:{}),
        rank:3,skills:[...new Set([...extra,...skills])]});
    }
  }
  return jobs;
}

export function guideItems({gear,slots,name,icon,weaponName,special,fits,sources}){
  const equipmentSlots=new Set(slots.map(s=>s.gear).filter(Boolean));
  return Object.values(gear).filter(def=>def.id!==22847&&equipmentSlots.has(def.slot)).map(def=>({
    id:def.id,name:name(def.id),slot:def.slot,icon:icon(def.id),
    type:def.wtype?(def.wtype==="카타르"?"拳刃":weaponName(def.wtype)):"",
    note:def.starter?"初始裝備":special(def.id)?"特殊裝備 · 無一般掉落":"未登錄掉落地點",
    sources:sources.get(def.id)??[],
    fits:j=>fits({job:j.job,look:{gender:j.gender??def.gender}},def),
  }));
}

// Read-only lookup. Skill candidates come from the same function used before a drop is rolled.
export function openEquipmentGuide({mount,items,jobs,slots,skillName,rules,qualities,stats}){
  registerGearPreviewCatalog({items,jobs,slots,skillName,rules,qualities,stats});
  const dialog=document.createElement(mount?"div":"dialog");
  dialog.id="equipment-guide";
  dialog.setAttribute("aria-label","裝備查詢員");
  dialog.innerHTML=`<header><strong>◆ 裝備查詢員</strong><button type="button" data-close>關閉</button></header>
    <section>
      <nav data-rank aria-label="職業階段"></nav>
      <div class="eg-pair"><label>職業<select data-job></select></label><label>技能<select data-skill></select></label></div>
      <div class="eg-pair"><label>裝備部位<select data-slot></select></label><label>搜尋<input type="search" placeholder="裝備、怪物、關卡" data-search></label></div>
      <nav data-tier aria-label="裝備階級"></nav>
      <div class="eg-bar"><b data-count aria-live="polite"></b><button type="button" data-reset>重設</button></div>
    </section>
    <main tabindex="0"><p data-hint></p><div data-list></div><button type="button" data-more>顯示更多</button></main>`;
  void showDirectoryVersion(dialog.querySelector("header strong"));
  const find=k=>dialog.querySelector("[data-"+k+"]");
  const el=(tag,text)=>{const a=document.createElement(tag);a.textContent=text;return a};
  const job=find("job"),skill=find("skill"),slot=find("slot"),search=find("search"),list=find("list");
  let rank=0,tier=0,limit=24;
  const cache=new Map();
  const options=(node,entries)=>node.replaceChildren(...entries.map(([id,name])=>new Option(name,id)));
  options(slot,[["","全部裝備"],["def","所有防具（含盾）"],...slots]);
  const current=()=>jobs.find(j=>j.id===job.value);
  function setSkills(){
    const ids=new Set((current()?[current()]:jobs).flatMap(j=>j.skills));
    options(skill,[["","全部技能"],["basic","普通攻擊"],...[...ids].filter(id=>skillName(id)&&id!=="basic").map(id=>[id,skillName(id)])]);
  }
  function setJobs(){
    const group=jobs.filter(j=>j.rank===rank);
    options(job,rank?group.map(j=>[j.id,j.name]):[["","全部職業"],...jobs.map(j=>[j.id,j.name])]);
    setSkills();
  }
  function tabs(key,names,select){
    const nav=find(key);
    names.forEach((name,i)=>{
      const b=el("button",name);
      b.type="button";
      b.onclick=()=>{select(i);refresh()};
      nav.append(b);
    });
  }
  tabs("rank",["全部職業","一轉","二轉","進階二轉"],i=>{rank=i;setJobs()});
  tabs("tier",["全部","T1","T2","T3","T4"],i=>tier=i);
  function pool(item,t){
    const j=current(),key=[item.id,j?.job,t].join("/");
    if(!cache.has(key))cache.set(key,new Set(rules.pool(item.id,j?.job,t)));
    return cache.get(key);
  }
  function matches(item,src){
    if(!skill.value)return true;
    return src.roll&&(skill.value==="basic"||pool(item,src.tier).has(skill.value));
  }
  function detail(item,entries){
    const row=document.createElement("details"),head=document.createElement("summary");
    const image=new Image(38,38);image.alt="";image.src=item.icon;
    const title=el("span",item.name);
    title.append(el("small",[slots.get(item.slot),item.type,"#"+item.id].filter(Boolean).join(" · ")));
    const tiers=[...new Set(entries.map(s=>s.tier))].sort();
    head.append(image,title,el("b",tiers.map(t=>"T"+t).join(" ")||"—"));
    row.append(head);
    row.ontoggle=()=>{
      if(!row.open||row.children.length>1)return;
      if(!entries.length){
        row.append(el("p",item.note+" · 無可查詢的掉落階級"));
        return;
      }
      for(const t of tiers){
        const group=entries.filter(e=>e.tier===t),box=document.createElement("article");
        const max=Math.max(...group.map(s=>s.max));
        box.append(el("b","T"+t+" · "+[...new Set(group.map(s=>s.label))].join(" ／ ")));
        const values=el("p","");
        const label=el("label","數值預覽 · 未精鍊 ");
        const q=document.createElement("select");
        options(q,qualities.slice(0,max+1).map((v,i)=>[i,v]));
        q.value=String(skill.value?max:0);
        q.onchange=()=>values.textContent=stats(item.id,t,Number(q.value)).join(" · ")||"無固定加成";
        q.onchange();label.append(q);box.append(label,values);
        if(group.some(s=>s.roll)){
          if(group.some(s=>!s.roll))box.append(el("small","僅怪物掉落可抽詞綴，固定獎勵與商店裝備除外。"));
          const skills=[...new Set([...pool(item,t)].map(skillName).filter(Boolean))];
          box.append(el("small","可抽詞綴 · 普攻 +"+Number((rules.basic(t)*100).toFixed(2))+"%"+(skills.length?" ／ 技能 "+rules.range.map(v=>Math.round(v*100)+"%").join("～"):"")));
          if(skills.length)box.append(el("p",skills.join("、")));
        }else box.append(el("small","此來源不會抽取技能詞綴"));
        row.append(box);
      }
    };
    return row;
  }
  function refresh(more=false){
    if(more!==true){limit=24;list.parentElement.scrollTop=0}
    for(const [k,value] of [["rank",rank],["tier",tier]])Array.from(find(k).children).forEach((b,i)=>b.setAttribute("aria-pressed",i===value));
    const j=current(),term=search.value.trim().toLowerCase();
    const results=[];let possible=false;
    for(const item of items){
      if(j&&!item.fits(j))continue;
      if(skill.value&&!possible)possible=item.sources.some(s=>matches(item,s));
      if(slot.value&&(slot.value==="def"?["weapon","acc"].includes(item.slot):item.slot!==slot.value))continue;
      const named=[item.name,item.type,item.id,"#"+item.id].join(" ").toLowerCase().includes(term);
      const entries=item.sources.filter(s=>(!tier||tier===s.tier)&&(named||s.label.toLowerCase().includes(term))&&matches(item,s));
      if(!entries.length&&(tier||skill.value||item.sources.length||!named))continue;
      results.push({item,entries});
    }
    results.sort((a,b)=>Number(!a.entries.length)-Number(!b.entries.length)||a.item.id-b.item.id);
    find("count").textContent=results.length+" 件 · 武器 "+results.filter(r=>r.item.slot==="weapon").length+" ／ 防具 "+results.filter(r=>!["weapon","acc"].includes(r.item.slot)).length+" ／ 飾品 "+results.filter(r=>r.item.slot==="acc").length;
    find("hint").textContent=skill.value&&!possible?"此技能在目前職業可穿戴的裝備中，沒有可掉落的技能詞綴。":!results.length?"沒有符合的裝備，請試試其他階級、部位或關鍵字。":
      "點開裝備查看來源與加成。技能詞綴限傳說、聖物，僅列可能抽到的組合，不含寶石或卡片。";
    if(more!==true)list.replaceChildren();
    for(const {item,entries} of results.slice(list.children.length,limit))list.append(detail(item,entries));
    find("more").hidden=limit>=results.length;
  }
  find("more").onclick=()=>{limit+=24;refresh(true)};
  job.onchange=()=>{setSkills();refresh()};
  skill.onchange=slot.onchange=search.oninput=refresh;
  find("reset").onclick=()=>{rank=tier=0;slot.value=search.value="";setJobs();refresh()};
  find("close").onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  dialog.addEventListener("keydown",e=>e.stopPropagation());
  setJobs();refresh();if(mount){dialog.setAttribute("open","");mount.append(dialog);return;}
  document.body.append(dialog);dialog.showModal();
}
