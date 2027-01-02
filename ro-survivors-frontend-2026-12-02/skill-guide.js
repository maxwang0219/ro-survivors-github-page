import {skillAttributeInfo,skillAttributeDetail} from "./standalone-skill-attributes.js";
import { showDirectoryVersion } from "./equipment-guide.js";
import { skillDamageFactor, poisonDamageFactor } from "./standalone-skill-damage.js";

// Values are read from isolated weapon definitions. Random rolls never touch the player.
const SOLO_GAME = { enemies: [], time: 0 };
const CROWD_TARGET = { x: 0, y: 0 };
const CROWD_GAME = {
  enemies: Array.from({ length: 4 }, (_, i) => ({ x: 10 + i, y: 0, hp: 100, dead: false, removed: false, hiddenUntil: 0 })),
  time: 0,
};
export function v214DamageInfo(id) {
  if (id === "venom_dust") {
    const solo = poisonDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id });
    const crowd = poisonDamageFactor(CROWD_GAME, CROWD_TARGET, { src: id });
    return { kind: "poison", solo, crowd, badge: `毒 ×${fmt(solo)}/${fmt(crowd)}` };
  }
  if (id === "advanced_sharpshot") {
    const first = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id, pierced: false });
    const pierced = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id, pierced: true });
    return { kind: "pierce", solo: first, crowd: pierced, badge: `×${fmt(first)}/穿${fmt(pierced)}` };
  }
  if (id === "advanced_chain_crush") {
    const solo = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id, finisher: true });
    const crowd = skillDamageFactor(CROWD_GAME, CROWD_TARGET, { src: id, finisher: true });
    return { kind: "finisher", solo, crowd, badge: `終結 ×${fmt(solo)}/${fmt(crowd)}` };
  }
  if (id === "bowling_bash") {
    const solo = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id });
    const crowd = skillDamageFactor(CROWD_GAME, CROWD_TARGET, { src: id });
    const soloCol = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id, part: "Bolos" });
    const crowdCol = skillDamageFactor(CROWD_GAME, CROWD_TARGET, { src: id, part: "Bolos" });
    return { kind: "bowling", solo, crowd, soloCol, crowdCol, badge: `×${fmt(solo)}/${fmt(crowd)}` };
  }
  if (id === "advanced_spiral") {
    const solo = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id });
    const crowd = skillDamageFactor(CROWD_GAME, CROWD_TARGET, { src: id });
    return { kind: "spiral", solo, crowd, badge: `×${fmt(solo)}/${fmt(crowd)}` };
  }
  const solo = skillDamageFactor(SOLO_GAME, CROWD_TARGET, { src: id });
  const crowd = skillDamageFactor(CROWD_GAME, CROWD_TARGET, { src: id });
  if (solo === 1 && crowd === 1) return { kind: "none", solo: 1, crowd: 1, badge: "" };
  if (Math.abs(solo - crowd) < 1e-6) return { kind: "flat", solo, crowd, badge: `×${fmt(solo)}` };
  return { kind: "crowd", solo, crowd, badge: `×${fmt(solo)}/${fmt(crowd)}` };
}
const radii={heal:140,blitz_beat:50,volcano:140,deluge:140,claymore_trap:85,sandman:110,
  lullaby:160,lokis_veil:150,sanctuary:130,venom_dust:100,graffiti:110,demonstration:95,
  warmth_sun:95,vending:241.5};
