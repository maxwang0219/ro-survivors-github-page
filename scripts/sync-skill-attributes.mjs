// Generate display-only skill scaling labels from native active weapon factories.
// Run node scripts/sync-skill-attributes.mjs --check after changing upstream.
import fs from "node:fs";
import crypto from "node:crypto";
import {fileURLToPath} from "node:url";
import {loadAuditInput} from "./check-upstream-compat.mjs";
const output=fileURLToPath(new URL("../ro-survivors-frontend-2026-12-02/standalone-skill-attributes-data.js",import.meta.url));
const {skills,labels}=await loadAuditInput();
const native=await import("../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js");
const axes=["powerMelee","powerMagic","powerRanged","powerHybrid"];
const stats={powerMelee:1,powerMagic:1,powerRanged:1,powerHybrid:1,skillMelee:1,skillMagic:1,skillRanged:1,skillHybrid:1,jumpMelee:1,jumpMagic:1,jumpRanged:1,jumpHybrid:1,areaSkillDmg:0,hybridDmg:0,basicExpBonus:0};
const models={
  powerMelee:["STR","近戰威力：有效 STR ×3 加到 ATK，再經原生威力換算。"],
  powerMagic:["INT","魔法威力：有效 INT ×3 加到 MATK，再經原生威力換算。"],
  powerRanged:["DEX","遠程威力：有效 DEX ×3 ＋ STR ×1 加到遠程 ATK，再經原生威力換算。"],
  powerHybrid:["INT＋DEX","混合威力：遠程 ATK（DEX ×3＋STR ×1）與 MATK（INT ×3）合計，再經原生威力換算。"],
  "powerMelee,powerMagic":["STR／INT","採近戰與魔法威力較高者，非兩者相加。"],
  "":["輔助","無獨立直接傷害威力；依原生技能效果運作。"],
};
// Explicit reviewed paths that bypass, supplement, or conditionally use ActiveWeapon.power.
const special={
  frost_diver:["控制","原生傷害為零；凍結控制。"],
  detecting:["控制","原生為偵測，不造成獨立直接傷害。"],
  sandman:["控制","原生為睡眠控制，不造成獨立直接傷害。"],
  provoke:["控制","挑釁及標記，無獨立直接傷害。"],
  shadowstep:["輔助","位移及普攻加成；無獨立直接傷害。"],
  lokis_veil:["輔助","預設控制；指定 veilDmg 天賦可依遠程威力（DEX 為主）造成傷害。"],
  hindsight:["輔助","裝備此技能時觸發魔法箭，依自身輔助技倍率，非 INT 威力；僅未裝備本技能而由指定天賦觸發時，走 INT 魔法威力。"],
  hp_recovery:["HP治療","基礎每秒回復最大 HP 1%。"],
  enlarge_weight:["HP治療","回復最大 HP 20%。"],
  mirror_image:["HP輔助","分身耐久取玩家最大 HP。"],
  potion_pitcher:["HP治療","回復最大 HP 18%，受 VIT 藥水效果影響；指定天賦可有 STR 物理爆發。"],
  advanced_tension_relax:["HP治療","回復最大 HP 15% 與持續回復。"],
  advanced_gospel:["HP治療","回復最大 HP 10%，附輔助效果。"],
  advanced_meditatio:["HP治療","回復最大 HP 10% 與持續回復。"],
  kaizel:["HP輔助","復活時回復一半最大 HP。"],
  kaahi:["HP治療","受擊回復最大 HP 2%；指定 kaahiThorn 天賦的反擊另走 INT 魔法威力。"],
  advanced_martyr:["STR＋HP","STR 近戰威力；當 HP 足夠時消耗最大 HP 5%，消耗量額外增傷，VIT 可透過 HP 影響。"],
  advanced_slim_pitcher:["HP／INT治療","最大 HP 12% × 傷害威力因子（最高 ×2，受 INT 影響），再經治療加成。"],
  heal:["INT","魔法威力傷害；治療基礎 × (1＋MATK／150)，再經治療加成。"],
  sanctuary:[null,"亦有最大 HP 比例治療。"],
  aqua_benedicta:[null,"亦有受 MATK（INT）影響的治療項：基礎治療 × (1＋MATK／150)。"],
  ruwach:[null,"指定神祈可按最大 HP 比例回復生命。"],
  grand_cross:[null,"施放另消耗部分目前 HP，指定天賦可回復消耗量的一部分；HP 消耗不增加直接傷害。"],
  auto_guard:[null,"指定天賦可觸發 STR 近戰威力反擊、按敵方攻擊反傷或最大 HP 比例治療。均非預設直接攻擊。"],
  chemical_protection:[null,"指定天賦可觸發 STR 近戰威力反擊。"],
  kaupe:[null,"指定天賦可觸發 INT 魔法威力反擊。"],
  phantasmic_arrow:[null,"指定天賦可對生命低於門檻的非頭目敵人觸發依敵方最大 HP 計算的處決；不取玩家 VIT。"],
  deluge:[null,"亦有最大 HP 比例治療。"],
  abracadabra:[null,"隨機效果可回復最大 HP 25%。"],
  advanced_soul_drain:[null,"擊殺可回復最大 HP 3%；不是最大 SP 傷害。"],
  asura_strike:[null,"此版本使用 STR 近戰威力，未見最大或剩餘 SP 傷害項。"],
  advanced_soul_burn:[null,"此版本傷害走 INT 魔法威力，未見最大或剩餘 SP 傷害項。"],
  enchant_poison:["輔助·毒INT","物理攻擊附毒；毒傷含攻擊威力及 poisonIntX（INT 投資每點約 +2%，首點不加成）。"],
  envenom:["STR·毒INT","直接傷害 STR；毒傷另外乘 poisonIntX（INT 投資）。"],
  poison_bomb:["STR·毒INT","直接傷害 STR；毒傷另外乘 poisonIntX（INT 投資）。"],
  venom_knife:["STR·毒INT","直接傷害 STR；毒傷另外乘 poisonIntX（INT 投資）。"],
  venom_dust:["DEX·毒INT","毒霧依遠程 DEX 主威力（次 STR）及 INT 投資毒傷倍率，無獨立直接傷害。"],
  advanced_create_poison:["DEX·毒INT","直接傷害 DEX（次 STR）；後續毒傷依預設近戰威力（STR）及 INT 投資毒傷倍率。"],
  advanced_cultivation:["INT·毒STR","直接傷害 INT；後續毒傷依預設近戰威力（STR）及 INT 投資毒傷倍率。"],
  advanced_sharpshot:["DEX·爆擊","遠程 DEX 主威力（次 STR），此技能額外 +15 個百分點爆擊率。"],
  advanced_preserve:["依複製技能","複製技能時依原技能威力；無複製技能時走 DEX 遠程威力。"],
  advanced_reflect_shield:["反傷","依敵方傷害 ×30% 反傷，不以自己的 ATK/MATK 作基礎。"],
  advanced_poison_react:["反傷","依敵方傷害 ×25% 反傷，不以自己的 ATK/MATK 作基礎。"],
  advanced_reject_sword:["反傷","依敵方傷害 ×35% 反傷，不以自己的 ATK/MATK 作基礎。"],
  endure:[null,"指定天賦可回復部分已損失 HP。"],
  siegfried:[null,"指定天賦可依最大 HP 回復。"],
  magnificat:[null,"指定天賦可依最大 HP 持續回復。"],
  union:[null,"固定輔助效果並消耗目前 HP 10%。"],
};
const sha=x=>crypto.createHash("sha256").update(x.replace(/\r\n/g,"\n")).digest("hex").slice(0,16);
const rows={};
for(const d of Object.values(skills).filter(d=>d.kind==="weapon").sort((a,b)=>a.id.localeCompare(b.id))){
 const w=d.create();
 const baseline=w.power({stats});
 const affected=axes.filter(k=>Math.abs(w.power({stats:{...stats,[k]:9}})-baseline)>1e-9).join(",");
 const model=models[affected]; if(!model)throw Error("Unknown power axes: "+d.id+" "+affected);
 const direct=w.aspects().includes("dmg");
 const override=special[d.id];
 if(direct&&!affected&&!override)throw Error("No direct damage power: "+d.id);
 let [label,detail]=direct?model:models[""];
 if(override){if(override[0])label=override[0]; detail=override[0]?override[1]:detail+" "+override[1]}
 if(d.id.startsWith("atk_")) detail+=" 普攻另採原生威力指數與階級跳躍。";
 if(w.castTime>0||w.castOffset>0||w.castByLevel?.length)detail+=" DEX 亦縮短變動詠唱時間，非詠唱本身增加傷害。";
 const hash=sha([d.create,w.power,w.mod,w.cfg?.hit,w.cfg?.fire,w.onFire,w.skill?.cast].map(x=>String(x??"")).join("\n"));
 rows[d.id]={name:labels[d.id]||d.name,label,detail,power:affected||"none",source:hash};
}
for(const id of Object.keys(special))if(!rows[id])throw Error("Stale reviewed special "+id);
if(!String(native.bX).replace(/\s/g,"").includes("strength+3*dexterity")||!String(native.bX).replace(/\s/g,"").includes("3*strength")||!String(native.bX).replace(/\s/g,"").includes("3*intelligence"))throw Error("Native attribute formula changed; review scaling labels");
const body="// Generated by scripts/sync-skill-attributes.mjs. Display only; no gameplay mutation.\nexport const SKILL_ATTRIBUTE_SOURCE = "+JSON.stringify(sha(String(native.bX)))+";\nexport const SKILL_ATTRIBUTES = Object.freeze({\n"+Object.entries(rows).map(([id,row])=>"  "+JSON.stringify(id)+": "+JSON.stringify(row)+",").join("\n")+"\n});\n";
if(process.argv.includes("--check")){if(fs.readFileSync(output,"utf8").replace(/\r\n/g,"\n")!==body)throw Error("Skill attribute labels stale; review upstream source and regenerate.")}
else fs.writeFileSync(output,body);
console.log(Object.keys(rows).length+" active skill definitions verified");
