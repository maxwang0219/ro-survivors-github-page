import {skillNameWithAttribute,skillAttributeDetail,skillAttributeInfo} from "./standalone-skill-attributes.js";
const trainingPriorities=[["boss","\u982D\u76EE\u512A\u5148"],["crowd","\u6E05\u602A\u512A\u5148"],["safe","\u751F\u5B58\u512A\u5148"]];
import { displayFlowLabel,raidExit } from "./play-tools.js";
const canonicalId=id=>id==="beast_strafe"?"beast_strafing":id;
// A Leiji preference, not a change to upstream skill levels. Zero means unlimited.
export function normalizeFocusCap(value){
  const n=typeof value==="string"&&value.trim()!==""?Number(value):value;
  return Number.isSafeInteger(n)&&n>=0?n:0;
}
function normalizeSkills(plan){
  if(!plan||typeof plan!=="object")return plan;
  const copy={...plan};
  if(typeof copy.label==="string")copy.label=displayFlowLabel(copy);
  for(const k of ["focus","deity","skill"])if(k in copy)copy[k]=canonicalId(copy[k]);
  if(Array.isArray(copy.skills))copy.skills=copy.skills.map(canonicalId);
  if(Object.hasOwn(copy,"focusCap"))copy.focusCap=normalizeFocusCap(copy.focusCap);
  return copy;
}
function loadoutFor(id){
  try{return normalizeSkills(JSON.parse(localStorage.getItem("leiji.loadout.v1."+id)))}catch{return null}
}
// Only a successful, newer, explicitly enabled NPC sync can change a paused training plan.
export function resumeSkills(session,rec){
  const plan=session.plan,update=rec?.synced;
  if(plan.lockSkills===true)return session;
  const apply=Number.isFinite(rec?.at)&&rec.at>(plan.loadoutAt||0)&&
    Array.isArray(update?.skills)&&update.skills.length<=5&&update.skills.every(x=>typeof x==="string")&&
    ["safe","boss","crowd"].includes(update.strategy)&&typeof update.focus==="string"&&typeof update.deity==="string";
  // The NPC can explicitly sync just one raid. Resuming a different raid must
  // not overwrite its five-skill, deity or focus-cap selection. Older records
  // carried the scope on the outer loadout instead of its synced update.
  // Automatic "preserve Leiji stage" used to have an inferred outer raidStage
  // even when the NPC synchronized globally, so only legacy manual picks
  // prove a stage scope. New global updates explicitly carry null.
  const raidStage=Object.hasOwn(update??{},"raidStage")?update.raidStage:
    rec?.mode==="raid"&&rec.manualPick?rec.raidStage:null;
  const matches=stage=>apply&&(!raidStage||stage===raidStage)&&(!String(stage).startsWith("local-mvp:")||rec?.mode==="boss");
  const merge=(p,stage)=>normalizeSkills(matches(stage)?{...p,skills:update.skills.slice(),focus:update.focus,
    deity:update.deity,strategy:update.strategy}:p);
  const next=merge(plan,plan.stage);
  if(matches(plan.stage)||apply&&raidStage&&Object.hasOwn(plan.byStage??{},raidStage))next.loadoutAt=rec.at;
  if(plan.byStage)next.byStage=Object.fromEntries(Object.entries(plan.byStage).map(([k,v])=>[k,merge(v,k)]));
  return {...session,plan:next};
}
import { SOLO_SPEEDS, abyssSpeed, rememberAbyssSpeed } from "./standalone-battle-controls.js";
function Q(t){const e=Math.floor(t/1e3);return[Math.floor(e/3600),Math.floor(e/60)%60,e%60].map(n=>String(n).padStart(2,"0")).join(":")}function lt(t){const{total:e=0,current:n=0,count:o=0}=t||{};return!Number.isFinite(e)||!Number.isFinite(n)||e<0||n<0||!Number.isInteger(o)||o<0||o>200?{total:0,current:0,count:0}:{total:e,current:n,count:o}}function nt(t){const{total:e,current:n,count:o}=t;return"\u5E73\u5747\u6BCF\u5834 "+(o?Q(e/o):"--:--:--")+" \xB7 \u7E3D\u639B\u6A5F "+Q(e+n)}function xt(t,e,n,o){const a=lt(e),i=document.createElement("div");i.id="\u006c\u0065\u0069\u006a\u0069-time",document.body.append(i);let s=performance.now(),f=!1;function l(){const c=performance.now();f&&(a.current+=Math.max(0,c-s)),s=c,f=!document.hidden&&t.state!=="paused"&&t.state!=="over";const d=nt(a).replace(" \xB7 ",`
`),v=o.plan.rounds-o.round+1,w=a.count?Math.max(0,a.total/a.count*v-a.current)+5e3*(v-1):0,m=d+`
\u5269\u9918 `+v+" \u5834"+(a.count?" \xB7 \u9810\u8A08 "+new Date(Date.now()+w).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit",hour12:!1})+" \u7D50\u675F":"");i.textContent!==m&&(i.textContent=m)}function u(){l(),n.getBoundingClientRect&&(i.style.top=n.getBoundingClientRect().bottom+3+"px")}u();const k=setInterval(u,250);return document.addEventListener("visibilitychange",l),{sample:l,timing:a,dispose(){clearInterval(k),document.removeEventListener("visibilitychange",l),i.remove()}}}function ct(t){return"\u006c\u0065\u0069\u006a\u0069.lastTime.v1."+t}const ot={weapon:"\u6B66\u5668",head:"\u982D\u90E8",armor:"\u8B77\u7532",shield:"\u76FE\u724C\uFF0F\u526F\u624B",garment:"\u62AB\u80A9",shoes:"\u978B\u5B50",acc:"\u98FE\u54C1"};function ut(t){return Object.fromEntries(Object.keys(ot).map(e=>{const n=t?.[e];return[e,Number.isSafeInteger(n)&&n>0?n:0]}))}function dt(t,e,n,o){const a=ut(t.kept);for(const i of n?.keys()??[]){const s=e?.[i];if(!s)continue;const f=o(s.id),l=["head_top","head_mid","head_low"].includes(f)?"head":f;Object.hasOwn(a,l)&&a[l]++}t.kept=a,t.keptFrom??(t.keptFrom=t.round)}function Mt(t){const e=Object.values(t.kept).reduce((a,i)=>a+i,0),n=t.keptFrom>1?"\uFF08\u7B2C "+t.keptFrom+" \u5834\u8D77\uFF09":"",o=Object.entries(ot).map(([a,i])=>i+"\xA0"+t.kept[a]);return["\u4FDD\u7559\u88DD\u5099\u5171 "+e+" \u4EF6"+n,o.slice(0,3).join(" \xB7 "),o.slice(3).join(" \xB7 ")].join(`
`)}
export function stoppedTrainingText(session,mode){
  const settled=mode==="between"?session.round:Math.max(0,session.round-1);
  const lines=[(mode==="saved"?"暫停返回":"手動停止")+" · 已結算 "+settled+"／"+session.plan.rounds+" 場"];
  if(mode==="saved")lines.push("第 "+session.round+" 場進度已儲存，尚未計入。");
  if(mode==="manual")lines.push("第 "+session.round+" 場改為手動，尚未計入。");
  if(mode==="retreat")lines.push("第 "+session.round+" 場撤退收益另計，不含在以下統計。");
  if(session.timing)lines.push(nt(session.timing));
  if(session.awayUsed)lines.push("其中離線補跑 "+Q(session.awayUsed));
  if(session.kept)lines.push(Mt({...session,kept:ut(session.kept)}));
  if(!settled)lines.push("尚無已結算場次。");
  return lines.join("\n");
}
// Only read settled totals. Never run the reward or history writers again.
export function showStoppedTraining(session,mode,game,api=session.lootView){
  persistTrainingReport(session);
  const text=stoppedTrainingText(session,mode);
  try{localStorage.setItem(ct(session.id),text)}catch{}
  const dialog=h(document.body,"dialog",null,"pt-modal");
  dialog.id="leiji-stopped";
  dialog.style.cssText="max-height:85dvh;overflow:auto;width:min(94vw,580px);box-sizing:border-box";
  const header=h(dialog,"header");
  h(header,"strong","雷基 · 掛機結算");
  const close=h(header,"button","關閉","inv-chip");
  close.onclick=()=>dialog.close();
  const body=h(dialog,"section");
  h(body,"div",text,"pt-banner lj-total").style.whiteSpace="pre-line";
  const r=session.report;
  if(r?.rounds)try{vt(tt(body,"刷寶統計 · 淨收入 "+T(r.sales-r.cost)+" 點",true),r,api)}catch{h(body,"small","部分統計無法顯示。")}
  if(session.noBook)h(body,"small","統計紀錄未完整儲存，請檢查本機空間。");
  if(session.historyPending){const status=h(body,"small","明細正在保存至最近掛機紀錄…");session.historyPending.then(ok=>{if(dialog.isConnected)status.textContent=ok?"明細已保存，可由雷基的最近掛機紀錄再次開啟。":"明細封存失敗；請在關閉前檢視本次紀錄。"})}
  const pause=mode==="manual"&&game?.state==="playing";
  dialog.onclose=()=>{
    dialog.remove();
    if(pause&&game.state==="paused"&&!game._m7Q)game.state="playing";
  };
  dialog.showModal();
  if(pause){game.releaseKeys?.();game.state="paused"}
  return dialog;
}
function Ct(t){const e=t.clock;if(!e)return;e.sample(),e.dispose(),delete t.clock;const n=t.timing;n.total+=n.current,n.current=0,n.count++;const o=t.hit||t.round>=t.plan.rounds,a=(t.hit?t.reason||"\u5DF2\u53D6\u5F97\u6307\u5B9A\u76EE\u6A19":o?"\u7DF4\u529F\u5B8C\u6210":"\u7DF4\u529F\u9032\u5EA6")+" "+t.round+"\uFF0F"+t.plan.rounds+" \u5834"+(n.count<t.round?"\uFF08\u5F9E\u63A5\u7E8C\u5F8C\u8A08\u6642\uFF09":"")+`
`+nt(n)+(t.awayUsed?"\n其中離線補跑 "+Q(t.awayUsed):"")+(o?`
`+Mt(t):""),i=document.getElementById("go-stats");if(i){const s=document.createElement("div");if(s.className="pt-banner lj-total",s.textContent=a,i.prepend(s),t.report)try{const f=tt(s,"\u5237\u5BF6\u7D71\u8A08 \xB7 \u6DE8\u6536\u5165 "+T(t.report.sales-t.report.cost)+" \u9EDE",o);vt(f,t.report,t.lootView)}catch{t.noBook=!0}t.noBook&&h(s,"small","\u7D71\u8A08\u7D00\u9304\u672A\u5B8C\u6574\u5132\u5B58\uFF0C\u8ACB\u6AA2\u67E5\u672C\u6A5F\u7A7A\u9593\u3002")}if(o)try{localStorage.setItem(ct(t.id),a)}catch{}}function at(t){if(!t)return;const{id:e,round:n,plan:o,difficulty:a}=t;return t.clock?.sample(),{version:1,id:e,round:n,plan:o,difficulty:a,...t.report?{report:t.report}:{},...t.paid?{paid:K(t.paid),spend:K(t.spend)}:{},...t.kept?{kept:ut(t.kept),keptFrom:Number.isInteger(t.keptFrom)&&t.keptFrom>=1&&t.keptFrom<=n?t.keptFrom:1}:{},...t.timing?{timing:lt(t.timing)}:{},...t.awayUsed>0?{awayUsed:Math.floor(t.awayUsed)}:{},...t.lastExp?{lastExp:{basePct:t.lastExp.basePct===null?null:Number.isFinite(t.lastExp.basePct)?Math.max(0,t.lastExp.basePct):0,jobPct:t.lastExp.jobPct===null?null:Number.isFinite(t.lastExp.jobPct)?Math.max(0,t.lastExp.jobPct):0}}:{},...t.prevProg?{prevProg:{base:t.prevProg.base===null?null:Number.isFinite(t.prevProg.base)?t.prevProg.base:null,job:t.prevProg.job===null?null:Number.isFinite(t.prevProg.job)?t.prevProg.job:null}}:{}}}function St(t,e){const n=e?.\u006c\u0065\u0069\u006a\u0069,o=n?.plan;return n?.version!==1||n.id!==t||!o||!o.stage||o.stage!==e.stage||!Number.isInteger(n.round)||!Number.isInteger(o.rounds)||n.round<1||n.round>o.rounds||o.rounds>200||!Array.isArray(o.skills)||!Array.isArray(o.targets)||!n.difficulty?null:resumeSkills(at(n),loadoutFor(t))}export function mountTrainingMaintenance(root){
  const section=h(root,"details",null,"sr-fold");section.dataset.maintenance="";h(section,"summary","本次雷基自動整備（選擇性）");
  const options={};for(const [key,label] of [["refine","自動精煉已選裝備至 +10"],["craft","自動製作所需傳說寶石（70% 成功率）"],["warehouse","智慧倉庫整理：只出售完全相同的多餘裝備"]]){const row=h(section,"label",null,"lj-awake"),input=h(row,"input");input.type="checkbox";input.dataset.maintenanceChoice=key;row.append(label);options[key]=input;}
  h(section,"small","僅限本次掛機，使用當前虛擬材料與點數；不動已穿戴、保護、保留或鎖定物品。未勾選不會自動執行。 ");
  return ()=>Object.fromEntries(Object.entries(options).map(([key,input])=>[key,input.checked===true]));
}
function ft(t,e,n,o,a){if(document.querySelector("#\u006c\u0065\u0069\u006a\u0069-resume"))return;const i=document.createElement("dialog");i.className="pt-modal",i.id="\u006c\u0065\u0069\u006a\u0069-resume";const{round:s,plan:f}=t,l=n==null;i.innerHTML=`
    <header><strong>\u25C6 \u96F7\u57FA \xB7 \u7DF4\u529F\u9032\u5EA6</strong><button class="inv-chip" data-close>\u8FD4\u56DE\u57CE\u5167</button></header>
    <section><strong></strong><small data-time></small><p></p>
      <button class="inv-chip active" data-continue>\u7E7C\u7E8C\u81EA\u52D5\u7DF4\u529F\uFF08${s}\uFF0F${f.rounds}\uFF09</button>
      <button class="inv-chip" data-reset>\u91CD\u65B0\u8A2D\u5B9A\u7DF4\u529F</button>
      <button class="inv-chip" data-end>\u7D50\u675F\u672C\u6B21\u7DF4\u529F</button>
    </section>`;const u=d=>i.querySelector(d),maintenance=mountTrainingMaintenance(i.querySelector("section"));u("[data-time]").textContent=t.timing?nt(t.timing):"\u63A5\u7E8C\u5F8C\u958B\u59CB\u8A08\u6642",u("section strong").textContent=e+" \xB7 \u5DF2\u5B8C\u6210 "+(s-1)+" \u5834",u("p").textContent=l?"\u4E0A\u4E00\u5834\u5DF2\u7D50\u7B97\uFF0C\u63A5\u8457\u958B\u59CB\u7B2C "+s+" \u5834\u3002":"\u7B2C "+s+" \u5834\u5DF2\u9032\u884C "+Math.floor(n/60)+" \u5206 "+Math.floor(n%60)+" \u79D2\u3002";const k=()=>{i.close(),i.remove()};u("[data-close]").onclick=k,u("[data-continue]").onclick=()=>{const selected=maintenance();k(),o(selected)};function c(d){u("p").textContent=(l?"\u5DF2\u5B8C\u6210\u7684\u5834\u6B21\u4E0D\u6703\u91CD\u8907\u7D50\u7B97\u3002":"\u5C07\u7D50\u7B97\u76EE\u524D\u95DC\u5361\uFF0C\u9818\u53D6\u5DF2\u53D6\u5F97\u7684\u7D93\u9A57\u53CA\u6230\u5229\u54C1\u3002")+(d?"\u91CD\u65B0\u8A2D\u5B9A\u5F8C\u6703\u5F9E\u7B2C 1 \u5834\u958B\u59CB\u3002":"\u5269\u9918\u9023\u6253\u5834\u6578\u5C07\u53D6\u6D88\u3002"),u("[data-end]").hidden=!0,u("[data-end]").style.display="none";const v=u("[data-continue]"),w=u("[data-reset]");v.textContent=d?"\u78BA\u8A8D\u91CD\u65B0\u8A2D\u5B9A":"\u78BA\u8A8D\u7D50\u675F\u7DF4\u529F",v.onclick=()=>{k(),a(d)},w.textContent="\u53D6\u6D88",w.onclick=()=>{k(),ft(t,e,n,o,a)},w.focus()}u("[data-reset]").onclick=()=>c(!0),u("[data-end]").onclick=()=>c(!1),i.onclose=()=>i.remove(),document.body.append(i),i.showModal()}function z16(a,u,c){return[["louyang","燈籠節"],[c,"薑餅城雪夜祭"],["newyear","天津跨年祭"]].flatMap(([i,name])=>{const e=a.find(r=>r.id===i);return!e?.map||!e.season||u<(e.gsMin??0)?[]:[{...e,event:!0,name,host:i==="newyear"?"神社巫女":"節慶主持人"}]})}const isLocalMvpStage=t=>typeof t?.id==="string"&&t.id.startsWith("local-mvp:")&&t.mvp===true;
function stageGroups(a,u,c,i,B,V){const e=[u.filter(t=>!t.event&&!t.special&&!isLocalMvpStage(t)),u.filter(t=>t.event&&!isLocalMvpStage(t)),u.filter(t=>t.special&&!isLocalMvpStage(t)),u.filter(isLocalMvpStage)],r=document.createElement("div");r.className="pt-wrap",r.dataset.stageGroups="",r.setAttribute("role","group"),r.setAttribute("aria-label","\u95DC\u5361\u5206\u985E");const l=document.createElement("small");a.parentElement.before(r),a.parentElement.after(l);const d=e.map(t=>t.find(o=>o.id===c)?.id||t[0]?.id);const z=document.createElement("div");z.dataset.offering="",l.after(z);function render(t){z.replaceChildren();if(!t?.event||!["louyang","xmas","newyear"].includes(t.id))return;const k=t.id,n=B[k]||0,w=h(z,"label",null,"lj-awake"),q=h(w,"input"),labels={louyang:["點香","墨蛇君"],xmas:["掛上許願襪","卡崙"],newyear:["使用御守平安符","元靈武士"]}[k];q.type="checkbox",q.disabled=n<1,q.checked=n>0&&V[k]===true,q.onchange=()=>{V[k]=q.checked&&!q.disabled},w.append(labels[0]+"（持有 "+n+" 個）");h(z,"small",labels[1]+"必定出現。每場消耗 1 個，用完後按原機率出現。")}let s=-1;function p(){d[s]=a.value;const t=e[s].find(o=>o.id===a.value);render(t),l.hidden=!t?.event,l.textContent=l.hidden?"":t.host+" · T"+t.tier+" · Lv."+t.levels+(t.id==="louyang"&&i?"　燈籠節需裝備分數 "+i:"")}function f(t){if(t===s||!e[t].length)return;const o=s>=0;s=t,a.replaceChildren(...e[t].map(n=>new Option(n.event&&n.host?n.host+" · "+n.name:n.name,n.id))),a.value=d[t];for(const[n,g]of[...r.children].entries())g.classList.toggle("active",n===t),g.setAttribute("aria-pressed",String(n===t));p(),o&&a.dispatchEvent(new Event("change",{bubbles:!0}))}["\u9060\u5F81\u95DC\u5361","\u6D3B\u52D5\u95DC\u5361","特殊副本","MVP 打王"].forEach((t,o)=>{const n=document.createElement("button");n.type="button",n.className="inv-chip",n.textContent=t,n.disabled=!e[o].length,n.onclick=()=>f(o),r.append(n)}),a.addEventListener("change",p);const chosen=e.findIndex(t=>t.some(o=>o.id===c));f(chosen<0?e.findIndex(t=>t.length):chosen)}// Higher scores preserve useful fallback cards. A starting skill consumes a slot even before the first draw.
export function rankSealOptions(pool,{mode,style,starts=[],pins=[],existing=[],rx=[],hasTank=false,hasHeal=false}={}){
  const defensive=style==="防禦",offensive=style==="攻擊",boss=mode==="boss",raid=mode==="raid";
  const score=id=>{
    if(pins.includes(id))return -1000;
    if(raid){
      // Lower scores seal first. Keep support, mobility and crowd control available even for talent starts.
      if(["heal","kaizel","advanced_steel_body","advanced_defender","advanced_gospel","advanced_soul_burn","advanced_full_strip","advanced_meditatio","advanced_parrying"].includes(id))return 350;
      if(id==="benedictio")return hasHeal&&!defensive?345:245;
      if(["mirror_image","advanced_scream","advanced_frost_joke","advanced_close_confine"].includes(id))return rx[0]>=2?315:210;
      if(["hiding","shadowstep","retreat","sprint","hp_recovery","endure","fire_wall","frost_diver","concentration"].includes(id))return 230;
      if(!hasTank&&["provoke","crazy_uproar","cart_rush"].includes(id))return 170;
      if(!hasHeal&&["blessing","aqua_benedicta"].includes(id))return 185;
      if(rx[0]>=2&&["magnum","arrow_shower","thunderstorm","decrease_agi","axe_tornado","cart_revolution","tornado_kick"].includes(id))return 160;
      if((rx[5]||rx[4]||defensive)&&["sand_attack","demoralizing_shout","cart_rush","decrease_agi"].includes(id))return 145;
    }
    if(starts.includes(id))return -500;
    let value=0;
    if(["kaizel","union","signum_crucis","axe_tornado","heal","hiding","blessing","hp_recovery","endure","enlarge_weight","concentration","spear_quicken","demoralizing_shout"].includes(id))value=100;
    else if(["cart_rush","sand_attack","retreat","ruwach","sprint","shadowstep","provoke","frost_diver"].includes(id))value=defensive?85:offensive?28:60;
    else if(["magnum","coldbolt","arrow_shower","arrow_repel","decrease_agi","zeny_rain","cart_revolution","roundhouse","napalm","heel_drop","tornado_kick","fire_wall"].includes(id))value=defensive?65:boss||offensive?5:22;
    if(["holy_light","mammonite","double_strafe","bash","envenom","soul_strike"].includes(id))value+=boss||offensive?48:raid?15:0;
    if(["arrow_rain","thunderstorm","poison_bomb","aqua_benedicta","fan_of_knives","sword_dance","axe_tornado","warmth_sun"].includes(id))value+=boss?0:raid?38:20;
    if(defensive&&["holy_light","sword_dance","arrow_rain","mammonite","envenom"].includes(id))value-=10;
    if(id.startsWith("advanced_"))value+=55;
    return value-(existing.includes(id)?0.25:0);
  };
  return [...pool].sort((a,b)=>score(a)-score(b));
}


// Resolve the target from the current legal pool, including newly learned skills.
// Reserve five slots even while the user is still editing a partial training plan.
export function raidSealKeep(context,available,chosen,base){
  // A complete raid plan can replace a skill. Protecting both sets would leave no seal slot on six-skill jobs.
  return context?.mode==="raid"&&Array.isArray(chosen)&&chosen.length===5&&new Set(chosen).size===5&&
    chosen.every(id=>available.includes(id))?chosen:base;
}
export function sealTarget(job,available,unlocked){
  const max=Number.isInteger(unlocked)?Math.min(3,Math.max(0,unlocked)):0;
  if(job!=="ninja"&&job!=="gunslinger")return max;
  const n=new Set(available.filter(id=>typeof id==="string"&&id&&id!=="potion"&&id!=="@basic")).size;
  return Math.min(max,Math.max(0,n-5));
}
export function autoPickSkillSeals(available, chosenSkills, capacity, { protectedIds = [], preferred = [], existing = [] } = {}) {
  if (!Number.isInteger(capacity) || capacity <= 0) return [];
  const keep = new Set([...(Array.isArray(chosenSkills) ? chosenSkills : []), ...(Array.isArray(protectedIds) ? protectedIds : [])].filter(id => typeof id === "string" && id && id !== "@basic"));
  const pool = [...new Set((Array.isArray(available) ? available : []).filter(id => typeof id === "string" && id && id !== "potion" && !keep.has(id)))];
  if (!pool.length) return [];
  const poolSet = new Set(pool);
  const picked = [];
  const add = id => {
    if (picked.length < capacity && poolSet.has(id) && !picked.includes(id)) picked.push(id);
  };
  for (const id of Array.isArray(preferred) ? preferred : []) add(id);
  for (const id of Array.isArray(existing) ? existing : []) add(id);
  for (const id of pool) add(id);
  return picked;
}
function It({id:t,initialStage=null,lootView,stages:e,eventMin:evMin,supply:B0={},chestGroups:n,skills:o,fixed:a,max:i,held:heldName,weaponBasic,basic:s,osirisEquipped:f,reviveCost:l,revives:u,balance:k,items:c=[],hunts:d=[],sealCapacity=0,sealedSkills=[],sealAvailable=null,sealBuild=[],sealContext={},saveSeals=null,start:v}){if(document.querySelector("#\u006c\u0065\u0069\u006a\u0069-plan"))return;const w="\u006c\u0065\u0069\u006a\u0069.plan.v1."+t;let m={};try{m=normalizeSkills(JSON.parse(localStorage.getItem(w)))||{}}catch{}const x=document.createElement("dialog");x.className="pt-modal",x.id="\u006c\u0065\u0069\u006a\u0069-plan",x.innerHTML=`
    <header><strong>\u25C6 \u96F7\u57FA \xB7 \u81EA\u52D5\u7DF4\u529F</strong><button class="inv-chip" data-close>\u53D6\u6D88</button></header>
    <section>
      <div class="lj-total" data-last hidden></div><label>\u55AE\u4EBA\u95DC\u5361<select></select></label>
      <h4>\u9023\u7E8C\u7DF4\u529F</h4><div data-rounds role="group" aria-label="\u9023\u6253\u5834\u6578"></div>
      <small data-osiris></small>
      <label class="lj-awake lj-revive"><input type="checkbox">\u514D\u8CBB\u5FA9\u6D3B\u7528\u5B8C\u5F8C\uFF0C\u81EA\u52D5\u4F7F\u7528\u5361\u666E\u62C9\u9EDE\u6578</label><small data-revive></small>
      <h4>\u6280\u80FD\u6A21\u7D44 <span></span></h4>
      <div class="lj-seal-bar" data-seal-bar hidden></div>
      <div class="pt-wrap" data-skills></div>
      <small>\u2605\u0020\u5929\u8ce6\u958b\u5834\u6280\u80fd\u53ef\u53d6\u6d88\u52fe\u9078\uff0c\u91cd\u8b80\u8a2d\u5b9a\u6642\u6703\u52fe\u56de\uff0c\u6230\u9b25\u6642\u4ecd\u5360\u683c\uff08\u82e5\u5df2\u5c01\u5370\u5247\u4e0d\u4f54\u683c\uff09\u3002\u6307\u5B9A\u6280\u80FD\u672A\u51FA\u73FE\u6642\u6703\u6D88\u8017\u672C\u5C40\u300C\u5168\u90E8\u91CD\u62BD\u300D\uFF0C\u7528\u5B8C\u5F8C\u4F9D\u73FE\u6709\u9078\u9805\u6311\u9078\u3002</small>
      <h4>\u6280\u80FD\u683C\u6EFF\u5F8C\u512A\u5148\u5F37\u5316</h4><div class="pt-wrap" data-focus></div>
      <label class="lj-focus-cap">專注技能停止等級<input type="number" min="0" step="1" inputmode="numeric" data-focus-cap aria-label="專注技能停止等級"></label>
      <small>0＝無限制（上游技能沒有固定等級上限）。指定專注技能並設定數字後，達到該技能等級就優先平均強化其他已選技能；僅在原版卡池沒有其他可用選項時才採用合法備選。</small>
      <h4>Lv.20 \u795E\u7947</h4><div class="pt-wrap" data-deity></div>
      <label><input type="checkbox" data-lock-skills> 鎖定技能組、專注技能與神祈</label><small>不勾選時，手動修改只是雷基接手的新起點；裝備、卡片、寶石、天賦及隊伍仍由雷基自主比較。</small>
      <small>\u4F9D\u672C\u5C40\u5BE6\u969B\u9078\u9805\u6311\u9078\u3002\u6307\u5B9A\u795E\u7947\u6280\u80FD\u5C1A\u672A\u7FD2\u5F97\u6642\uFF0C\u512A\u5148\u9078\u5DF2\u5F37\u5316\u6700\u591A\u7684\u53EF\u7528\u6280\u80FD\u3002</small>
      <h4>\u5BF6\u7BB1\u512A\u5148\u9053\u5177</h4><small>\u6BCF\u6B04\u53EF\u6307\u5B9A\u4E00\u4EF6\uFF0C\u518D\u9EDE\u4E00\u6B21\u53D6\u6D88\u3002\u512A\u5148\u62FF\u85E5\u6C34\u3001\u795D\u798F\u3001\u795E\u5668\uFF0C\u79D8\u85E5\u548C\u6599\u7406\u512A\u5148\u88DC\u6578\u91CF\u8F03\u5C11\u7684\u3002\u6BCF\u5C40\u6BCF\u7A2E\u6700\u591A 15 \u500B\uFF08\u542B\u9996\u6B21\u53D6\u5F97\uFF0C\u7CBE\u7149\u81F3 +14\uFF09\u3002</small><div data-targets></div><small>\u672A\u547D\u4E2D\u6642\u5148\u55AE\u6B21\u91CD\u62BD\u76F8\u540C\u6B04\u4F4D\uFF0C\u518D\u5168\u90E8\u91CD\u62BD\u3002\u91CD\u62BD\u6B21\u6578\u8207\u6280\u80FD\u5171\u7528\u3002</small><div class="pt-wrap" data-selected></div><div class="pt-wrap" data-chest></div>
      <small>\u672C\u5C40\u91D1\u5E63\u8DB3\u5920\u6642\u81EA\u52D5\u958B\u7BB1\uFF0C\u4FDD\u7559\u5DF2\u88DD\u5099\u7684\u4E0D\u540C\u9053\u5177\u3002</small>
      <label class="lj-awake"><input type="checkbox">\u7DF4\u529F\u6642\u4FDD\u6301\u87A2\u5E55\u4EAE\u8D77</label><small data-power>\u50C5\u9650\u524D\u666F\u4F7F\u7528\uFF0C\u6703\u589E\u52A0\u8017\u96FB\u3002\u82E5\u7CFB\u7D71\u62D2\u7D55\uFF0C\u505C\u6B62\u9375\u4E0B\u65B9\u6703\u63D0\u793A\u3002</small>
      <p>\u6BCF\u5834\u7ACB\u5373\u5347\u7D1A\uFF0C\u8ACB\u4FDD\u6301\u904A\u6232\u5728\u524D\u666F\u3002\u52DD\u6557\u90FD\u7B97\u4E00\u5834\u3002\u6309\u300C\u505C\u6B62\u300D\u53EF\u63A5\u624B\u672C\u5C40\u4E26\u53D6\u6D88\u9023\u6253\u3002</p>
    </section>
    <footer><button class="inv-chip active">\u4E0B\u4E00\u6B65 \xB7 \u8A2D\u5B9A\u96E3\u5EA6</button></footer>`;const b=p=>x.querySelector(p),maintenance=mountTrainingMaintenance(x.querySelector("section"));try{const p=localStorage.getItem(ct(t));if(p){const M=b("[data-last]");M.hidden=!1,M.textContent="\u4E0A\u6B21"+p}}catch{}void Ht(b("[data-last]"),t,lootView);const S=b("select"),C=b(".lj-revive input");b("[data-osiris]").textContent=f?"\u5DF2\u88DD\u5099\u4FC4\u585E\u91CC\u65AF\u5361\u7247 \xB7 \u512A\u5148\u4F7F\u7528\u5361\u7247\u53CA\u5176\u4ED6\u514D\u8CBB\u5FA9\u6D3B\u3002":"\u672A\u88DD\u5099\u4FC4\u585E\u91CC\u65AF\u5361\u7247 \xB7 \u5176\u4ED6\u514D\u8CBB\u5FA9\u6D3B\u4ECD\u512A\u5148\u4F7F\u7528\u3002",C.checked=m.autoRevive!==!1;const z=p=>p.toLocaleString("zh-TW");b("[data-revive]").textContent=(u?"\u6BCF\u5834\u53EF\u4ED8\u8CBB\u5FA9\u6D3B "+u+" \u6B21\uFF0C\u76EE\u524D\u6BCF\u6B21 "+z(l)+" \u9EDE\uFF0C\u9918\u984D "+z(k)+" \u9EDE\u3002\u8CBB\u7528\u96A8\u7B49\u7D1A\u8ABF\u6574\u3002":"\u5FA9\u6D3B\u7279\u6B0A\u5C1A\u672A\u555F\u7528\uFF0C\u76EE\u524D\u7121\u6CD5\u4ED8\u8CBB\u5FA9\u6D3B\u3002")+"\u6B21\u6578\u7528\u5B8C\u6216\u9EDE\u6578\u4E0D\u8DB3\u6642\uFF0C\u6B7B\u4EA1\u5F8C\u7D50\u7B97\u4E26\u4F9D\u5834\u6578\u7E8C\u6253\u3002";const A=b(".lj-awake:not(.lj-revive) input");A.disabled=!navigator.wakeLock?.request,A.checked=!A.disabled&&m.awake===!0,A.disabled&&(b("[data-power]").textContent="\u6B64\u700F\u89BD\u5668\u4E0D\u652F\u63F4\u4FDD\u6301\u4EAE\u5C4F\uFF0C\u8ACB\u7559\u610F\u81EA\u52D5\u9396\u5B9A\u3002");const V0={};stageGroups(S,e,e.some(x=>x.id===initialStage)?initialStage:m.stage,evMin,B0,V0);
const large=e.filter(x=>x.special&&x.levels);
const raidPanel=h(S.parentElement.parentElement,"div",null,"solo-row");
S.parentElement.after(raidPanel);
function raidChoice(title,rows,initial){
 const label=h(raidPanel,"label",title),sel=h(label,"select");
 for(const [v,name] of rows)sel.add(new Option(name,v));
 sel.value=initial;return sel;
}
const raidLevel=raidChoice("大型遠征難度",(large[0]?.levels||[]).map((name,i)=>[i,name]),m.raidChoice?.raid??1);
const raidPace=raidChoice("大型遠征速度",SOLO_SPEEDS.map(v=>[v,"×"+v]),abyssSpeed(t,m.raidChoice?.pace));
const mvpPanel=h(S.parentElement.parentElement,"div",null,"solo-row");S.parentElement.after(mvpPanel);
const mvpLabel=h(mvpPanel,"label","MVP 戰鬥倍速"),mvpPace=h(mvpLabel,"select");
for(const pace of [2,3,5])mvpPace.add(new Option("×"+pace,String(pace)));
mvpPace.value=String([2,3,5].includes(m.mvpPace)?m.mvpPace:2);
h(mvpPanel,"small","自訂 MVP：標準難度、每場 30 分鐘上限，依實際戰鬥時間給經驗。僅能在場次間續打，不能恢復戰鬥中途進度。");
raidPace.onchange=()=>rememberAbyssSpeed(t,+raidPace.value);
function showRaidChoice(){
  raidPanel.hidden=!large.some(stage=>stage.id===S.value);
  mvpPanel.hidden=!e.some(t=>t.id===S.value&&isLocalMvpStage(t));
  b("footer button").textContent=!mvpPanel.hidden?"開始 MVP 自主訓練":e.some(t=>t.id===S.value&&t.special)?"開始自動練功":"下一步 · 設定難度";
}
S.addEventListener("change",showRaidChoice);showRaidChoice();
const allSealSkills=Array.isArray(sealAvailable)?sealAvailable:o.map(p=>p.id);
const sealGoal=sealTarget(sealContext.job,allSealSkills,sealCapacity);
let fixedSeals=raidSealKeep(sealContext,allSealSkills,m.skills,sealBuild);
let sealPool=allSealSkills.filter(id=>!fixedSeals.includes(id)&&o.some(x=>x.id===id));
let sealed=sealCapacity>0&&Array.isArray(sealedSkills)?sealedSkills.slice(0,sealCapacity):[],editSeals=false;
const G=new Set();
for(const id of Array.isArray(m.skills)?m.skills:[])G.size<i&&o.some(p=>p.id===id)&&G.add(id);
for(const raw of Array.isArray(m.slots5)?m.slots5:[]){if(G.size>=i)break;const base=String(raw).split("\uFF08")[0].split("(")[0].trim();if(!base)continue;const hit=o.find(p=>p.id===base||p.name===base||p.name.includes(base)||base.includes(p.name));hit&&G.add(hit.id)}
for(const id of a)if(G.size<i&&!(sealCapacity>0&&sealed.includes(id)))G.add(id);
let editedSkills=m.editedSkills===true,playerEdited=false;
const playerRecommendations={...(m.playerRecommendations??{})};
function rememberPlayer(stage){if(!playerEdited||!stage)return;if(Array.isArray(g.skills)&&g.skills.length>0&&g.skills.length<=5&&g.skills.includes(g.focus)&&g.skills.includes(g.deity))playerRecommendations[stage]={skills:g.skills.slice(),focus:g.focus,deity:g.deity};playerEdited=false;}
const U=Array.isArray(m.skills)?m.skills:[],g={rounds:m.rounds,skills:[...G].sort((p,M)=>U.indexOf(p)-U.indexOf(M)),focus:m.focus,focusCap:normalizeFocusCap(m.focusCap),lockSkills:m.lockSkills===true,deity:m.deity,chest:m.chest,skipGreedyLoot:m.skipGreedyLoot!==!1,chestFavorites:Array.isArray(m.chestFavorites)?m.chestFavorites:[]};
const capInput=b("[data-focus-cap]");
capInput.value=String(g.focusCap);
const lockSkills=b("[data-lock-skills]");lockSkills.checked=g.lockSkills;lockSkills.onchange=()=>{g.lockSkills=lockSkills.checked};
function readFocusCap(){
  const value=Number(capInput.value);
  if(capInput.value===""||!Number.isSafeInteger(value)||value<0){
    capInput.setCustomValidity("請輸入 0 或正整數（0 為無限制）");capInput.reportValidity();return false;
  }
  capInput.setCustomValidity("");g.focusCap=value;return true;
}
capInput.oninput=()=>{capInput.setCustomValidity("");if(capInput.value!==""&&Number.isSafeInteger(Number(capInput.value))&&Number(capInput.value)>=0)g.focusCap=Number(capInput.value)};
function pinSeals(ids){
  sealContext.pins=ids.slice();
  try{localStorage.setItem("ro.seal.pins."+t,JSON.stringify(ids))}catch{}
}
function applySeals(next,persist=true){
  const same=next.length===sealed.length&&next.every((id,idx)=>id===sealed[idx]);
  if(same)return false;
  if(persist&&saveSeals?.(next.slice(0,sealCapacity))===false){alert('技能封印儲存失敗');return false}
  sealed=next.slice(0,sealCapacity);
  return true;
}
function syncAutoSeals(force=false,persist=true){
  if(sealCapacity<=0)return false;
  const keep=new Set([...g.skills,g.focus&&g.focus!=="@basic"?g.focus:"",g.deity].filter(Boolean));
  if(sealContext.mode==="raid"){
    fixedSeals=raidSealKeep(sealContext,allSealSkills,g.skills,sealBuild);
    sealPool=allSealSkills.filter(id=>!fixedSeals.includes(id)&&o.some(x=>x.id===id));
  }
  const validExisting=force?[]:sealed.filter(id=>sealPool.includes(id)&&!keep.has(id));
  const next=autoPickSkillSeals(sealPool,g.skills,sealGoal,{protectedIds:[g.focus==="@basic"?"":g.focus,g.deity],preferred:rankSealOptions(sealPool,{...sealContext,starts:a,existing:validExisting}),existing:validExisting});
  return applySeals(next,persist);
}
syncAutoSeals(false,true);
function H(p,M,N,L,P,cls=""){const B=document.createElement("button");B.textContent=M,B.className="inv-chip"+(N?" active":"")+(cls?" "+cls:""),(P===null||p.hasAttribute("data-focus"))&&(B.style.cssText="max-width:100%;white-space:normal;overflow-wrap:anywhere;height:auto;min-height:36px;opacity:1"),B.setAttribute("aria-pressed",String(N)),B.disabled=L,B.onclick=P,p.append(B);return B}function R(p,M){
const N=b("[data-"+p+"]");N.replaceChildren(),M.some(L=>L.id===g[p])||(g[p]=M[0].id);for(const L of M)H(N,["focus","deity"].includes(p)?skillNameWithAttribute(L.id==="@basic"?weaponBasic||L.id:L.id,L.name):L.name,L.id===g[p],!1,()=>{if(p==="focus"||p==="deity")editedSkills=playerEdited=true;g[p]=L.id;R(p,M)})}R("rounds",[1,5,10,25,50,75,100,150,200].map(p=>({id:p,name:p+" \u5834"})));function _(){const p=b("[data-skills]");p.replaceChildren(),heldName&&H(p,"\u2605 "+skillNameWithAttribute(weaponBasic||"@basic",heldName)+"\uff08\u666e\u653b\uff0c\u4e0d\u5360\u683c\uff09",!0,!0,null),b("h4 span").textContent=g.skills.length+" / "+i+(sealCapacity>0?" \xB7 \u5C01\u5370 "+sealed.length+" / "+sealGoal:"");for(const L of o){const P=g.skills.indexOf(L.id),B=a.includes(L.id),isSealed=sealCapacity>0&&sealed.includes(L.id);if(isSealed){const btn=H(p,"\uD83D\uDD12 "+skillNameWithAttribute(L.id,L.name),!1,!editSeals,editSeals?()=>{applySeals(sealed.filter(id=>id!==L.id),true),_()}:null,"lj-sealed");btn.title="\u4E8B\u8E5F\u8A18\u9304\u8005\u5DF2\u5C01\u5370\uFF08\u4E0D\u51FA\u73FE\u65BC\u5347\u7D1A\u9078\u5361\uFF09";btn.setAttribute("aria-pressed","true")}else if(editSeals&&P<0){const canSeal=sealPool.includes(L.id)&&L.id!==g.focus&&L.id!==g.deity&&sealed.length<sealGoal;const btn=H(p,(B?"\u2605 ":"")+skillNameWithAttribute(L.id,L.name),!1,!canSeal,()=>{if(!canSeal)return;applySeals([...sealed,L.id],true),_()},"lj-seal-pick");btn.title=canSeal?"\u9EDE\u64CA\u5C01\u5370\u6B64\u6280\u80FD":"\u5C01\u5370\u683C\u5DF2\u6EFF\u6216\u4E0D\u5728\u53EF\u5C01\u5370\u6C60"}else{H(p,(B?"\u2605 ":P<0?"":P+1+" ")+skillNameWithAttribute(L.id,L.name),P>=0,P<0&&g.skills.length>=i,()=>{editedSkills=playerEdited=true;P<0?g.skills.push(L.id):g.skills.splice(P,1),syncAutoSeals(false,true),_()})}}const bar=b("[data-seal-bar]");if(bar){bar.replaceChildren();bar.hidden=sealCapacity<=0;if(sealCapacity>0){const legend=document.createElement("small");legend.className="lj-seal-legend";legend.textContent="\u85CD\u8272\uFF1A1 \u9810\u8A2D\uFF0B5 \u9078\u64C7\u6280\u80FD\u3000\u7D2B\u8272 \uD83D\uDD12\uFF1A\u4E8B\u8E5F\u8A18\u9304\u8005\u5DF2\u5C01\u5370\uFF08\u4E0D\u51FA\u73FE\u65BC\u5347\u7D1A\u9078\u5361\uFF09";legend.textContent=editSeals?"點紫色鎖頭解除，再點虛線技能封印。完成時會自動補足空格。":"藍色為已選技能，紫色鎖頭為封印技能。封印後開場與升級都不會取得，天賦被動保留。";
const title=document.createElement("strong");title.textContent="事蹟記錄者 · 技能封印 "+sealed.length+" / "+sealGoal;
const slots=document.createElement("div");slots.className="lj-seal-slots";
for(let j=0;j<sealCapacity;j++){
  const id=sealed[j],tile=document.createElement("button");
  tile.type="button";tile.disabled=!editSeals||!id;
  tile.textContent=!id&&j>=sealGoal?"預留":id?"🔒 "+skillNameWithAttribute(id,o.find(x=>x.id===id)?.name||id):"空格";
  if(id)tile.onclick=()=>{if(editSeals){applySeals(sealed.filter(k=>k!==id),true);_()}};
  slots.append(tile);
}
bar.append(title,slots,legend);const policy=document.createElement("small");policy.textContent="動態封印 · "+(sealContext.style||"均衡")+(sealContext.pins?.length?" · 保留手動指定，按自動封印可解除":" · 開場前依戰績更新");bar.append(policy);
if(!editSeals&&sealed.length<3){
 const hint=document.createElement("small");
 hint.textContent=sealGoal<sealCapacity&&sealed.length===sealGoal?"已保留五招，再有可封印技能時自動補至最多 3 招。":sealCapacity<3?"尚有 "+(3-sealCapacity)+" 格須至事蹟記錄者解鎖。":"還缺 "+(sealGoal-sealed.length)+" 招，保留配裝及手選技能後可封印技能不足。";
 bar.append(hint);
}const actions=document.createElement("div");actions.className="pt-wrap lj-seal-actions";const autoBtn=H(actions,"\u4F9D\u76EE\u524D 5 \u62DB\u81EA\u52D5\u5C01\u5370",!1,!1,()=>{editSeals=false;pinSeals([]);syncAutoSeals(true,true);_()});autoBtn.type="button";const editBtn=H(actions,editSeals?"\u5B8C\u6210\u4E26\u9396\u5B9A\u5C01\u5370":"\u624B\u52D5\u8ABF\u6574\u5C01\u5370",editSeals,!1,()=>{editSeals=!editSeals;if(!editSeals){pinSeals(sealed);syncAutoSeals(false,true);}_()});editBtn.type="button";bar.append(actions)}}const M={id:"",name:"\u81EA\u52D5"},N=o.filter(L=>g.skills.includes(L.id));R("focus",[M,...heldName?[{id:"@basic",name:heldName+" \u00b7 \u666e\u653b"}]:[],...N]),R("deity",[M,...s?[s]:[],...o.filter(L=>L.deity&&!(sealCapacity>0&&sealed.includes(L.id))&&(g.skills.length<i||N.includes(L)))])}_();const O=b("[data-targets]"),W=n.flatMap(p=>p.items);for(const p of W)p.id==="p_reach"&&(p.name="\u7BC4\u570D\u85E5\u6C34\uFF08\u5C04\u7A0B\uFF09"),p.id==="p_area"&&(p.name="\u7BC4\u570D\u85E5\u6C34\uFF08\u4F5C\u7528\u7BC4\u570D\uFF09"),p.id==="b_reach"&&(p.name="\u7BC4\u570D\u795D\u798F\uFF08\u5C04\u7A0B\uFF09"),p.id==="b_area"&&(p.name="\u7BC4\u570D\u795D\u798F\uFF08\u4F5C\u7528\u7BC4\u570D\uFF09");g.targets=[];for(const p of Array.isArray(m.targets)?m.targets:[]){const M=W.find(N=>N.id===p);M&&!g.targets.some(N=>N.slot===M.slot)&&g.targets.push(M)}const V=n.filter(p=>p.items.length).sort((a,b)=>slotOrder(a.id)-slotOrder(b.id)).map(p=>{const M=document.createElement("details"),N=document.createElement("summary"),L=document.createElement("div");bindChestPanel(O,M,L);return L.className="pt-wrap",M.append(N,L),O.append(M),{group:p,title:N,row:L}});function D(){const p=b("[data-selected]");p.replaceChildren(),g.targets.length?(p.textContent="\u672A\u547D\u4E2D\u6642\u96A8\u6A5F\u9078\u672A\u6EFF\u7684\u9053\u5177\uFF0C\u7121\u53EF\u9078\u9053\u5177\u5247\u8DF3\u904E\u3002",H(p,"\u6E05\u9664\u5168\u90E8",!1,!1,()=>{g.targets=[],D()})):p.textContent="\u672A\u6307\u5B9A\u9053\u5177\uFF0C\u6CBF\u7528\u4E0B\u65B9\u9078\u53D6\u65B9\u5F0F\u3002",b("[data-chest]").hidden=!!g.targets.length,b("[data-chest]").style.display=g.targets.length?"none":"";for(const{group:M,title:N,row:L}of V){const P=g.targets.findIndex($=>$.slot===M.id),B=g.targets[P];N.textContent=B?B.name:M.name+" \xB7 \u672A\u6307\u5B9A",L.replaceChildren();for(const $ of M.items)H(L,$.name,$===B,!1,()=>selectChestTarget(g.targets,$,P,$===B,L.parentElement,D))}}D(),R("chest",[{id:"quality",name:"\u54C1\u8CEA\u512A\u5148"},{id:"refine",name:"\u7CBE\u7149\u512A\u5148"},{id:"slot",name:"\u88DC\u7A7A\u4F4D\u512A\u5148"}]),b("[data-close]").onclick=()=>x.close(),x.onclose=()=>x.remove();const F={...m.profiles};let q=S.value;const X=h(b("section"),"div",null,"pt-wrap");S.parentElement.after(X);const E=h(X,"select");E.setAttribute("aria-label","\u6230\u9B25\u7B56\u7565");for(const[p,M]of trainingPriorities)E.add(new Option(M,p));E.value=m.strategy||"boss";const distance=distancePicker(X,weaponBasic??s?.id,heldName,m.distance);const greedyLabel=h(X,"label",null,"lj-awake"),greedyBox=h(greedyLabel,"input");greedyBox.type="checkbox",greedyBox.checked=m.skipGreedyLoot!==!1,greedyLabel.append("\u738B\u5728\u9644\u8FD1\u6642\u4E0D\u8CAA\u64BF\u666E\u901A\u6389\u843D");function r(){return{editedSkills,skills:g.skills.slice(),focus:g.focus,focusCap:g.focusCap,deity:g.deity,chest:g.chest,targets:g.targets.map(p=>p.id),strategy:E.value,distance:distance.value,skipGreedyLoot:greedyBox.checked}}function y(p){p=normalizeSkills(p);const M=new Set();for(const N of p.skills||[])M.size<i&&o.some(L=>L.id===N)&&M.add(N);for(const raw of p.slots5||[]){if(M.size>=i)break;const base=String(raw).split("\uFF08")[0].split("(")[0].trim();if(!base)continue;const hit=o.find(L=>L.id===base||L.name===base||L.name.includes(base)||base.includes(L.name));hit&&M.add(hit.id)}for(const id of a)if(M.size<i&&!(sealCapacity>0&&sealed.includes(id)))M.add(id);return{editedSkills:p.editedSkills===true,skills:[...M],focus:p.focus,focusCap:normalizeFocusCap(p.focusCap??m.focusCap),deity:p.deity,chest:p.chest,strategy:p.strategy||"boss",distance:stance(p.distance),skipGreedyLoot:p.skipGreedyLoot!==!1,targets:(p.targets||[]).map(N=>W.find(L=>L.id===N)).filter(Boolean)}}function I(p){p&&(Object.assign(g,y(p)),editedSkills=p.editedSkills===true,capInput.value=String(g.focusCap),capInput.setCustomValidity(""),E.value=g.strategy,distance.set(g.distance),greedyBox.checked=g.skipGreedyLoot!==!1,syncAutoSeals(false,true),_(),D(),R("chest",[{id:"quality",name:"\u54C1\u8CEA\u512A\u5148"},{id:"refine",name:"\u7CBE\u7149\u512A\u5148"},{id:"slot",name:"\u88DC\u7A7A\u4F4D\u512A\u5148"}]))}I(F[q]),S.addEventListener("change",()=>{rememberPlayer(q);F[q]=r(),q=S.value;if(F[q])I(F[q]);else{const st=e.find(o=>o.id===q);if((st?.event||st?.special)&&E.value==="crowd"){E.value="boss";const last=b("[data-last]");last&&(last.hidden=!1,last.textContent="\u5DF2\u5207\u63DB\u81F3\u300C"+st.name+"\u300D\uFF08\u5C1A\u672A\u8A18\u61B6\u8A2D\u5B9A\uFF0C\u5DF2\u81EA\u52D5\u5207\u56DE\u982D\u76EE\u512A\u5148\uFF09")}}});const j=h(X,"button","\u8A18\u4F4F\u6B64\u95DC\u8A2D\u5B9A","inv-chip");j.type="button",j.onclick=()=>{if(!readFocusCap())return;rememberPlayer(q);F[q]=r();try{localStorage.setItem(w,JSON.stringify({...m,playerRecommendations,profiles:F,stage:q,raidChoice:{raid:+raidLevel.value,pace:+raidPace.value}})),j.textContent="\u5DF2\u8A18\u4F4F\u6B64\u95DC\u8A2D\u5B9A"}catch{alert("\u8A2D\u5B9A\u672A\u5132\u5B58\uFF0C\u8ACB\u6AA2\u67E5\u88DD\u7F6E\u7A7A\u9593")}},X.onchange=()=>j.textContent="\u8A18\u4F4F\u6B64\u95DC\u8A2D\u5B9A";const rec=loadoutFor(t);if(rec&&(rec.skill||Array.isArray(rec.slots5)&&rec.slots5.length)){const recBtn=h(X,"button","\u5957\u7528\u76EE\u524D\u6D41\u6D3E\u63A8\u85A6\u6280\u80FD","inv-chip");recBtn.type="button",recBtn.title="\u5957\u7528\u66F4\u63DB\u88DD\u5099\u54E1\u76EE\u524D\u7684\u300C"+(rec.label||rec.mode||"")+"\u300D\u6280\u80FD\u8207\u6230\u9B25\u7B56\u7565",recBtn.onclick=()=>{
  const current=normalizeSkills(rec),focus=current.skill,deity=current.deity??focus;
  const M=new Set();
  for(const id of [focus,...(current.skills||[])])if(M.size<i&&o.some(L=>L.id===id))M.add(id);
  for(const raw of current.slots5||[]){
    if(M.size>=i)break;
    const base=String(raw).split("（")[0].split("(")[0].trim();
    const hit=base&&o.find(L=>L.id===base||L.name===base||L.name.includes(base)||base.includes(L.name));
    if(hit)M.add(hit.id);
  }
  for(const id of a)if(M.size<i)M.add(id);
  rememberPlayer(q);editedSkills=false;
  g.skills=[...M];
  g.focus=M.has(focus)?focus:"";
  g.deity=o.some(L=>L.deity&&L.id===deity&&(M.size<i||M.has(deity)))?deity:"";
  E.value=current.strategy||(current.mode==="clear"?"crowd":"boss");
  editSeals=false;syncAutoSeals(false,true);
  _(),recBtn.textContent="\u5DF2\u5957\u7528\u300C"+(rec.label||rec.mode||"")+"\u300D"}}const Y=Bt(A.parentElement,m,g),wt=Dt(b("section"),e,m,c,g,S,d);
  mountLeijiSetupTools(b("section"),g,W,D,()=>({
    stage:S.selectedOptions[0]?.textContent||S.value,
    autoRevive:C.checked&&u>0,reviveBalance:k,reviveCost:l
  }));
  b("footer button").onclick=()=>{if(!readFocusCap())return;if(Object.assign(g,{autoRevive:C.checked,awake:A.checked,stage:S.value}),!!wt()){Y(),rememberPlayer(q),F[q]=r(),g.playerRecommendations=playerRecommendations,g.strategy=E.value;g.distance=distance.value;g.skipGreedyLoot=greedyBox.checked;g.raidChoice={raid:+raidLevel.value,pace:+raidPace.value};g.mvpPace=+mvpPace.value;const selectedMvp=e.some(t=>t.id===g.stage&&isLocalMvpStage(t)),scheduled=[...(g.route??[]),...(g.hunts??[])];if(scheduled.some(r=>e.some(t=>t.id===r.id&&isLocalMvpStage(t))!==selectedMvp)){alert("MVP 打王與一般關卡請分開排程，以免混用學習配置。");return}if(selectedMvp)g.catchUp=false;syncAutoSeals(false,true);g.sealedSkills=sealed.slice();g.editedSkills=editedSkills;g.loadoutAt=loadoutFor(t)?.at||0;try{localStorage.setItem(w,JSON.stringify({...g,profiles:F,targets:g.targets.map(p=>p.id)}))}catch{alert("\u672C\u6A5F\u8A2D\u5B9A\u672A\u5132\u5B58");return}if(g.hunts.length&&(g.stage=g.hunts[0].id,g.remaining=g.hunts.slice()),g.route.length||g.hunts.length){const p=r();g.byStage=Object.fromEntries([...g.route,...g.hunts].map(M=>[M.id,y(F[M.id]||p)])),Object.assign(g,g.byStage[g.stage])}g.loadoutAt=loadoutFor(t)?.at||0,g.offers=V0,x.close(),v(g,maintenance())}},document.body.append(x),x.showModal()}function trackingTrip(game){
  const plan=game._m7Q?.plan;
  return !game.coop&&Number.isInteger(game.raid?.state?.floor)&&plan?.focus==="tracking"&&plan.strategy==="boss";
}
function LvOf(game,id){
  const rank=game.skillLevel?.(id);
  return Number.isFinite(rank)?rank:0;
}
function focusEligible(game,focus,hand){
  if(!focus||game.banished?.has(focus)||(!game.slots.includes(focus)&&focus!==game.basicAttack))return false;
  // rollChoices records its already generated legal cards, avoiding a second
  // randomized draw or spending rerolls on a skill with no native upgrade.
  return hand.some(c=>c.id===focus&&!c.isNew)||
    !(game.leijiUpgradeIds instanceof Set)||game.leijiUpgradeIds.has(focus);
}
function alternateUpgrade(game,hand,focus,planned){
  const upgrades=hand.filter(c=>!c.isNew&&c.id!=="potion"&&c.id!==focus);
  const order=new Map(planned.map((id,i)=>[id,i]));
  const wanted=upgrades.filter(c=>order.has(c.id));
  const pool=wanted.length?wanted:upgrades;
  return pool.slice().sort((a,b)=>LvOf(game,a.id)-LvOf(game,b.id)||(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity)||(b.rarity||0)-(a.rarity||0))[0];
}
// An authentic boss trial must acquire its planned skills and deity rather
// than fill an empty slot with an unrelated fallback whenever a legal
// planned upgrade/potion is available. Native rerolls remain bounded.
export function localMvpPlannedSkill(game,hand){
  const plan=game._m7Q?.plan;if(!plan||!Array.isArray(hand))return null;
  const slots=game.slots??[],inside=id=>plan.skills.includes(id),desired=[...new Set([plan.deity,plan.focus,...plan.skills])];
  if(slots.some(id=>!inside(id)))return null;
  const fresh=cards=>cards.filter(c=>c.isNew&&inside(c.id)&&!slots.includes(c.id));
  const early=game.level<=20&&!slots.includes(plan.deity);
  let cards=hand;
  // Spend native rerolls sparingly to obtain the selected deity before Lv20.
  while(slots.length<plan.skills.length&&game.perksLeft?.reroll>0&&
    (!fresh(cards).length||early&&game.perksLeft.reroll>1&&!fresh(cards).some(c=>c.id===plan.deity))){
    const next=game.rerollDeck(cards);if(!next?.length||next===cards)break;cards=next;
  }
  // Use only the actually available native Banish perk to avoid consuming a
  // valuable skill slot on an unrelated offer. No custom drops or unlocks.
  while(slots.length<plan.skills.length&&!fresh(cards).length&&game.perksLeft?.banish>0&&typeof game.banishCard==="function"){
    const index=cards.findIndex(c=>c.isNew&&!inside(c.id));if(index<0)break;
    const before=game.perksLeft.banish,replacement=game.banishCard(cards[index],cards);
    if(replacement)cards[index]=replacement;else cards.splice(index,1);
    if(!cards.length)cards.push({id:"potion",rank:0,isNew:false,rarity:0});
    if(game.perksLeft.banish>=before)break;
  }
  if(slots.length<plan.skills.length)for(const id of desired){const c=fresh(cards).find(x=>x.id===id);if(c)return c;}
  const cap=normalizeFocusCap(plan.focusCap),focus=cap>0&&LvOf(game,plan.focus)>=cap?null:plan.focus;
  const order=[...new Set([focus,...plan.skills.filter(id=>id!==plan.focus),plan.focus].filter(Boolean))];
  for(const id of order){const c=cards.find(x=>!x.isNew&&x.id===id&&slots.includes(id));if(c){if(id===focus&&game.perksLeft?.focus>0&&!game.focused?.has(id))game.focusCard?.(c);return c}}
  return cards.find(x=>x.id==="potion")??cards[0]??null;
}
function Lt(t,e){
  if(String(t._m7Q.plan.stage).startsWith("local-mvp:")){const selected=localMvpPlannedSkill(t,e);if(selected)return selected;}
  const n=t._m7Q.plan,focus=n.focus==="@basic"?t.basicAttack:n.focus,full=t.slots.length>=t.maxSkills;
  const cap=normalizeFocusCap(n.focusCap),reached=!!(focus&&cap>0&&LvOf(t,focus)>=cap);
  const learned=!!(focus&&(t.slots.includes(focus)||focus===t.basicAttack));
  const unavailable=full&&learned&&!focusEligible(t,focus,e);
  const redirect=reached||unavailable;
  // Finish the planned skill slots before redirecting upgrades.
  let targets=full?(redirect?
    n.skills.filter(id=>id!==focus&&t.slots.includes(id)&&!t.banished?.has(id)&&
      (e.some(c=>c.id===id&&!c.isNew)||!(t.leijiUpgradeIds instanceof Set)||t.leijiUpgradeIds.has(id))):
    focusEligible(t,focus,e)?[focus]:[]):
    t.freshChoices().map(c=>c.id).filter(id=>n.skills.includes(id)||id===n.deity&&t.level<=20&&n.skills.length<t.maxSkills);
  const early=trackingTrip(t)&&t.raid.state.floor===0&&!full&&n.skills.includes(focus)&&!redirect;
  if(early&&!t.slots.includes(focus)&&targets.includes(focus)&&t.perksLeft.reroll>1&&!e.some(v=>v.id===focus)){
    const next=t.rerollDeck(e);if(next?.length)e=next;
  }
  while(targets.length&&t.perksLeft.reroll>0&&!e.some(c=>targets.includes(c.id))){
    const next=t.rerollDeck(e);if(!next?.length)break;e=next;
  }
  if(!redirect&&(full||early&&t.slots.includes(focus))&&focus){
    const card=e.find(c=>c.id===focus);if(card){if(t.perksLeft.focus>0&&!t.focused.has(card.id))t.focusCard(card);return card}
  }
  const order=n.skills.slice();
  // Between Tracking upgrades, invest in Triple Action outside breath radius.
  // A set stop level takes precedence, so the other selected skills share ranks.
  if(!redirect&&full&&!t.coop&&t.raid?.state?.floor!=null&&focus==="tracking"&&n.strategy==="boss"&&order.includes("triple_action")){
    order.splice(order.indexOf("triple_action"),1);order.unshift("triple_action");
  }
  if(!full&&targets.includes(n.deity)&&t.level<=20&&(order.includes(n.deity)||order.length<t.maxSkills))order.unshift(n.deity);
  if(!full)for(const id of order){const card=e.find(c=>c.id===id&&c.isNew);if(card)return card}
  if(!full&&!targets.length){const fresh=e.find(c=>c.isNew);if(fresh)return fresh}
  if(redirect){
    const other=alternateUpgrade(t,e,focus,order);if(other)return other;
    // Native decks can contain only the old focus after rerolls run out.
    // Prefer another legal card (even recovery) before the unavoidable fallback.
    return e.find(c=>c.id!==focus&&c.id!=="potion")||e.find(c=>c.id==="potion")||e[0];
  }
  const upgrades=e.filter(c=>!c.isNew&&c.id!=="potion");
  for(const id of order){const card=upgrades.find(c=>c.id===id);if(card)return card}
  return upgrades[0]||e.find(c=>c.id!=="potion")||e[0];
}
const slotOrder = slot => ({potion:1,blessing:2,deity:3,elixir:4,dish:4})[slot]??5;function closeChestPanel(panel){
  panel.open=false;
  if(panel.lastElementChild) panel.lastElementChild.style.display="none";
}
export function bindChestPanel(container,panel,row){
  row.style.display="none";
  panel.setAttribute("name","leiji-chest-target");
  panel.addEventListener("toggle",()=>{
    row.style.display=panel.open?"":"none";
    if(panel.open) for(const other of container.querySelectorAll("details[open]")){
      if(other!==panel) closeChestPanel(other);
    }
  });
}
export function selectChestTarget(targets,item,index,selected,panel,redraw){if(selected)targets.splice(index,1);else if(index>=0)targets[index]=item;else targets.push(item);closeChestPanel(panel);redraw()}export function leijiReadiness(plan={}){const issues=[];if(!plan.stage)issues.push("\u5C1A\u672A\u9078\u64C7\u95DC\u5361");if(!Number.isFinite(+plan.rounds)||+plan.rounds<1)issues.push("\u9023\u6253\u5834\u6578\u7121\u6548");if(plan.autoRevive&&Number(plan.reviveBalance??0)<Number(plan.reviveCost??0))issues.push("\u5FA9\u6D3B\u9EDE\u6578\u53EF\u80FD\u4E0D\u8DB3\uFF0C\u8ACB\u5148\u78BA\u8A8D");return{ready:issues.length===0,issues,summary:`\u95DC\u5361\uFF1A${plan.stage||"\u672A\u9078\u64C7"} \u00B7 \u9023\u6253\uFF1A${plan.rounds||0} \u5834 \u00B7 \u6280\u80FD\uFF1A${Array.isArray(plan.skills)?plan.skills.length:0} \u9805 \u00B7 \u5BF6\u7BB1\u512A\u5148\uFF1A${Array.isArray(plan.targets)?plan.targets.length:0} \u9805`}}
export function chestPresetState(plan={}){return Array.isArray(plan.chestFavorites)?plan.chestFavorites:[]}
export function saveChestPreset(plan,name){const n=String(name||"\u5E38\u7528\u8A2D\u5B9A").slice(0,24),preset={name:n,targets:(plan.targets||[]).map(x=>({...x}))};plan.chestFavorites=[...chestPresetState(plan).filter(x=>x.name!==n),preset].slice(-4);return preset}
export function applyChestPreset(plan,index){const preset=chestPresetState(plan)[index];if(!preset)return false;plan.targets=preset.targets.map(x=>({...x}));return true}
export function clearChestTargets(plan){plan.targets=[];return plan.targets}
export function mountLeijiSetupTools(section,plan,items,redraw,context){if(!section)return;const box=document.createElement("div");section.querySelectorAll(".lj-chest-tools,.lj-readiness").forEach(x=>x.remove());box.className="pt-banner lj-total lj-readiness";box.style.whiteSpace="pre-line";box.setAttribute("aria-live","polite");const refresh=()=>{const r=leijiReadiness({...plan,...context()});box.textContent=(r.ready?"\u958B\u6253\u524D\u6AA2\u67E5\uFF1A\u8A2D\u5B9A\u5B8C\u6574":"\u958B\u6253\u524D\u8ACB\u6CE8\u610F\uFF1A"+r.issues.join("\u3001"))+String.fromCharCode(10)+r.summary};const targets=section.querySelector("[data-targets]");if(targets){const tools=document.createElement("div");tools.className="pt-wrap lj-chest-tools";const select=document.createElement("select");select.setAttribute("aria-label","\u5E38\u7528\u5BF6\u7BB1\u8A2D\u5B9A");const save=document.createElement("button");save.type="button";save.className="inv-chip";save.textContent="\u6536\u85CF\u76EE\u524D\u8A2D\u5B9A";const use=document.createElement("button");use.type="button";use.className="inv-chip";use.textContent="\u5957\u7528\u6536\u85CF";const clear=document.createElement("button");clear.type="button";clear.className="inv-chip";clear.textContent="\u6E05\u9664\u76EE\u524D\u9078\u9805";const refill=()=>{select.replaceChildren(new Option("\u9078\u64C7\u5DF2\u6536\u85CF", ""));chestPresetState(plan).forEach((p,i)=>select.add(new Option(p.name,i)));use.disabled=!select.value};select.onchange=()=>use.disabled=!select.value;
  save.onclick=()=>{
    const favs=chestPresetState(plan);
    if(favs.length===4&&!confirm("已滿 4 組，取代最早的收藏？"))return;
    const number=[1,2,3,4].find(n=>!favs.some(f=>f.name==="常用設定 "+n));
    saveChestPreset(plan,number?"常用設定 "+number:favs[0].name);
    refill();select.value=String(plan.chestFavorites.length-1);use.disabled=false
  };
  use.onclick=()=>{
    const preset=chestPresetState(plan)[Number(select.value)];
    const chosen=preset?.targets?.map(t=>items.find(item=>item.id===t.id));
    if(!chosen||chosen.some(t=>!t))return alert("收藏含無法使用的道具，已保留原設定。");
    plan.targets=chosen;
    redraw()
  };
  clear.onclick=()=>{clearChestTargets(plan);redraw()};
  refill();tools.append(select,save,use,clear);targets.before(tools)}const last=section.querySelector("[data-last]");(last||section.firstElementChild)?.after(box);
  section.addEventListener("click",refresh);
  section.addEventListener("change",refresh);
  refresh();
  return box}
const itemLimit=15;
// Rank offered items only. Explicit player targets retain the original reroll rules.
function tintLootName(label,quality){
  if(quality===4)label.style.color="#ffb454";
  if(quality===5)label.style.color="#ff747e";
}
function lootQualityName(text){
  return text.quality ? text.name+"（"+text.quality+"）" : text.name;
}
function trackingLoot(game,item){
  const hurt=game.hp<game.stats.maxHp*.65;
  switch(item){
    case "b_lifesteal":case "p_regen":case "g_life":return 13;
    case "e_hp":case "p_hp":case "d_vit":case "b_regen":case "p_armor":case "e_armor":case "g_bulwark":return hurt?14:8;
    case "d_dex":case "b_cd":case "e_dmg":case "p_dmg":case "b_dmg":case "g_war":return 12;
    case "d_agi":case "d_luk":case "e_crit":case "e_critdmg":case "e_dodge":case "p_speed":case "g_wind":return 6;
    default:return 0;
  }
}
function jt(t,e){
  const held=slot=>t.runItems.slots.get(slot);
  const count=slot=>held(slot)?.vals?.length??0;
  const eligible=x=>(!held(x.slot)||held(x.slot).item===x.item)&&count(x.slot)<itemLimit;
  const n=t._m7Q.plan.targets;
if(n?.length){const i=t.chestOpts(),s=t.deityLearned(),f=n.filter(d=>count(d.slot)<itemLimit&&t.runItems.slotItems(d.slot,s,i).includes(d.id))
    .sort((a,b)=>slotOrder(a.slot)-slotOrder(b.slot)||count(a.slot)-count(b.slot)),l=eligible;let u=e.slice();const k=t.perksLeft;for(;u.length;){for(const w of f){const m=u.find(x=>x.item===w.id&&l(x));if(m)return m}if(!f.length)break;let d=!1;if(k.reroll_card>0)for(const w of f){const m=u.findIndex(b=>b.slot===w.slot&&t.canRerollChestCard(b));if(m<0)continue;const x=t.rerollChestCard(u[m]);if(x){u[m]=x,d=!0;break}}if(d)continue;if(!(k.reroll>0))break;const v=t.rerollChest(u);if(!v?.length)break;u=v}const c=u.filter(l);return c[Math.floor(Math.random()*c.length)]||null}const o=t._m7Q.plan.chest,smart=trackingTrip(t),a=i=>(smart?trackingLoot(t,i.item)*150:0)+(o==="refine"&&i.refine>0||o==="slot"&&!t.runItems.slots.has(i.slot)?1e4:0)+(i.quality||0)*100+(i.refine||0);return e.filter(eligible).sort((i,s)=>a(s)-a(i))[0]||null}const st=new WeakMap,J=(t,e)=>Math.hypot(t.x-e.x,t.y-e.y);function Z(t,e,n){const o=t.bounds,a=t.player;return(!o||e>=o.x0&&e<=o.x1&&n>=o.y0&&n<=o.y1)&&(!t.walk||t.walk.lineClear(a.x,a.y,e,n))}
// Use the unmodified weapon attack so an elemental infusion cannot change stance.
const projectileBasics=new Set(["atk_bow","atk_rod","atk_instrument","atk_gun","atk_shuriken","atk_whip"]);
function stance(value){return value==="melee"||value==="ranged"?value:"auto"}
export function combatStyle(value,basic){
  const mode=stance(value);
  return mode==="auto"?(projectileBasics.has(basic)?"ranged":"melee"):mode;
}
function distancePicker(root,basic,held,initial){
  const panel=h(root,"div");
  panel.style.width="100%";
  h(panel,"strong","戰鬥距離");
  const buttons=h(panel,"div");
  buttons.style.cssText="display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:6px;margin:6px 0";
  buttons.setAttribute("role","group");buttons.setAttribute("aria-label","戰鬥距離");
  const hint=h(panel,"small");
  let mode;
  function set(value){
    mode=stance(value);
    for(const button of buttons.children){
      const on=button.dataset.distance===mode;
      button.classList.toggle("active",on);
      button.setAttribute("aria-pressed",String(on));
    }
    const close=combatStyle(mode,basic)==="melee";
    hint.textContent=(held?held+" · ":"")+(close?"近戰：靠近目標，在身邊繞行攻擊。":
      basic==="atk_whip"?"遠攻：依鞭子射程保持距離，優先避開小王與 MVP。":
      "遠攻：邊打邊退，優先避開小王與 MVP，安全後再撿寶。");
  }
  for(const [id,title] of [["auto","依武器"],["melee","近戰"],["ranged","遠攻"]]){
    const button=h(buttons,"button",title,"inv-chip");
    button.type="button";button.dataset.distance=id;
    button.style.cssText="width:100%;min-width:0;min-height:44px;padding:4px;font-size:15px";
    button.onclick=()=>{set(id);panel.dispatchEvent(new Event("change",{bubbles:true}))};
  }
  set(initial);
  return {get value(){return mode},set};
}
function dragonWaves(game){
  return trackingTrip(game)&&game.raid.state.floor===2&&!game.raid.boss&&
    (!game._m7Q.plan.distance||game._m7Q.plan.distance==="auto");
}
function bufferRadius(game,enemy){
  const boss=enemy.def?.boss;
  const tier=boss==="mvp"?2:boss||enemy.elite?1:0;
  const safe=game._m7Q?.plan?.strategy==="safe";
  if(game.weaponBasic==="atk_whip")return 90+18*tier+(safe?6:0);
  if(dragonWaves(game))return 310+50*tier;
  return 200+80*tier+(safe?40:0);
}
// Score routes against the closest approach, including when pursuing a pickup.
// Dense waves can surround a stationary gunner in seconds. Score clear
// lanes ahead of the player, including enemies outside the nearest ten.
function waveLane(game,state,heading){
  const p=game.player,now=game.time;
  if(now<state.laneUntil&&Z(game,p.x+state.laneX*40,p.y+state.laneY*40))return state.lane;
  const nearby=[];
  for(const enemy of game.enemies){
    if(enemy.dead||enemy.removed||enemy.hiddenUntil>now||enemy.def?.hatch)continue;
    const x=enemy.x-p.x,y=enemy.y-p.y,d=x*x+y*y;
    if(d<520*520)nearby.push({x,y,d});
  }
  const base=state.heading??heading;
  let best=heading,high=-Infinity;
  for(let i=0;i<20;i++){
    const angle=base+i*Math.PI/10,x=Math.cos(angle),y=Math.sin(angle);
    if(!Z(game,p.x+x*24,p.y+y*24))continue;
    const open=Z(game,p.x+x*430,p.y+y*430)?430:Z(game,p.x+x*260,p.y+y*260)?260:Z(game,p.x+x*135,p.y+y*135)?135:24;
    let score=open*.04+6*Math.cos(angle-base)+Math.cos(angle-heading);
    // Prefer a lane with room to turn on either side before the next pack.
    for(const side of [-1,1]){
      if(Z(game,p.x+x*190-y*side*110,p.y+y*190+x*side*110))score+=3;
    }
    let pressure=0,peak=0;
    for(const e of nearby){
      const dot=e.x*x+e.y*y;
      if(dot<=0)continue;
      const t=Math.min(320,dot),sep=e.d-t*(2*dot-t);
      if(sep>=180*180)continue;
      const risk=(1-Math.sqrt(Math.max(0,sep))/180)*(1-t/500);
      pressure+=risk;
      peak=Math.max(peak,risk);
    }
    score-=Math.min(24,pressure*2)+peak*11;
    if(score>high){best=angle;high=score}
  }
  state.laneUntil=now+.12;
  state.lane=best;state.laneX=Math.cos(best);state.laneY=Math.sin(best);
  return best;
}
function evade(game,state,heading){
  const p=game.player;
  let best=heading,high=-Infinity;
  for(const delta of ht){
    const angle=heading+delta,x=Math.cos(angle),y=Math.sin(angle);
    if(!Z(game,p.x+x*10,p.y+y*10))continue;
    let score=(state.detour||hunts.get(game)?.target&&state.goal===hunts.get(game).target&&J(p,state.goal)>bufferRadius(game,state.goal)+50?14:1.7)*Math.cos(delta)+.65*Math.cos(angle-(state.heading??heading));
    if(!Z(game,p.x+x*50,p.y+y*50))score-=state.path?.length?1:3;
    let worst=0;
    for(const {enemy,radius} of state.threats){
      if(enemy.dead||enemy.removed)continue;
      const dx=enemy.x-p.x,dy=enemy.y-p.y,d2=dx*dx+dy*dy;
      const dot=dx*x+dy*y,along=Math.max(0,Math.min(85,dot));
      const limit=radius+10;
      if(d2>(limit+85)**2)continue;
      const risk=limit-Math.sqrt(Math.max(0,d2-along*(2*dot-along)));
      if(risk<=0)continue;
      const weight=enemy.def?.boss==="mvp"?1.7:enemy.def?.boss?1.35:1;
      const penalty=weight*(risk*.07+Math.max(0,dot)*.025);
      worst=Math.max(worst,penalty);
      score-=penalty*.15;
      if(d2<radius*radius)score+=weight*Math.min(1,(radius-Math.sqrt(d2))/48)*(-dot/Math.max(1,Math.sqrt(d2)))*3;
    }
    score-=worst;
    if(score>high){high=score;best=angle}
  }
  return best;
}
function combatHeading(game,state,goal,heading){
  const p=game.player;
  if(!state.ranged){
    if(goal&&state.near.includes(goal)&&!state.path){
      const d=J(p,goal);
      return heading+Math.min(2.5,Math.max(0,(74-d)*.066));
    }
    return heading;
  }
  if(goal===hunts.get(game)?.target&&goal&&J(p,goal)>bufferRadius(game,goal)+50)return heading;
  const first=state.threats.find(row=>!row.enemy.dead&&!row.enemy.removed);
  if(!first)return heading;
  const {enemy,radius}=first,d=J(p,enemy);
  const toward=Math.atan2(enemy.y-p.y,enemy.x-p.x);
  const margin=game.weaponBasic==="atk_whip"?10:45;
  if(d<radius)return toward+Math.PI;
  if(goal===enemy&&d<radius+margin&&!state.path){
    const side=Math.sin((state.heading??toward)-toward)<0?-1:1;
    return toward+side*Math.PI/2;
  }
  return heading;
}
function shamanRank(enemy){
  const id=enemy?.def?.id;
  return id==="t3_caster"?2:id==="t3_totem"?1:0;
}
function focusShaman(game,target){
  const session=game._m7Q;
  if(!session)return;
  if(!target){session.releaseFocus?.();return}
  session.focusEnemy=target;
  if(session.releaseFocus)return;
  // Reorder only eligible targets, before basic attacks and skills truncate their lists.
  const restore=[];
  for(const key of ["nearestEnemies","unclaimedFirst"]){
    const original=game[key];
    if(typeof original!=="function")continue;
    const own=Object.hasOwn(game,key);
    function focused(count,range){
      const enemy=session.focusEnemy;
      if(this._m7Q!==session||!enemy||enemy.dead||enemy.removed||enemy.hiddenUntil>this.time)
        return original.apply(this,arguments);
      const nearest=key==="nearestEnemies";
      if(nearest&&!(J(this.player,enemy)<range))return original.apply(this,arguments);
      const list=nearest?original.call(this,Infinity,range):original.apply(this,arguments);
      const at=list.indexOf(enemy);
      if(at>0)list.unshift(...list.splice(at,1));
      return nearest&&list.length>count?list.slice(0,count):list;
    }
    game[key]=focused;
    restore.push(()=>{if(game[key]===focused){if(own)game[key]=original;else delete game[key]}});
  }
  session.releaseFocus=()=>{
    for(const reset of restore)reset();
    delete session.focusEnemy;delete session.releaseFocus;
  };
}
function Nt(t,e,n,boss){const o=t.player,a=t._m7Q?.plan?.strategy,skipBossLoot=t._m7Q?.plan?.skipGreedyLoot!==!1,bossDanger=skipBossLoot?(t.enemies||[]).filter(b=>!b.dead&&!b.removed&&b.def?.boss):[];let i=1/0,s=null,f=3;const l=!t.chestCost||t.zeny>=t.chestCost();for(const c of t.pickups){if(c.dead||c.magnet||e.skip.get(c)>n)continue;if(boss&&(c.kind!=="meat"||t.hp>=t.stats.maxHp*.3||J(o,c)>115))continue;const d=c.kind==="meat"&&t.hp<t.stats.maxHp*.7,v=d&&t.hp<t.stats.maxHp*(a==="safe"?.65:.3)?-1:rt(c,l);if(v>=0&&bossDanger.length&&bossDanger.some(b=>J(b,c)<(b.def.boss==="mvp"?300:240)))continue;if(v>f||c.kind==="chest"&&!l||v===3&&!d&&!c.kind.startsWith("gem")&&c.kind!=="zeny")continue;const w=J(o,c);if(!Number.isFinite(w)||w<6||(v===3||v<0)&&w>650)continue;const m=w*(d?.28:c.kind==="zeny"?.92:.8)*(c===e.goal?.6:1);(v<f||m<i)&&(f=v,i=m,s=c)}const u=new Map,k=!boss&&f===3;if(k)for(const c of t.enemies){if(c.dead||c.removed||J(o,c)>880)continue;const d=Math.floor(c.x/160)+","+Math.floor(c.y/160);u.set(d,(u.get(d)||0)+1)}e.near=[];
  e.ranged=combatStyle(t._m7Q?.plan?.distance,t.weaponBasic??t.basicAttack)==="ranged";
  e.threats=[];
  let priority=null,rank=0,dist=Infinity;
  for(const c of t.enemies){if(c.dead||c.removed)continue;const d=J(o,c);
    const level=shamanRank(c);
    if(level&&!(c.hiddenUntil>n)&&!(e.skip.get(c)>n)&&(level>rank||level===rank&&d<dist)){
      priority=c;rank=level;dist=d;
    }
    if(e.ranged&&d<510){
      const radius=bufferRadius(t,c);
      if(d<radius+(dragonWaves(t)?170:105)){
        const gap=d-radius;
        const rows=e.threats;
        if(rows.length<10||gap<rows[9].gap){
          let pos=rows.length;
          while(pos&&rows[pos-1].gap>gap)pos--;
          rows.splice(pos,0,{enemy:c,radius,gap});
          if(rows.length>10)rows.pop();
        }
      }
    }
    if(!e.ranged&&d<220&&e.near.push(c),!k||e.skip.get(c)>n)continue;if(c.def?.boss==="mvp"&&a!=="crowd"){(f===3||d<i)&&(f=2.5,i=d,s=c);continue}if(f<3||d>880)continue;const v=u.get(Math.floor(c.x/160)+","+Math.floor(c.y/160))||1,w=(Math.max(125,d)*1.15+55)*(c===e.goal?.65:1)/Math.sqrt(Math.min(12,v));w<i&&(i=w,s=c)}
  if(boss){
    // A nearby emergency heal only changes movement. Keep attacking the boss.
    if(f!==-1)s=boss;
    if(s!==e.goal){e.detour=e.roam=null;e.escape=-1;e.heading=null}
  }else if(priority)s=priority;
  focusShaman(t,boss||priority);
  e.near.length>12&&(e.near.sort((c,d)=>J(o,c)-J(o,d)),e.near.length=12),e.goal!==s&&(e.path=null),e.goal=s,e.scan=n+.15}function pt(t,e){t.goal&&t.skip.set(t.goal,e+2.5),t.goal=null,t.path=null,t.escape=e+.55,t.steer=e,t.scan=t.escape}const ht=[0,.38,-.38,.78,-.78,1.18,-1.18,1.57,-1.57,2,-2,2.55,-2.55,Math.PI];
// Local navigation memory belongs to one live battle, never the save.
function cornerDepth(bounds,p){
  if(!bounds)return 0;
  const margin=Math.min(155,(bounds.x1-bounds.x0)*.22,(bounds.y1-bounds.y0)*.22);
  const x=Math.min(p.x-bounds.x0,bounds.x1-p.x);
  const y=Math.min(p.y-bounds.y0,bounds.y1-p.y);
  return Math.max(0,margin-Math.max(x,y));
}
function routeSample(game,state,now){
  if(now<state.sampleAt)return false;
  state.sampleAt=now+.27;
  const p=game.player,trail=state.trail;
  const goal=state.goal,dist=goal?J(p,goal):Infinity;
  const corner=cornerDepth(game.bounds,p)>0;
  if(!corner)state.cornerSince=null;
  else state.cornerSince??=now;
  let loop=false,span=0;
  for(let i=trail.length-1;i>=0;i--){
    const old=trail[i],d=J(old,p);
    span=Math.max(span,d);
    if(now-old.time>1.65&&d<52&&(span>65||now-old.time>2.1)&&
      !(goal&&old.goal===goal&&dist+40<old.dist))loop=true;
  }
  trail.push({x:p.x,y:p.y,time:now,goal,dist});
  if(trail.length>38)trail.shift();
  if(state.detour||now<state.cooldown)return false;
  // Allow a brief trip to the edge for a pickup. Do not interrupt open-field combat.
  if(corner&&(now-state.cornerSince>.85||!goal||state.ranged&&state.threats.length))return true;
  if(!loop)return false;
  if(!goal||goal.kind||state.path)return true;
  if(!game.walk&&!game.bounds)return false;
  return ht.some(a=>!Z(game,p.x+Math.cos(a)*105,p.y+Math.sin(a)*105));
}
function openLane(game,state,now,escape){
  const p=game.player,b=game.bounds;
  const inward=b?Math.atan2((b.y0+b.y1)/2-p.y,(b.x0+b.x1)/2-p.x):null;
  const heading=state.heading??inward??0;
  let best=null,high=-Infinity;
  for(let i=0;i<16;i++){
    const a=heading+i*Math.PI/8,x=Math.cos(a),y=Math.sin(a);
    let length=0;
    for(const step of [24,65,130,220,320]){
      if(!Z(game,p.x+x*step,p.y+y*step))break;
      length=step;
    }
    if(!length)continue;
    const end={x:p.x+x*length,y:p.y+y*length};
    let score=length+(escape?10:62)*Math.cos(a-heading)-cornerDepth(b,end)*2;
    if(inward!=null)score+=(escape||cornerDepth(b,p)?145:42)*Math.cos(a-inward);
    for(const sample of state.trail){
      const dx=sample.x-p.x,dy=sample.y-p.y,along=dx*x+dy*y;
      if(along>15&&along<length+35&&Math.abs(dx*y-dy*x)<60)score-=36;
    }
    for(const {enemy,radius} of state.threats){
      if(enemy.dead||enemy.removed)continue;
      const dx=enemy.x-p.x,dy=enemy.y-p.y;
      const d=Math.max(0,Math.min(length,dx*x+dy*y));
      score-=Math.max(0,Math.min(radius,J(enemy,p))-Math.hypot(dx-d*x,dy-d*y))*3;
    }
    if(score>high){high=score;best=end}
  }
  // At a blind end a straight line is not enough. Use the map's path once.
  if(escape&&b&&game.walk?.pathTo&&(!best||J(p,best)<130)){
    const center=game.walk.nearestWalkable((b.x0+b.x1)/2,(b.y0+b.y1)/2);
    const path=center&&game.walk.pathTo(p.x,p.y,...center);
    if(path?.length)return {path,until:now+2.4};
  }
  return best?{path:[best],until:now+2}:null;
}
function nextStep(game,path){
  if(!path)return null;
  const p=game.player;
  while(path.length>1&&(J(p,path[0])<10||Z(game,path[1].x,path[1].y)))path.shift();
  return path.length&&J(p,path[0])>=6?path[0]:null;
}
// Short, unobstructed rescue only when the last active party member is the hero.
function rescueHeading(game){
  const mates=game.soloSquad?.members;
  if(!mates?.length||mates.some(m=>m.hp>0)||game.player.dead||
    game.hp<game.stats.maxHp*.5||game.raid?.state?.shield>0||game.raid?.boss&&!game.raid.boss.dead)return;
  const p=game.player;
  let chosen,range=260;
  for(const m of mates){
    const d=J(p,m);
    if(d>=range||m.returnIn<m.down||!Z(game,m.x,m.y))continue;
    chosen=m;range=d;
  }
  if(!chosen)return;
  for(const e of game.enemies){
    if(e.dead||e.removed||e.hiddenUntil>game.time)continue;
    const limit=(e.def?.boss?460:210)+(e.def?.radius||0);
    if(J(p,e)<limit||J(chosen,e)<limit)return;
  }
  if(range<65)return [0,0];
  return [(chosen.x-p.x)/range,(chosen.y-p.y)/range];
}
function moonHeading(game,bell){
  const p=game.player,dest=bell.open?bell:bell.cat;
  if(!dest)return;
  const stop=bell.open?16:52;
  if(J(p,dest)<=stop&&Z(game,dest.x,dest.y))return [0,0];
  let goal=dest;
  if(!Z(game,dest.x,dest.y)&&game.walk){
    if(bell.goal!==dest||!(game.time<bell.retry)){
      const end=game.walk.nearestWalkable(dest.x,dest.y);
      bell.path=end&&game.walk.pathTo(p.x,p.y,...end);
      bell.goal=dest;bell.retry=game.time+.25;
    }
    const path=bell.path;
    while(path?.length>1&&(J(p,path[0])<10||Z(game,path[1].x,path[1].y)))path.shift();
    goal=path?.[0]||dest;
  }
  const len=J(p,goal);
  return len?[(goal.x-p.x)/len,(goal.y-p.y)/len]:[0,0];
}
// Return to regular steering for blocked paths and explicit distance choices.
// Only follow visible Detardeurus warnings; do not persist them in a plan.
const abyssWarnings = new WeakMap();
export function trackAbyssWarning(game,boss,shape,seconds,contains){
  if(!game._m7Q||game.coop||!game.soloSquad||(boss.def?.id!=="detale"&&!trackingTrip(game))||game.raid?.boss!==boss)return;
  const active=(abyssWarnings.get(game)||[]).filter(w=>w.end>game.time&&w.boss===boss);
  active.push({boss,phase:boss.tierFury,end:game.time+seconds,hit:(x,y)=>contains(shape,x,y)});
  abyssWarnings.set(game,active);
}
function sidestep(game,boss,angle){
  const warnings=abyssWarnings.get(game);
  if(!warnings)return;
  const p=game.player;
  const unsafe=(x,y)=>warnings.some(w=>w.end>=game.time&&w.boss===boss&&w.phase===boss.tierFury&&w.hit(x,y));
  if(game._m7Q.plan?.focus==="tracking"&&game._m7Q.plan.strategy==="boss"){
    const danger=unsafe(p.x,p.y);
    if(!danger&&!unsafe(p.x+Math.cos(angle)*40,p.y+Math.sin(angle)*40))return;
    // A short, clear exit beats a long diagonal that crosses the telegraph.
    // Sample from the boss normal so a changing orbit cannot reverse the dodge.
    const normal=Math.atan2(p.y-boss.y,p.x-boss.x);
    for(const step of [32,60,90,115,150,195,260,340,440]){
      for(const turn of [0,1.57,-1.57,.785,-.785,2.356,-2.356,Math.PI]){
        const x=Math.cos(normal+turn),y=Math.sin(normal+turn);
        if(!unsafe(p.x+x*step,p.y+y*step)&&Z(game,p.x+x*step,p.y+y*step))return [x,y];
      }
    }
  }
  if(!unsafe(p.x,p.y)&&!unsafe(p.x+Math.cos(angle)*65,p.y+Math.sin(angle)*65))return;
  for(const step of [65,125,200,290,380,480]){
    for(const turn of ht){
      const x=Math.cos(angle+turn),y=Math.sin(angle+turn);
      const tx=p.x+x*step,ty=p.y+y*step;
      if(!unsafe(tx,ty)&&Z(game,tx,ty))return [x,y];
    }
  }
}
const acidusRoutes=new WeakMap();
function acidusDetour(game,boss){
  const walk=game.walk,p=game.player;
  if(!walk?.nearestWalkable||!walk.pathTo)return;
  let route=acidusRoutes.get(game);
  if(!route||route.boss!==boss||game.time>=route.refresh){
    const end=walk.nearestWalkable(boss.x,boss.y);
    route={boss,path:end&&walk.pathTo(p.x,p.y,...end),refresh:game.time+.7};
    acidusRoutes.set(game,route);
  }
  const step=nextStep(game,route.path);
  if(!step)return;
  const angle=Math.atan2(step.y-p.y,step.x-p.x);
  return [Math.cos(angle),Math.sin(angle)];
}
function abyssHeading(game){
  const raid=game.raid,plan=game._m7Q?.plan;
  if(!plan||game.coop||!Number.isInteger(raid?.state?.floor)||!game.soloSquad)return;
  const b=raid.boss,p=game.player,s=raid.state;
  if(!b||b.dead||b.removed||b.hp<=0)return;
  const frozen=s.shield>0||s.time<s.stun;
  if(!frozen&&plan.strategy!=="boss")return;
  if(plan.distance&&plan.distance!=="auto")return;
  const gun=game.weaponBasic==="atk_gun"||plan.focus==="tracking";
  if(!gun&&combatStyle("auto",game.weaponBasic??game.basicAttack)!=="ranged"&&plan.focus!=="kunai")return;
  const gunRaid=trackingTrip(game);
  const regroup=gunRaid&&(game.hp<game.stats.maxHp*.65||game.soloSquad.members?.some(m=>m.hp<=0));
  if(!gunRaid&&!Z(game,b.x,b.y))return;
  const danger=!frozen&&(s.target===raid.me||game.hp<game.stats.maxHp*.4);
  // Spread Attack and Desperado are centered on the gunner.
  const withdraw=s.shield>raid.shieldHp*.25&&s.expires-s.time<1.35;
  const burst=gun&&!withdraw&&(s.shield>0||s.stun-s.time>1.5);
  // Clear the 560-unit fire cone between shields and avoid contact while firing.
  // Use the raid timer to close the gap before Acidus raises its shield.
  // A downed ally should not strand a healthy shooter outside AoE range.
  const acidus=gunRaid&&s.floor===0&&b.def?.id==="acidus";
  const ready=acidus&&!withdraw&&game.hp>=game.stats.maxHp*.45;
  const approach=ready&&!frozen&&s.barrier>s.time&&s.barrier-s.time<=1.6;
  const gap=ready&&s.shield>0?105:approach?205:gun&&b.def?.id==="detale" ? (burst?185:610) : gunRaid ? (burst&&!regroup?145:regroup?565:485) : burst?122:danger?435:400;
  const d=J(p,b),toward=Math.atan2(b.y-p.y,b.x-p.x);
  let angle=toward+(d>gap+16?0:d<gap-16?Math.PI:Math.PI/2);
  // Keep a lane through the adds on the first two floors.
  if(gunRaid&&s.floor<2){
    let nearest=ready&&s.shield>0?78:185;
    for(const enemy of game.enemies||[]){
      if(enemy===b||enemy.dead||enemy.removed||enemy.hiddenUntil>game.time)continue;
      const distance=J(enemy,p);
      if(distance<nearest){nearest=distance;angle=Math.atan2(p.y-enemy.y,p.x-enemy.x)}
    }
  }
  if(acidus&&s.shield>0)focusShaman(game,b);
  if(gun){
    const evade=sidestep(game,b,angle);
    if(evade)return evade;
  }
  if(!Z(game,b.x,b.y))return acidus?acidusDetour(game,b):undefined;
  acidusRoutes.delete(game);
  for(const turn of [0,.65,-.65,1.35,-1.35,Math.PI/2,-Math.PI/2]){
    const x=Math.cos(angle+turn),y=Math.sin(angle+turn);
    if(Z(game,p.x+x*45,p.y+y*45)){
      focusShaman(game,b);
      return [x,y];
    }
  }
}
// A floor portal takes priority over loot, rescue and combat until the raid advances.
const gateRoutes=new WeakMap();
function gateHeading(game){
  const raid=game.raid,s=raid.state,p=game.player;
  if(s.moveAt||p.dead)return [0,0];
  let route=gateRoutes.get(game);
  const now=game.time;
  if(!route||route.floor!==s.floor||route.until!==s.gateAt||now<route.at){
    const gate=raid.gate;
    if(!gate)return;
    route={floor:s.floor,until:s.gateAt,gate,at:now,retry:now,check:now+.5,x:p.x,y:p.y};
    gateRoutes.set(game,route);
    game._m7Q.releaseFocus?.();
    st.delete(game);
  }
  const goal=route.gate;
  if(J(p,goal)<=goal.r&&raid.inGate(p))return [0,0];
  if(now>=route.check){
    if(J(p,route)<4)route.path=null;
    route.x=p.x;route.y=p.y;route.check=now+.5;
  }
  let step=goal;
  if(!Z(game,goal.x,goal.y)){
    if(!route.path?.length&&now>=route.retry){
      const walk=game.walk,end=walk?.nearestWalkable(goal.x,goal.y);
      route.path=end&&walk.pathTo(p.x,p.y,...end);
      route.retry=now+.35;
    }
    const path=route.path;
    if(!path?.length)return [0,0];
    while(path.length>1&&Z(game,path[1].x,path[1].y))path.shift();
    step=path[0];
    if(!Z(game,step.x,step.y)||J(p,step)<1){route.path=null;return [0,0]}
  }
  const distance=J(p,step);
  if(!distance)return [0,0];
  return [(step.x-p.x)/distance,(step.y-p.y)/distance];
}
// Boss pursuit interrupts an existing loot route, including its steering cooldown.
const hunts=new WeakMap();
function activeBoss(b,n){
  return b&&!b.dead&&!b.removed&&!(b.hp<=0)&&!(b.hiddenUntil>n)&&Number.isFinite(b.x)&&Number.isFinite(b.y);
}
function huntBoss(game){
  const session=game._m7Q;
  if(!session||session.plan?.strategy!=="boss"||game.coop){
    if(hunts.delete(game)){session?.releaseFocus?.();st.delete(game)}
    return null;
  }
  const now=game.time??0,enemies=game.enemies||[],raid=game.raid?.boss;
  const prior=hunts.get(game);
  if(prior?.session===session&&now>=prior.at&&now-prior.at<.1&&prior.size===enemies.length&&
     prior.raid===raid&&(!prior.target||activeBoss(prior.target,now))&&(!raid||prior.target===raid))return prior.target;
  let target=activeBoss(raid,now)?raid:null;
  if(!target){
    let best=Infinity;
    for(const enemy of enemies){
      if(!enemy.def?.boss||!activeBoss(enemy,now))continue;
      const distance=J(game.player,enemy);
      const rank=(enemy.def.boss==="mvp"?0:1e8)+distance*(enemy===prior?.target?.85:1);
      if(rank<best){target=enemy;best=rank}
    }
  }
  hunts.set(game,{session,target,at:now,size:enemies.length,raid});
  if(target!==prior?.target&&(target||prior?.target)){
    st.delete(game);
    focusShaman(game,target);
  }
  return target;
}
function Ot(t){
  if(t._m7Q&&t.raid?.state?.gateAt){
    const heading=gateHeading(t);
    if(heading)return heading;
  }
  if(t._m7Q&&t.raid&&!t.coop&&!t.moonBell?.open){
    const p=t.player,b=t.raid.boss||p,exit=raidExit(t,p,b.x,b.y,(x,y)=>Z(t,x,y));
    if(exit){const x=exit[0]-p.x,y=exit[1]-p.y,d=Math.hypot(x,y);if(d>1)return [x/d,y/d]}
  }
  if(t._m7Q&&t.moonBell&&!t.moonBell.owner.dead){
    const move=moonHeading(t,t.moonBell);
    if(move){st.delete(t);return move}
  }
  const e=t.player,n=t.time??0,boss=huntBoss(t);
  if(t._m7Q&&t.soloSquad){
    const rescue=!boss&&rescueHeading(t);
    if(rescue){st.delete(t);return rescue}
    const heading=abyssHeading(t);
    if(heading){st.delete(t);return heading}
    if(!boss&&t._m7Q.focusEnemy?.def?.boss)t._m7Q.releaseFocus?.();
  }
  let o=st.get(t);
  if(!o||n<o.last||n-o.last>.45||J(e,o)>420){
    o={x:e.x,y:e.y,last:n,check:n+.7,scan:n,skip:new WeakMap,near:[],threats:[],
      escape:-1,trail:[],sampleAt:n,cooldown:-1};
    st.set(t,o);
  }
  o.last=n;
  if(n>=o.check){
    if(J(e,o)<22){
      o.stuck=(o.stuck||0)+.7;
      if(boss){o.scan=n;o.path=null;o.steer=n}else pt(o,n);
    }else o.stuck=0;
    o.x=e.x;o.y=e.y;o.check=n+.7;
  }
  if(n<o.steer&&o.heading!=null&&Z(t,e.x+Math.cos(o.heading)*9,e.y+Math.sin(o.heading)*9))
    return [Math.cos(o.heading),Math.sin(o.heading)];
  o.steer=n+.055;
  if(n>=o.scan||o.goal?.dead||o.goal?.removed||o.goal?.magnet)Nt(t,o,n,boss);
  if((!boss||!Z(t,boss.x,boss.y))&&(routeSample(t,o,n)||o.stuck>=1.4)){
    if(o.goal)o.skip.set(o.goal,n+2.6);
    o.detour=openLane(t,o,n,true);
    o.path=o.roam=null;
    o.stuck=0;o.cooldown=n+2.5;o.escape=-1;o.cornerSince=null;
  }
  let waypoint=o.detour&&nextStep(t,o.detour.path);
  if(o.detour&&(n>o.detour.until||!waypoint||J(e,waypoint)<18||!Z(t,waypoint.x,waypoint.y))){
    o.detour=null;waypoint=null;o.scan=n;
  }
  const i=o.goal;
  let s=o.heading??0;
  if(waypoint){
    s=Math.atan2(waypoint.y-e.y,waypoint.x-e.x);
  }else if(i&&!Z(t,i.x,i.y)){
    if(!o.path||n>=o.replan){
      const k=t.walk,c=k?.nearestWalkable(i.x,i.y);
      o.path=c&&k.pathTo(e.x,e.y,...c);o.replan=n+1;
    }
    const step=nextStep(t,o.path);
    if(!step)pt(o,n);
    else s=Math.atan2(step.y-e.y,step.x-e.x);
  }else if(i){
    o.path=o.roam=null;
    s=combatHeading(t,o,i,Math.atan2(i.y-e.y,i.x-e.x));
  }else if(n>=o.escape){
    let dest=o.roam?.path[0];
    if(!dest||n>=o.roam.until||J(e,dest)<24||!Z(t,dest.x,dest.y)){
      o.roam=openLane(t,o,n,false);dest=o.roam?.path[0];
    }
    if(dest)s=Math.atan2(dest.y-e.y,dest.x-e.x);
  }
  if(!waypoint&&n<o.escape)s=o.away??(o.away=s+1.65);
  else o.away=null;
  if(o.ranged&&o.threats.length){
    if(!waypoint&&(!i||o.path||n<o.escape))s=combatHeading(t,o,i,s);
    const angle=dragonWaves(t)&&!boss?waveLane(t,o,s):evade(t,o,s);
    o.heading=angle;
    return [Math.cos(angle),Math.sin(angle)];
  }
let f=-1/0,l=s;for(const u of ht){const k=s+u,c=Math.cos(k),d=Math.sin(k);if(!Z(t,e.x+c*10,e.y+d*10))continue;let v=2*Math.cos(u)+.85*Math.cos(k-(o.heading??s));Z(t,e.x+c*44,e.y+d*44)||(v-=o.path?.length?.5:2.5);for(const w of o.near){if(w.dead||w.removed||w===i)continue;const m=w.x-e.x,x=w.y-e.y,b=Math.max(0,Math.min(105,m*c+x*d)),S=Math.hypot(m-c*b,x-d*b),C=t._m7Q?.plan?.strategy==="safe"?148:90;S<C&&(v-=3*(1-S/C))}v>f&&(f=v,l=k)}if(o.heading!=null){const u=Math.atan2(Math.sin(l-o.heading),Math.cos(l-o.heading)),k=o.heading+Math.max(-.58,Math.min(.58,u));Z(t,e.x+Math.cos(k)*16,e.y+Math.sin(k)*16)&&(l=k)}return o.heading=l,[Math.cos(l),Math.sin(l)]}function Et(t){let e=!0,n,o=!1;const a=f=>t.dataset.awake=f?"on":"off",i=()=>{const f=n;n=null,a(!1),f&&f.release().catch(()=>{})};async function s(){if(document.hidden||!e)return i();if(!(o||n)){o=!0;try{const f=await navigator.wakeLock.request("screen");if(!e||document.hidden){await f.release();return}n=f,a(!f.released),f.addEventListener("release",()=>{f===n&&(n=null,a(!1))},{once:!0})}catch{a(!1)}finally{o=!1}}}return document.addEventListener("visibilitychange",s),s(),()=>{e=!1,document.removeEventListener("visibilitychange",s),i()}}// Run the normal simulation in small foreground slices. No rewards are generated here.
export function offlineTraining(game,session,controls,env=globalThis){
  const plan=session.plan;
  if(plan.catchUp!==true||!controls?.allowed||game.standaloneParty||game.coop||game.serverDrops||game.endless||game.isStory||game.script?.worldRun)return;
  const doc=env.document,now=()=>env.Date.now(),limit=8*3600000;
  plan.catchKey??=env.crypto.randomUUID?.()??String(now())+"-"+Math.random();
  const key="ro.away.v1."+session.id,token=plan.catchKey+"."+session.round;
  let pending=null,closed=false,hidden=false,used=0,last="",finish=0;
  const queue=Array.isArray(session.awayCarry)?session.awayCarry.slice():[];
  const remaining=()=>queue.reduce((s,q)=>s+q.ms,0);
  const panel=h(doc.body,"div",null,"away-status"),label=h(panel,"span"),cancel=h(panel,"button","停止補跑");
  panel.hidden=true;cancel.type="button";
  function display(){
    const left=remaining();
    panel.hidden=!left&&now()>=finish;
    cancel.hidden=!left||!!plan.guard;
    const msg=left?"離線補跑 · 剩餘 "+Q(Math.ceil(left/1000)*1000):"本場已補跑 "+Q(used);
    if(last!==msg){last=msg;label.textContent=msg}
  }
  cancel.onclick=()=>{if(!plan.guard){queue.length=0;finish=0;display()}};
  function leave(){
    if(closed||hidden)return;
    hidden=true;
    session.clock?.sample();
    if(game.state==="paused"||game.state==="over"||session.timer||game.player?.dead||!controls.allowed())return;
    pending={token,at:now(),pace:controls.get(),queue:queue.slice()};
    try{
      const raw=JSON.stringify(pending);
      env.sessionStorage.setItem(key,raw);
      env.localStorage.setItem(key,raw);
    }catch{}
  }
  function enter(){
    if(closed||doc.hidden)return;
    hidden=false;
    session.clock?.sample();
    let record=pending;
    pending=null;
    try{
      const raw=env.sessionStorage.getItem(key);
      if(raw){
        const stored=JSON.parse(raw);
        if(stored.token===token){
          env.sessionStorage.removeItem(key);
          if(env.localStorage.getItem(key)!==raw)return;
          env.localStorage.removeItem(key);
          record=stored;
        }
      }
    }catch{}
    if(!record||!controls.allowed()||game.state==="over")return;
    if(Array.isArray(record.queue)&&!queue.length){
      for(const part of record.queue)if(controls.values.includes(part.pace)&&part.ms>0&&Number.isFinite(part.ms))queue.push({pace:part.pace,ms:Math.min(part.ms,limit-remaining())});
    }
    const elapsed=Math.min(limit-remaining(),now()-record.at);
    if(elapsed>0&&controls.values.includes(record.pace)){
      const prev=queue[queue.length-1];
      if(prev?.pace===record.pace)prev.ms+=elapsed;
      else queue.push({ms:elapsed,pace:record.pace});
    }
    display();
  }
  const change=()=>doc.hidden?leave():enter();
  doc.addEventListener("visibilitychange",change,true);
  env.addEventListener("pagehide",leave);
  env.addEventListener("pageshow",enter);
  if(!doc.hidden)enter();
  const timer=env.setInterval(display,500);
  return {
    carry:()=>queue.map(q=>({...q})),
    step(){
      if(closed||hidden||doc.hidden||!queue.length||game.state!=="playing"||game.player?.dead||!controls.allowed())return;
      const until=env.performance.now()+6;
      for(let i=0;i<8&&queue.length&&game.state==="playing"&&!game.player.dead&&!closed;i++){
        const q=queue[0],ms=Math.min(50,q.ms);
        if(plan.minutes&&(session.timing.total+session.timing.current)/60000>=plan.minutes||plan.deadline&&now()>=plan.deadline){queue.length=0;break}
        q.ms-=ms;
        if(q.ms<=0)queue.shift();
        session.timing.current+=ms;used+=ms;session.awayUsed=(session.awayUsed||0)+ms;
        game.advance(ms/1000,q.pace);
        if(env.performance.now()>=until)break;
      }
      if(!queue.length)finish=now()+4000;
    },
    dispose(){
      closed=true;env.clearInterval(timer);panel.remove();
      doc.removeEventListener("visibilitychange",change,true);
      env.removeEventListener("pagehide",leave);env.removeEventListener("pageshow",enter);
    }
  };
}
function zt(t,e,speed){const n=document.createElement("button");n.id="\u006c\u0065\u0069\u006a\u0069-stop",n.textContent="\u7DF4\u529F "+e.round+"/"+e.plan.rounds+" \xB7 \u505C\u6B62",n.onpointerdown=a=>a.stopPropagation(),n.onclick=()=>{
  const session=t._m7Q;
  if(!session||session.button!==n)return;
  session.clock?.sample();
  const between=!!session.timer;
  it(t);
  session.saveManual?.();
  showStoppedTraining(session,between?"between":"manual",t);
},document.body.append(n);const o=xt(t,e.timing,n,e);t._m7Q={...e,authorityStop:speed?.authorityStop,authorityContinue:speed?.authorityContinue,lootView:speed?.loot,clock:o,timing:o.timing,button:n,releaseScreen:e.plan.awake?Et(n):null};if(!t._m7Q.prevProg){const xp=speed?.characterProgress?.();if(xp){const toProg=([lv,cur,need])=>need===null?null:lv+(need>0?Math.min(1,Math.max(0,cur/need)):0);t._m7Q.prevProg={base:toProg(xp.base),job:toProg(xp.job)}}}Rt(t,t._m7Q,speed);t._m7Q.away=offlineTraining(t,t._m7Q,speed)}function it(t,e=!1){const n=t?._m7Q;n&&(n.releaseFocus?.(),n.away?.dispose(),e||(n.authorityStop?.(),n.cancelQueue?.()),n.detach?.(),n.clock?.dispose(),clearInterval(n.timer),n.releaseScreen?.(),n.button.remove(),delete t._m7Q)}function At(t,e,n,o,a){const i=t._m7Q;if(!i||i.timer)return;i.between?.();i.away?.dispose();const s=i.plan;i.clock?.sample();const f=((i.timing?.total||0)+(i.timing?.current||0))/6e4;if(s.fails=a?.won===!1?(s.fails||0)+1:0,s.remaining?.length){const k=new Set((t.runCards||[]).map(c=>"c"+c));s.remaining=s.remaining.filter(c=>!k.has(c.key)),i.hit=!s.remaining.length}else i.hit=Pt(i,t,n);if(i.reason=i.hit?"\u5DF2\u53D6\u5F97\u6307\u5B9A\u76EE\u6A19":s.losses&&s.fails>=s.losses?"\u9023\u6557\u4FDD\u8B77":s.minutes&&f>=s.minutes||s.deadline&&Date.now()>=s.deadline?"\u5DF2\u9054\u505C\u6B62\u6642\u9593":"",i.hit=!!i.reason,a)try{Tt(t,a,n,o)}catch{i.noBook=!0}if(a&&("baseProg" in a||"jobProg" in a||"basePct" in a||"jobPct" in a)){const calcDelta=(cur,prev,fb)=>cur===null?null:Number.isFinite(cur)&&Number.isFinite(prev)?Math.max(0,Math.round((cur-prev)*1000)/10):fb===null?null:Number.isFinite(fb)?Math.max(0,fb):0;i.lastExp={basePct:calcDelta(a.baseProg,i.prevProg?.base,a.basePct),jobPct:calcDelta(a.jobProg,i.prevProg?.job,a.jobPct)};if("baseProg" in a||"jobProg" in a)i.prevProg={base:a.baseProg===null?null:Number.isFinite(a.baseProg)?a.baseProg:null,job:a.jobProg===null?null:Number.isFinite(a.jobProg)?a.jobProg:null}}if(dt(i,t.runLoot,n,o),Ct(i),i.hit||i.round>=i.plan.rounds||i.authorityContinue&&!i.authorityContinue())return it(t);if(s.remaining?.length||s.route?.length){const k=s.remaining?.[0]?.id||Ft(i.plan,i.round+1);i.plan={...i.plan,...i.plan.byStage?.[k],stage:k}}i.queueNext?.();let l=5;function u(){i.button.textContent=l+" \u79D2\u5F8C\u958B\u59CB\u7B2C "+(i.round+1)+" \u5834 \xB7 \u505C\u6B62"}u(),i.timer=setInterval(()=>{if(!document.hidden){if(i.authorityContinue&&!i.authorityContinue())return it(t);if(--l>0)return u();it(t,!0),e({...at(i),round:i.round+1,awayCarry:i.away?.carry()},i)}},1e3)}function rt(t,e){return t.kind==="loot"||t.kind==="drop"&&t.value===0?0:t.kind==="chest"&&e?1:t.kind==="magnet"?2:3}function qt(t,e){const n=st.get(t);let o=3;for(const a of t.pickups){if(a.dead||n?.skip.get(a)>t.time)continue;const i=rt(a,e);if(!i)return 0;i<o&&(o=i)}return o}const K=t=>Number.isSafeInteger(t)&&t>=0?t:0,T=t=>t.toLocaleString("zh-TW"),mt=t=>"ro.results.v2."+t;function gt(t){try{const e=JSON.parse(localStorage.getItem(mt(t)));if(Array.isArray(e?.recent)&&Array.isArray(e?.stages))return e}catch{}return{recent:[],stages:[]}}// Preserve exact per-session drops in the recent book and keep an IndexedDB copy
// so a long farming session cannot exhaust localStorage or lose all item details.
const lootDbName="ro.leiji.loot-history.v1",historyLimit=10;
const historyWrites=new Map();
const reportOrder=(a,b)=>(b.date||0)-(a.date||0)||(b.rounds||0)-(a.rounds||0);
function compactReport(report){const {keptDetails,soldDetails,...summary}=report;return summary}
function mergeRecent(local=[],device=[]){
  const rows=new Map();
  for(const r of [...device,...local]){
    if(!r||!Number.isSafeInteger(r.rounds)||r.rounds<=0)continue;
    const key=r.token||JSON.stringify([r.date,r.stage,r.from,r.rounds]);
    const old=rows.get(key);
    if(!old||r.rounds>old.rounds||r.rounds===old.rounds&&(r.date||0)>=(old.date||0)){
      rows.set(key,old&&r.rounds===old.rounds?{...old,...r}:r);
    }
  }
  return [...rows.values()].sort(reportOrder).slice(0,historyLimit);
}
function lootDb(){
  return new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB)return reject(Error("IndexedDB unavailable"));
    const request=indexedDB.open(lootDbName,1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("recent"))request.result.createObjectStore("recent")};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{request.onsuccess=()=>request.result.close();reject(Error("IndexedDB blocked"))};
  });
}
async function deviceHistory(id,rows){
  const db=await lootDb();
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction("recent",rows?"readwrite":"readonly"),store=tx.objectStore("recent"),get=store.get(id);
    let result=[];
    get.onsuccess=()=>{
      const prior=Array.isArray(get.result)?get.result:[];
      try{result=rows?mergeRecent(rows,prior):prior;if(rows)store.put(result,id)}catch{tx.abort()}
    };
    tx.oncomplete=()=>resolve(result);
    tx.onerror=tx.onabort=()=>reject(tx.error||Error("loot history write failed"));
  })}finally{db.close()}
}
function writeDeviceHistory(id,recent){
  if(!globalThis.indexedDB)return null;
  const snapshot=JSON.parse(JSON.stringify(recent));
  const next=(historyWrites.get(id)||Promise.resolve()).catch(()=>{}).then(()=>deviceHistory(id,snapshot));
  historyWrites.set(id,next);
  next.finally(()=>{if(historyWrites.get(id)===next)historyWrites.delete(id)}).catch(()=>{});
  return next;
}
export async function readTrainingHistory(id){
  const local=gt(id);
  try{
    const pending=historyWrites.get(id);if(pending)await pending;
    const device=await deviceHistory(id);
    return {...local,recent:mergeRecent(local.recent,device)};
  }catch{return local}
}
export function persistTrainingReport(session,book=gt(session.id)){
  const r=session.report;if(!r?.rounds)return;
  // Reopening a receipt or stopping after a settlement updates the same token,
  // never re-adds drops or changes the cumulative stage report.
  if(!r.token)r.token=(r.date||Date.now())+"-"+session.id+"-"+(r.from||1);
  book.recent=mergeRecent([r],book.recent);
  const device=writeDeviceHistory(session.id,book.recent);
  const inline={...book,recent:book.recent.slice()};
  if(device){
    // Small reports travel with the existing cloud/profile history; large exact
    // roll lists remain on this device. Keep all aggregate totals in either case.
    for(let i=inline.recent.length-1;i>=0&&JSON.stringify(inline).length>240000;i--)
      inline.recent[i]=compactReport(inline.recent[i]);
  }
  let localSaved=false,fullLocal=false;
  try{
    localStorage.setItem(mt(session.id),JSON.stringify(inline));localSaved=true;
    fullLocal=inline.recent.find(x=>x.token===r.token)===book.recent.find(x=>x.token===r.token);
  }catch{
    try{localStorage.setItem(mt(session.id),JSON.stringify({...book,recent:book.recent.map(compactReport)}));localSaved=true}catch{}
  }
  if(!localSaved)session.noBook=true;
  if(device){
    const pending=device.then(()=>true,()=>{if(!fullLocal)session.noBook=true;return fullLocal;});
    session.historyPending=pending;
  }else if(!fullLocal)session.noBook=true;
}
// The settled receipt, not the predicted sale filter, is authoritative.
// Old aggregate reports remain readable and never invent missing details.
export function recordRetainedGear(report,slot,part,item,field="keptDetails"){
  if(!Object.hasOwn(ot,slot)||!Number.isSafeInteger(item?.id)||item.id<=0||
     !Number.isSafeInteger(item.tier)||!Number.isSafeInteger(item.quality))return;
  const affixes=item.unid?[]:(item.affixes||[]).filter(a=>typeof a?.stat==="string"&&Number.isFinite(a.value))
    .map(a=>[a.stat,a.value,typeof a.skill==="string"?a.skill:null]);
  const signature=JSON.stringify([item.id,item.tier,item.quality,item.unid?1:0,part,affixes]);
  const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  const parts=object(report[field])?report[field]:(report[field]={});
  const entries=object(parts[slot])?parts[slot]:(parts[slot]={});
  entries[signature]=K(entries[signature])+1;
}
function recordSettledExtras(report,game){
  const extras=report.extras??(report.extras={});
  for(const [key,items] of [["jewels",game.runJewels],["eggs",game.runEggs],["balls",game.runBalls]]){
    const rows=extras[key]??(extras[key]={});
    for(const id of items||[])if(typeof id==="string"&&id.length<=80&&id!=="__proto__"&&id!=="constructor"||Number.isSafeInteger(id)&&id>0)rows[id]=K(rows[id])+1;
  }
}
export function recordSoldGear(report,loot,sold,received,slotFor){
  for(const index of sold?.keys()??[]){
    if(received?.has?.(index))continue;
    const item=loot?.[index];if(!item)continue;
    const part=slotFor(item.id),slot=["head_top","head_mid","head_low"].includes(part)?"head":part;
    if(!Object.hasOwn(ot,slot))continue;
    const pct=item.unid?0:Math.round(Math.max(0,...(item.affixes||[]).filter(a=>a.stat==="skill"&&a.skill&&Number.isFinite(a.value)).map(a=>a.value))*100);
    const bucket=pct>=15&&pct<=20?pct:0,gear=report.soldGear??(report.soldGear={}),rows=gear[slot]??(gear[slot]={});
    rows[bucket]=(rows[bucket]||0)+1;
    recordRetainedGear(report,slot,part,item,"soldDetails");
  }
}
export function retainedGearDetails(report,slot){
  const total=Object.values(report?.gear?.[slot]||{}).reduce((n,v)=>n+K(v),0);
  const items=[];let recorded=0;
  for(const [signature,qty] of Object.entries(report?.keptDetails?.[slot]||{})){
    if(!Number.isSafeInteger(qty)||qty<=0||recorded>=total)continue;
    try{
      const [id,tier,quality,unid,part,rolls]=JSON.parse(signature);
      if(!Number.isSafeInteger(id)||id<=0||!Number.isSafeInteger(tier)||tier<0||tier>10||
        !Number.isSafeInteger(quality)||quality<0||quality>10||typeof part!=="string"||
        !Array.isArray(rolls)||rolls.length>32||!rolls.every(a=>Array.isArray(a)&&typeof a[0]==="string"&&Number.isFinite(a[1])&&(a[2]===null||typeof a[2]==="string")))continue;
      const amount=Math.min(qty,total-recorded),affixes=unid?[]:rolls.map(([stat,value,skill])=>({stat,value,...skill?{skill}:{}}));
      const pct=Math.round(Math.max(0,...affixes.filter(a=>a.stat==="skill"&&a.skill).map(a=>a.value))*100);
      items.push({item:{id,tier,quality,unid:!!unid,affixes},part,qty:amount,pct});
      recorded+=amount;
    }catch{/* Old or invalid optional details never hide the original totals. */}
  }
  return {total,recorded,missing:Math.max(0,total-recorded),items};
}
function kt(t,e,n,o,a){var u,k;const i=e._m7Q;if(typeof n.won==="boolean"){t.decided=(t.decided||0)+1;t.victories=(t.victories||0)+Number(n.won)}t.rounds++,t.kills+=K(e.kills),t.boss+=K(e.bossKills),t.time+=Math.floor(i.timing?.current||0),t.paid+=K(i.paid),t.cost+=K(i.spend),t.free+=K(e.revivesUsed),t.deaths+=K(e.revivesUsed)+K(i.paid)+(e.player?.dead?1:0),t.sales+=K(n.sale?.points),t.sold+=K(n.sale?.sold?.size);let s=0;for(const c of o?.keys()??[]){const d=e.runLoot?.[c];if(!d)continue;if(d.tier===4&&d.quality===5)t.relicCount=(t.relicCount||0)+1;const v=a(d.id),w=["head_top","head_mid","head_low"].includes(v)?"head":v;if(!Object.hasOwn(ot,w))continue;const m=d.unid?0:Math.max(0,...(d.affixes||[]).filter(C=>C?.stat==="skill"&&C.skill&&Number.isFinite(C.value)).map(C=>C.value)),x=Math.round(m*100),b=x>=15&&x<=20?x:0,S=(u=t.gear)[w]??(u[w]={});S[b]=(S[b]||0)+1,s++;if(t===i.report)recordRetainedGear(t,w,v,d)}if(t===i.report)recordSoldGear(t,e.runLoot,n.sale?.sold,o,a);t.kept+=s,s&&t.gearHits++;const f=new Set;for(const c of e.runCards||[]){if(!Number.isSafeInteger(c)||c<=0)continue;const d=(k=t.cards)[c]??(k[c]={...n.card(c),qty:0,hits:0});d.qty++,t.cardCount++,f.has(c)||(d.hits++,f.add(c))}f.size&&t.cardHits++;const l=(e.runJewels||[]).filter(c=>n.legend(c)).length;t.gems+=l,l&&t.gemHits++;if(t===i.report)recordSettledExtras(t,e)}function yt(t,e){return{stage:t,label:e,time:0,rounds:0,kills:0,boss:0,paid:0,cost:0,free:0,deaths:0,sales:0,sold:0,kept:0,gearHits:0,cardHits:0,gemHits:0,cardCount:0,cards:{},gear:{},gems:0}}function Tt(t,e,n,o){const a=t._m7Q,i=a.plan.stage;a.clock?.sample();const s=a.report??(a.report={...yt(i,e.label),token:Date.now()+"-"+a.id,from:a.round});if(s.last===a.round)return;s.stage!==i&&(s.label="\u8DE8\u95DC\u5361"),a.hit&&(s.hit=!0),kt(s,t,e,n,o),s.last=a.round,s.date=Date.now(),s.target=a.plan.rounds;const f=gt(a.id);let l=f.stages.find(u=>u.stage===i);l||(l=yt(i,e.label),f.stages.push(l)),(l.token!==s.token||l.last<s.last)&&(kt(l,t,e,n,o),l.token=s.token,l.last=s.last),a.paid=0,a.spend=0;persistTrainingReport(a,f)}function h(t,e,n,o){const a=document.createElement(e);return o&&(a.className=o),n!=null&&(a.textContent=n),t.append(a),a}function tt(t,e,n=!1){const o=h(t,"details",null,"sr-fold");return o.open=n,h(o,"summary",e),o}function bt(t,e,n){const o=h(t,"div",null,"sr-scroll"),a=h(o,"table");for(const[i,s]of[e,...n].entries()){const f=h(a,"tr");for(const l of s)h(f,i?"td":"th",l)}}function vt(t,e,api){e={...yt(e.stage,e.label||"掛機"),...e,cards:e.cards||{},gear:e.gear||{}};const n=e.sales-e.cost,o=d=>(100*d/e.rounds).toFixed(1)+"%",a=h(t,"div",null,"sr-body");h(a,"b",e.label+" \xB7 "+T(e.rounds)+" \u5834"+(e.from>1?"\uFF08\u7B2C "+e.from+" \u5834\u8D77\uFF09":"")),h(a,"div","\u7E3D\u8A08 "+Q(e.time)+" \xB7 \u5E73\u5747 "+Q(e.time/e.rounds));const i=h(a,"div",null,"sr-grid");for(const[d,v]of[["\u64CA\u6BBA\uFF08\u542B\u982D\u76EE\uFF09",T(e.kills)],["\u982D\u76EE",T(e.boss)],["\u6B7B\u4EA1",T(e.deaths)],["\u514D\u8CBB\uFF0F\u4ED8\u8CBB\u5FA9\u6D3B",e.free+"\uFF0F"+e.paid],["\u51FA\u552E "+T(e.sold)+" \u4EF6","+"+T(e.sales)],["\u5FA9\u6D3B\u652F\u51FA",T(e.cost)],["\u6DE8\u6536\u5165\uFF08\u9EDE\uFF09",T(n)],["\u6DE8\u6536\u5165\uFF0F\u5C0F\u6642",e.time?T(Math.round(n*36e5/e.time)):"\u2014"]]){const w=h(i,"div",d);h(w,"strong",v)}h(a,"small","\u5361\u666E\u62C9\u6DE8\u6536\u5165\u53EA\u8A08\u81EA\u52D5\u51FA\u552E\u6E1B\u4ED8\u8CBB\u5FA9\u6D3B\u3002");const s=tt(a,"\u4FDD\u7559\u88DD\u5099 \xB7 "+T(e.kept)+" \u4EF6",!0),f=[15,16,17,18,19,20,0].filter(d=>d>=19||Object.values(e.gear).some(v=>v[d])),l=f.map(()=>0),u=Object.entries(ot).map(([d,v])=>{const w=f.map((m,x)=>{const b=e.gear[d]?.[m]||0;return l[x]+=b,b});return[v,...w,w.reduce((m,x)=>m+x,0)]});renderSettledEquipment(s,e,api);bt(tt(s,"部位與詞綴統計"),["\u90E8\u4F4D",...f.map(d=>d?d+"%":"\u5176\u4ED6"),"\u5408\u8A08"],[...u,["\u5408\u8A08",...l,e.kept]]);const k=tt(a,"卡片 "+e.cardCount+" 張 · 傳說寶石 "+e.gems+" 顆",true);renderSettledCards(k,e,api);renderSettledExtras(k,e,api),h(k,"small","\u6709\u4FDD\u7559\u88DD\u5099 "+o(e.gearHits)+" \xB7 \u6709\u5361\u7247 "+o(e.cardHits)+" \xB7 \u6709\u50B3\u8AAA\u5BF6\u77F3 "+o(e.gemHits)),h(k,"small","\u51FA\u73FE\u7387\u6309\u7D50\u7B97\u5834\u6B21\u7D71\u8A08\uFF0C\u540C\u5834\u591A\u5F35\u53EA\u7B97\u4E00\u5834\u3002")}async function Ht(anchor,id,api){
  if(!anchor)return;
  const n=await readTrainingHistory(id);
  if(!anchor.isConnected||(!n.recent.length&&!n.stages.length))return;
  const panel=document.createElement("div");panel.className="sr-book";anchor.after(panel);
  for(const [title,rows] of [["最近掛機紀錄",n.recent],["各關卡累積（總數）",n.stages]]){
    const group=tt(panel,title+" · "+rows.length,title==="最近掛機紀錄");
    for(const r of rows){
      const fold=tt(group,(r.date?new Date(r.date).toLocaleString("zh-TW",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})+" · ":"")+r.label+" · "+r.rounds+" 場");
      fold.ontoggle=()=>{if(fold.open&&fold.childElementCount===1)vt(fold,r,api)};
    }
  }
}
function Dt(t,e,n,o,a,i,s){const f=tt(t,"\u9032\u968E\u8A2D\u5B9A \xB7 \u6392\u7A0B\u3001\u76EE\u6A19\u8207\u5FA9\u6D3B\u9810\u7B97"),l=h(f,"div",null,"sr-body"),u=Array.isArray(n.route)&&n.route.every(r=>r&&e.some(y=>y.id===r.id)&&Number.isInteger(r.n)&&r.n>0)&&n.route.reduce((r,y)=>r+y.n,0)<=200?n.route.slice():[],k=h(l,"div");function c(r,y){const I=h(l,"label",r+" "),j=h(I,"input");return j.type="number",j.min=0,j.step=1,j.inputMode="numeric",j.value=y??"",j}const d=c("\u6392\u7A0B\u5834\u6578",10);d.min=1,d.max=200;const v=h(l,"button","\u52A0\u5165\u4E0A\u65B9\u95DC\u5361","inv-chip");v.type="button";function w(){k.replaceChildren(),u.forEach((r,y)=>{const I=h(k,"div",(e.find(Y=>Y.id===r.id).event?"\u3010\u6D3B\u52D5\u3011":"")+e.find(Y=>Y.id===r.id).name+" \xD7 "+r.n+" "),j=h(I,"button","\u79FB\u9664","inv-chip");j.type="button",j.onclick=()=>{u.splice(y,1),w()}}),h(k,"small",u.length?"\u5171 "+u.reduce((r,y)=>r+y.n,0)+" \u5834\uFF0C\u4EE5\u6B64\u6392\u7A0B\u53D6\u4EE3\u55AE\u95DC\u5834\u6578\u3002":"\u672A\u6392\u7A0B\u6642\u6CBF\u7528\u55AE\u4E00\u95DC\u5361\u3002\u6700\u591A 200 \u5834\uFF0C\u5171\u7528\u96E3\u5EA6\u8207\u6280\u80FD\u3002")}v.onclick=()=>{const r=+d.value;if(!Number.isInteger(r)||r<1||u.reduce((y,I)=>y+I.n,r)>200)return alert("\u5834\u6578\u5408\u8A08\u9808\u70BA 1 \u81F3 200\u3002");u.push({id:i.value,n:r}),w()},w();const m=c("\u6574\u6B21\u5FA9\u6D3B\u9810\u7B97\uFF08\u9EDE\uFF09",n.budget);m.placeholder="\u7559\u767D\u4E0D\u9650\uFF0C0 \u4E0D\u4ED8\u8CBB",h(l,"small","\u6BCF\u6B21\u4ED8\u8CBB\u524D\u6AA2\u67E5\u5269\u9918\u9810\u7B97\u3002\u514D\u8CBB\u5FA9\u6D3B\u512A\u5148\u3002");const x=(Array.isArray(n.hunts)?n.hunts:[]).filter(r=>s.some(y=>y.key===r.key&&y.stages.includes(r.id))).slice(0,20),b=tt(l,"\u667A\u6167\u5237\u5BF6 \xB7 \u7F3A\u5361\u9054\u6A19\u63DB\u95DC");h(b,"small","\u53EA\u5217\u53EF\u9032\u5165\u7684\u55AE\u4EBA\u95DC\u5361\u3002\u512A\u5148\u63A8\u85A6\u540C\u6642\u53EF\u6389\u843D\u8F03\u591A\u7F3A\u5361\u7684\u95DC\u5361\u3002\u6BCF\u500B\u76EE\u6A19\u53D6\u5F97 1 \u5F35\u5F8C\u63DB\u95DC\uFF0C\u5168\u90E8\u53D6\u5F97\u6216\u7528\u5B8C\u4E0A\u65B9\u7E3D\u5834\u6578\u5C31\u505C\u6B62\u3002\u8ACB\u5148\u6E05\u7A7A\u56FA\u5B9A\u5834\u6B21\u6392\u7A0B\u3002");const S=h(b,"input");S.type="search",S.placeholder="\u641C\u5C0B\u7F3A\u5361";const C=h(b,"select"),z=h(b,"select");C.setAttribute("aria-label","\u7F3A\u5C11\u7684\u5361\u7247"),z.setAttribute("aria-label","\u63A8\u85A6\u5237\u5BF6\u95DC\u5361");const A=new Map;for(const r of s)for(const y of r.stages)A.set(y,(A.get(y)||0)+1);function G(){const r=s.find(y=>y.key===C.value)?.stages||[];z.replaceChildren();for(const y of[...r].sort((I,j)=>A.get(j)-A.get(I)))z.add(new Option((e.find(I=>I.id===y).event?"\u3010\u6D3B\u52D5\u3011":"")+e.find(I=>I.id===y).name+" \xB7 \u53EF\u5237 "+A.get(y)+" \u7A2E\u7F3A\u5361",y))}function U(){C.replaceChildren();for(const r of s)r.name.includes(S.value.trim())&&C.add(new Option(r.name,r.key));C.options.length||C.add(new Option("\u6C92\u6709\u7B26\u5408\u7684\u7F3A\u5361","")),G()}C.onchange=G,S.oninput=U,U();const g=h(b,"button","\u52A0\u5165\u5237\u5BF6\u9806\u5E8F","inv-chip");g.type="button";const H=h(b,"div");function R(){H.replaceChildren(),x.forEach((r,y)=>{const I=h(H,"div",y+1+". "+s.find(Y=>Y.key===r.key).name+" \xB7 "+e.find(Y=>Y.id===r.id).name),j=h(I,"button","\u79FB\u9664","inv-chip");j.type="button",j.onclick=()=>{x.splice(y,1),R()}})}g.onclick=()=>{if(!z.value||x.some(r=>r.key===C.value)||x.length>=20)return alert("\u8ACB\u9078\u5C1A\u672A\u52A0\u5165\u7684\u7F3A\u5361\uFF0C\u6700\u591A 20 \u5F35\u3002");x.push({id:z.value,key:C.value}),R()},R();const _=h(l,"input");_.type="search",_.placeholder="\u641C\u5C0B\u76EE\u6A19\u5361\u7247\u6216\u88DD\u5099";const O=h(l,"select");O.setAttribute("aria-label","\u53D6\u5F97\u5F8C\u505C\u6B62");function W(){const r=_.value.trim().toLowerCase(),y=O.value;O.replaceChildren(new Option("\u4E0D\u6307\u5B9A\u505C\u6B62\u76EE\u6A19",""));for(const[I,j]of o)(!r||j.toLowerCase().includes(r))&&O.add(new Option(j,I));y&&[...O.options].some(I=>I.value===y)&&(O.value=y)}_.oninput=W,W(),n.goal&&[...O.options].some(r=>r.value===n.goal)&&(O.value=n.goal);const V=h(l,"select");V.setAttribute("aria-label","\u76EE\u6A19\u6280\u80FD\u4E0B\u9650");for(const r of[0,15,16,17,18,19,20])V.add(new Option(r?"\u6280\u80FD\u81F3\u5C11 "+r+"%":"\u4E0D\u9650\u6280\u80FD\u767E\u5206\u6BD4",r));[0,15,16,17,18,19,20].includes(n.cut)&&(V.value=n.cut);const D=c("\u53D6\u5F97\u5E7E\u4EF6\u5F8C\u505C\u6B62",n.quantity||1);D.min=1,D.max=9999;const F=c("\u9023\u6557\u505C\u6B62\uFF080 \u95DC\u9589\uFF09",n.losses||0),q=c("\u7D2F\u8A08\u7DF4\u529F\u5206\u9418\uFF080 \u95DC\u9589\uFF09",n.minutes||0),X=h(l,"label","\u6BCF\u65E5\u505C\u6B62\u6642\u9593\uFF08\u7576\u5730\uFF09 "),E=h(X,"input");return E.type="time",E.value=n.until||"",h(l,"small","\u6642\u9593\u8207\u9023\u6557\u9650\u5236\u65BC\u7576\u5C40\u7D50\u7B97\u6642\u6AA2\u67E5\u3002\u5207\u63DB\u95DC\u5361\u6642\u81EA\u52D5\u8B80\u53D6\u8A72\u95DC\u7684\u6280\u80FD\u8207\u5BF6\u7BB1\u8A2D\u5B9A\u3002"),h(l,"small","\u53D6\u5F97\u6307\u5B9A\u5361\u7247\u6216\u5BE6\u969B\u4FDD\u7559\u7684\u6307\u5B9A\u88DD\u5099\u5F8C\uFF0C\u65BC\u8A72\u5834\u7D50\u7B97\u505C\u6B62\u3002\u6280\u80FD\u4E0B\u9650\u53EA\u7528\u65BC\u88DD\u5099\u3002"),()=>{const r=m.value===""?null:Number(m.value);if(m.validity.badInput||r!=null&&(!Number.isSafeInteger(r)||r<0))return alert("\u8ACB\u586B\u5165\u975E\u8CA0\u6574\u6578\u3002"),!1;if([D,F,q].some(y=>!y.checkValidity()||!Number.isSafeInteger(+y.value))||+D.value<1)return alert("\u8ACB\u78BA\u8A8D\u6578\u91CF\u8207\u505C\u6B62\u689D\u4EF6"),!1;if(a.quantity=+D.value,a.losses=+F.value,a.minutes=+q.value,a.until=E.value,E.value){const y=new Date,[I,j]=E.value.split(":").map(Number);y.setHours(I,j,0,0),+y<=Date.now()&&y.setDate(y.getDate()+1),a.deadline=+y}return x.length&&(u.length||O.value)?alert("\u667A\u6167\u5237\u5BF6\u4E0D\u80FD\u540C\u6642\u4F7F\u7528\u56FA\u5B9A\u6392\u7A0B\u6216\u55AE\u4E00\u505C\u6B62\u76EE\u6A19\u3002"):(a.hunts=x,a.budget=r,a.route=u,a.goal=O.value,a.cut=+V.value,u.length&&(a.stage=u[0].id,a.rounds=u.reduce((y,I)=>y+I.n,0)),!0)}}function Ft(t,e){for(const n of t.route||[]){if(e<=n.n)return n.id;e-=n.n}return t.stage}function Pt(t,e,n){const{goal:o,cut:a}=t.plan;if(!o)return!1;let i=0;o.startsWith("c")&&(i=(e.runCards||[]).filter(s=>"c"+s===o).length);for(const s of n?.keys()??[]){const f=e.runLoot?.[s];f&&"g"+f.id===o&&(!a||!f.unid&&f.affixes?.some(l=>l.stat==="skill"&&l.value>=a/100-Number.EPSILON))&&i++}return t.plan.found=(t.plan.found||0)+i,t.plan.found>=(t.plan.quantity||1)}const et=["\u4E00\u822C","\u7701\u96FB","\u6975\u7C21","\u81EA\u52D5","懷舊"];const viewOrder=[0,1,2,4,3],viewSelectOrder=[3,0,1,2,4];function Bt(t,e,n){const o=document.createElement("div");t.before(o),h(o,"h4","\u639B\u6A5F\u756B\u9762");const a=h(o,"div",null,"ec-modes"),i=h(o,"small"),s=Number.isInteger(e.viewMode)&&et[e.viewMode]?e.viewMode:globalThis.matchMedia?.("(pointer: coarse)").matches?1:0,f=viewOrder.map(S=>{const C=h(a,"button",et[S],"inv-chip");return C.type="button",C.onclick=()=>l(S),C});function l(b){n.viewMode=b,f.forEach((S,C)=>{S.classList.toggle("active",b===viewOrder[C]),S.setAttribute("aria-pressed",String(b===viewOrder[C]))}),i.textContent=["沿用遊戲畫面設定。","戰鬥畫面上限 20 FPS，×4 降至 15 FPS、×5 降至 12 FPS。隱藏傷害數字並簡化特效。","以深色戰況面板取代戰鬥畫面，保留進度及血量。","依負載調整畫面，×4 最高 20 FPS、×5 最高 15 FPS。戰鬥倍速不變。","黑底文字顯示戰況、升級與掉落紀錄，保留調速及鎖定。"][b]}l(s);const u=h(o,"label",null,"lj-awake"),k=h(u,"input");k.type="checkbox",k.checked=e.guard===!0,u.append("\u958B\u59CB\u6642\u9396\u5B9A\u89F8\u63A7\uFF08\u9577\u6309 1.2 \u79D2\u89E3\u9396\uFF09");const c=h(o,"label",null,"lj-awake"),d=h(o,"label",null,"lj-awake"),v=h(d,"input");v.type="checkbox",v.checked=e.oled===!0,d.append("\u6975\u7C21\u6A21\u5F0F\u4F7F\u7528 OLED \u7D14\u9ED1\u80CC\u666F");const w=h(c,"input");w.type="checkbox",w.checked=e.quiet===!0,c.append("\u4E00\u822C\u6A21\u5F0F\u4E5F\u96B1\u85CF\u50B7\u5BB3\u6578\u5B57");const m=h(o,"label",null,"lj-awake"),x=h(m,"input");const awayLabel=h(o,"label",null,"lj-awake"),away=h(awayLabel,"input");away.type="checkbox";away.checked=e.catchUp===true;awayLabel.append("離線掛機補算（回到遊戲後補跑）");h(o,"small","限此裝置同一分頁，最多累積 8 小時。請保持前景完成補跑。會照設定消耗復活點數與活動道具。手動暫停不計。");return x.type="checkbox",x.checked=e.lite===!0,m.append("\u4E00\u822C\u6A21\u5F0F\u4E5F\u7C21\u5316\u7279\u6548"),()=>Object.assign(n,{catchUp:away.checked,guard:k.checked,quiet:w.checked,lite:x.checked,oled:v.checked})}export function roundElapsed(ms){const seconds=Math.max(0,Math.floor((Number.isFinite(ms)?ms:0)/1000));return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,"0")).join(":")}
function roundEstimate(timing,plan,round){
    const remaining=plan.rounds-round+1;
    const eta=timing.count?new Date(Date.now()+Math.max(0,timing.total/timing.count*remaining-timing.current)+5000*(remaining-1)).toLocaleTimeString("zh-TW",{hour:"2-digit",minute:"2-digit",hour12:!1}):"--:--";
    return "平均 "+(timing.count?roundElapsed(timing.total/timing.count):"--:--")+"   預計 "+eta+" 結束";
}
export function runRevives(game,previous=0){
  // Traps can burn all remaining charges without a recovery.
  if(game.trapAt===-2)return previous;
  const paid=Math.max(0,(game.perksMax?.revive??0)-(game.perksLeft?.revive??0));
  return (game.revivesUsed??0)+paid;
}
function reviveLabel(parent){
  const label=h(parent,"span","復活 0 次","ec-revives");
  let previous=0;
  return game=>{
    const count=runRevives(game,previous);
    if(count!==previous){
      previous=count;
      label.textContent="復活 "+count+" 次";
      label.style.color=count>=2?"#ff8888":count===1?"#ffda65":"";
    }
    return count;
  };
}
export function terminalExp(label,level,exp,needed){
  const max=needed===null;
  const ratio=max?1:needed>0?Math.max(0,Math.min(1,exp/needed)):0;
  const filled=Math.floor(ratio*14);
  const percent=max?"MAX":(Math.floor(ratio*1000)/10).toFixed(1)+"%";
  return label.padEnd(4)+" Lv."+String(level).padStart(3)+" ["+"#".repeat(filled)+"-".repeat(14-filled)+"] "+percent.padStart(6);
}
// Read the current battle slots, not a stale NPC recommendation. Show unlearned
// selected skills in the empty positions until the actual slot is acquired.
export function currentTrainingSkills(game,plan,skillName){
  const basic=new Set([canonicalId(game.basicAttack),canonicalId(game.weaponBasic),"@basic"]);
  const eligible=id=>typeof id==="string"&&!!id&&!basic.has(id);
  const actual=[...new Set((Array.isArray(game.slots)?game.slots:[]).map(canonicalId).filter(eligible))];
  const wanted=(Array.isArray(plan?.skills)?plan.skills:[]).map(canonicalId).filter(eligible);
  const ids=[...new Set([...actual,...wanted])].slice(0,5);
  const focus=canonicalId(plan?.focus);
  return Array.from({length:5},(_,i)=>{
    const id=ids[i];
    if(!id)return {id:"",name:"未配置",rank:0,learned:false,focus:false};
    let name=id;
    try{name=skillName?.(id)||game.skillDef?.(id)?.name||id}catch{}
    const learned=actual.includes(id);
    return {id,name,rank:learned?LvOf(game,id):0,learned,focus:id===focus};
  });
}
function trainingSkillStrip(root,game,session,controls){
  const strip=h(root,"div",null,"ec-current-skills");
  strip.setAttribute("role","group");strip.setAttribute("aria-label","目前技能（不含預設武器）");
  const cells=Array.from({length:5},()=>{
    const cell=h(strip,"div",null,"ec-current-skill");
    const name=h(cell,"span",null,"ec-current-skill-name"),rank=h(cell,"small",null,"ec-current-skill-rank");
    return {cell,name,rank};
  });
  let last="";
  function update(){
    const rows=currentTrainingSkills(game,session.plan,controls?.skillName),next=JSON.stringify(rows);
    if(next===last)return;last=next;
    rows.forEach((item,i)=>{
      const {cell,name,rank}=cells[i],status=item.id?(item.learned?(item.rank>0?"Lv. "+item.rank:"已習得"):"待習得"):"—";
      cell.dataset.skillId=item.id;cell.dataset.focus=String(item.focus);cell.dataset.learned=String(item.learned);
      name.textContent=item.name;
      rank.textContent=(item.focus?"★ 專注 · ":"")+status+(skillAttributeInfo(item.id)?" · "+skillAttributeInfo(item.id).label:"");
      cell.title=[item.name,rank.textContent,skillAttributeDetail(item.id)].filter(Boolean).join(" · ");
      cell.setAttribute("aria-label",cell.title);
    });
  }
  update();
  return {root:strip,update};
}
let retroMonitorExpanded=null;
function trainingConsole(root,game,session,controls){
  const header=h(root,"div",null,"term-head");
  h(header,"strong",">_ RO BOT");
  const state=h(header,"span");
  const center=h(root,"div",null,"term-center"),trace=h(center,"div",null,"term-trace");
  const data=h(trace,"div",null,"term-data");
  const title=h(data,"div",null,"term-title"),hpLine=h(data,"div",null,"ec-life"),hp=h(hpLine,"span",null,"term-hp");
  h(hpLine,"span","單場EXP","term-last-exp-head");
  const headRow=h(title,"span"),location=h(headRow,"span"),revives=reviveLabel(headRow),progress=h(title,"span");
  const difficulty=controls?.difficultyLabel;
  if(difficulty){
    const badge=h(progress,"span","● "+difficulty,"term-difficulty");
    badge.style.color=({"簡單":"#83ef9d","普通":"#ffda73","標準":"#ffda73","困難":"#ff827c"})[difficulty]||"#72dcff";
  }
  const counter=h(progress,"span");
  const baseLine=h(data,"div",null,"term-xp term-base");
  const baseText=h(baseLine,"span"),baseLast=h(baseLine,"span","—","term-last-exp term-last-base");
  const jobLine=h(data,"div",null,"term-xp term-job");
  const jobText=h(jobLine,"span"),jobLast=h(jobLine,"span","—","term-last-exp term-last-job");
  let priorBase,priorJob;
  const times=h(data,"div"),estimate=h(data,"div",null,"term-eta"),loot=h(data,"div",null,"term-loot");
  const history=h(trace,"div",null,"term-history");
  const prompt=h(trace,"div",null,"term-cmd");
  const monitor=h(center,"aside",null,"ec-leiji-monitor");
  monitor.hidden=true;
  let monitorController=null,nextMonitorRefresh=0;
  const refreshMonitor=()=>{
    if(!controls?.analysisPanel)return;
    if(!monitorController){
      monitor.replaceChildren();
      monitorController=controls.analysisPanel(monitor,session.id,"autonomy");
      if(!monitorController?.box||typeof monitorController.render!=="function"){monitor.replaceChildren();monitorController=null;return;}
      monitor.hidden=false;
      const box=monitorController.box;
      box.open=retroMonitorExpanded??!!globalThis.matchMedia?.("(min-width: 700px)").matches;
      const onToggle=box.ontoggle;
      box.ontoggle=()=>{retroMonitorExpanded=box.open;onToggle?.();};
      nextMonitorRefresh=Date.now()+2000;
    }
    if(monitorController.box.open&&Date.now()>=nextMonitorRefresh){
      monitorController.render();
      nextMonitorRefresh=Date.now()+2000;
    }
  };
  let last=null,seen=0,previousSpeed=0,previousState="";
  const write=(el,text)=>{if(el.textContent!==text)el.textContent=text};
  function row(kind,label,message){
    const line=h(history,"div",null,"term-"+kind);
    h(line,"time",roundElapsed(session.timing.current));
    h(line,"span","["+label+"] "+message);
    while(history.childElementCount>36)history.firstElementChild.remove();
  }
  return ()=>{
    try{refreshMonitor()}catch{if(!monitorController){monitor.replaceChildren();monitor.hidden=true;}nextMonitorRefresh=Date.now()+2000;}
    const {round,plan,timing}=session,pace=controls?.get()||game.difficulty?.pace||1;
    const status=game.player?.dead?"等待復活":game.state==="paused"?"暫停":game.state==="playing"?"練功中":"處理中";
    const stage=controls?.stage||game.stageId||"";
    const level=game.level||1,kills=game.kills||0,boss=game.bossKills||0,gear=game.runLoot?.length||0,cards=game.runCards?.length||0;
    const max=Math.max(1,Math.ceil(game.stats?.maxHp||1)),life=Math.max(0,Math.ceil(game.hp||0));
    const pct=Math.min(100,Math.floor(life*100/max)),bars=Math.round(pct/10);
    write(state,status+"  ×"+pace);
    write(location,(controls?.name?controls.name+" / ":"")+stage);
    write(counter,"["+round+"/"+plan.rounds+"]");
    const reviveCount=revives(game);
    hp.dataset.revive=String(Math.min(2,reviveCount));
    write(hp,"HP ["+"#".repeat(bars)+"-".repeat(10-bars)+"] "+life+"/"+max+"  "+pct+"%");
    hp.style.color=reviveCount>=2?"#ec3542":reviveCount===1?"#ffcb32":pct<=25?"#ff827c":"";
    const xp=controls?.characterProgress?.();
    if(xp){
      write(baseText,terminalExp("Base",...xp.base));
      write(jobText,terminalExp("Job",...xp.job));
      if(xp.base[0]>priorBase)row("up","Base","升級至 Lv."+xp.base[0]);
      if(xp.job[0]>priorJob)row("up","Job","升級至 Lv."+xp.job[0]);
      priorBase=xp.base[0];priorJob=xp.job[0];
    }
    const prevExp=session.lastExp;
    const fmtPct=v=>v===null?"MAX":"+"+Number(v||0).toFixed(1)+"%";
    write(baseLast,prevExp?fmtPct(prevExp.basePct):"—");
    write(jobLast,prevExp?fmtPct(prevExp.jobPct):"—");
    write(times,"本場 "+roundElapsed(timing.current)+"   總計 "+Q(timing.total+timing.current));
    write(estimate,roundEstimate(timing,plan,round));
    write(loot,"擊殺 "+T(kills)+"  頭目 "+boss+"  裝備 "+gear+"  卡片 "+cards);
    write(prompt,"RO> 本局 Lv."+level+"  /  "+status+" _");
    if(!last)row("sys","系統",stage+" · 第 "+round+" 場");
    if(previousSpeed&&previousSpeed!==pace)row("sys","速度","切換至 ×"+pace);
    if(previousState&&status!==previousState&&status!=="處理中"&&previousState!=="處理中")row("sys","狀態",status);
    previousSpeed=pace;previousState=status;
    if(!last)last={level,kills,boss,gear,cards,at:timing.current};
    if(level>last.level)row("up","升級","本局 Lv."+level);
    if(boss>last.boss)row("rare","頭目","擊倒 "+(boss-last.boss)+" 隻");
    if(timing.current-last.at>=3000){
      if(kills>last.kills)row("fight","戰鬥","擊殺 "+(kills-last.kills)+" 隻");
      if(gear>last.gear||cards>last.cards)row("item","拾取","裝備 +"+(gear-last.gear)+"  卡片 +"+(cards-last.cards));
      last={level,kills,boss,gear,cards,at:timing.current};
    }
    last.level=level;last.boss=boss;
    const feed=game.alertFeed||[];
    for(seen=Math.max(seen,feed.length-36);seen<feed.length;seen++)
      row(feed[seen].includes("MVP")?"rare":"item","掉落",feed[seen].replace(/^第 \d+ 場 · /,""));
  };
}
// Cards are a flat list, not expandable equipment groups. Keep the original
// gold MVP name and count in both current and settled battle loot.
function renderCardRow(body,id,c){
  const line=h(body,"div",null,"rl-row rl-card-row"+(c.rank===2?" rl-mvp":""));
  line.dataset.cardId=id;
  h(line,"span",(c.rank===2?"★ MVP · ":c.rank===1?"◆ 小王 · ":"")+(c.name||"#"+id));
  h(line,"b","× "+T(K(c.qty)));
  return line;
}
export function renderSettledCards(body,report,api,showMeta=true){
  const rows=Object.entries(report.cards||{}).sort(([,a],[,b])=>b.rank-a.rank||b.qty-a.qty);
  if(!rows.length){h(body,"small","尚未取得卡片");return}
  for(const [id,c] of rows){
    const line=renderCardRow(body,id,c);
    // The live drawer stays as compact as the original. The final receipt
    // and stored history retain hit rates and card effects, directly visible.
    if(!showMeta)continue;
    h(line,"small","出現 "+K(c.hits)+" 場"+(report.rounds?"（"+(100*K(c.hits)/report.rounds).toFixed(1)+"%）":""));
    let effects;try{effects=api?.cardDetails?.(Number(id))}catch{}
    if(effects)h(line,"small",effects);
  }
}
function renderSettledExtras(body,report,api){
  if(!report.extras)return;
  for(const [key,title] of [["jewels","寶石"],["eggs","寵物蛋"],["balls","活動道具"]]){
    const data=Object.entries(report.extras[key]||{});if(!data.length)continue;
    const fold=h(body,"details",null,"rl-kept-part");h(fold,"summary",title+" · "+T(data.reduce((n,[,v])=>n+K(v),0))+" 件","rl-kept-summary");
    for(const [id,count] of data.sort((a,b)=>b[1]-a[1])){
      let name;try{name=api?.extraName?.(key,id)}catch{}
      const row=h(fold,"div",null,"rl-row rl-kept-item");h(row,"span",name||id);h(row,"b","× "+T(K(count)));
    }
  }
}
// A settled report is usable even after the battle scene and its drawer have been removed.
export function renderSettledEquipment(body,report,api,openSlots=new Set()){
  for(const sold of [false,true]){
    const r=sold?{gear:report.soldGear,keptDetails:report.soldDetails}:report;
    const total=sold?K(report.sold):K(report.kept);
    h(body,"h4",(sold?"已自動出售裝備 · ":"已保留裝備 · ")+T(total)+" 件");
    let listed=0;
    for(const [slot,name] of Object.entries(ot)){
      const rolls=Object.entries(r.gear?.[slot]||{}).filter(([,qty])=>K(qty)).reverse();
      if(!rolls.length)continue;
      const list=retainedGearDetails(r,slot);listed+=list.total;
      const key=(sold?"sold/":"")+slot;
      const fold=h(body,"details",null,"rl-kept-part");fold.dataset.gearSlot=key;fold.open=openSlots.has(key);
      const summary=h(fold,"summary",null,"rl-kept-summary");
      h(summary,"span",name+" · "+T(list.total)+" 件");
      h(summary,"b",rolls.map(([pct,qty])=>(+pct?pct+"%":"其他")+" × "+qty).join("　"));
      const detail=h(fold,"div",null,"rl-kept-list");
      let rendered=false;
      function renderDetail(){
        if(rendered||!fold.open)return;rendered=true;
        const partName={head_top:"頭上",head_mid:"頭中",head_low:"頭下",weapon:"武器",shield:"盾牌",armor:"護甲",garment:"披肩",shoes:"鞋子",acc:"飾品"};
        const rows=list.items.map(entry=>{
          let text;
          try{text=api?.gear?.(entry.item)}catch{/* Missing catalogue data never hides the record. */}
          if(typeof text?.name!=="string")text={name:"#"+entry.item.id,quality:"品質 "+entry.item.quality,skills:entry.item.affixes.filter(a=>a.stat==="skill").map(a=>a.skill+" +"+Math.round(a.value*100)+"%").join(" · ")};
          return {...entry,text};
        }).sort((a,b)=>b.pct-a.pct||a.text.name.localeCompare(b.text.name,"zh-Hant")||b.qty-a.qty);
        for(const entry of rows){
          const line=h(detail,"div",null,"rl-row rl-kept-item");
          tintLootName(h(line,"span",lootQualityName(entry.text)),entry.item.quality);h(line,"b","× "+T(entry.qty));
          h(line,"small",[partName[entry.part],"T"+entry.item.tier].filter(Boolean).join(" · "));
          h(line,"small",entry.item.unid?"未鑑定":entry.text.skills||"無技能詞綴");
          if(!entry.item.unid){
            const labels={str:"STR",agi:"AGI",vit:"VIT",int:"INT",dex:"DEX",luk:"LUK",cd:"冷卻縮減",spd:"移速",basic:"普攻"};
            const others=entry.item.affixes.filter(a=>a.stat!=="skill").map(a=>{
              const percent=["cd","spd","basic"].includes(a.stat),val=percent?Math.round(a.value*10000)/100:a.value;
              return (labels[a.stat]||a.stat.toUpperCase())+" "+(val>=0?"+":"")+val+(percent?"%":"");
            });
            if(others.length)h(line,"small",others.join(" · "));
          }
        }
        if(list.missing)h(detail,"small","另有 "+T(list.missing)+" 件只有統計，沒有可還原的裝備明細。","rl-kept-legacy");
      }
      fold.ontoggle=renderDetail;renderDetail();
    }
    if(total>listed)h(body,"small","另有 "+T(total-listed)+" 件舊紀錄只有總數，沒有可還原的部位或明細。","rl-kept-legacy");
  }
}
function runDropPanel(host,bar,game,session,api,blocked){
  const trigger=h(bar,"button","戰利品","run-loot-trigger");
  trigger.type="button";
  const box=h(host,"dialog",null,"run-loot-panel");
  box.setAttribute("aria-label","掛機戰利品");
  const head=h(box,"div",null,"rl-head");
  h(head,"strong","掛機戰利品");
  const close=h(head,"button","關閉");
  close.onclick=()=>box.close();
  const tabs=h(box,"div",null,"rl-tabs"),body=h(box,"div",null,"rl-body");
  let past=false,key="";const openSlots=new Set();
  const buttons=["本場","已結算"].map((text,j)=>{
    const btn=h(tabs,"button",text);
    btn.onclick=()=>{past=!!j;body.scrollTop=0;refresh(true)};
    return btn;
  });
  function row(parent,label,value,kind=""){
    const line=h(parent,"div",null,"rl-row "+kind);
    h(line,"span",label);h(line,"b",value);
    return line;
  }
  function cards(data,count){
    h(body,"h4","卡片 · "+count+" 張");
    if(!count)h(body,"small","尚未取得卡片");
    for(const [id,c] of Object.entries(data).sort(([,a],[,b])=>b.rank-a.rank||b.qty-a.qty))renderCardRow(body,id,c);
  }
  function refresh(force=false){
    if(!box.open)return;
    const loot=game.runLoot||[],draws=game.runCards||[],r=session.report;
    const extras=[game.runJewels,game.runEggs,game.runBalls].map(list=>list?.length||0);
    const stamp=past?["settled",r?.rounds,r?.kept,r?.cardCount,r?.gems].join("-"):["round",session.round,loot.length,draws.length,...extras].join("-");
    if(!force&&key===stamp)return;
    key=stamp;
    const scroll=body.scrollTop,expanded=body.querySelector("details:not([data-gear-slot])")?.open;
    for(const fold of body.querySelectorAll("details[data-gear-slot]")){if(fold.open)openSlots.add(fold.dataset.gearSlot);else openSlots.delete(fold.dataset.gearSlot)}
    buttons.forEach((btn,j)=>btn.setAttribute("aria-pressed",String(!!j===past)));
    body.replaceChildren();
    if(past){
      if(!r?.rounds){h(body,"p","本次掛機尚未完成第一場。");return}
      h(body,"small","已完成 "+r.rounds+" 場 · 已售 "+r.sold+" 件 · 卡普拉 +"+T(r.sales));
      h(body,"h4","卡片 · "+K(r.cardCount)+" 張");renderSettledCards(body,r,api,false);
      renderSettledEquipment(body,r,api,openSlots);
      h(body,"small","傳說寶石 "+r.gems+" 顆");renderSettledExtras(body,r,api);
    }else{
      h(body,"small","第 "+session.round+" 場 · 已拾取裝備 "+loot.length+" 件 · 寶石 "+extras[0]+" · 寵物蛋 "+extras[1]+" · 活動道具 "+extras[2]);
      const data={};
      for(const id of draws)(data[id]??={...api.card(id),qty:0}).qty++;
      cards(data,draws.length);
      const keep=[],other=[];
      for(const item of loot)(api.keep(item)?keep:other).push(item);
      const strict=api.strict();
      function gear(parent,items){
        for(let j=items.length-1;j>=0;j--){
          const item=items[j],text=api.gear(item);
          const line=row(parent,lootQualityName(text),"T"+item.tier);
          tintLootName(line.firstElementChild,item.quality);
          h(line,"small",text.skills||"無技能詞綴");
        }
      }
      if(strict){
        h(body,"h4","預計保留 · "+keep.length+" 件");
        gear(body,keep);
        if(other.length){
          const fold=h(body,"details");fold.open=!!expanded;
          h(fold,"summary","預計自售 · "+other.length+" 件");gear(fold,other);
        }
      }else{
        h(body,"h4","裝備 · "+loot.length+" 件");
        gear(body,loot);
      }
      h(body,"small","地上尚未拾取的物品不計入本場預覽，實際以結算為準。");
    }
    body.scrollTop=scroll;
  }
  trigger.onclick=()=>{
    if(blocked()||!api||box.open)return;
    for(const fold of body.querySelectorAll("details[data-gear-slot]")){if(fold.open)openSlots.add(fold.dataset.gearSlot);else openSlots.delete(fold.dataset.gearSlot)}
    body.replaceChildren();
    past=false;box.showModal();refresh(true);body.scrollTop=0;
  };
  return {trigger,refresh,close:()=>{if(box.open)box.close()}};
}
export function hintText(game){
  const b=game.moonBell,s=game.raid?.state;
  if(b){
    const left=Math.ceil(Math.max(0,b.left))+" 秒";
    if(!b.open)return (b.cat?"集中攻擊狂暴月夜貓":"鐘尚未開封")+" · 爆炸倒數 "+left;
    const safe=Math.hypot(game.player.x-b.x,game.player.y-b.y)<146;
    return (safe?"已在鐘下，請留在圈內":"快進入黃色安全區")+" · "+left;
  }
  if(s?.shield>0)return "集中破盾 · "+(game.raid.shieldHp?Math.ceil(100*s.shield/game.raid.shieldHp)+"%":s.shield)+" · 剩 "+Math.max(0,Math.ceil(s.expires-s.time))+" 秒";
  const down=game.soloSquad?.members?.filter(m=>!m.hp);
  if(down?.length){
    const first=Math.min(...down.map(m=>Math.min(m.down<3?m.down:Infinity,m.returnIn)));
    return down.length+" 名隊友倒地 · "+(down.some(m=>m.down<3)?"施救中":"等待回場")+" · "+Math.ceil(first)+" 秒";
  }
  return "";
}
export function battleHint(game){
  if(game.coop||game.replayMoves||game.time<game.roHintTime)return;
  game.roHintTime=game.time+.2;
  const text=hintText(game);
  if(text===game.roHint)return;
  game.roHint=text;
  const hud=document.getElementById("hud");
  if(!hud)return;
  const box=document.getElementById("ro-alert")||h(hud,"div","","ro-alert");
  box.id="ro-alert";box.hidden=!text;box.textContent=text;
}
export function trainingSummary(e){
  const r=e.report||{},net=(r.sales||0)-(r.cost||0),count=r.rounds||0;
  const win=r.decided?Math.round(100*r.victories/r.decided)+"%（"+r.decided+" 場）":"待結算";
  const rare=Object.values(r.cards||{}).filter(v=>v.rank>0).map(v=>v.name+" ×"+v.qty);
  return [
    "第 "+e.round+"／"+e.plan.rounds+" 場　勝率 "+win,
    "已結算 "+count+" 場　死亡 "+(r.deaths||0)+" 次",
    "自售 +"+T(r.sales||0)+"　復活 −"+T(r.cost||0),
    "淨收入 "+T(net)+" 點　每小時 "+(r.time?T(Math.round(net*3600000/r.time)):"—"),
    roundEstimate(e.timing?.count?e.timing:{total:r.time||0,count:r.time?count:0,current:e.timing?.current||0},e.plan,e.round),
    "保留裝備 "+(r.kept||0)+" 件（T4 聖物 "+(r.relicCount||0)+"）　傳說寶石 "+(r.gems||0)+" 顆",
    "稀有卡片　"+(rare.join("、")||"尚未取得")
  ].join("\n");
}
function Rt(t,e,speed){if(!document.body?.append||!e.button?.addEventListener)return;const n=e.plan,o=h(document.body,"div",null,"ec-panel"),a=h(o,"div",null,"ec-overview"),i=h(a,"div",null,"ec-card");n.oled&&(a.style.background="#000",i.style.background="#000",i.style.boxShadow="none");const miniStatus=h(i,"small","\u6975\u7C21\u6A21\u5F0F\u3000\xB7\u3000\u81EA\u52D5\u7DF4\u529F\u4E2D");const s=h(i,"b"),f=h(i,"div",null,"ec-times"),l=h(i,"progress");l.max=1;const lifeLine=h(i,"div",null,"ec-life"),u=h(lifeLine,"span"),miniRevives=reviveLabel(lifeLine),k=h(i,"div",null,"ec-data"),terminal=h(a,"div",null,"ec-card term-root"),updateTerminal=trainingConsole(terminal,t,e,speed),c=h(o,"div",null,"ec-toolbar"),pause=h(c,"button","暫停","term-pause"),d=h(c,"select",null,"ec-mode-select"),priority=h(c,"select",null,"ec-priority"),drawer=runDropPanel(o,c,t,e,speed?.loot,()=>n.guard||C||S||t._m7Q!==e||![2,4].includes(n.viewMode)),v=h(c,"button","\u9396\u5B9A"),w=h(o,"div",null,"ec-guard"),m=h(w,"button","\u9577\u6309 1.2 \u79D2\u89E3\u9396");for(const modeIndex of viewSelectOrder){const option=document.createElement("option");option.value=String(modeIndex);option.textContent=et[modeIndex];d.append(option)}d.style.cssText="font:700 14px system-ui;color:#fff;background:#13325bed;border:1px solid #a9c6ea;border-radius:14px;padding:8px 9px;min-height:44px;min-width:88px;max-width:120px;touch-action:manipulation";for(const r of[v,m])r.type="button";
const skillStrip=trainingSkillStrip(terminal,t,e,speed);
// In minimal mode render the selected label independently of the native arrow.
// The actual native select remains the full keyboard/touch hit target.
const modePicker=document.createElement("div");modePicker.className="ec-mode-picker";
const modeLabel=h(modePicker,"span",null,"ec-mode-label");modeLabel.setAttribute("aria-hidden","true");
function placeMode(r){
  modeLabel.textContent=et[r];
  if(r===2){modePicker.append(d);return modePicker}
  modePicker.remove();return d;
}
priority.setAttribute("aria-label","雷基優先目標");
for(const [value,label] of trainingPriorities){
  const option=document.createElement("option");
  option.value=value;
  option.textContent=label;
  priority.append(option);
}
function syncPriority(){
  priority.value=n.strategy||"boss";
}
syncPriority();
priority.onchange=()=>{
  const strategy=priority.value;
  if(n.guard||S||C||t._m7Q!==e||e.timer||t.coop||t.state==="over"||
     !trainingPriorities.some(([value])=>value===strategy))return syncPriority();
  if(n.strategy===strategy)return;
  n.strategy=strategy;
  hunts.delete(t);
  if(n.byStage?.[n.stage])n.byStage[n.stage]={...n.byStage[n.stage],strategy};
  // Reacquire on the next movement tick, even inside the steering cooldown.
  e.releaseFocus?.();
  st.delete(t);
};
pause.type="button";
const live=h(o,"details",null,"ro-live"),toggle=h(live,"summary","掛機戰報"),ledger=h(live,"div");
const analysis=h(live,"section");
const hold=h(live,"button","暫停／繼續");
hold.type="button";hold.onclick=()=>{live.open=false};
function refreshLive(){
  live.hidden=!!(n.guard||C||S);
  if(!live.open||live.hidden)return;
  const msg=trainingSummary(e);
  if(ledger.textContent!==msg)ledger.textContent=msg;
  hold.textContent="關閉";
}
const refreshAnalysis=()=>{if(live.open)speed?.analysisPanel?.(analysis,e.id,n.viewMode===4?"logs":"all")};
live.ontoggle=()=>{refreshLive();refreshAnalysis()};
const exitRaid=speed?.quitRaid?h(c,"button","結束本局","term-exit"):null;
if(exitRaid){
  exitRaid.type="button";
  exitRaid.onclick=()=>{
    if(!S&&!C&&!n.guard&&t._m7Q===e&&t.state==="paused"&&[2,4].includes(n.viewMode))speed.quitRaid();
  };
}
function syncPause(){
  const paused=t.state==="paused";
  const label=paused?"繼續":"暫停";
  if(pause.textContent!==label)pause.textContent=label;
  pause.disabled=!paused&&t.state!=="playing";
  d.disabled=paused;
  modePicker.hidden=paused&&!!exitRaid;
  if(exitRaid){
    exitRaid.style.display=paused?"":"none";
    d.style.display=paused?"none":"";
  }
  v.disabled=paused&&!n.guard;
  if(n.viewMode===2)miniStatus.textContent=(speed?.difficultyLabel?"難度 "+speed.difficultyLabel+" · ":"")+"極簡模式　·　"+(paused?"已暫停":"自動練功中");
  if(speedBar)for(const button of speedBar.children)button.disabled=n.guard||paused||speed.fixedSpeed===true&&Number(button.value)!==speed.get();
}
pause.onclick=()=>{
  if(n.guard||C||S||t._m7Q!==e||e.timer||t.coop||![2,4].includes(n.viewMode))return;
  if(t.state==="playing"){
    t.releaseKeys?.();
    t.state="paused";
    e.clock?.sample();
  }else if(t.state==="paused"){
    // Also close the native menu if the browser auto-paused on app switching.
    const menu=document.getElementById("pause");
    if(menu&&!menu.classList.contains("hidden"))document.getElementById("btn-resume").click();
    else {t.state="playing";e.clock?.sample()}
  }
  U();
};
const speedBar=speed?h(i,"div",null,"ec-speeds"):null;
let displayedSpeed=0;
function syncSpeed(){
  if(!speedBar)return;
  const current=speed.get();
  if(current===displayedSpeed)return;
  displayedSpeed=current;
  for(const button of speedBar.children)button.setAttribute("aria-pressed",String(Number(button.value)===current));
}
if(speedBar){
  speedBar.setAttribute("role","group");
  speedBar.setAttribute("aria-label",speed.fixedSpeed?"MVP 本場固定戰鬥速度":"戰鬥速度");
  if(speed.fixedSpeed)speedBar.style.gridTemplateColumns="repeat(3,minmax(0,1fr))";
  for(const pace of speed.values){
    const button=h(speedBar,"button","×"+pace);
    button.type="button";button.value=String(pace);
    button.onclick=()=>{
      if(speed.fixedSpeed||S||C||n.guard||(n.viewMode!==2&&n.viewMode!==4)||t._m7Q!==e||t.state!=="playing"||pace===speed.get())return;
      speed.set(pace);syncSpeed();
    };
  }
}
let x=0,b=null,S=!1,C=!1;function z(){clearTimeout(x),x=0,b=null,m.classList.remove("ec-press")}function A(r){if(speedBar)for(const button of speedBar.children)button.disabled=r;z(),n.guard=r,live.hidden=r,o.classList.toggle("ec-locked",r),w.hidden=!r,c.hidden=r||C,e.button.disabled=r,r&&t.keys?.clear(),(n.viewMode===2||n.viewMode===4)&&syncPause()}function G(r){if(!(b!==null||r.button!==0||r.isPrimary===!1)){r.preventDefault(),b=r.pointerId;try{m.setPointerCapture(b)}catch{}m.classList.add("ec-press"),x=setTimeout(()=>{!S&&b!==null&&!document.hidden&&A(!1)},1200)}}m.onpointerdown=G,m.onpointermove=r=>{if(b!==r.pointerId)return;const y=m.getBoundingClientRect();(r.clientX<y.left-8||r.clientX>y.right+8||r.clientY<y.top-8||r.clientY>y.bottom+8)&&z()},m.onpointerup=m.onpointercancel=m.onlostpointercapture=z,m.oncontextmenu=r=>r.preventDefault(),m.onclick=r=>{r.detail===0&&r.isTrusted&&confirm("\u89E3\u9664\u9632\u8AA4\u89F8\u9396\u5B9A\uFF1F")&&A(!1)};for(const r of["pointerdown","pointerup","pointermove","touchstart","touchmove","touchend","mousedown","click","contextmenu"])o.addEventListener(r,y=>{y.stopPropagation(),r==="contextmenu"&&y.preventDefault()});document.addEventListener("visibilitychange",z),window.addEventListener("blur",z);function U(){refreshLive();if(S||document.hidden||t.state==="over"||(n.viewMode!==2&&n.viewMode!==4))return;syncPause();syncSpeed();drawer.refresh();if(n.viewMode===4)return (skillStrip.update(),updateTerminal());l.dataset.revive=String(Math.min(2,miniRevives(t)));const r=e.timing,y=r.total+r.current;s.textContent="\u7B2C "+e.round+" / "+n.rounds+" \u5834",f.textContent="本場 "+roundElapsed(r.current)+"　總計 "+Q(y)+"\n"+roundEstimate(r,n,e.round);const I=Math.max(1,t.stats?.maxHp||1);l.value=Math.max(0,(t.hp||0)/I),u.textContent="HP "+T(Math.max(0,Math.ceil(t.hp||0)))+" / "+T(Math.ceil(I)),k.textContent="\u64CA\u6BBA "+T(t.kills||0)+"\u3000\u982D\u76EE "+T(t.bossKills||0)+`
\u672C\u5834\u62FE\u53D6\u88DD\u5099 `+(t.runLoot?.length||0)+"\u3000\u5361\u7247 "+(t.runCards?.length||0)}let g=0,H=!0,F=0,q=17,X=0,E=30,lastRate=0;function R(r){n.viewMode=r,g=0,H=!0,F=0,q=17,X=0,E=30,lastRate=0,d.value=String(r),d.setAttribute("aria-label","\u5207\u63DB\u639B\u6A5F\u756B\u9762\uFF0C\u76EE\u524D"+et[r]),a.hidden=r!==2&&r!==4,i.hidden=r!==2,terminal.hidden=r!==4,r===4&&terminal.append(skillStrip.root),speedBar&&(r===4?terminal:i).append(speedBar),(r===4?terminal:o).append(c),c.append(...(r===4?[pause,priority,placeMode(r),...(exitRaid?[exitRaid]:[]),drawer.trigger,v]:[pause,priority,placeMode(r),drawer.trigger,v,...(exitRaid?[exitRaid]:[])])),o.classList.toggle("ec-min",r===2),o.classList.toggle("ec-bot",r===4),refreshAnalysis(),U()}d.onchange=()=>R(Number(d.value)),v.onclick=()=>A(!0),R(et[n.viewMode]?n.viewMode:0),A(n.guard===!0);const _=setInterval(U,500),O=t.app?.renderer,W=O?.render,V=()=>!S&&t.state==="playing"&&!t.world3d?.loading&&t._m7Q===e;function D(...r){if(!(!H&&r[0]?.container===t.app.stage&&V()))return W.apply(this,r)}typeof W=="function"&&(O.render=D);e.frame=r=>{
  const mode=n.viewMode,pace=t.difficulty?.pace;
  const eco=document.documentElement?.classList?.contains("ro-eco");if(!V()||(!mode&&!eco)){H=true;g=F=0;return true}
  let rate=!mode&&eco?15:2;e.autoRate=0;
  if(mode===1)rate=pace===5?12:pace===4?15:20;
  if(mode===3){
    const dt=r-F;
    if(F&&dt>0&&dt<500)q=q*.94+dt*.06;
    F=r;
    if(r>=X){E=q>42?12:q>23?20:30;X=r+2000}
    rate=Math.min(E,pace===5?15:pace===4?20:30);
    e.autoLow=rate<30;e.autoRate=rate;
  }
  if(eco)rate=Math.min(15,rate);
  if(rate!==lastRate){
    lastRate=rate;g=0;
    if(mode!==2&&mode!==4)d.setAttribute("aria-label",et[mode]+" "+rate+" FPS");
  }
  const interval=1000/rate;
  H=r+.25>=g;
  if(H)g=Math.max(g+interval,r+interval-8);
  return H
},e.between=()=>{live.hidden=true;drawer.close();C=!0,a.hidden=!0,c.hidden=!0,clearInterval(_),O?.render===D&&(O.render=W),delete e.frame,n.guard||e.detach()},e.detach=()=>{S||(S=!0,drawer.close(),z(),clearInterval(_),document.removeEventListener("visibilitychange",z),window.removeEventListener("blur",z),O?.render===D&&(O.render=W),e.button.disabled=!1,o.remove(),delete e.frame,delete e.between,delete e.detach)}}export{z16,Q as z0,nt as z1,zt as z10,it as z11,At as z12,rt as z13,qt as z14,dt as z2,at as z3,St as z4,ft as z5,It as z6,Lt as z7,jt as z8,Ot as z9};