const lanes={cart_rush:[280,150],shield_charge:[170,96],bowling_bash:[220,80]};
const effects={
  mark:"受到傷害增加",markTime:"標記時間",dmg:"傷害加成",cast:"詠唱加速",heal:"治療量",
  poison:"毒傷",stun:"暈眩",blind:"致盲",freeze:"冰凍",sleep:"睡眠",slow:"緩速"
};
const fmt=n=>String(Math.round(n*100)/100);
const value=(v,lv)=>{
  try{const n=typeof v==="function"?v(lv):v;return Number.isFinite(n)?n:0}catch{return 0}
};
function footprint(id,w,lv,api){
  const unit=api.unit;
  const metres=n=>fmt(n/unit);
  const c=w.cfg||{},s=w.skill||{},range=value(c.range,lv)||s.range;
  const circle=(r,label="圓形")=>label+" · "+metres(r*2)+" × "+metres(r*2)+" m（半徑 "+metres(r)+" m）";
  const angle=c.cone?.angle||c.angle;
  if(angle&&range)return "扇形 "+angle+"° · 長 "+metres(range)+" × 最寬 "+metres(2*range*Math.sin(angle*Math.PI/360))+" m";
  const lane=lanes[id]||(s.width?[s.length,s.width]:c.shot&&c.width?[c.shot,c.width*2]:null);
  if(lane)return "直線 · 長 "+metres(lane[0])+" × 寬 "+metres(lane[1])+" m";
  if(c.cellRadius)return circle(c.cellRadius,"每個區塊")+" · "+value(c.cells,lv)+" 個";
  if(c.area){
    const r=value(c.area,lv),hit=api.groundHitRadius(id,r,c.tickRadius);
    if(hit>0)return circle(hit,"每次命中 · 以施法落點為中心");
    return c.scatter===false?circle(c.tickRadius,"每次命中"): "落點分布 "+metres(2*r)+" × "+metres(1.4*r)+" m · "+circle(c.tickRadius,"每次命中");
  }
  const splash=value(c.splash,lv);
  const r=s.radius||splash||(w.type!=="projectile"&&value(c.radius,lv))||radii[id];
  if(w.type==="orbit"&&r)return circle(r,"環繞軌跡");
  if(r)return circle(r*(id==="heal"||id==="vending"?1+.08*(lv-1):1),splash||id==="blitz_beat"?"濺射":"圓形");
  if(id==="abracadabra")return circle(420,"索敵")+" · 效果依抽選變化";
  if(id==="summon_flora")return circle(170,"召喚區域");
  if(w.type==="projectile"&&c.radius)return "投射物直徑 "+metres(2*c.radius)+" m"+(value(c.reach,lv)?" · 射程 "+metres(value(c.reach,lv))+" m":"");
  if(range&&!s.self&&w.type!=="buff")return "索敵距離 "+metres(range)+" m";
  return "";
}
function diagram(host,row){
  const {angle,line,origin,orbit,scatter,ring,wall,random}=row.shape;
  const frame=elFigure(host);
  const r=72, half=angle*Math.PI/360, x=90+r*Math.cos(half), dy=r*Math.sin(half);
  let shape,caption;
  if(angle){
    shape='<path d="M90 90 L'+x+' '+(90-dy)+' A72 72 0 0 1 '+x+' '+(90+dy)+' Z"/>';
    caption="向右施放 · 前方扇形 "+angle+"°";
  }else if(line){
    const h=Math.min(62,Math.max(10,r*line));
    shape='<rect x="90" y="'+(90-h/2)+'" width="74" height="'+h+'" rx="3"/>';
    caption="向右施放 · 直線路徑";
  }else if(orbit||ring){
    shape='<circle cx="90" cy="90" r="57" fill="none" stroke-dasharray="4 3"/>'+
      Array.from({length:8},(_,i)=>'<circle cx="'+(90+57*Math.cos(i*Math.PI/4))+'" cy="'+(90+57*Math.sin(i*Math.PI/4))+'" r="7"/>').join("");
    caption=orbit?"繞身移動 · 接觸生效":"向四周發射";
  }else if(origin){
    shape='<circle cx="90" cy="90" r="71"'+(random?' stroke-dasharray="5 4"':'')+'/>';
    caption=random?"以自身索敵 · 效果隨機":"以角色為中心";
  }else{
    shape='<path d="M90 90 H139" stroke-dasharray="4 3"/>'+
      (wall?'<rect x="125" y="31" width="25" height="118" rx="10"/>':
        '<ellipse cx="139" cy="90" rx="34" ry="'+(scatter?24:34)+'"/>')+
      '<path d="M132 90 H146 M139 83 V97" stroke="#bc491e" stroke-width="3"/>';
    caption=wall?"前方火牆":"十字為目標或地面落點";
  }
  frame.innerHTML=`<svg viewBox="0 0 180 180" role="img" aria-label="${caption}">
    <path d="M90 5V175M5 90H175" stroke="#c6d3eb" stroke-dasharray="3 4"/>
    <g fill="#71b6fa" fill-opacity=".4" stroke="#2b72c6" stroke-width="2">${shape}</g>
    <g stroke="white" stroke-width="2.5" fill="#253c78">
      <circle cx="90" cy="90" r="17"/><path fill="#fff" stroke="none" d="M80 100q1-9 10-9t10 9Z"/>
      <circle cx="90" cy="84" r="5" fill="white" stroke="none"/>
    </g></svg><figcaption>${caption}<br>藍色為作用區示意，非等比例</figcaption>`;
}
function elFigure(host){
  const fig=document.createElement("figure");host.append(fig);return fig;
}
function skillInfo(id,api){
  const def=api.skills[id], w=def.create?.()||{}, c=w.cfg||{}, s=w.skill||{};
  const max=def.maxLevel||1, target=api.target(id,w), type=def.type;
  const area=target==="area"||["aoe","zone"].includes(type)||!!radii[id]||!!lanes[id]||c.cone||c.splash||c.shot||s.radius||type==="orbit"&&c.radius;
  const group=area?"範圍":target==="pierce"?"貫穿":target?.n>1||type==="multi"?"多目標":
    target?.n===1||type==="single"||type==="projectile"?"單體":"其他";
  const desc=Array.from({length:max},(_,i)=>def.desc(i+1));
  const stats=[], details=def.details?.(), dmg=value(c.dmg,max),base=value(c.dmg,1);
  const v214=v214DamageInfo(id);
  const bonus=rank=>fmt((api.guideHitMultiplier(id,rank)-1)*100);
  if(api.guideHitMultiplier(id,1)>1&&type!=="buff"&&!s.healing){
    stats.push("直接傷害額外加成 · 初始 +"+bonus(1)+"%，強化 "+(max-1)+" 次 +"+bonus(max)+"%，強化 10 次達上限 +"+bonus(11)+"%（不重複計算最終傷害）。");
  }
  if(v214.kind==="flat"){
    stats.push("平衡倍率 ×"+fmt(v214.solo)+"（同步套用至 PvE／公會戰／PK 場）");
    if(base>0&&dmg>0)stats.push("實戰基礎傷害 "+fmt(dmg*v214.solo)+(dmg!==base?"（Lv.1 "+fmt(base*v214.solo)+"，原始 Lv."+max+" "+fmt(dmg)+"）":"（原始 "+fmt(dmg)+"）"));
  }else if(v214.kind==="crowd"){
    stats.push("平衡倍率 · 孤立 ×"+fmt(v214.solo)+" ／ 群怪（4+ 鄰怪）×"+fmt(v214.crowd)+"（同步套用至 PvE／公會戰／PK 場）");
    if(base>0&&dmg>0)stats.push("實戰基礎傷害（Lv."+max+"）· 孤立 "+fmt(dmg*v214.solo)+" ／ 群怪 "+fmt(dmg*v214.crowd)+(dmg!==base?"（Lv.1 孤立 "+fmt(base*v214.solo)+" ／ 群怪 "+fmt(base*v214.crowd)+"；原始 Lv."+max+" "+fmt(dmg)+"）":"（原始 "+fmt(dmg)+"）"));
  }else if(v214.kind==="spiral"){
    stats.push("平衡倍率 · 孤立（無鄰怪）×"+fmt(v214.solo)+" ／ 有鄰怪 ×"+fmt(v214.crowd)+"（同步套用至 PvE／公會戰／PK 場）");
    if(base>0&&dmg>0)stats.push("實戰基礎傷害（Lv."+max+"）· 孤立 "+fmt(dmg*v214.solo)+" ／ 有鄰怪 "+fmt(dmg*v214.crowd)+(dmg!==base?"（Lv.1 孤立 "+fmt(base*v214.solo)+" ／ 有鄰怪 "+fmt(base*v214.crowd)+"；原始 Lv."+max+" "+fmt(dmg)+"）":"（原始 "+fmt(dmg)+"）"));
  }else if(v214.kind==="pierce"){
    stats.push("平衡倍率 · 首發目標 ×"+fmt(v214.solo)+" ／ 穿透目標 ×"+fmt(v214.crowd)+"（同步套用至 PvE／公會戰／PK 場）");
    if(base>0&&dmg>0)stats.push("實戰基礎傷害（Lv."+max+"）· 首發 "+fmt(dmg*v214.solo)+" ／ 穿透 "+fmt(dmg*v214.crowd)+(dmg!==base?"（Lv.1 首發 "+fmt(base*v214.solo)+" ／ 穿透 "+fmt(base*v214.crowd)+"；原始 Lv."+max+" "+fmt(dmg)+"）":"（原始 "+fmt(dmg)+"）"));
  }else if(v214.kind==="bowling"){
    stats.push("平衡倍率 · 孤立 ×"+fmt(v214.solo)+" ／ 群怪 ×"+fmt(v214.crowd)+"（二次碰撞再 ×1.75 → 孤立 ×"+fmt(v214.soloCol)+" ／ 群怪 ×"+fmt(v214.crowdCol)+"）");
    if(base>0&&dmg>0)stats.push("實戰基礎傷害（Lv."+max+"）· 孤立 "+fmt(dmg*v214.solo)+" ／ 群怪 "+fmt(dmg*v214.crowd)+"（碰撞 "+fmt(dmg*v214.soloCol)+"／"+fmt(dmg*v214.crowdCol)+"；原始 "+fmt(dmg)+"）");
  }else if(v214.kind==="finisher"){
    stats.push("平衡倍率 · 終結技 孤立 ×"+fmt(v214.solo)+" ／ 群怪 ×"+fmt(v214.crowd)+"（一般段數 ×1）");
    if(base>0&&dmg>0)stats.push("終結技基礎傷害（Lv."+max+"）· 孤立 "+fmt(dmg*v214.solo)+" ／ 群怪 "+fmt(dmg*v214.crowd)+"（一般段數 "+fmt(dmg)+"）");
  }else if(v214.kind==="poison"){
    stats.push("毒傷倍率 · 孤立 ×"+fmt(v214.solo)+" ／ 群怪 ×"+fmt(v214.crowd)+"（新上毒時套用一次）");
    if(base>0&&dmg>0)stats.push("基礎傷害 "+fmt(dmg)+(dmg!==base?"（較 Lv.1 "+(dmg>base?"+":"")+fmt((dmg/base-1)*100)+"%）":""));
  }else{
    if(base>0&&dmg>0)stats.push("基礎傷害 "+fmt(dmg)+(dmg!==base?"（Lv.1 "+fmt(base)+"，較 Lv.1 "+(dmg>base?"+":"")+fmt((dmg/base-1)*100)+"%）":"")+" · 倍率 ×1（維持原值）");
  }
  for(const [key,label,unit] of [["volleys","輪數"," 輪"],["ticks","作用次數"," 次"],["duration","持續"," 秒"],["count","基礎數量",""],["pierce","貫穿",""]]){
    const v=value(c[key],max);
    if(v>0&&(v!==1||key==="duration"||key==="pierce"))stats.push(label+" "+fmt(v)+unit);
  }
  if(!details&&w.cdBase>0)stats.push("基礎冷卻 "+fmt(w.cdBase)+" 秒");
  const growth=[],simulation=[];
  if(c.uptime)stats.push("持續 "+c.uptime+" 秒");
  for(const e of w.effects||[]){
    if(!Number.isFinite(e.base))continue;
    const label=(e.label&&api.translate(e.label))||effects[e.key]||e.key;
    const format=n=>e.fmt==="pct"?fmt(n*100)+"%":fmt(n)+(e.fmt==="s"?" 秒":"");
    if(max>1&&Number.isFinite(e.step)&&!e.byRarity&&!e.when&&e.step>0)
      simulation.push(label+" "+format(w.effAt(e,max-1)));
    growth.push(label+" "+format(e.base)+(Number.isFinite(e.step)?" → "+format(w.effAt(e,1)):"")+(e.max!=null?"（上限 "+format(e.max)+"）":""));
  }
  const size=footprint(id,w,max,api),first=footprint(id,w,1,api);
  const lane=lanes[id]||(s.width?[s.length,s.width]:c.shot&&c.width?[c.shot,c.width*2]:null);
  const shape={angle:c.cone?.angle||c.angle,line:lane?lane[1]/lane[0]:target==="pierce"?0.14:0,
    orbit:type==="orbit",ring:c.aim==="ring",scatter:!!c.area&&c.scatter!==false&&!api.groundHitRadius(id,value(c.area,max),c.tickRadius),wall:id==="fire_wall",random:id==="abracadabra",
    origin:s.self||c.radius&&type!=="projectile"||["signum_crucis","heal","vending","volcano","deluge","abracadabra","lullaby","lokis_veil","sanctuary","summon_flora","warmth_sun"].includes(id)};
  return {id,shape,name:def.name,scaling:skillAttributeInfo(id),icon:api.icon(def.icon),mode:def.kind==="passive"?"被動":"主動",group,v214Badge:v214.badge,
    summary:desc[0],target:api.targets(id),max,desc,stats,details,size,first:first!==size?first:"",growth,simulation};
}
function talentInfo(node,api){
  const max=node.maxRank||1;
  const desc=Array.from({length:max},(_,i)=>node.desc(i+1));
  return {id:node.id,name:node.name,icon:api.icon(node.icon),mode:"被動",group:"天賦",max,
    summary:desc.at(-1),desc,stats:[],growth:[],details:api.tree(node)};
}
const plain=text=>{
  const node=document.createElement("div");
  node.innerHTML=text??"";
  return node.textContent;
};
export function openSkillGuide(api){
  const box=document.createElement(api.mount?"div":"dialog");
  box.id="skill-guide";
  box.setAttribute("aria-label","技能查詢員");
  box.innerHTML=`<header><b>◆ 技能查詢員</b><button type="button">關閉</button></header>
    <nav aria-label="轉職階段"></nav>
    <section><select aria-label="職業"></select><select aria-label="技能方式"><option value="">全部技能</option><option>主動</option><option>被動</option></select>
    <select aria-label="效果類型"><option value="">全部效果</option></select><select aria-label="專精"><option value="">全部專精</option></select></section>
    <main><div class="sg-list"></div><article aria-live="polite"></article></main>`;
  void showDirectoryVersion(box.querySelector("header b"));
  const find=q=>box.querySelector(q), list=find(".sg-list"), panel=find("article");
  const [jobs,mode,kind,spec]=box.querySelectorAll("select");
  let job=api.jobs.find(j=>j.id===api.current)||api.jobs[0],rows=[];
  const el=(host,tag,text)=>{
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    host.append(node);
    return node;
  };
  function icon(host,row){
    if(!row.icon)return;
    const img=el(host,"img");img.alt="";img.src=row.icon;
  }
  const key=n=>n.source+"."+n.branch;
  const branch=n=>(api.jobs.find(j=>j.job===n.source&&j.rank<3&&(j.gender||"m")===(job.gender||"m"))||api.jobs.find(j=>j.job===n.source))?.name+" · "+api.tree(n);
  function positions(row){
    el(panel,"h3","天賦樹位置與逐級加成");
    if(!row.nodes.length){el(panel,"p","共通技能，沒有對應的獨立天賦節點。");return;}
    for(const n of row.nodes){
      const fold=el(panel,"details");
      fold.open=n===row.nodes[0];
      el(fold,"summary",n.name+" · 第 "+(n.row+1)+" 排 第 "+(n.col+1)+" 欄");
      const link=el(fold,"a",branch(n)+(api.path?.(n)?" · "+api.path(n):"")+" ↗");
      link.href="./talents.html?node="+encodeURIComponent(n.id)+"#"+encodeURIComponent(n.source);
      link.target="_blank";link.rel="noopener";
      for(let rank=1;rank<=n.maxRank;rank++)el(fold,"p","Lv."+rank+"　"+plain(n.desc(rank)));
    }
  }
  function select(row,button){
    for(const b of list.children)b.setAttribute("aria-pressed",String(b===button));
    panel.replaceChildren();
    const head=el(panel,"div");icon(head,row);
    const title=el(head,"div");el(title,"strong",row.name);
    if(row.scaling){const badge=el(title,"em",row.scaling.label);badge.className="sg-scale";}
    el(title,"small",row.mode+" · "+row.group+" · Lv."+row.max);
    if(job.awakenedNote)el(panel,"small",job.awakenedNote);
    const talent=row.group==="天賦";
    el(panel,"h3",talent?"滿級天賦效果":"技能效果");
    el(panel,"p",plain(row.summary));
    if(row.scaling){el(panel,"h3","主要成長屬性");el(panel,"p",skillAttributeDetail(row.id));el(panel,"small","AGI 影響施放間隔、LUK 影響通用爆擊，VIT 影響生存；非此技能必然存在的直接傷害條件。");}
    positions(row);
    if(row.details&&!talent)el(panel,"p",plain(row.details));
    if(row.target)el(panel,"p",plain(row.target));
    if(row.group==="範圍"||row.group==="貫穿")diagram(panel,row);
    if(row.size){
      el(panel,"h3","基礎範圍 · Lv."+row.max);
      el(panel,"p",row.size);
      if(row.first)el(panel,"small","Lv.1 · "+row.first);
      el(panel,"small","m 為公尺。圓形尺寸以外框寬 × 高表示。");
    }
    if(!talent){
      el(panel,"h3","滿級參考 · Lv."+row.max);
      for(const stat of row.stats)el(panel,"p",stat);
      const last=row.desc.at(-1);
      if(last!==row.summary)el(panel,"p",(/^[+＋]/.test(last)?"最後一級增量 · ":"")+plain(last));
      if(!row.stats.length&&last===row.summary&&!row.details)el(panel,"p","各級文字相同，效果見上方。");
      if(row.simulation.length){
        el(panel,"h3","單項強化試算");
        el(panel,"small","各項獨立計算，假設 "+(row.max-1)+" 次都選同一效果，每次 +1 單位。不可相加。");
        row.simulation.forEach(t=>el(panel,"p",t));
      }
      if(row.growth.length){
        el(panel,"h3","額外強化 · 基礎 → 1 單位");
        row.growth.forEach(t=>el(panel,"p",t));
      }
      el(panel,"small","依技能定義試算。實戰強化隨機，且受天賦、卡片與裝備影響，沒有固定的最終總值。");
    }
    if(!talent&&row.desc.length>1){
      const fold=el(panel,"details");
      el(fold,"summary","技能逐級效果 · 與天賦分開計算");
      row.desc.forEach((t,i)=>el(fold,"p","Lv."+(i+1)+"　"+plain(t)));
    }
    panel.scrollTop=0;
  }
  function render(){
    list.replaceChildren();panel.replaceChildren();
    for(const row of rows){
      if(spec.value&&!row.specs.has(spec.value))continue;
      if(mode.value&&row.mode!==mode.value||kind.value&&row.group!==kind.value)continue;
      const b=el(list,"button");b.dataset.skill=row.id;icon(b,row);
      const text=el(b,"span",row.name);
      if(row.scaling){const badge=el(text,"em",row.scaling.label);badge.className="sg-scale";badge.title=row.scaling.detail;}
      if(row.v214Badge){const tag=el(text,"em",row.v214Badge);tag.className="sg-v214";}
      el(text,"small",row.mode+" · "+row.group);el(text,"small",[...row.specs.values()].join("、"));
      b.onclick=()=>select(row,b);
    }
    list.scrollTop=0;
    if(list.firstChild)list.firstChild.click();
    else el(panel,"p","此分類沒有技能，請切換篩選。");
  }
  function types(){
    kind.length=1;
    for(const group of new Set(rows.filter(r=>!mode.value||mode.value===r.mode).map(r=>r.group)))kind.add(new Option(group,group));
    render();
  }
  function change(){
    job=api.jobs.find(j=>j.id===jobs.value);
    rows=job.skills.filter(id=>api.skills[id]).map(id=>skillInfo(id,api));
    const nodes=api.talents(job);
    for(const row of rows){
      row.nodes=nodes.filter(n=>[n.learn,n.start?.skill,n.mod?.skill,n.path?.split(".")[0]].includes(row.id));
    }
    // Keep acquisition and mastery ranks in the skill details, once per skill.
    const embedded=new Set();
    const names=new Set(rows.map(row=>row.name));
    for(const row of rows){
      for(const node of row.nodes){
        if(node.learn===row.id || (node.advanced&&node.mod?.skill===row.id) || node.name===row.name)embedded.add(node);
      }
    }
    for(const row of rows){
      if(row.nodes.some(n=>n.advanced)&&rows.some(other=>other!==row&&other.name===row.name))row.name+="（進階二轉）";
    }
    for(const node of nodes){
      if(embedded.has(node))continue;
      const info=talentInfo(node,api);
      if(names.has(info.name))info.name+="（被動天賦）";
      rows.push({...info,nodes:[node]});
    }
    const options=new Map(nodes.map(n=>[key(n),branch(n)]));
    for(const row of rows){
      row.specs=new Map(row.nodes.map(n=>[key(n),branch(n)]));
      if(!row.nodes.length){row.specs.set("common","共通");options.set("common","共通");}
    }
    spec.length=1;spec.selectedIndex=0;
    for(const [id,name] of options)spec.add(new Option(name,id));
    types();
  }
  function switchRank(rank){
    for(const b of find("nav").children)b.setAttribute("aria-pressed",String(+b.value===rank));
    jobs.length=0;
    for(const j of api.jobs.filter(j=>j.rank===rank))jobs.add(new Option(j.name,j.id,false,j.id===job.id));
    change();
  }
  ["一轉","二轉","進階二轉／覺醒"].forEach((name,i)=>{
    const b=el(find("nav"),"button",name);b.value=i+1;b.onclick=()=>switchRank(i+1);
  });
  jobs.onchange=change;mode.onchange=types;kind.onchange=render;spec.onchange=render;
  find("header button").onclick=()=>box.close();
  box.onclose=()=>box.remove();
  box.addEventListener("keydown",e=>e.stopPropagation());
  switchRank(job.rank);
  if(api.mount){box.setAttribute("open","");api.mount.append(box);return;}
  document.body.append(box);box.showModal();
}
