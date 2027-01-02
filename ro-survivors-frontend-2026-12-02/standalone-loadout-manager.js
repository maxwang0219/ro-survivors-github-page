import {skillNameWithAttribute,skillAttributeDetail} from "./standalone-skill-attributes.js";
const attackPathMode=mode=>mode==="clear"||mode==="raid";
const rightPathCache=new WeakMap();
function rightPathPairs(reg){
  let pairs=rightPathCache.get(reg);if(pairs)return pairs;
  pairs=new Map();
  const groups=new Map();
  for(const t of Object.values(reg))if(/\.[ab]$/.test(t.path||"")){
    const key=JSON.stringify([t.job,t.branch,t.path.slice(0,-2)]);
    const g=groups.get(key)||{a:[],b:[]};g[t.path.at(-1)].push(t);groups.set(key,g);
  }
  for(const g of groups.values())if(g.a.length&&g.b.length){
    g.b.sort((a,b)=>a.row-b.row||a.col-b.col);
    for(const t of g.a)pairs.set(t.id,g.b);
  }
  rightPathCache.set(reg,pairs);return pairs;
}
const leftAttackPath=(reg,t)=>!!t&&rightPathPairs(reg).has(t.id);
// Preserve the existing budget and every non-path talent. Match the original
// row first (including its final node); move any unequal-rank remainder to a
// legal earlier right-side node. The caller runs the game's full validator.
export function rightAttackPathRanks(reg,ranks){
  const pairs=rightPathPairs(reg),next={...ranks},groups=new Map();
  for(const [id,rank] of Object.entries(ranks))if(rank>0&&pairs.has(id)){
    const right=pairs.get(id),g=groups.get(right)||[];g.push([reg[id],rank]);groups.set(right,g);delete next[id];
  }
  for(const [right,left] of groups){
    let remaining=0;
    for(const [old,rank] of left){
      remaining+=rank;const t=right.find(n=>n.row===old.row);if(!t)continue;
      const add=Math.min(rank,t.maxRank-(next[t.id]||0));
      if(add>0){next[t.id]=(next[t.id]||0)+add;remaining-=add;}
    }
    for(const t of right){
      const add=Math.min(remaining,t.maxRank-(next[t.id]||0));
      if(add>0){next[t.id]=(next[t.id]||0)+add;remaining-=add;}
    }
    if(remaining)throw Error("右側攻擊天賦點數不相容，已保留原配點。");
  }
  return next;
}
function ensureRightTalentPaths(ctx,c,mode,skills,focus,deity){
  if(!attackPathMode(mode)||!c.talents||!ctx.talentsRegistry||!ctx.validateTalents||!ctx.talentSelection)return 0;
  const reg=ctx.talentsRegistry,ranks=c.talents,next=rightAttackPathRanks(reg,ranks);
  const moved=Object.keys(next).reduce((n,k)=>n+Math.max(0,next[k]-(ranks[k]||0)),0);
  if(!moved)return 0;
  const sel=ctx.talentSelection(c,[c.spec,c.secondarySpec].filter(Number.isInteger));
  const valid=ctx.validateTalents(Object.entries(next),c.job,c.jobLevel,sel);
  if(talentSignature(valid)!==talentSignature(next))throw Error("右側攻擊天賦未通過點數及解鎖檢查，已保留原配點。");
  if(ctx.flowSkills&&skills?.length){
    const opts=ctx.flowSkills({...c,talents:valid});
    if(!skills.every(k=>opts.has(k))||focus&&!opts.has(focus)||deity&&!opts.get(deity)?.deity)
      throw Error("右側攻擊天賦無法保留已選技能，已取消自動調整。");
  }
  c.talents=valid;return moved;
}
export function planTalents(ctx,jobEntry,mode,target,appendOnly=false){
  // Adjust talents (1st job + 2nd/awakened job)
  const rawTalents = {};
  const allNodes = Object.values(ctx.talentsRegistry);
  const jobChain = ctx.lineage(target.job);
  const firstJobId = jobChain[0];

  const allowed = ctx.advancedTalentIdsFor ? new Set(ctx.advancedTalentIdsFor(target)) : null;
  const assignTree = (tree, targetJob) => {
    if (!tree || !targetJob) return;
    for (const [branch, r, c, pts] of tree.nodes) {
      const node = talentAt(allNodes, targetJob, branch, r, c, allowed);
      if (node) rawTalents[node.id] = pts;
    }
  };

  const firstTree = ((mode === "clear") && jobEntry.trees.clear_first) || (mode === "boss" && jobEntry.trees.boss_first) || (mode === "raid" && jobEntry.trees.raid_first) || jobEntry.trees.first;
  if (firstTree && firstJobId && firstJobId !== target.job) {
    assignTree(firstTree, firstJobId);
  }
  const mainTree = jobEntry.trees[mode] || jobEntry.trees.clear;
  assignTree(mainTree, target.job);

  const chosenSpecs = (mainTree?.specs ?? []).slice(0, ctx.specializationLimit(target));
  if (appendOnly && [target.spec,target.secondarySpec].some(s=>Number.isInteger(s)&&!chosenSpecs.includes(s)))
    throw Error("目前專精與這個流派不同。請選擇相同專精，或用一鍵套用切換流派。");
  if (chosenSpecs.length >= 1) target.spec = chosenSpecs[0];
  if (chosenSpecs.length >= 2) target.secondarySpec = chosenSpecs[1];
  else delete target.secondarySpec;

  const proof=jobEntry.modes[mode]?.verifiedTalents;
  if(proof&&(!appendOnly||jobEntry.modes[mode]?.talentRevision)){
    for(const k of Object.keys(rawTalents))delete rawTalents[k];
    Object.assign(rawTalents,proof);
  }
  const incoming = { ...target, talents: rawTalents };
  const selection = ctx.talentSelection(incoming, chosenSpecs);
  const advanced = ctx.activeAdvancedTalents(incoming, chosenSpecs);
  const desired=attackPathMode(mode)?rightAttackPathRanks(ctx.talentsRegistry,rawTalents):rawTalents;
  if(appendOnly&&attackPathMode(mode)&&Object.keys(target.talents||{}).some(id=>leftAttackPath(ctx.talentsRegistry,ctx.talentsRegistry[id])))
    throw Error("目前含左側天賦，請使用一鍵套用改為右側攻擊分支。");
  const filteredEntries = Object.entries(desired).filter(([id, rank]) => {
    const t = ctx.talentsRegistry[id];
    return t && Number.isInteger(rank) && rank > 0 && (!t.advanced || advanced.has(t));
  });
  const validate = entries => ctx.validateTalents(entries, target.job, target.jobLevel, selection);
  const validatedTalents = appendOnly ? {...target.talents} : validate(filteredEntries);
  const spent = ranks => Object.entries(ranks ?? {}).reduce((n,[id,r]) =>
    n + (ctx.talentsRegistry[id]?.job === target.job ? r : 0),0);
  const before = spent(target.talents);
  // Advanced nodes can supply row requirements in the guide but are locked
  // before advancement. Spend within the selected branch, retrying the guide
  // after every point. The game's own rules check paths, ranks and budget.
  if (ctx.canRankTalent && spent(validatedTalents) < target.jobLevel) {
    const preferred = filteredEntries.map(([id])=>ctx.talentsRegistry[id])
      .filter(t=>t.job===target.job).sort((a,b)=>a.row-b.row);
    const alternatives = allNodes.filter(t=>t.job===target.job && !t.advanced &&
      (!jobEntry.modes[mode]?.talentRevision||desired[t.id])&&
      (!chosenSpecs.length || chosenSpecs.includes(t.branch))&&(!attackPathMode(mode)||!leftAttackPath(ctx.talentsRegistry,t)))
      .sort((a,b)=>Number(!!desired[b.id])-Number(!!desired[a.id]) ||
        b.row-a.row || a.col-b.col);
    const legal = t => (validatedTalents[t.id]??0)<t.maxRank &&
      ctx.canRankTalent(t,target.job,target.jobLevel,validatedTalents,selection);
    for(let used=spent(validatedTalents);used<target.jobLevel;used++){
      const node=preferred.find(t=>(validatedTalents[t.id]??0)<desired[t.id] && legal(t))
        ?? alternatives.find(legal);
      if(!node) break;
      validatedTalents[node.id]=(validatedTalents[node.id]??0)+1;
    }
    const checked=validate(Object.entries(validatedTalents));
    if(Object.entries(validatedTalents).some(([id,r])=>checked[id]!==r))
      throw Error("天賦未通過遊戲檢查，已取消配點。");
  }
  target.talents = validatedTalents;

  return {validatedTalents,before,after:spent(validatedTalents)};
}

import { skillDamageFactor, poisonDamageFactor, CHAIN_CRUSH_FINISHER } from "./standalone-skill-damage.js";
import { LOADOUT_JOBS, LOADOUT_SOURCE } from "./standalone-loadout-data.js";
import {PET_REFERENCE,PET_NAMES} from "./standalone-pet-selection.js";
import {FLOW_DUAL_WEAPON_IDS} from "./cloud-profile.js";
import "./standalone-verified-loadouts.js";
const VERIFIED_LOADOUTS=globalThis.RO_VERIFIED_LOADOUTS;
const VERIFIED_ALTERNATIVES={...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS};
const bossOptions=new Map();
for(const [path,row] of Object.entries(VERIFIED_ALTERNATIVES)){
  const [id,mode,value,extra]=path.split("/");
  if(mode!=="boss"||!value||extra||value==="custom"||!row?.gear?.weapon||row.focus!==row.deity)continue;
  const key=id+"/boss";
  if(!bossOptions.has(key))bossOptions.set(key,[]);
  bossOptions.get(key).push({value,row});
}
function professorAbyss(key,stage){return key==="professor/raid"&&(stage||"abyss_03")==="abyss_03"}
function measuredChoices(key,stage){
  if(key==="lord_knight/clear"&&VERIFIED_ALTERNATIVES[key+"/spear"])return [{value:"spear",row:VERIFIED_ALTERNATIVES[key+"/spear"]}];
  if(key.endsWith("/boss"))return bossOptions.get(key)||[];
  if(!key.endsWith("/raid")||key==="assassin_cross/raid")return [];
  const path=key+"/"+(stage||"abyss_03"),main=VERIFIED_LOADOUTS[path],clear=VERIFIED_LOADOUTS[key.split("/")[0]+"/clear"];
  if(!main)return [];
  return Object.entries(VERIFIED_ALTERNATIVES).flatMap(([p,row])=>{
    if(!p.startsWith(path+"/")||p.split("/").length!==4||!row?.gear?.armor?.cards?.includes(4386)||row.focus!==row.deity||row.focus===main.focus)return [];
    const value=p.split("/")[3];
    if(value==="clear-kit"&&row.focus!==clear?.focus)return [];
    if(value!=="clear-kit"&&!(key==="lord_knight/raid"&&value==="spear"&&row.weaponPlan==="spear")&&!(key==="champion/raid"&&value==="tiger"&&row.focus==="advanced_palm_strike")&&!(professorAbyss(key,stage)&&value==="advanced-original"&&row.focus==="advanced_soul_burn"))return [];
    return [{value,row}];
  });
}
function measuredSelection(ctx,key){
  const value=ctx.skillChoices?.[key],stage=ctx.raidStage||ctx.flowStage;
  // An old explicitly selected Abyss clear-kit is now the identical default.
  if(value==="clear-kit"&&professorAbyss(key,stage)&&VERIFIED_LOADOUTS["professor/raid/abyss_03"]?.focus==="heavens_drive")return {value:"",row:VERIFIED_LOADOUTS["professor/raid/abyss_03"]};
  return value&&measuredChoices(key,stage).find(x=>x.value===value);
}
function sameSkills(plan,row){
  return plan?.focus===row.focus&&plan.deity===row.deity&&plan.skills?.length===row.skills.length&&
    row.skills.every(id=>plan.skills.includes(id));
}

// Preserve the old exact Abyss plan across the narrow preference promotion.
function professorAbyssPriorChoice(key,stage,rec,plan){
  if(stage!=="abyss_03"||!professorAbyss(key,stage)||!rec||!plan||rec.skill!==plan.focus||rec.deity!==plan.deity)return null;
  const recorded={...rec,focus:rec.skill};
  const prior=measuredChoices(key,stage).find(x=>x.value==="advanced-original");
  if(prior&&sameSkills(recorded,prior.row)&&sameSkills(plan,prior.row))return prior;
  const main=VERIFIED_LOADOUTS["professor/raid/abyss_03"];
  if(rec.manualPick&&main?.focus==="heavens_drive"&&sameSkills(recorded,main)&&sameSkills(plan,main))return {value:"",row:main};
  return null;
}
const sniperBowIds=new Set([1701,1702,1704,1707,1708,1710,1711,1718,1722,1724,1734]);
const sniperBow=(ctx,id)=>sniperBowIds.has(id)&&(!ctx.itemsRegistry?.[id]?.wtype||ctx.itemsRegistry[id].wtype==="활");
import { buildSignature, readPref, trainingLearningEnabled, scoreParty, squadPanel, planTeam, kitModes, displayFlowLabel,raidRecord,raidReason } from "./play-tools.js";
import {beginLocalLearning,settleLocalLearning,holdLocalTrial,localLearningSummary,setLocalTrialEnabled,localPartyConfigKey,hasLocalPending,localAcceptedCard,abbeyRangeGemProfile,localRangeGemEvidence,localRangeGemTrial,recordRangeGemDecision,localGemEvidence,localGemTrial,recordGemDecision,localLeijiRecommendation,localLeijiHash,exactGemBuild,LOCAL_LEARNING_KEY} from "./standalone-local-learning.js";
export function holdLocalFlowTrial(hero,session,stage,diff,ruleset=""){
  if(!trainingLearningEnabled()&&!hasLocalPending(hero.id))return false;
  return holdLocalTrial(hero,session,stage,diff,undefined,localPartyConfigKey(readPref("squad."+hero.id,null)),ruleset);
}

const CUSTOM_KEY = "ro-survivors.loadout-custom.v1";
const RECENT_KEY = "ro-survivors.loadout-recent.v1";
const MAX_CUSTOM_LOADOUTS = 1;
export const SKILL_ZH = {
  advanced_concentration: "集中攻擊",
  bash: "狂擊",
  brandish_spear: "騎乘攻擊",
  cart_revolution: "手推車攻擊",
  double_strafe: "二連矢",
  envenom: "施毒",
  napalm: "心靈爆破",
  sand_attack: "噴砂",
  soul_strike: "聖靈召喚",
  spear_boomerang: "投擲長矛攻擊",
  bowling_bash: "怪物互擊",
  pierce: "連刺攻擊",
  grand_cross: "聖十字審判",
  holy_cross: "聖十字攻擊",
  storm_gust: "暴風雪",
  meteor_storm: "隕石術",
  heavens_drive: "崩裂術",
  earth_spike: "地震術",
  phantasmic_arrow: "幻影箭",
  advanced_sharpshot: "銳利射擊",
  beast_strafing: "動物猛擊",
  advanced_falcon_assault: "獵鷹突擊",
  arrow_vulcan: "奧義箭亂舞",
  advanced_tarot: "命運的塔羅牌",
  magnus_exorcismus: "十字驅魔攻擊",
  finger_offensive: "彈指神通",
  advanced_palm_strike: "猛虎硬爬山",
  asura_strike: "阿修羅霸凰拳",
  grimtooth: "無影之牙",
  sonic_blow: "音速投擲",
  venom_knife: "毒刃",
  enchant_poison: "塗毒",
  cloaking: "偽裝",
  hiding: "隱匿",
  concentration: "心神凝聚", arrow_shower: "箭雨", arrow_rain: "箭矢雨", shadowstep: "暗影步",
  crazy_uproar: "大聲吶喊", enlarge_weight: "負重量上升", endure: "霸體", hp_recovery: "快速回復",
  raid: "潛擊",
  back_stab: "背刺",
  axe_tornado: "戰斧颶風",
  mammonite: "金錢攻擊",
  acid_terror: "強酸攻擊",
  solar_burst: "太陽爆發",
  falling_star: "流星墜落",
  estin: "艾斯提",
  esma: "艾斯麻",
  huuma: "投擲風魔飛鏢",
  kunai: "苦無投擲",
  desperado: "亡命之徒",
  tracking: "百步穿楊",
  advanced_spiral: "螺旋擊刺",
  advanced_martyr: "捨命攻擊",
  advanced_napalm_vulcan: "念力連擊",
  advanced_soul_burn: "精神耗弱術",
  advanced_investigate: "浸透勁",
  advanced_soul_rend: "心靈震波",
  advanced_preserve: "自由保護",
  advanced_cart_termination: "手推車終結技",
  advanced_sphere_mine: "氣泡蟲召喚",
  advanced_acid_bomb: "強酸火煙瓶投擲",
  warmth_sun: "太陽的溫暖",
  auto_counter: "反擊",
  blitz_beat: "閃電衝擊",
  advanced_frost_joke: "冷笑話",
  advanced_scream: "驚聲尖叫",
  advanced_create_poison: "毒液製作",
  advanced_full_strip: "所有卸除",
  lightning_strike: "雷擊碎",
  rapid_shower: "五連擊",
  spread_attack: "火力全開",
  advanced_aura_blade: "靈氣劍",
  advanced_berserk: "狂怒之槍",
  advanced_parrying: "雙劍挌擋",
  spear_quicken: "長矛加速術",
  advanced_gospel: "聖音",
  advanced_defender: "光之盾",
  advanced_pressure: "神之威壓",
  advanced_magic_power: "魔力增幅",
  advanced_gravity: "重力原野",
  advanced_ganbantein: "咖般塔音",
  advanced_double_casting: "雙倍投擲",
  advanced_memorize: "速讀術",
  hindsight: "自動念咒",
  advanced_mind_breaker: "精神撼動",
  advanced_true_sight: "狙殺瞄準",
  detecting: "獵鷹尋敵",
  advanced_special_singer: "職人演奏家",
  advanced_marionette: "傀儡師的把戲",
  drum_battlefield: "戰鼓震天",
  advanced_mana_recharge: "魔力減免",
  advanced_gloria: "幸運之頌歌",
  advanced_lex_aeterna: "天使之怒",
  advanced_meditatio: "冥想",
  advanced_zen: "狂蓄氣",
  advanced_steel_body: "金剛不壞",
  fury: "爆氣",
  advanced_deadly_poison: "致命塗毒",
  advanced_katar_mastery: "高階拳刃修練",
  advanced_close_confine: "緊密的約束",
  advanced_reject_sword: "霸王魂",
  advanced_strip_armor: "卸除鎧甲",
  advanced_chase_walk: "暗影追蹤",
  advanced_overthrust_max: "凶砍最大值",
  advanced_weapon_refine: "武器精練",
  advanced_cart_boost: "手推車加速",
  advanced_cultivation: "植物栽培",
  advanced_berserk_pitcher: "菠色克投擲",
  call_homunculus: "生命體召喚",
  tornado_kick: "迴旋踢",
  counter_kick: "還擊踢",
  union: "太陽和月亮和星星的融合",
  heel_drop: "砸踢",
  sprint: "跑步",
  estun: "艾斯敦",
  kaizel: "凱易哲",
  shuriken: "投擲飛鏢",
  mirror_image: "幻影分身",
  flaming_petals: "火炎花",
  triple_action: "三連攻擊",
  ground_drift: "四面埋伏",
  advanced_chain_crush: "猛龍誇強",
  benedictio: "天使之賜福",
};
const SLOTS = ["weapon", "shield", "head_top", "head_mid", "head_low", "armor", "garment", "shoes", "acc1", "acc2"];
const SLOT_LABELS = {
  weapon: "武器",
  shield: "盾牌",
  head_top: "頭飾",
  head_mid: "頭中",
  head_low: "頭下",
  armor: "鎧甲",
  garment: "披風",
  shoes: "鞋子",
  acc1: "飾品1",
  acc2: "飾品2",
};
const ITEM_SLOT = { acc1: "acc", acc2: "acc" };
const SLOT_COMPOUND = {
  weapon: "weapon",
  shield: "shield",
  head_top: "headgear",
  head_mid: "headgear",
  head_low: "headgear",
  armor: "armor",
  garment: "garment",
  shoes: "shoes",
  acc1: "accessory",
  acc2: "accessory",
};
const expectedCardCompound = (ctx, slot, item) =>
  slot === "shield" && ctx.itemsRegistry?.[item?.itemId]?.slot === "weapon"
    ? "weapon"
    : SLOT_COMPOUND[slot];
const STAT_AFFIXES = new Set(["str", "agi", "vit", "int", "dex", "luk"]);

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function recommendedPetsForMode(jobEntry, mode, petCatalog = [], ownedPets = {}, petName = id => id, petEffects = () => [], petScore = () => 0, options = {}) {
  const recommendation=PET_REFERENCE[options.referenceKey];
  if(recommendation){
    const catalog=Array.isArray(petCatalog)?petCatalog:Object.values(petCatalog??{});
    const refs=[recommendation.first,recommendation.output,recommendation.survival,recommendation.movement,recommendation.heal].filter(Boolean);
    const ids=[...new Set(refs)];
    const pets=ids.filter(id=>catalog.some(p=>p.id===id)).map(id=>({id,name:PET_NAMES[id]??petName(id),owned:!!ownedPets?.[id],effects:petEffects(id),reason:id===recommendation.first?"原生面板首選":id===recommendation.output?"純輸出備選":id===recommendation.survival?"續航備選":id===recommendation.heal?"團補備選":"移動冷卻備選"}));
    return {text:pets.map(p=>p.name+"（"+p.reason+"）").join("｜"),source:"V2.17.1 全寵物各流派模型",reason:"滿親密參考；實際套用依完整機體及已擁有寵物重新排序",pets,budget:"依實際親密和飾品比較所有已擁有寵物",budgetPets:[]};
  }
  const guide = jobEntry?.petGuide ?? {};
  const text = mode === "clear" ? guide.clear : guide.boss;
  const source = mode === "clear" ? "攻略清圖／跑圖推薦" : mode === "raid" ? "攻略打王／大型遠征推薦（同職業通用說明）" : "攻略打王推薦（同職業通用說明）";
  const catalog = Array.isArray(petCatalog) ? petCatalog : Object.values(petCatalog ?? {});
  const match = value => catalog.map(pet => ({ id: pet.id, name: String(petName(pet.id) ?? pet.id) }))
    .filter(pet => pet.id && pet.name && value?.includes(pet.name))
    .map(pet => ({ ...pet, owned: Boolean(ownedPets?.[pet.id]) }));
  const pets = match(text);
  const budgetPets = match(guide.budget);
  const spec = jobEntry?.modes?.[mode];
  const tank = mode === "raid" && Boolean(spec?.squad?.selfStance);
  const rules = tank
    ? [[/\b(hp|health|armor|defen[cs]e|heal|regen|reduction)\b|生命|護甲|防禦|減傷|回復|回血/i,4,"生存／續航"],[/\b(damage|atk|crit|cooldown)\b|傷害|攻擊|暴擊|冷卻/i,1,"輸出"]]
    : mode === "clear"
      ? [[/\b(area|aoe)\b|範圍/i,3,"範圍清怪"],[/\b(move|speed)\b|移速|移動速度/i,3,"移動效率"],[/\b(cooldown|haste)\b|冷卻|攻速/i,2,"技能循環"],[/\b(damage|atk)\b|傷害|攻擊/i,1,"清怪輸出"]]
        : [[/\b(damage|atk)\b|傷害|攻擊/i,3,"首領傷害"],[/\b(crit|critical)\b|暴擊/i,2,"暴擊"],[/\b(cooldown|haste|skill)\b|冷卻|技能/i,1,"技能循環"],[/\b(hp|health|armor|heal|regen|reduction)\b|生命|護甲|防禦|減傷|回復|回血/i,1,"生存"]];
  const ctxPetEffects = id => {
    try { return (petEffects?.(id) ?? []).map(String); } catch { return []; }
  };
  const explain = list => list.map((pet,guideOrder) => {
    const effects = ctxPetEffects(pet.id);
    const matched = rules.filter(([pattern]) => effects.some(effect => pattern.test(effect)));
    const score = matched.reduce((sum,[,weight])=>sum+weight,0);
    const gameScore = Number(petScore?.(pet.id,jobEntry?.id)) || 0;
    return { ...pet, effects, score, gameScore, guideOrder,
      reason: matched.map(([, ,label])=>label).join("＋") || (mode === "raid" && tank ? "依攻略主坦用途" : "依攻略用途首選") };
  });
  const sortByEffect = list => explain(list).sort((a,b)=>b.score-a.score||b.gameScore-a.gameScore||a.guideOrder-b.guideOrder);
  return { text: text || "", source, reason: guide.note || "", pets: sortByEffect(pets), budget: guide.budget || "", budgetPets: sortByEffect(budgetPets) };
}

export function applyRecommendedPet(ctx, target, petId) {
  if (!target || !petId) return false;
  const catalog = Array.isArray(ctx.petCatalog) ? ctx.petCatalog : Object.values(ctx.petCatalog ?? {});
  if (!catalog.some(pet => pet.id === petId) || !ctx.readPets?.()?.pets?.[petId]) return false;
  return ctx.applyPet?.(target, petId) === true;
}

export function autoSwitchRecommendedPet(ctx, jobEntry, mode, target, spec=jobEntry?.modes?.[mode]) {
  if (!ctx || !jobEntry || !target || typeof ctx.applyPet !== "function") return null;
  const ownedMap = ctx.readPets?.()?.pets;
  if (!ownedMap) return null;
  const rec = recommendedPetsForMode(jobEntry, mode, ctx.petCatalog, ownedMap, ctx.petName, ctx.petEffects, ctx.petScore,{referenceKey:typeof ctx.rankPets==="function"?petReferenceKey(ctx,jobEntry,mode,spec):null});
  let pick;
  if(typeof ctx.rankPets==="function"){
    try{const r=ctx.rankPets(target,{focus:spec?.skill,skills:spec?.skillIds??[],deity:spec?.deity??spec?.skill},mode);const id=r?.chosen?.id;if(id&&ownedMap[id])pick={id,name:PET_NAMES[id]??ctx.petName(id)};}catch{}
    if(!pick)return {switched:false,reason:"unverified"};
  }else pick=rec.pets.find(p => p.owned) || rec.budgetPets.find(p => p.owned);
  if (!pick) return { switched: false, reason: "unowned", suggested: rec.pets[0]?.name || rec.budgetPets[0]?.name || "" };
  if (target.pet === pick.id) return { switched: false, already: true, petId: pick.id, name: pick.name };
  const previousPet = target.pet;
  if (!applyRecommendedPet(ctx, target, pick.id)) return { switched: false, reason: "failed", petId: pick.id, name: pick.name };
  return { switched: true, petId: pick.id, name: pick.name, previousPet };
}

export function slotSkills(spec, slot) {
  if(spec.slotAffixes?.[slot])return spec.slotAffixes[slot];
  if (slot === "weapon" && spec.weaponSkills?.length) return spec.weaponSkills;
  return spec.gearSkills?.length ? spec.gearSkills : [spec.gearSkill];
}

function affixId(af) {
  if (af.stat === "basic") return "basic";
  if (af.stat === "skill" && af.skill !== "basic") return canonicalSkill(af.skill);
}

// Extended recipes available only in the custom catalog as of upstream 342496a5.
// This filter is limited to built-in suggestions, including alternate affixes.
const customOnlyRecipes = new Set([
  "huuma", "kunai", "shuriken", "lightning_strike", "tracking", "desperado",
  "spread_attack", "triple_action", "tornado_kick", "heel_drop"
]);
const bodySlots=["armor","garment","shoes"];
export function waveBodyPolicy(mode,job,history,stage,party){
  if(!["clear","raid"].includes(mode)||job==="paladin")return null;
  const n=history?.n||0, trained=n>=3&&(!stage||!history.stage||history.stage===stage);
  const risk=trained&&(history.style==="防禦"||Math.max(history.deaths||0,history.revives||0)>=n*.5);
  const stable=trained&&history.survivalEvidence!==false&&!risk&&!history.deaths&&!history.revives;
  const slow=trained&&!!history.waveSlow;
  const support=party?.members?.some(m=>["heal","tank","cover"].includes(m.role));
  return {risk,stable,slow,guard:risk?(stage==="abyss_03"?4099:4299):0,
    move:mode==="raid"?1.4:1.3,life:risk?1:stable?(support?.12:.22):.48};
}
export function raidBlue(pair,slot,mode,job,history){
  if(mode!=="raid"||history?.n<3||history?.style!=="防禦"||!pair.includes("b.hp.4"))return pair;
  // Conversion still passes through the actual post-card DR cap in both paths.
  if(slot==="armor"&&job==="star_gladiator"||slot==="garment"&&job!=="star_gladiator"&&history.rx?.[3]>=2){
    const copy=pair.slice();copy[copy.indexOf("b.hp.4")]="b.dr.4";return copy;
  }
  return pair;
}
const waveCards=[4331,4225,4418,4297,4145,4175];
const abbeyWeaponIds=[4147,4121,4305,4137,4140,4126,4440];
// Match isRangedPhysicalSkill in the game, including the Taekwon exceptions.
export function waveRanged(id,tags){
  return !!tags?.includes("physical")&&!["melee","magic","hybrid"].some(t=>tags.includes(t))&&
    !["tornado_kick","heel_drop","roundhouse","counter_kick"].includes(id);
}
// Share the inventory across both hands, comparing multisets rather than
// socket permutations. Keep leech, unique magic cards and procs in place.
const waveWeaponIds=[4147,4305,4121,4155,4246,4140,4126,4137,4318];
export function waveWeaponPlans(n,{physicalShare,ranged,raid,pressure,slow,necromancer=false}){
  const plans=new Map();
  const add=row=>plans.set(row.slice().sort().join(),row);
  const pool=[4147,4121,4155,4246,...(necromancer?[4440]:[])];
  if(physicalShare>0)pool.push(4305);
  for(const id of pool)for(const count of [1,2,3,n]){
    if(count<=n)add(Array(count).fill(4147).concat(Array(n-count).fill(id)));
  }
  const main=physicalShare>0&&!ranged?4305:4121;
  if(n>=3)for(const id of pool)add([4147,4147,...Array(n-3).fill(main),id]);
  if(raid&&n>=2&&physicalShare>0&&!slow)for(const id of [4140,4126]){
    const row=[4147,...Array(n-2).fill(main),id];
    if(n>=4)row[1]=4147;
    add(row);
    if(pressure&&n>=4)add([...row.slice(0,-2),id,id]);
  }
  return [...plans.values()];
}
const skillGemSlots=new Set(["weapon","shield","acc1","acc2"]);
const nativeJewelCatalog=catalog=>catalog?.official??catalog;
function focusRecipe(catalog,id){
  // The production catalog exposes the exact native table. Test fixtures that
  // lack it must not accidentally promote one of the ten custom-only recipes.
  if(!catalog?.official&&customOnlyRecipes.has(id))return null;
  return nativeJewelCatalog(catalog)?.lookup?.(id);
}
function greenSkillPair(spec){
  const valid=(spec?.gemPrimaryStats||spec?.primaryStats||[]).filter(k=>["str","agi","vit","int","dex","luk"].includes(k));
  const [a="vit",b=a]=valid;
  return ["g."+a+".4","g."+b+".4"];
}
function recordedFocusPair(spec,mode,slot,recipe){
  const pair=spec?.testedJewels?.[slot]??spec?.recommendedJewels?.[slot];
  if(!Array.isArray(pair)||pair.length!==2)return null;
  // Only a deliberate, still-current utility recommendation may survive a
  // learned policy. Historical foreign skill gems never survive a focus change.
  if(!slot.startsWith("acc")||!pair.every(k=>{
    const [color,id,util,grade]=String(k).split(".");
    return color==="y"&&id===spec.skill&&grade==="4"&&recipe?.utils?.includes(util)&&
      (mode!=="boss"&&!spec.cooldownOnly||util==="haste"||!recipe?.utils?.includes("haste"));
  }))return null;
  return pair.slice();
}
export function focusJewelsForSlot(spec,mode,slot,catalog,hero=null,{preferHaste=false,forceDefault=false}={}){
  const id=spec?.skill,red=slot==="weapon"||slot==="shield",native=nativeJewelCatalog(catalog);
  const recipe=id&&spec.skillIds?.includes(id)?focusRecipe(catalog,id):null;
  const allowed=gem=>!hero||(!native?.canCraft||native.canCraft(hero,gem))&&(!native?.canUse||native.canUse(hero,gem));
  if(red){
    if(recipe?.dmg&&allowed({color:"r",what:id}))return Array(2).fill("r."+id+".4");
    return greenSkillPair(spec);
  }
  if(!recipe?.utils?.length)return greenSkillPair(spec);
  const legal=util=>recipe.utils.includes(util)&&allowed({color:"y",what:id,util});
  const keep=!forceDefault&&!preferHaste&&recordedFocusPair(spec,mode,slot,recipe);
  if(keep&&keep.every(k=>legal(k.split(".")[2])))return keep;
  const want=slot==="acc2"&&mode!=="boss"&&!spec.cooldownOnly&&!preferHaste?["area","haste","reach","duration","pierce"]:["haste","area","reach","duration","pierce"];
  const util=want.find(legal);
  return util?Array(2).fill("y."+id+"."+util+".4"):greenSkillPair(spec);
}
export function alignFocusJewels(ctx,hero,spec,mode,history){
  if(!spec?.skill||!spec.skillIds?.includes(spec.skill)||!ctx.skillJewels?.lookup)return spec;
  const actualPower=skillPower(ctx,spec.skill);
  const gemPrimaryStats=spec.skill==="advanced_martyr"?["vit"]:wavePowerStats[actualPower]||spec.primaryStats;
  spec={...spec,gemPrimaryStats};
  if(spec.verifiedGear&&Object.values(spec.verifiedGear).every(it=>it.jewels.every(k=>!ctx.parseJewel||ctx.parseJewel(k)))){
    // A hand-picked focus may supersede the full-kit skill. Only replace
    // named gems, keeping the original primary-stat sockets and proof intact.
    const testedJewels=Object.fromEntries(Object.entries(spec.verifiedGear).map(([slot,it])=>{
      let pair=it.jewels.slice();
      if(skillGemSlots.has(slot)&&(spec.verifiedFocus&&spec.verifiedFocus!==spec.skill||pair.some(key=>{
        if(!/^[ry]\./.test(key))return false;const gem=ctx.parseJewel?.(key),native=ctx.skillJewels?.official;
        return key.split(".")[1]!==spec.skill||native&&hero&&(!gem||!native.canCraft(hero,gem)||!native.canUse(hero,gem));
      }))){
        pair=focusJewelsForSlot(spec,mode,slot,ctx.skillJewels,hero,{forceDefault:true,preferHaste:true});
      }
      return [slot,pair];
    }));
    return {...spec,focusGemAligned:spec.skill+"/"+mode,testedJewels};
  }
  // Fallback stats follow the real selected attack even when a manually chosen skill differs.
  const saturated=history?.n>=3&&ctx.stats?.(hero)?.areaMult>=1.85&&history.style==="攻擊"&&!history.waveSlow&&
    !(history.revives>0)&&(ctx.stats?.(hero)?.haste??Infinity)<1;
  const gems={...spec.testedJewels},tuned={...spec.calibration?.tuned};
  for(const slot of skillGemSlots){
    if(!spec.gear?.[slot]?.length||slot==="shield"&&spec.twoHand)continue;
    const forceDefault=true,preferHaste=slot.startsWith("acc")&&(mode==="boss"||spec.cooldownOnly&&!history?.waveSlow||saturated);
    const pair=focusJewelsForSlot(spec,mode,slot,ctx.skillJewels,hero,{preferHaste,forceDefault});
    // Engine parser, not string shape alone, is the final source of legality.
    gems[slot]=pair.every(k=>!ctx.parseJewel||ctx.parseJewel(k))?pair:greenSkillPair(spec);
    delete tuned[slot];
  }
  return {...spec,focusGemAligned:spec.skill+"/"+mode,testedJewels:gems,...(spec.calibration?{calibration:{...spec.calibration,tuned}}:{})};
}
export function waveRed(ctx,hero,spec,mode){
  if(mode!=="raid"&&mode!=="clear")return spec;
  return alignFocusJewels(ctx,hero,spec,mode);
}
export function waveYellow(ctx,hero,spec,mode,history){
  return alignFocusJewels(ctx,hero,spec,mode,history);
}
function sameSkillGem(actual,want){
  return typeof actual==="string"&&typeof want==="string"&&actual.slice(0,-1)===want.slice(0,-1);
}
export function reconcileFocusSockets(ctx,hero,spec,mode,stock,take){
  if(!ctx.skillJewels?.official||!spec.skillIds?.includes(spec.skill))return {changed:0,missing:[]};
  let changed=0;const missing=[],holes=[];
  const native=ctx.skillJewels.official,attrs=new Set(spec.gemPrimaryStats||spec.primaryStats||[]);
  const isLegal=(key,want)=>{
    if(!key||ctx.parseJewel&&!ctx.parseJewel(key))return false;
    if(!/^[ry]\./.test(key))return spec.verifiedGear?sameSkillGem(key,want):want?.startsWith("g.")&&key.startsWith("g.")&&attrs.has(key.split(".")[1]);
    if(!sameSkillGem(key,want))return false;
    const [color,what,util]=key.split(".");
    const gem={color,what,...(color==="y"?{util}:{})};
    return native.canCraft(hero,gem)&&native.canUse(hero,gem);
  };
  // Release all incompatible occupied gems into the same draft stock first.
  // A correct gem already worn elsewhere can then fill the intended slot.
  for(const slot of skillGemSlots){
    const uid=hero.equipped?.[slot],i=hero.inventory?.findIndex(x=>x.uid===uid),item=hero.inventory?.[i];
    if(!item||!spec.gear?.[slot]?.length||slot==="shield"&&spec.twoHand)continue;
    const desired=recommendedJewelsForSlot(spec,mode,slot,ctx.skillJewels),n=ctx.jewelHoles?.(item.tier,item.quality)||0;
    const row=(item.jewels||[]).slice(),copy={...item,jewels:row};
    for(let k=0;k<n;k++){
      const current=row[k],want=desired[k];
      if(!want||isLegal(current,want))continue;
      if(gemLocked(item)){missing.push((SLOT_LABELS[slot]||slot)+" "+want+"（寶石已鎖定）");continue;}
      if(current)stock[current]=(stock[current]||0)+1;
      row[k]=null;holes.push({row,k,current,want,slot});
    }
    if(row.some((k,n)=>k!==item.jewels?.[n])||holes.some(h=>h.row===row))hero.inventory[i]=copy;
  }
  for(const {row,k,current,want,slot} of holes){
    let replacement=take(want);
    if(!replacement||!isLegal(replacement,want)){
      if(replacement)stock[replacement]=(stock[replacement]||0)+1;
      // An occupied incompatible socket must not be silently committed. The
      // caller discards the entire private draft and retains its prior plan.
      if(current||spec.verifiedGear)missing.push((SLOT_LABELS[slot]||slot)+" "+want);
      continue;
    }
    row[k]=replacement;changed++;
  }
  return {changed,missing};
}
export function recommendedJewelsForSlot(spec, mode, slot, skillJewels, gearSkillOverride) {
  // For a bound flow, all named skill gems follow the actual focus. Affixes can
  // legally enhance a different active skill when the focus has no affix pool.
  if(spec?.verifiedGear?.[slot]){
    const aligned=spec.focusGemAligned===spec.skill+"/"+mode&&spec.testedJewels?.[slot];
    const pair=(aligned||spec.verifiedGear[slot].jewels).slice();
    const move=spec.gemTrial;
    if(move?.slot===slot)pair[move.i]=move.key;
    return pair;
  }
  if(spec?.skillIds&&skillGemSlots.has(slot)){
    const aligned=spec.focusGemAligned===spec.skill+"/"+mode&&spec.testedJewels?.[slot];
    if(aligned?.length===2&&aligned.every(k=>{
      const [color,id,util,grade]=String(k).split(".");
      if(color==="g")return (spec.gemPrimaryStats||spec.primaryStats||[]).includes(id);
      if(id!==spec.skill||color!==(slot==="weapon"||slot==="shield"?"r":"y"))return false;
      const recipe=focusRecipe(skillJewels,id);
      return !skillJewels?.lookup||(color==="r"?!!recipe?.dmg:!!recipe?.utils?.includes(util)&&grade==="4");
    }))return [...aligned];
    if(skillJewels?.lookup)return focusJewelsForSlot(spec,mode,slot,skillJewels);
    // Static/isolated previews use the audited generated preset when the live
    // catalog is unavailable. Never manufacture a custom-only skill recipe.
    const pair=spec?.testedJewels?.[slot]??spec?.recommendedJewels?.[slot];
    if(pair?.length===2&&pair.every(k=>!/^([ry])\./.test(k)||k.split(".")[1]===spec.skill&&!customOnlyRecipes.has(spec.skill)))return [...pair];
    return greenSkillPair(spec);
  }
  const pair = spec?.testedJewels?.[slot] ?? spec?.recommendedJewels?.[slot];
  if (pair?.length === 2) return [...pair];
  // Unbound legacy helper callers do not select a full skill module.
  const affix=gearSkillOverride||spec?.gearSkill||spec?.skill;
  const skill=affix==="basic"?spec?.skill:affix;
  if((slot==="weapon"||slot==="shield")&&skill){
    return skillJewels?.lookup?.(skill)?.dmg?Array(2).fill("r."+skill+".4"):[];
  }
  if((slot==="acc1"||slot==="acc2")&&skill){
    const utils=skillJewels?.lookup?.(skill)?.utils??[];
    const picked=["haste","area","reach","duration","pierce"].filter(k=>utils.includes(k));
    return picked.length?Array(2).fill("y."+skill+"."+(picked[slot==="acc1"?0:1]??picked[0])+".4"):[];
  }
  if(["head_top","head_mid","head_low"].includes(slot))return mode==="clear"?["o.cd.4","o.area.4"]:["o.cd.4","o.critDmg.4"];
  if(["armor","garment","shoes"].includes(slot))return ["b.dr.4","b.hp.4"];
  return [];
}

export function visibleCustomSlotCount() {
  return MAX_CUSTOM_LOADOUTS;
}

export function readRecentLoadouts(ctx) {
  try {
    const key=ctx.keyFor?.(RECENT_KEY) ?? RECENT_KEY;
    const raw=(ctx.storage ?? globalThis.localStorage)?.getItem(key);
    const value=raw?JSON.parse(raw):[];
    return Array.isArray(value)?value.filter(x=>x&&(x.kind!=="apply-custom"||Number(x.slot)===0)&&x.mode!=='hybrid'&&typeof x.job==="string"&&["apply-builtin","apply-custom"].includes(x.kind)).slice(0,8):[];
  } catch { return []; }
}

// Recent entries are explicit selector recipes, not frozen equipment snapshots.
// Legacy rows never recorded a choice, so they remain clearly generic shortcuts.
export function recentFlowSelection(ctx,hero,job,mode){
  const key=job+"/"+mode,wkey=weaponKey(hero,job,mode),copy=x=>x==null?null:structuredClone(x);
  return {hero:hero.id,choice:ctx.skillChoices?.[key]??"",extra:ctx.extraChoices?.[key]??"",
    custom:copy(ctx.raidCustom?.[key]),weapon:ctx.pendingWeapons?.[wkey]??savedWeapon(ctx,wkey),
    hands:job==="assassin_cross"&&mode==="raid"?raidWeapon(ctx,hero):null,
    stage:mode==="raid"?ctx.raidStage??null:null};
}
export function restoreRecentFlowSelection(ctx,hero,entry){
  const q=entry?.selection,key=entry?.job+"/"+entry?.mode;
  if(!q||q.hero!==hero.id||typeof q.choice!=="string"||typeof q.extra!=="string"||typeof q.weapon!=="string"||
    (entry.mode==="raid"&&q.stage&&!ctx.floorRaids?.some(r=>r.id===q.stage)))return false;
  ctx.skillChoices[key]=q.choice;ctx.extraChoices[key]=q.extra;
  if(q.custom)ctx.raidCustom[key]=structuredClone(q.custom);else delete ctx.raidCustom[key];
  ctx.pendingWeapons[weaponKey(hero,entry.job,entry.mode)]=q.weapon;
  if(entry.mode==="raid"){ctx.raidStage=q.stage??undefined;delete ctx.cardSelections[key];}
  if(entry.job==="assassin_cross"&&entry.mode==="raid")ctx.raidWeapon=q.hands??"auto";
  return true;
}
export function rememberRecentLoadout(ctx, item) {
  try {
    const key=ctx.keyFor?.(RECENT_KEY) ?? RECENT_KEY;
    const next=[item,...readRecentLoadouts(ctx).filter(x=>!(x.job===item.job&&x.kind===item.kind&&x.mode===item.mode&&x.slot===item.slot&&(item.kind!=="apply-builtin"||JSON.stringify(x.selection??{stage:x.raidStage??null})===JSON.stringify(item.selection??{stage:item.raidStage??null}))))].slice(0,8);
    (ctx.storage ?? globalThis.localStorage)?.setItem(key,JSON.stringify(next));
  } catch {}
}

export function resolveLoadoutJobId(character) {
  if (!character) return null;
  if (character.job === "bard") return character.look?.gender === "f" ? "gypsy" : "clown";
  if (character.advancedJob && LOADOUT_JOBS.some(j => j.id === character.advancedJob)) return character.advancedJob;
  const byBase = LOADOUT_JOBS.find(j => j.baseJob === character.job);
  return byBase ? byBase.id : null;
}

export function readCustomStore(ctx) {
  const accountStore = ctx.readAccount?.()?.customLoadouts;
  let store = null;
  if (accountStore && typeof accountStore === "object" && !Array.isArray(accountStore)) {
    store = accountStore;
  } else {
    try {
      const raw = ctx.storage.getItem(ctx.keyFor(CUSTOM_KEY));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) store = parsed;
      }
    } catch {}
  }
  // Opening the NPC must never migrate or overwrite either preset slot.
  return structuredClone(store ?? {});
}

async function writeCustomStore(ctx, data) {
  if(ctx.beginLoadout){
    await withLoadoutDraft(ctx,ctx.hero,(safe,hero)=>{
      safe.saveCharacterWithStash(hero,{...safe.readAccount(),customLoadouts:data});
      return true;
    });
    try{ctx.storage.setItem(ctx.keyFor(CUSTOM_KEY),JSON.stringify(data))}
    catch(error){console.warn("自訂配裝已存入倉庫，本機快取未更新",error)}
    globalThis.window?.dispatchEvent?.(new Event("ro-loadout-updated"));
    return;
  }
  try {
    ctx.storage.setItem(ctx.keyFor(CUSTOM_KEY), JSON.stringify(data));
    globalThis.window?.dispatchEvent?.(new Event("ro-loadout-updated"));
  } catch {}
  if (ctx.readAccount && ctx.writeAccount) {
    const acc = ctx.readAccount();
    ctx.writeAccount({ ...acc, customLoadouts: data });
  } else {
    ctx.notifyCloudCheckpoint?.();
  }
}

// Work on a private stash until character and account are saved together.
// Compare complete two-socket groups on a draft, without spending materials.
// Keep the first DEX pair and the ninja raid VIT pair as the build's anchors.
function planGreen(ctx, target, holes, stock, mode, spec, history) {
  const defaults=holes.map(h=>h.want);
  // A native recipe does not exist for these selected attacks. Green fallback
  // sockets are anchored to the actual attack family, not the old guide's stats.
  if(spec.gemPrimaryStats?.length)return defaults;
  const draft={...target,inventory:target.inventory.slice()};
  const groups=new Map();
  for(const h of holes){
    if(!groups.has(h.item)){
      const index=target.inventory.indexOf(h.item);
      const item={...h.item,jewels:h.item.jewels.slice()};
      draft.inventory[index]=item;
      groups.set(h.item,{item,indices:[],stat:h.want.split(".")[1]});
    }
    groups.get(h.item).indices.push(h.i);
  }
  const stats=[...new Set([...(spec.primaryStats||[]),...(spec.secondaryStats||[])])];
  const tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
  const power=(mode!=="boss"?spec.wavePower??skillPower(ctx,spec.skill):null)??(spec.skill==="advanced_acid_bomb"?"powerHybrid":tags.includes("hybrid")?"powerHybrid":tags.includes("magic")||(!tags.length&&stats[0]==="int")?"powerMagic":
    tags.includes("melee")||stats[0]==="str"?"powerMelee":"powerRanged");
  let anchored=false;
  const slots=[...groups.values()];
  for(const group of slots){
    const stat=group.stat;
    group.options=[stat];
    if(stat==="vit"&&history?.style==="防禦")continue;
    if(slots.length>1&&spec.primaryStats.includes(stat)&&!anchored){anchored=true;continue;}
    group.options=[...new Set([...spec.primaryStats,...stats,stat])].slice(0,4);
  }
  let best=-Infinity,plan=defaults;
  function evaluate(index){
    if(index<slots.length){
      for(const type of slots[index].options){
        slots[index].type=type;
        evaluate(index+1);
      }
      return;
    }
    const used={},keys=[];
    let missing=0;
    for(const {item,indices,type} of slots)for(const i of indices){
      const prefix="g."+type+".";
      const key=[4,3,2,1,0].map(q=>prefix+q).find(k=>(stock[k]||0)>(used[k]||0));
      if(key)used[key]=(used[key]||0)+1;
      else missing++;
      item.jewels[i]=key||prefix+"0";
      keys.push(prefix+"4");
    }
    const s=ctx.stats(draft);
    if(![attackPower(s||{},power),s?.critChance,s?.critMult,s?.haste].every(Number.isFinite))return;
    const crit=expectedCrit(s,s.critChance,s.critMult,usesMastery(ctx,spec));
    const evade=Math.max(0,Math.min(.5,s.flee||0));
    const survival=mode==="raid"?0:scoringProfile(mode,activeParty(target,mode,ctx),history).life*.55;
    const score=attackPower(s,power)*Math.exp(waveBackupScore(s,spec))*Math.pow(Math.max(1,s.maxHp||1),survival)*crit*(1+Math.max(0,s.haste))*Math.pow(1-evade,-survival);
    if(!Number.isFinite(score)||score<=0)return;
    // Prioritize available stock. Ties keep the published slot order.
    const rank=Math.log(score)-(ctx.legendaryOnly&&ctx.isOwner&&ctx.loadoutJeweler&&readPref("autoLegendary",true) ? .015 : 100)*missing;
    if(rank>best+1e-10){best=rank;plan=keys;}
  }
  evaluate(0);
  return plan;
}

const verifiedDualIds=new Set(FLOW_DUAL_WEAPON_IDS);
const verifiedKatarIds=new Set([1250,1254,1256,1258,1261,1262,1265]);
const venomSpec=spec=>spec?.skill==="venom_knife"&&verifiedDualIds.has(spec?.gear?.shield?.[0])||
  spec?.gearSkill==="venom_knife"&&verifiedDualIds.has(spec?.gear?.shield?.[0]);
const critGem=(key,spec)=>key==="o.crit.4"||key==="o.critDmg.4"||(key==="o.area.4"&&venomSpec(spec));
// At most six head sockets. For a fixed split, the highest qualities dominate.
// K5 already applies the weapon multiplier. Only scale additional chance.
function expectedCrit(stats, chance, mult, mastery) {
  const base=Math.min(1,chance);
  if(stats.critChanceScale!==2 || !mastery)return 1+base*(mult-1);
  // Advanced Katar Mastery: half uptime at base cooldown (8s/16s).
  const active=Math.min(1,chance+.08*stats.critChanceScale);
  return .5*(1+base*(mult-1))+.5*1.12*(1+active*(mult-1));
}
function usesMastery(ctx,spec){
  return (ctx.session?.plan?.skills??spec.skillIds??[]).includes("advanced_katar_mastery");
}
// Rank complete sets with the same coverage weight as the clear card planner.
// Area benefits splash, not direct knife damage. No Katar doubling or mastery.
export function venomOrange(stats,stock,size,allowCraft=false,areaWeight=.32){
  const pool=type=>{
    const key="o."+type+".4";
    const count=Math.min(size,Math.max(0,stock[key]||0));
    return Array.from({length:allowCraft?size:count},(_,i)=>({key,missing:i>=count}));
  };
  const rate=pool("crit"),damage=pool("critDmg"),area=pool("area");
  const total=Math.min(size,rate.length+damage.length+area.length);
  let best;
  for(let r=0;r<=Math.min(total,rate.length);r++)for(let d=0;d<=Math.min(total-r,damage.length);d++){
    const a=total-r-d;if(a>area.length)continue;
    const gems=[...rate.slice(0,r),...damage.slice(0,d),...area.slice(0,a)];
    const cost=gems.filter(x=>x.missing).length;
    const score=(1+Math.min(1,stats.critChance+.03*r)*(stats.critMult+.15*d-1))*Math.pow((stats.areaMult??1)+.09*a,areaWeight);
    if(!best||cost<best.cost||cost===best.cost&&score>best.score+1e-10)best={score,cost,gems};
  }
  return best.gems;
}
function chooseOrange(stats, stock, size, allowCraft, mastery=false, venom=false,areaWeight=.32) {
  if(venom)return venomOrange(stats,stock,size,allowCraft,areaWeight);
  const values = {crit:[.01,.015,.02,.025,.03],critDmg:[.05,.06,.075,.10,.15]};
  const pool = type => {
    const result = [];
    for (let q=4;q>=0;q--) {
      const key="o."+type+"."+q;
      for(let i=0;i<stock[key] && result.length<size;i++)
        result.push({key,value:values[type][q]});
    }
    // Estimate missing gems at minimum quality. Recompute after each actual craft.
    if (allowCraft) while(result.length<size)
      result.push({key:"o."+type+".4",value:values[type][0],missing:true});
    return result;
  };
  const rate=pool("crit"), damage=pool("critDmg");
  let best=null;
  for(let n=0;n<=Math.min(size,rate.length);n++){
    const chance=rate.slice(0,n).reduce((v,g)=>v+g.value*(stats.critChanceScale||1),stats.critChance);
    const mult=damage.slice(0,size-n).reduce((v,g)=>v+g.value,stats.critMult);
    const score=expectedCrit(stats,chance,mult,mastery);
    const gems=rate.slice(0,n).concat(damage.slice(0,size-n));
    const cost=gems.filter(g=>g.missing).length;
    if(!best || score>best.score+1e-10 ||
       (Math.abs(score-best.score)<1e-10 && cost<best.cost))
      best={score,cost,gems};
    if(chance>=1-1e-10)break;
  }
  return best.gems;
}

function legendaryStock(stock){
  return Object.fromEntries(Object.entries(stock).filter(([key])=>key.endsWith(".4")));
}
function rememberJewels(ctx,target){
  if(!ctx.legendaryOnly)return ()=>{};
  const equipped=new Set(Object.values(target.equipped));
  const saved=target.inventory.filter(x=>equipped.has(x.uid)).map(item=>[item,[...(item.jewels||[])]]);
  return stock=>{
    for(const [item,keys] of saved)keys.forEach((k,i)=>{
      if(k && !item.jewels[i] && stock[k]>0 && i<ctx.jewelHoles(item.tier,item.quality)){
        stock[k]--;item.jewels[i]=k;
      }
    });
  };
}
function jewelSupply(ctx,target,stock,crafted,missing) {
  const account = { ...stock, jewels:{ ...stock.jewels } };
  const jeweler = ctx.loadoutJeweler?.(() => account, next => {
    Object.assign(account.jewels,next.jewels);
    account.dust=next.dust;
    account.kafra=next.kafra;
  },...(ctx.nativeDraftJeweler===true?[target]:[]));
  let unfunded = 0;
  function materialShortage() {
    if (!unfunded || !ctx.craftDust || !ctx.craftKafra) return "";
    const dust = Math.max(0, unfunded * ctx.craftDust - (account.dust ?? 0));
    const points = Math.max(0, unfunded * ctx.craftKafra - (account.kafra ?? 0));
    return "補齊 " + unfunded + " 顆還缺 " +
      [dust && dust.toLocaleString("zh-TW") + " 粉塵", points && points.toLocaleString("zh-TW") + " 卡普拉點數"].filter(Boolean).join("、");
  }
  function take(want,exact=false,ownedOnly=false) {
    const spec=want.slice(0,-2);
    // Keep the best available matching quality. Never reroll a filled socket.
    if(ctx.legendaryOnly&&!exact)want=spec+".4";
    let key=ctx.legendaryOnly||exact?(account.jewels[want]>0?want:null):[want,...[4,3,2,1,0].map(q=>spec+"."+q)].find(k=>account.jewels[k]>0);
    if (!key && !ownedOnly && ctx.isOwner && jeweler) {
      try {
        do {
          const before=account.dust;
          const rolled=jeweler.craft(spec,target.id);
          crafted.set(rolled,(crafted.get(rolled)??0)+1);
          if(!ctx.legendaryOnly&&!exact || rolled===want){key=rolled;break;}
          // Lower rolls stay loose. Require a real debit before retrying.
          if(!(account.dust<before))throw Error("製作未扣款");
        } while(true);
      } catch (error) {
        if (error.code === "missing") unfunded++;
        if (!["invalid","missing","overflow"].includes(error.code)) throw error;
      }
    }
    if (!key) {
      missing.set(want,(missing.get(want)??0)+1);
      return null;
    }
    account.jewels[key]--;
    return key;
  }
  return { account,take,materialShortage };
}

// Release changed sockets across the whole outfit before consuming any stock.
function loadoutLocks(ctx,hero,item,blocked=ctx.protectedUids??gearTransferBlocked(ctx,hero)){
  const foreign=!item||!blocked||blocked.has(item.uid)||!!(item.owner&&item.owner!==hero.id)||!!ctx.unequipHolder?.(hero,item.uid);
  const whole=foreign||!!item?.locked;
  return {foreign,whole,card:whole||!!(item?.cardLocked||item?.socketLocked),jewel:whole||!!(item?.jewelLocked||item?.gemLocked||item?.socketLocked)};
}
function assertProtectedOutfit(ctx,original,draft,blocked){
  const byId=new Map(draft.inventory.map(item=>[item.uid,item])),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const oldSlot=new Map(Object.entries(original.equipped??{}).filter(([,uid])=>uid).map(([slot,uid])=>[uid,slot]));
  const newSlot=new Map(Object.entries(draft.equipped??{}).filter(([,uid])=>uid).map(([slot,uid])=>[uid,slot]));
  for(const old of original.inventory){
    const locks=loadoutLocks(ctx,original,old,blocked);
    if(!locks.card&&!locks.jewel&&!locks.whole)continue;
    const next=byId.get(old.uid);
    if(!next||locks.whole&&(!same(old,next)||oldSlot.get(old.uid)!==newSlot.get(old.uid))||
       locks.card&&!same(old.cards,next.cards)||locks.jewel&&!same(old.jewels,next.jewels))
      throw Error("裝備或卡片／寶石孔位已鎖定或保留給其他角色；已保留原配置，請解除鎖定或選擇其他裝備。");
  }
}
function releaseSockets(ctx, target, previous, stash, desired) {
  const active = new Set(Object.values(target.equipped));
  function release(item, cards, jewels) {
    const locks=loadoutLocks(ctx,target,item);
    if (cards&&!locks.card) item.cards?.forEach((id,i) => {
      if (id && id !== cards[i]) ctx.unsocketCard(target,item.uid,i);
    });
    if (jewels&&!locks.jewel) item.jewels?.forEach((key,i) => {
      if (key && key !== jewels[i]) {
        stash[key] = (stash[key] ?? 0) + 1;
        item.jewels[i] = null;
      }
    });
  }
  // An empty destination (e.g. two-handed weapon) still retires the old gear.
  // Never strip an accessory moved to another slot or a different hero's gear.
  for (const uid of new Set(SLOTS.map(slot => previous[slot]))) {
    if (!uid || active.has(uid)) continue;
    const retired = target.inventory.find(item => item.uid === uid);
    if (retired) release(retired,[],[]);
  }
  for (const slot of SLOTS) {
    const uid = target.equipped[slot];
    if (!uid) continue;
    const item = target.inventory.find(x => x.uid === uid);
    if (!item) continue;
    const [cards,jewels] = desired(slot,uid,item);
    release(item,cards,jewels);
  }
}

// Use the game's equip action on a draft so rejected items and conflicting
// off-hands never change the live outfit. Only commit the accepted slots.
function trySlot(ctx, target, equipped, slot, candidates) {
  for (const item of candidates) {
    const trial = { ...target, equipped: { ...equipped } };
    if (ctx.equipItem(trial, item.uid, slot) === false) continue;
    if (trial.equipped[slot] !== item.uid) continue;
    if (Object.keys(equipped).some(k => trial.equipped[k] !== equipped[k])) continue;
    equipped[slot] = item.uid;
    return item;
  }
}

const noWeapon = "找不到可穿戴的武器，已取消換裝。原裝備、卡片與雷基設定均保留。";

// Bard and Gypsy masteries can share a grid cell. Resolve it within the
// character's advancement before reading the rank or validating the build.
function talentAt(nodes, job, branch, row, col, allowed) {
  return nodes.find(n => n.job === job && n.branch === branch &&
    n.row === row - 1 && n.col === col - 1 &&
    (!n.advanced || !allowed || allowed.has(n.id)));
}

export function validateRecommendation(ctx, entry, mode, target) {
  const spec = entry.modes[mode];
  const issues = [];
  const gearSkills = [...new Set([...slotSkills(spec,"weapon"), ...slotSkills(spec,"armor")])];
  const requiredAffixes = spec.requiredAffixes ?? [{ stat: "cd", min: 0.04 }];
  if (!spec.gearSkill ||
      gearSkills.some(id => !id || (id !== "basic" && !ctx.skillRegistry[canonicalSkill(id)])))
    issues.push("缺少有效的流派裝備技能詞條");
  if (!spec.verifiedGear&&!requiredAffixes.some(affix => String(affix.stat).toLowerCase() === "cd" && Number(affix.min) >= 0.04))
    issues.push("缺少武器與裝備的 +4% 冷卻縮減綁定條件");
  for (const [slot, ids] of Object.entries(spec.gear)) {
    if (slot === "shield" && spec.twoHand) continue;
    const dualOffhand = slot === "shield" && ids.some(id => ctx.itemsRegistry[id]?.slot === "weapon");
    const expectedSlot = dualOffhand ? "weapon" : (ITEM_SLOT[slot] ?? slot);
    const expectedCompound = dualOffhand ? "weapon" : SLOT_COMPOUND[slot];
    const expectedCards = slot === "weapon" || dualOffhand ? 4 : 2;
    if (!ids.length || ids.some(id => ctx.itemsRegistry[id]?.slot !== expectedSlot))
      issues.push("裝備 " + slot + " #" + ids.join("/"));
    const cards = spec.cards[slot];
    if (cards?.length !== expectedCards ||
        cards.some(id => ctx.cardsRegistry[id]?.compound !== expectedCompound))
      issues.push("卡片 " + slot);
  }
  const skills = ctx.inventorySkillsFor(target);
  for (const id of [...spec.skillIds, spec.skill, spec.deity])
    if (!skills.has(id) || !ctx.skillRegistry[id]) issues.push("技能 " + id);
  const nodes = Object.values(ctx.talentsRegistry);
  const allowed = new Set(ctx.advancedTalentIdsFor(ctx.promoted(target)));
  const first = ((mode === "clear") && entry.trees.clear_first) || (mode === "boss" && entry.trees.boss_first) || (mode === "raid" && entry.trees.raid_first) || entry.trees.first;
  if (!entry.trees[mode]) issues.push("缺少天賦樹");
  for (const [tree, job] of [[first,ctx.lineage(target.job)[0]], [entry.trees[mode],target.job]]) {
    for (const [b,r,c,pts] of tree?.nodes ?? []) {
      const node = talentAt(nodes,job,b,r,c,allowed);
      if (!node || pts > node.maxRank) issues.push("天賦 " + [job,b,r,c].join("/"));
    }
  }
  return [...new Set(issues)];
}

const priorityArmor = {
  "lord_knight/boss": {
    "armor": 2367,
    "head_low": 2288
  },
  "paladin/boss": {
    "armor": 2367,
    "garment": 2507,
    "acc1": 2678
  },
  "high_priest/boss": {
    "armor": 2367,
    "head_top": 2235
  },
  "high_wizard/clear": {
    "head_mid": 2212
  },
  "high_priest/clear": {
    "head_mid": 2212
  },
  "soul_linker/clear": {
    "head_mid": 2212
  },
  "lord_knight/raid": {
    "shield": 2110
  },
  "paladin/raid": {
    "shield": 2110
  },
  "high_wizard/raid": {
    "shield": 2110
  },
  "professor/raid": {
    "shield": 2110
  },
  "gypsy/raid": {
    "shield": 2110,
    "head_top": 5038
  },
  "high_priest/raid": {
    "shield": 2110
  },
  "champion/raid": {
    "shield": 2110
  },
  "stalker/raid": {
    "shield": 2110
  },
  "creator/raid": {
    "shield": 2110
  },
  "star_gladiator/raid": {
    "shield": 2110
  },
  "soul_linker/raid": {
    "shield": 2110
  },
  "lord_knight/clear": {
    "head_low": 2288
  },
  "stalker/boss": {
    "head_low": 2288
  },
  "creator/boss": {
    "head_low": 2288
  },
  "clown/boss": {
    "head_top": 2234
  },
  "gypsy/clear": {
    "head_top": 2234
  },
  "soul_linker/boss": {
    "head_top": 5038
  }
};
function fixedLoadoutWeapon(job, mode, choice="auto") {
  if(job.id==="assassin_cross"&&mode==="raid"&&choice!=="auto")
    return choice==="dual"?{id:1219,name:"長柄短劍"}:{id:1262,name:"洛奇的指甲"};
  if (["champion","star_gladiator"].includes(job.id) && mode==="boss") return {id:1812, name:"鷹爪拳套"};
  if (job.id === "stalker" || venomFlow(job.id,mode)) return {id:1219, name:"長柄短劍"};
  if (job.id === "ninja" && mode === "boss") return {id:13303,name:"風魔熱火飛鏢"};
  if (job.id === "sniper" && ["boss","raid"].includes(mode)) return {id:1722,name:"貝利斯塔強弩"};
  if (job.id !== "high_priest") return null;

  if (["clear","boss","raid"].includes(mode)) return {id:1557, name:"預言錄"};
  return null;
}

// Heuristic utility coefficients, not simulated damage or probabilities.
const objectives={
  clear: {boss:0,crowd:1,area:.40,move:.17,life:.46,magic:.32,cycle:1.10},
  boss:  {boss:1,crowd:0,area:0,move:0,life:0,magic:0,cycle:1},
  raid:  {boss:.12,crowd:1,area:.36,move:.08,life:.08,magic:.60,cycle:1.16}
};
export function scoringProfile(mode,config,history){
  const b=objectives[mode]||objectives.clear;
  const party=scoreParty(mode==="boss"?null:config);
  const has=role=>party.members.some(m=>m.role===role);
  const front=has("tank")||party.members.some(m=>m.stance);
  const mitigation=(front?.12:0)+(has("heal")?.11:has("reserve")?.055:0)+(has("cover")?.06:0);
  const team=1;
  const defence=history?.style==="防禦",stable=history?.style==="攻擊"&&history.survivalEvidence!==false;
  const risk=defence?Math.min(.75,.33+.25*(history.deaths||0)/Math.max(1,history.n||0)):0;
  const life=mode==='boss'?0:b.life*(1+team*((party.tank?.32:0)-mitigation))*(stable?.72:1)+risk;
  const area=b.area*(1+team*((front?.06:0)-(has("strike")?.05:0)));
  const cycle=b.cycle*(has("aid")?1-.04*team:1);
  const roles={tank:"坦",heal:"補",aid:"輔",cover:"協防",reserve:"後援",strike:"主攻"};
  const label=({clear:"清怪生存",boss:"單體排名與尾刀",raid:"優先輸出與清群、保留魔防"})[mode]+
    (mode==="boss"?" · 不計虛擬隊友":" · "+party.count+"人"+(party.tank?" 主坦":"")+
      party.members.map(r=>" "+(roles[r.role]||"隊友")+(r.stance?"盾":"")).join(""));
  const base={...b,area,cycle,life:mode==='clear'?Math.min(1,life):life,party,label};
  if(mode!=="raid")return base;
  const [mob,mini,mvp,heavy,pool,spell]=history?.n>=3&&history.rx||[];
  base.life=Math.min(.12,base.life);
  if(!(mob||mini||mvp||heavy||pool||spell))return base;
  // Lethal hits can have both a source and a damage type. Do not add these counts together.
  const total=Math.max(1,mob+mini+mvp),pressure=Math.min(1,total/history.n);
  const weight=pressure*(party.count===1?1:has("heal")?.75:.9);
  const boss=(mini+mvp)/total;
  return {...base,raidLoss:true,spikes:heavy>=2,pools:pool>=2,
    life:Math.min(.18,base.life+weight*(.08*heavy/total+.04*boss)),
    magic:Math.min(.9,b.magic+.3*spell/total),
    move:b.move+weight*(.55*pool/total+.18*spell/total),
    crowd:b.crowd+.2*mob/total,area:area+.12*mob/total,boss:b.boss+.12*boss,
    label:label+" · "+(pool>=2?"持續傷害，優先移速":heavy>=2?"重擊，保留清怪輸出":spell?"魔法防護":mob>mini+mvp?"優先清怪":"王戰生存")};
}
function activeParty(hero,mode,ctx){
  return mode==="boss"?null:ctx?.scoringParty??readPref("squad."+hero?.id,null);
}
function encounterKey(stage,difficulty,count,party){
  return JSON.stringify(party?[stage,difficulty,count,party]:[stage,difficulty,count]);
}
const rowKey=r=>encounterKey(r.stage,r.cardDifficulty,r.squad||1,r.party);
function sameParty(r,party){
  return (r.squad||1)===party.count&&(r.party||"")===party.key&&(party.count===1||!!r.party);
}
const venomFlow=(job,mode)=>job==="assassin_cross"&&["clear"].includes(mode);
export function raidHands(hero){
  const ids=["weapon","shield"].map(k=>hero?.equipped?.[k]);
  const items=ids.map(uid=>uid&&hero.inventory?.find(i=>i.uid===uid)?.itemId);
  return verifiedKatarIds.has(items[0])&&!ids[1]?0:ids[0]!==ids[1]&&items.every(id=>verifiedDualIds.has(id))?1:null;
}
function raidRow(r){
  if(r.vk===0||r.vk===1)return r.vk;
  return r.activeSkills?.includes("advanced_katar_mastery")&&!r.activeSkills.includes("venom_knife")?0:null;
}
// Rows are newest first. Require three consecutive observations for this encounter
// after a switch. Do not infer a failed shield check from a single defeat.
export function raidChoice(rows,key){
  const recent=rows.filter(r=>r?.auto&&r.job==="assassin_cross"&&r.mode==="raid"&&raidRow(r)!=null&&
    rowKey(r)===key&&Number.isSafeInteger(r.deaths)&&r.deaths>=0&&r.deaths<=100);
  const current=raidRow(recent[0]||{})??1,three=recent.slice(0,3);
  if(three.length<3||three.some(r=>raidRow(r)!==current))return current;
  const deaths=a=>a.reduce((n,r)=>n+Math.max(r.deaths,Number(r.revives)||0),0);
  const wins=a=>a.filter(r=>r.win).length;
  const previous=recent.filter(r=>raidRow(r)!==current).slice(0,3);
  const better=previous.length===3&&(wins(previous)>wins(three)||
    wins(previous)===wins(three)&&deaths(previous)<deaths(three));
  // Both weapons remain available. Start with dual daggers when there is no
  // same-encounter history, then trial the other only after repeated failure
  // or when a full matched sample performed better. Do not oscillate if both fail.
  const struggling=deaths(three)>=2||three.filter(r=>!r.win).length>=2;
  return struggling&&(previous.length<3||better)||better?1-current:current;
}
// User's fixed accessory rule: exactly one Osiris card in accessory 1 socket 1.
export function fixedOsirisCards(cards){
  if(!cards?.acc1?.length)return cards;
  const next={...cards,acc1:cards.acc1.slice(),...(cards.acc2?{acc2:cards.acc2.slice()}: {})};
  const old=next.acc1[0];
  for(const slot of ["acc1","acc2"]){
    const i=next[slot]?.indexOf(4144)??-1;
    if(i>=0){next[slot][i]=old;break}
  }
  next.acc1[0]=4144;
  for(const slot of ["acc1","acc2"])next[slot]?.forEach((id,i)=>{
    if(id===4144&&(slot!=="acc1"||i!==0))next[slot][i]=null;
  });
  return next;
}
const requireOsiris=ctx=>ctx.cardsRegistry?.[4144]?.compound==="accessory";
const hasFixedOsiris=hero=>{
  const acc=["acc1","acc2"].map(slot=>hero.inventory?.find(it=>it.uid===hero.equipped?.[slot])?.cards||[]);
  return acc[0][0]===4144&&acc.flat().filter(id=>id===4144).length===1;
};
const fixedRaidArmor=hero=>hero.inventory.find(it=>it.uid===hero.equipped.armor)?.cards?.[0]===4386;
export function raidArmor(cards=[]){
  if(cards[0]===4386&&cards[1])return cards[1]===4386?[4386,4299]:cards.slice(0,2);
  const other=cards.find(id=>id&&id!==4386);
  return other?[4386,other]:[4386];
}
export function stageBuild(job,mode,stage){
  const patch=mode==="raid"&&job?.raidStages?.[stage];
  if(mode!=="raid"||!job?.modes?.raid)return job;
  if(!patch){
    const old=job.modes.raid;
    if(old.cards?.armor?.[0]===4386)return job;
    return {...job,modes:{...job.modes,raid:{...old,cards:{...old.cards,armor:raidArmor(old.cards?.armor)}}}};
  }
  const raid=job.modes.raid;
  const label=patch.label+(venomSpec(raid)?" · 雙短劍毒刃":"");
  return {...job,modes:{...job.modes,raid:{...raid,...(patch.hpOnly?{testedJewels:{...raid.testedJewels,...Object.fromEntries(bodySlots.map(s=>[s,["b.hp.4","b.hp.4"]]))}}:{}),label,spec:venomSpec(raid)?job.raidDual.spec.spec:patch.spec,cards:{...raid.cards,armor:raidArmor(venomSpec(raid)?job.raidDual.spec.cards.armor:patch.armor)}}}};
}
export function raidVariant(job,variant){
  if(job.id!=="assassin_cross")return job;
  if(variant===0&&venomSpec(job.modes.raid))return LOADOUT_JOBS.find(j=>j.id===job.id);
  if(variant!==1||venomSpec(job.modes.raid))return job;
  const {raid}=job.modes,dual=job.raidDual.spec;
  return {...job,trees:{...job.trees,raid:job.raidDual.tree,raid_first:job.trees.clear_first},
    modes:{...job.modes,raid:{...dual,label:raid.label+" · 雙短劍毒刃",squad:raid.squad,
      cards:{...dual.cards,armor:raidArmor(dual.cards.armor),acc1:raid.cards.acc1}}}};
}
const weaponKey=(hero,job,mode)=>"ro-survivors.weapon.v1."+hero.id+"."+job+"."+mode;
function savedWeapon(ctx,key){
  try{return (ctx.weaponStore??ctx.storage??globalThis.localStorage)?.getItem(key)||"auto"}catch{return "auto"}
}
export function flowWeapons(ctx,hero,job,mode,spec){
  const none={options:[],choice:null,spec};
  if(!hero||!spec||!ctx.weaponCatalog||!ctx.gearRules||job==="assassin_cross"&&mode==="raid")return none;
  const main=spec.gear.weapon[0],base=ctx.itemsRegistry[main],pool=ctx.weaponCatalog();
  if(!base)return none;
  const key=weaponKey(hero,job,mode),wanted=ctx.pendingWeapons?.[key]??savedWeapon(ctx,key);
  const valid=(id,slot)=>{
    const item=ctx.itemsRegistry[id],skill=slotSkills(spec,slot)[0];
    if(!item||item.slot!=="weapon"||job==="sniper"&&!sniperBow(ctx,id)||!ctx.canUseWeapon(hero,item)||ctx.twoHand(item)!==!!spec.twoHand)return false;
    if(item.wtype!==base.wtype&&!(job==="high_priest"&&id===1528)&&!(venomFlow(job,mode)&&verifiedDualIds.has(id)))return false;
    if(spec.skillIds.some(s=>{const def=ctx.skillRegistry?.[s];return def?.weapons&&!def.weapons.includes(item.wtype)||def?.needsShield&&spec.twoHand}))return false;
    return skill==="basic"||ctx.gearRules.pool(id,hero.job,4)?.includes(skill);
  };
  const dual=venomFlow(job,mode);
  const hands=dual?[...verifiedDualIds].filter(id=>pool.includes(id)):[];
  const pairs=dual?hands.flatMap(id=>hands.map(off=>[id,off])):
    [...new Set([main,...(job==="stalker"?[1219]:pool)])].map(id=>[id]);
  const options=pairs.filter(([id,off])=>valid(id,"weapon")&&(!off||valid(off,"shield"))).map(ids=>({
    key:ids.join("-"),id:ids[0],off:ids[1],
    name:ids.map(i=>ctx.gearName?.(i)||"#"+i).join(" ＋ ")
  }));
  const choice=options.find(x=>x.key===wanted);
  if(!choice)return {options,choice:null,key,spec,invalidChoice:wanted!=="auto"?wanted:null};
  // Keep the reference kit as the basis of a legal same-family fixed weapon.
  // Its measured score remains reference-only unless every item matches.
  const fixedWeapon={weapon:choice.id,...(choice.off?{shield:choice.off}:{})};
  return {options,choice,key,spec:{...spec,fixedWeapon,gear:{...spec.gear,weapon:[choice.id],...(choice.off?{shield:[choice.off]}:{})}}};
}
function requestedGear(job,mode,spec,slot){
  if(slot==="weapon"&&job==="lord_knight"&&mode==="boss"&&spec.gear?.weapon?.[0]===1477)return {id:1477,name:"妖怪的槍"};
  if(slot==="weapon"&&job==="lord_knight"&&mode!=="boss"&&spec.gear?.weapon?.[0]===1138)return {id:1138,name:"妖劍 弒光"};
  if(job==="creator"&&mode==="raid"&&spec.verifiedHammerShield){
    if(slot==="weapon"&&spec.gear.weapon?.[0]===1528)return {id:1528,name:"聖錘 十字星"};
    if(slot==="shield"&&spec.gear.shield?.[0]===2110)return {id:2110,name:"聖耀之盾"};
  }
  return null;
}
function compareFlowWeapons(ctx,hero,job,mode,spec,profile,used){
  if(requestedGear(job,mode,spec,"weapon"))return "";
  if(!ctx.weaponCatalog||!ctx.stats||!ctx.equipItem||!ctx.unequipHolder)return compareAbbeyDaggers(ctx,hero,job,mode,spec,profile,used);
  if(job==="assassin_cross"&&mode==="raid"){
    if(raidWeapon(ctx,hero)!=="auto")return "";
    return compareAbbeyDaggers(ctx,hero,job,mode,spec,profile,used);
  }
  const list=flowWeapons(ctx,hero,job,mode,spec);
  if(list.choice)return "";
  if(job==="stalker"||venomFlow(job,mode))return compareAbbeyDaggers(ctx,hero,job,mode,spec,profile,used);
  const old=hero.inventory.find(x=>x.uid===hero.equipped.weapon);
  if(!old||old.locked||old.unid||old.tier!==4||old.quality!==5||!Array.isArray(old.cards)||!list.options.some(x=>x.id===old.itemId))return "";
  const tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
  const power=tags.includes("hybrid")?"powerHybrid":tags.includes("magic")||(!tags.length&&spec.primaryStats?.includes("int"))?"powerMagic":tags.includes("ranged")||spec.primaryStats?.includes("dex")&&!tags.includes("melee")?"powerRanged":"powerMelee";
  const value=h=>{const s=ctx.stats(h);return outfitValue(s,profile,usesMastery(ctx,spec),job)+(profile.power?0:Math.log(attackPower(s,power)||1))};
  let best,winner;
  for(const option of list.options){
    if(option.id===old.itemId||ctx.itemsRegistry[option.id].wtype!==ctx.itemsRegistry[old.itemId].wtype)continue;
    const candidate=gearTrial(ctx,hero,spec,"weapon",old,option.id,true);
    if(!candidate)continue;
    best??=value(hero);
    const score=value(candidate.trial);
    if(score>best+1e-8){best=score;winner=candidate}
  }
  if(!winner)return "";
  used?.delete(old.uid);used?.add(winner.win.uid);
  hero.inventory=winner.trial.inventory;hero.equipped=winner.trial.equipped;
  return "同類武器評分較高，改用 "+(ctx.gearName?.(winner.win.itemId)||"#"+winner.win.itemId);
}
const raidWeaponKey=id=>"ro-survivors.raid-weapon.v1."+id;
function raidWeapon(ctx,hero){
  let value=ctx.raidWeapon;
  if(value==null)try{value=(ctx.storage??globalThis.localStorage)?.getItem(raidWeaponKey(hero.id))}catch{}
  return value==="dual"||value==="katar"?value:"auto";
}
function raidBuildText(dual){
  return dual?"雙刀毒刃 · 天賦 1＋2 · 毒刃（近戰）":"拳刃備選 · 天賦 0＋1 · 毒液製作（DEX 直接傷害／INT 毒傷）";
}
function raidWeaponText(choice,dual){
  return (choice==="auto"?"AI 自動 · 本次":"手動固定 · ")+(dual?"雙刀毒刃":"拳刃");
}
export function pickRaid(hero,key,ctx={}){
  const choice=raidWeapon(ctx,hero);
  if(choice!=="auto")return choice==="dual"?1:0;
  if(ctx.skillChoices?.["assassin_cross/raid"]==="clear-kit")return 1;
  if(!trainingLearningEnabled()||!readPref("autoSockets",true))return 1;
  const all=readPref("combat."+hero.id,[]);
  if(!Array.isArray(all))return 1;
  const rows=ctx.raidStage?all.filter(r=>r?.stage===ctx.raidStage):all;
  const party=scoreParty(activeParty(hero,"raid",ctx));
  if(key&&!rows.some(r=>r?.auto&&sameParty(r,party)&&rowKey(r)===key))return 1;
  if(!key){
    const r=rows.find(r=>r?.auto&&sameParty(r,party)&&r.job==="assassin_cross"&&r.mode==="raid"&&r.cardDifficulty&&raidRow(r)!=null);
    if(!r)return 1;
    key=rowKey(r);
  }
  return raidChoice(rows,key);
}
function matchingRun(r,job,mode,variant=0){
  if(job==="assassin_cross"&&mode==="raid")return raidRow(r)===variant;
  if(!venomFlow(job,mode))return true;
  if(r.vk!=null)return r.vk===1;
  // Existing saves have active skills but no weapon marker. Exclude ambiguous older runs.
  return Array.isArray(r.activeSkills)&&r.activeSkills.includes("venom_knife")&&
    !r.activeSkills.some(id=>["grimtooth","advanced_katar_mastery","advanced_soul_rend"].includes(id));
}
export function cardHistory(ctx, hero, job, mode, variant=raidHands(hero)??0) {
  if(!hero?.id || !trainingLearningEnabled())return [];
  const rows=readPref("combat."+hero.id,[]);
  if(!Array.isArray(rows))return [];
  const party=scoreParty(activeParty(hero,mode,ctx));
  const groups=new Map();
  for(const r of rows){
    if((mode==="raid"&&ctx.raidStage&&r?.stage!==ctx.raidStage)||!r?.auto||!sameParty(r,party)||!r.stage||!r.cardDifficulty||r.job!==job||r.mode!==mode||!matchingRun(r,job,mode,variant)||
       !Number.isSafeInteger(r.deaths)||r.deaths<0||r.deaths>100)continue;
    const key=rowKey(r);
    if(!groups.has(key))groups.set(key,{key,stage:r.stage,n:0,deaths:0,wins:0,title:(r.stageTitle||r.stage)+" · "+r.cardDifficulty+" · "+(r.squad||1)+"人"});
    const group=groups.get(key);
    if(group.n>=10)continue;
    (group.reviewRows??=[]).push(r);
    if(mode==="raid"&&r.rx){
      const a=raidRecord([r]),sum=group.rx??=[0,0,0,0,0,0];
      for(let i=0;i<6;i++)sum[i]+=a[i];
    }
    if(mode==="raid"||mode==="clear"){
      group.tier=Number(/^副本等級 (\d+)$/.exec(r.cardDifficulty)?.[1]);
      group.revives=(group.revives||0)+(Number.isFinite(r.revives)?Math.max(0,r.revives):0);
      if(r.seconds>=30&&Number.isFinite(r.kills)&&r.kills>=0)(group.recent??=[]).push(r);
    }
    if(Number.isSafeInteger(r.shieldMiss)&&r.shieldMiss>=0)group.shieldMiss=(group.shieldMiss||0)+r.shieldMiss;
    if(group.n<5)group.observedStableFive=(group.observedStableFive??true)&&!!r.win&&r.deaths===0&&r.revives===0&&r.shieldMiss===0;
    group.n++;group.deaths+=r.deaths;group.wins+=Number(!!r.win);
    if(Number.isFinite(r.seconds)&&r.seconds>0){
      for(const k of ["seconds","kills","control","meat"])if(Number.isFinite(r[k])&&r[k]>0)group[k]=(group[k]||0)+r[k];
    }
    if(Array.isArray(r.sums))for(const entry of r.sums){
      if(!Array.isArray(entry)||!Number.isFinite(entry[1])||entry[1]<=0)continue;
      const damage=group.damage??=new Map();
      damage.set(entry[0],(damage.get(entry[0])||0)+entry[1]);
    }
  }
  return [...groups.values()].map(g=>{
    // Stage/party summaries span changing gear, skills and runtime versions.
    // Retain observations, but only exact local A/B context proves survival.
    g.observedStableFive=g.n>=5&&!!g.observedStableFive;
    g.survivalEvidence=false;
    g.stableFive=false;
    if(g.recent){
      const a=g.recent.slice(0,6);
      const median=rows=>rows.map(r=>r.seconds).sort((x,y)=>x-y)[1];
      g.waveSlow=a.length===6&&(wavePressure(a,{crowd:1})||
        a.every(r=>r.win)&&median(a.slice(0,3))>1.15*median(a.slice(3)));
      delete g.recent;
    }
    const style=g.n<3?"均衡":g.deaths/g.n>=.5||g.shieldMiss>0?"防禦":g.n>=5&&g.deaths/g.n<=.1&&g.wins===g.n?"攻擊":"均衡";
    const {reviewRows,...summary}=g;
    const aggregate={...summary,style,label:g.title+" · "+g.n+" 場死亡 "+g.deaths+" 次 · "+style+" · 歷史樣本未核實同配置、不可據此減防"+(g.rx?" · "+raidReason(g.rx):"")};
    reviewRuns.set(aggregate,reviewRows);return aggregate;
  });
}
function selectedHistory(ctx,hero,job,mode){
  const selected=ctx.cardSelections?.[job+"/"+mode];
  const rows=cardHistory(ctx,hero,job,mode,job==="assassin_cross"&&mode==="raid"?pickRaid(hero,selected,ctx):0);
  return selected===undefined?rows[0]:rows.find(g=>g.key===selected);
}

// Frozen effect signatures from the pre-adaptation release. Never regenerate on sync.
const originalEffects={"4001":"armor|false|10,0.03|7,0.02","4002":"armor|false|4,30","4003":"armor|false|4,40","4004":"accessory|false|13,0.06|1,0.03","4006":"garment|false|7,0.03|10,0.02","4007":"armor|false|6,0.03","4008":"armor|false|1,0.03|4,10","4009":"garment|false|3,0.05","4010":"headgear|false|2,0.05","4012":"armor|false|4,25|5,1","4014":"armor|false|4,40","4015":"accessory|false|10,0.05","4016":"armor|false|10,0.03","4017":"weapon|false|23,0.05","4019":"weapon|false|1,0.03|7,0.01","4020":"weapon|false|23,0.03","4021":"accessory|false|1,0.04","4022":"armor|false|5,2","4023":"weapon|false|2,0.03","4024":"weapon|false|23,0.04","4025":"weapon|false|1,0.04|23,0.02","4026":"weapon|false|7,0.02|1,0.02","4027":"accessory|false|36,2","4028":"accessory|false|35,2","4029":"weapon|false|1,0.03|7,0.02","4030":"weapon|false|1,0.05","4033":"headgear|false|16,0.5","4034":"accessory|false|39,2","4035":"weapon|false|1,0.05","4037":"weapon|false|7,0.03|1,0.02","4038":"armor|false|16,1","4040":"accessory|false|3,0.04|10,0.02","4041":"headgear|false|5,1|4,20","4044":"accessory|false|15,0.12|3,0.03","4047":"armor|false|10,0.12|16,-0.5","4048":"accessory|false|35,2","4049":"weapon|false|1,0.05","4052":"headgear|false|38,2","4054":"armor|false|4,60|5,2","4055":"weapon|false|23,0.05|1,0.02","4060":"weapon|false|1,0.08","4061":"armor|false|5,1|6,0.03","4064":"accessory|false|39,3","4066":"shield|false|6,0.08","4069":"weapon|false|1,0.05","4073":"accessory|false|21,0.15","4074":"shield|false|6,0.03","4075":"shield|false|5,1|6,0.02","4077":"accessory|false|2,0.04","4079":"accessory|false|35,3","4080":"weapon|false|1,0.05","4084":"accessory|false|11,0.05","4085":"weapon|false|18,0.12","4086":"weapon|false|7,0.05","4089":"armor|false|5,1|6,0.03","4090":"shield|false|5,2","4091":"weapon|false|7,0.05","4093":"accessory|false|4,25","4094":"weapon|false|7,0.02|9,0.05","4095":"garment|false|10,0.05","4098":"armor|false|10,0.04|3,0.02","4099":"armor|false|5,1|102,0.2","4100":"shoes|false|2,0.04|4,15","4102":"garment|false|10,0.08|6,-0.04","4103":"accessory|false|11,0.04","4104":"weapon|false|99,0.06","4109":"headgear|false|7,0.03|55,1","4110":"headgear|false|5,1|16,5","4111":"weapon|false|19,0.08","4112":"headgear|false|37,1|6,0.03","4113":"garment|false|10,0.03|72,1","4114":"armor|false|5,1|4,25","4115":"weapon|false|105,0.02","4117":"weapon|false|20,0.03","4118":"weapon|false|1,0.05","4120":"shield|false|6,0.04","4121":"weapon|false|1,0.1|39,5","4122":"headgear|false|35,1|73,0.5","4123":"shoes|false|3,0.12|5,2","4125":"weapon|false|1,0.06","4126":"weapon|false|35,1|101,0.15","4127":"headgear|false|36,1|74,0.5","4128":"shield|false|6,0.15","4129":"garment|false|36,3|7,0.01","4131":"shoes|false|3,0.08|17,0.6","4133":"garment|false|82,0.2","4136":"shield|false|104,0.3","4137":"weapon|false|19,0.15|1,0.05","4138":"shield|false|100,0.1","4140":"weapon|false|81,0.25","4142":"weapon|true|78,0.2","4143":"headgear|false|5,3|4,40","4144":"accessory|false|42,1","4146":"shield|false|108,0.1","4147":"weapon|false|11,0.2|1,0.1","4148":"headgear|false|39,3|2,0.06","4155":"weapon|false|1,0.08|7,0.03","4156":"weapon|false|7,0.02|9,0.1","4157":"weapon|false|7,0.02|9,0.1","4159":"garment|false|36,2|10,0.025","4166":"armor|false|75,0.06","4168":"shoes|false|43,0.1","4169":"headgear|false|86,0.2","4172":"weapon|false|9,0.2","4174":"garment|false|6,0.12","4178":"garment|false|3,0.04|36,2","4179":"garment|false|36,1|10,0.02","4183":"garment|false|35,1|1,0.04","4185":"headgear|false|38,1|45,1","4187":"accessory|false|39,2|83,0.05","4190":"accessory|false|32,0.2","4194":"armor|false|89,0.03","4195":"armor|false|6,0.05","4196":"weapon|false|52,0.05","4197":"accessory|false|10,0.06|7,0.03","4199":"accessory|false|16,0.6","4204":"shoes|false|76,0.2|77,0.1","4206":"garment|false|10,0.02|21,0.15","4210":"shoes|false|10,0.06|3,0.04","4211":"headgear|false|3,0.06|10,0.03","4212":"accessory|false|37,2","4216":"armor|false|37,2|4,60","4217":"headgear|false|16,1.2","4220":"armor|false|5,3|37,1","4221":"shoes|false|3,0.06|18,0.05","4222":"armor|false|90,0.03","4224":"accessory|false|106,0.1","4225":"accessory|false|1,0.05","4227":"accessory|false|33,0.5","4229":"headgear|false|38,3|41,0.05","4235":"headgear|false|37,1|51,0.05","4239":"weapon|false|14,0.08","4243":"shield|false|6,0.03|57,0.05","4244":"shoes|false|37,1|47,0.05","4246":"weapon|false|35,2|7,0.06","4251":"weapon|false|48,0.15","4253":"shield|false|84,0.4","4255":"weapon|false|80,0.3","4256":"accessory|false|79,0.1","4259":"armor|false|5,2|16,1","4266":"garment|false|4,50|5,1","4268":"weapon|false|88,0.08","4275":"shoes|false|91,0.1","4277":"shield|false|40,2|87,0.1","4283":"accessory|false|4,30|5,1","4287":"garment|false|6,0.04|4,30","4290":"shoes|false|4,50|16,0.5","4291":"weapon|false|1,0.08|7,0.03","4292":"weapon|false|7,0.02|9,0.1","4293":"shoes|false|3,0.05","4296":"headgear|false|21,0.12","4297":"accessory|false|54,0.08","4299":"armor|false|46,0.4","4301":"armor|false|107,0.1","4303":"garment|false|10,0.02|85,1","4305":"weapon|false|99,0.12","4306":"garment|false|10,0.05","4311":"headgear|false|5,2","4313":"garment|false|10,0.03|44,0.2","4314":"shield|false|6,0.06","4315":"armor|false|38,2|4,40","4318":"weapon|true|1,0.1|60,0.03","4319":"shoes|false|4,100","4322":"shield|false|5,1|103,0.05","4323":"weapon|false|53,0.25","4324":"accessory|true|27,0.04|3,0.05|61,1","4328":"garment|false|6,0.06|10,0.03","4329":"weapon|false|92,0.01","4330":"headgear|false|38,3|2,0.06","4331":"accessory|false|7,0.04","4372":"headgear|false|27,0.08|16,1","4375":"garment|false|10,0.02|82,0.1","4378":"shoes|false|27,0.08","4379":"headgear|false|2,0.03","4380":"weapon|false|96,0.08","4381":"shoes|false|37,1|27,0.05","4382":"armor|false|4,60|16,1","4383":"armor|false|97,0.05","4384":"accessory|false|95,0.08","4385":"accessory|false|98,0.1","4386":"armor|false|93,0.1|94,0.05","4415":"garment|false|27,0.08","4416":"accessory|false|38,3","4417":"armor|false|37,2|56,0.1","4418":"accessory|false|39,2|2,0.03","4419":"armor|false|38,4|2,0.06","4524":"headgear|false|35,2","4525":"garment|false|10,0.08|7,0.03","4625":"weapon|true|50,0.15","4626":"weapon|false|49,0.15","94147":"weapon|false|11,0.2|1,0.1","94148":"weapon|false","95061":"weapon|false|7,0.04|9,0.08","95062":"armor|false|4,30","95063":"shoes|false|3,0.05","95064":"shield|false|6,0.03","95065":"garment|false|10,0.03","95092":"headgear|false|2,0.05","95093":"accessory|false|1,0.05","95101":"shoes|false|36,2|58,0.05","95102":"shield|false|35,1|5,1|31,0.05|59,0.1","300297":"shoes|false|1,0.1"};
export const auditedCardEffects=Object.freeze({"4001":"armor|false|10,0.03|7,0.02","4002":"armor|false|4,30","4003":"armor|false|4,40","4004":"accessory|false|13,0.06|1,0.03","4006":"garment|false|7,0.03|10,0.02","4007":"armor|false|6,0.03","4008":"armor|false|1,0.03|4,10","4009":"garment|false|3,0.05","4010":"headgear|false|2,0.05","4012":"armor|false|4,25|5,1","4014":"armor|false|4,40","4015":"accessory|false|10,0.05","4016":"armor|false|10,0.03","4017":"weapon|false|23,0.05","4019":"weapon|false|1,0.03|7,0.01","4020":"weapon|false|23,0.03","4021":"accessory|false|1,0.04","4022":"armor|false|5,2","4023":"weapon|false|2,0.03","4024":"weapon|false|23,0.04","4025":"weapon|false|1,0.04|23,0.02","4026":"weapon|false|7,0.02|1,0.02","4027":"accessory|false|36,2","4028":"accessory|false|35,2","4029":"weapon|false|1,0.03|7,0.02","4030":"weapon|false|1,0.05","4033":"headgear|false|16,0.5","4034":"accessory|false|39,2","4035":"weapon|false|1,0.05","4037":"weapon|false|7,0.03|1,0.02","4038":"armor|false|16,1","4040":"accessory|false|3,0.04|10,0.02","4041":"headgear|false|5,1|4,20","4044":"accessory|false|15,0.12|3,0.03","4047":"armor|false|10,0.12|16,-0.5","4048":"accessory|false|35,2","4049":"weapon|false|1,0.05","4052":"headgear|false|38,2","4054":"armor|false|4,60|5,2","4055":"weapon|false|23,0.05|1,0.02","4060":"weapon|false|1,0.08","4061":"armor|false|5,1|6,0.03","4064":"accessory|false|39,3","4066":"shield|false|6,0.08","4069":"weapon|false|1,0.05","4073":"accessory|false|21,0.15","4074":"shield|false|6,0.03","4075":"shield|false|5,1|6,0.02","4077":"accessory|false|2,0.04","4079":"accessory|false|35,3","4080":"weapon|false|1,0.05","4084":"accessory|false|11,0.05","4085":"weapon|false|18,0.12","4086":"weapon|false|7,0.05","4089":"armor|false|5,1|6,0.03","4090":"shield|false|5,2","4091":"weapon|false|7,0.05","4093":"accessory|false|4,25","4094":"weapon|false|7,0.02|9,0.05","4095":"garment|false|10,0.05","4098":"armor|false|10,0.04|3,0.02","4099":"armor|false|5,1|102,0.2","4100":"shoes|false|2,0.04|4,15","4102":"garment|false|10,0.08|6,-0.04","4103":"accessory|false|11,0.04","4104":"weapon|false|99,0.06","4109":"headgear|false|7,0.03|55,1","4110":"headgear|false|5,1|16,5","4111":"weapon|false|19,0.08","4112":"headgear|false|37,1|6,0.03","4113":"garment|false|10,0.03|72,1","4114":"armor|false|5,1|4,25","4115":"weapon|false|110,0.02","4117":"weapon|false|20,0.03","4118":"weapon|false|1,0.05","4120":"shield|false|6,0.04","4121":"weapon|false|1,0.1|39,5","4122":"headgear|false|35,1|73,0.5","4123":"shoes|false|3,0.12|5,2","4125":"weapon|false|1,0.06","4126":"weapon|false|35,1|101,0.15","4127":"headgear|false|36,1|74,0.5","4128":"shield|false|6,0.15","4129":"garment|false|36,3|7,0.01","4131":"shoes|false|3,0.08|17,0.6","4133":"garment|false|82,0.2","4136":"shield|false|109,0.3","4137":"weapon|false|19,0.15|1,0.05","4138":"shield|false|100,0.1","4140":"weapon|false|81,0.25","4142":"weapon|true|78,0.2","4143":"headgear|false|5,3|4,40","4144":"accessory|false|42,1","4145":"accessory|false|41,0.15|2,0.05|103,0.05","4146":"shield|false|113,0.1","4147":"weapon|false|11,0.2|1,0.1","4148":"headgear|false|39,3|2,0.06","4155":"weapon|false|1,0.08|7,0.03","4156":"weapon|false|7,0.02|9,0.1","4157":"weapon|false|7,0.02|9,0.1","4159":"garment|false|36,2|10,0.025","4160":"shoes|false|66,0.08","4166":"armor|false|75,0.06","4168":"shoes|false|43,0.1","4169":"headgear|false|86,0.2","4172":"weapon|false|9,0.2","4174":"garment|false|6,0.12","4175":"accessory|false|64,0.08","4178":"garment|false|3,0.04|36,2","4179":"garment|false|36,1|10,0.02","4183":"garment|false|35,1|1,0.04","4185":"headgear|false|38,1|45,1","4187":"accessory|false|39,2|83,0.05","4190":"accessory|false|32,0.2","4194":"armor|false|89,0.03","4195":"armor|false|6,0.05","4196":"weapon|false|52,0.05","4197":"accessory|false|10,0.06|7,0.03","4199":"accessory|false|16,0.6","4204":"shoes|false|76,0.2|77,0.1","4206":"garment|false|10,0.02|21,0.15","4208":"shoes|false|38,3|67,0.06","4210":"shoes|false|10,0.06|3,0.04","4211":"headgear|false|3,0.06|10,0.03","4212":"accessory|false|37,2","4215":"accessory|false|65,0.05","4216":"armor|false|37,2|4,60","4217":"headgear|false|16,1.2","4220":"armor|false|5,3|37,1","4221":"shoes|false|3,0.06|18,0.05","4222":"armor|false|90,0.03","4224":"accessory|false|111,0.1","4225":"accessory|false|1,0.05","4227":"accessory|false|33,0.5","4229":"headgear|false|38,3|41,0.05","4230":"accessory|false|36,3|68,0.05","4231":"shield|false|63,0.05","4235":"headgear|false|37,1|51,0.05","4239":"weapon|false|14,0.08","4243":"shield|false|6,0.03|57,0.05","4244":"shoes|false|37,1|47,0.05","4246":"weapon|false|35,2|7,0.06","4251":"weapon|false|48,0.15","4253":"shield|false|84,0.4","4255":"weapon|false|80,0.3","4256":"accessory|false|79,0.1","4259":"armor|false|5,2|16,1","4263":"weapon|true|1,0.2|71,0.03","4266":"garment|false|4,50|5,1","4268":"weapon|false|88,0.08","4275":"shoes|false|91,0.1","4277":"shield|false|40,2|87,0.1","4282":"accessory|false|33,0.15|69,0.1","4283":"accessory|false|4,30|5,1","4286":"armor|false|5,1|62,1","4287":"garment|false|6,0.04|4,30","4290":"shoes|false|4,50|16,0.5","4291":"weapon|false|1,0.08|7,0.03","4292":"weapon|false|7,0.02|9,0.1","4293":"shoes|false|3,0.05","4296":"headgear|false|21,0.12","4297":"accessory|false|54,0.08","4299":"armor|false|46,0.4","4301":"armor|false|112,0.1","4303":"garment|false|10,0.02|85,1","4305":"weapon|false|99,0.12","4306":"garment|false|10,0.05","4311":"headgear|false|5,2","4313":"garment|false|10,0.03|44,0.2","4314":"shield|false|6,0.06","4315":"armor|false|38,2|4,40","4318":"weapon|true|1,0.1|60,0.03","4319":"shoes|false|4,100","4322":"shield|false|5,1|108,0.05","4323":"weapon|false|53,0.25","4324":"accessory|true|27,0.04|3,0.05|61,1","4328":"garment|false|6,0.06|10,0.03","4329":"weapon|false|92,0.01","4330":"headgear|false|38,3|2,0.06","4331":"accessory|false|7,0.04","4372":"headgear|false|27,0.08|16,1","4375":"garment|false|10,0.02|82,0.1","4378":"shoes|false|27,0.08","4379":"headgear|false|2,0.03","4380":"weapon|false|96,0.08","4381":"shoes|false|37,1|27,0.05","4382":"armor|false|4,60|16,1","4383":"armor|false|97,0.05","4384":"accessory|false|95,0.08","4385":"accessory|false|98,0.1","4386":"armor|false|93,0.1|94,0.05","4415":"garment|false|27,0.08","4416":"accessory|false|38,3","4417":"armor|false|37,2|56,0.1","4418":"accessory|false|39,2|2,0.03","4419":"armor|false|38,4|2,0.06","4431":"garment|true|10,0.03|70,0.08","4435":"shoes|false|104,0.03|105,3|27,0.03","4436":"accessory|false|104,0.05|7,0.03","4437":"accessory|false|7,0.02|33,0.2","4438":"headgear|false|106,0.15","4439":"shield|false|107,0.3","4440":"weapon|false|38,4|103,0.05","4441":"shoes|false|103,0.06","4524":"headgear|false|35,2","4525":"garment|false|10,0.08|7,0.03","4625":"weapon|true|50,0.15","4626":"weapon|false|49,0.15","95061":"weapon|false|7,0.04|9,0.08","95062":"armor|false|4,30","95063":"shoes|false|3,0.05","95064":"shield|false|6,0.03","95065":"garment|false|10,0.03","95092":"headgear|false|2,0.05","95093":"accessory|false|1,0.05","95101":"shoes|false|36,2|58,0.05","95102":"shield|false|35,1|5,1|31,0.05|59,0.1","95103":"headgear|false|40,3|4,30","300297":"shoes|false|1,0.1"});
const cardIndexes=new WeakMap();
export function effectSignature(card){
  return [card.compound,!!card.uniquePerCharacter,...(card.bonuses||[]).map(b=>[b.group?.id,b.group?.value])].join("|");
}
// Abbey extension effects are not interchangeable with arbitrary new effect groups.
// Re-review the card if upstream changes its socket, unique flag or bonus signature.
const abbeyEffects=new Map([
  [4145,"accessory|false|41,0.15|2,0.05|103,0.05"],[4441,"shoes|false|103,0.06"],
  [4440,"weapon|false|38,4|103,0.05"],[4435,"shoes|false|104,0.03|105,3|27,0.03"],
  [4436,"accessory|false|104,0.05|7,0.03"],[4437,"accessory|false|7,0.02|33,0.2"],
  [4438,"headgear|false|106,0.15"],[4439,"shield|false|107,0.3"]
]);
const soulSpells=new Set(["advanced_napalm_vulcan","soul_strike","napalm"]);
const spellTimes=new WeakMap();
function spellTiming(def){
  if(!def?.create)return null;
  if(!spellTimes.has(def)){
    let value=null;
    try{
      const skill=def.create();
      if(skill.castTime>0&&skill.cdBase>0)value={cast:skill.castTime,cd:skill.cdBase,dex:skill.castKind==="single"?100:150};
    }catch{} // A contextual factory must not prevent ordinary equipment changes.
    spellTimes.set(def,value);
  }
  return spellTimes.get(def);
}
function humanShare(ctx,stageId,mode,profile){
  const stage=ctx.stageCatalog?.find(s=>s.id===stageId);
  if(!stage||!ctx.mobTraits)return 0;
  const ratio=list=>list.length?list.filter(m=>ctx.mobTraits[m?.id??m]?.race==="demihuman").length/list.length:0;
  if(mode==="boss")return ratio([stage.mvp].filter(Boolean));
  const regular=ratio(stage.monsters||[]),bosses=ratio([...(stage.minis||[]),stage.mvp].filter(Boolean));
  // Do not project an expedition's species bonus onto unrelated world bosses.
  return regular*(1-profile.boss)+bosses*profile.boss;
}
export function abbeyContext(ctx,spec,mode,history,profile){
  const stage=ctx.flowStage||history?.stage,registry=ctx.skillRegistry||{};
  const trained=history?.n>=3&&(!ctx.flowStage||history.stage===ctx.flowStage);
  const sample=trained?history:null;
  const ids=spec.skillIds||[],weights=new Map();
  let total=0;
  for(const [id,amount] of sample?.damage||[]){
    if(amount>0&&Number.isFinite(amount)){weights.set(id,amount);total+=amount;}
  }
  if(!total||!ids.some(id=>weights.has(id))){
    weights.clear();total=0;
    for(const id of ids){
      const weight=1+Number(spec.skill===id)*3+Number(spec.deity===id)+Number(spec.gearSkill===id);
      weights.set(id,weight);total+=weight;
    }
  }
  let magic=0,soul=0,both=0;
  const casts=[];
  for(const [id,amount] of weights){
    const share=amount/total,def=registry[id],isMagic=def?.tags?.includes("magic"),isSoul=soulSpells.has(id);
    if(isMagic)magic+=share;
    if(isSoul)soul+=share;
    if(isMagic&&isSoul)both+=share;
    const timing=spellTiming(def);
    if(timing)casts.push({...timing,share});
  }
  const seconds=Math.max(1,sample?.seconds||0),waves=mode==="boss"?0:1;
  const human=humanShare(ctx,stage,mode,profile);
  const pressure=Math.min(.6,(sample?.control||0)/seconds);
  const healing=profile.party.members.some(m=>m.role==="heal")?.65:1;
  const risk=sample?.style==="防禦"?1:sample?.style==="攻擊"?.08:.35;
  return {magic,soul,human,pressure,score(s){
    const ext=s.ext||{},md=ext.magicDamage||0,sd=ext.soulDamage||0;
    const damage=1+magic*md+soul*sd+both*md*sd;
    // Approximate the variable cast portion only. Haste is scored separately.
    let cast=0;
    for(const t of casts){
      const base=t.cast*Math.max(0,1-(s.dex||0)/t.dex)*Math.max(0,1-(ext.darkIllusion||0));
      const cd=t.cd/(1+Math.max(0,s.haste||0));
      cast+=t.share*Math.log((base+cd)/(base/(1+Math.max(0,s.castHaste||0))+cd));
    }
    const recovery=waves*((sample?.kills||0)*(ext.killHeal||0)+(sample?.meat||0)*Math.max(0,(s.potionMult||1)-1))/seconds;
    const healed=Math.min(.25,5*recovery/Math.max(1,s.maxHp));
    const guard=pressure*Math.min(1,ext.controlResist||0);
    return Math.log(damage)+Math.log1p(human*(ext.humanDamage||0))+cast+
      profile.life*(risk*healing*Math.log1p(healed)+Math.log1p(guard));
  }};
}
// Use flexible sockets only. Preserve revival, drain, Time Holder, dedicated MVP and proc cards.
function abbeyOptions(original,slot,mode,info,history){
  if(original===4145)return []; // Compare all ordinary accessory sockets together.
  if(original===4438)return [4330];
  if([4331,4225,4418,4297].includes(original)){
    const ids=[];
    if(info.human>0)ids.push(4436);
    if(mode!=="boss"&&history?.meat>0)ids.push(4437);
    return ids;
  }
  if(slot==="shoes"&&[4123,4378,300297].includes(original)){
    const ids=[];
    if(info.magic>0)ids.push(4441);
    if(info.human>0||mode!=="boss"&&history?.kills>0)ids.push(4435);
    return ids;
  }
  if(slot==="shield"&&[4128,4138].includes(original)&&info.pressure>0)return [4439];
  if(slot.startsWith("head_")&&[4330,4148].includes(original)&&info.soul>0)return [4438];
  return [];
}

const measuredGroups=new Set([1,2,3,4,5,6,7,9,10,11,16,18,19,27,35,36,37,38,39,40,100]);
// Amatsu v2.17.1. Trust only exact native signatures, including the unique flag.
// Candidate utility is a bounded selector, never reported as measured battle DPS.
const amatsuIds=new Set([4263,4431,4175,4160,4231,4286,4215,4208,4230,4282,95103]);
const amatsuCard=c=>amatsuIds.has(c?.id)&&effectSignature(c)===auditedCardEffects[c.id];
const iceHits=new Set(["coldbolt","frost_diver","frost_nova","storm_gust"]);
// Native hit sources use skill IDs even on thrown acid and homunculus attacks.
// Prefer live tags. Only use these defaults when a lightweight context omits tags.
export function amatsuShares(registry,key){
  const tags=registry?.[key]?.tags;
  if(!tags?.length)return ["acid_terror","call_homunculus"].includes(key)?"melee":null;
  if(!tags.includes("physical")||tags.includes("magic")||tags.includes("hybrid"))return null;
  return waveRanged(key,tags)?"range":"melee";
}
export function martyrBase(focus,hp){
  return focus==="advanced_martyr"?78+2*.05*Math.max(0,hp):1;
}
export function gunnerShoes(mode,history,worn,stock,refine,ranged){
  if(!Array.isArray(worn)||worn.length!==2||worn.some(id=>id!==4319&&id!==4160))return worn;
  const safe=history?.survivalEvidence===true&&history.n>=5&&history.stableFive===true&&
    history.wins===history.n&&history.deaths===0&&history.revives===0&&history.shieldMiss===0;
  // An unproven clean history cannot remove an HP card; likewise do not
  // replace an already worn valid pair just because exact evidence is absent.
  if(mode==="clear"&&history?.survivalEvidence!==true&&!(history?.n>=3&&(history.deaths>0||history.revives>0||history.shieldMiss>0)))return worn;
  const attack=mode==="clear"&&safe&&ranged&&refine>=9;
  const desired=attack?[4160,4319]:[4319,4319];
  if(attack&&worn.includes(4160)&&worn.includes(4319))return worn;
  for(const id of desired)if(desired.filter(x=>x===id).length>worn.filter(x=>x===id).length+(stock?.[id]||0))return worn;
  return desired;
}
function gunnerPair(job,mode,spec){
  const shoes=spec.verifiedGear?.shoes?.cards??spec.cards?.shoes;
  return job==="gunslinger"&&mode!=="boss"&&shoes?.length===2&&shoes.every(id=>id===4319);
}
export function amatsuPolicy(registry,focus,skills,mode,history,bossWeight){
  const stable=history?.n>=5&&history.survivalEvidence!==false&&history.wins===history.n&&!history.deaths&&!history.revives;
  const risk=history?.n>=3&&(history.deaths>0||history.revives>0||history.style==="防禦");
  const known=new Set([focus,...(skills||[])]);
  const measured=history?.n>=3&&history.damage instanceof Map&&[...known].some(k=>history.damage.get(k)>0);
  let melee=0,range=0,ice=0,total=0,rate=0;
  for(const key of known){
    const def=registry?.[key],tags=def?.tags||[];
    if(tags.includes("buff"))continue;
    const family=amatsuShares(registry,key),physical=!!family,ranged=family==="range";
    const share=measured?history.damage.get(key)||0:key===focus?1:0;
    total+=share;
    if(physical){if(ranged)range+=share;else melee+=share}
    if(iceHits.has(key))ice+=share;
    if(physical||tags.includes("magic")||tags.includes("hybrid")){
      // One hit opportunity per cast. Do not invent projectile counts or chain procs.
      try{const cd=def?.create?.()?.cdBase;if(cd>0)rate+=1/cd}catch{}
    }
  }
  total=total||1;melee/=total;range/=total;ice/=total;
  const boss=mode==="boss",physical=melee+range;
  const can=(id,s)=>{
    switch(id){
      case 4175:return melee>0;
      case 4160:return range>0;
      case 4208:return ice>0;
      case 4263:return boss&&stable&&s.lifesteal>0&&s.regen<=s.maxHp*.003&&!s.regenPct5&&!s.regen5;
      case 4431:return physical>0&&rate>0&&s.matk>0;
      case 4215:return rate>0;
      case 4231:return boss||risk;
      case 4286:return !boss&&risk;
      case 4230:return risk;
      case 4282:return !boss&&history?.meat>0;
      case 95103:return true;
      default:return false;
    }
  };
  function value(s){
    const e=s.ext||{},hits=Math.min(10,rate*(1+Math.max(0,s.haste||0)));
    const direct=melee*(e.newYearMeleeDamage||0)+range*(e.xmasRangedPhysicalDamage||0)+ice*(e.newYearIceDamage||0);
    const burns=hits*(e.newYearBurnChance||0), scale=Math.max(1,s.atk||0,s.matk||0);
    const burn=burns/(1+3*burns)*1.5*Math.max(s.atk||0,s.matk||0)/scale;
    const bolt=hits*physical*(e.newYearBoltChance||0)*(s.matk||0)/scale;
    // Trigger estimates are tie breakers only. Burn cannot stack on the same enemy.
    const proc=Math.min(.012,burn*.025)+Math.min(.012,bolt*.04);
    const guard=Math.min(.5,(boss?1:bossWeight)*(e.newYearBossGuard||0));
    const rescue=(risk?1:.1)*(guard+(!boss&&e.newYearUmbrella ? .012 : 0)+Math.min(.02,(e.newYearCloakChance||0)*.3));
    const meat=!boss&&history?.seconds?Math.min(.03,(history.meat||0)*5/history.seconds*(e.newYearMeatSpeed||0)):0;
    const curse=e.newYearCurse?(!can(4263,s)?1:e.newYearCurse+10*Math.max(0,s.regen||0)/s.maxHp):0;
    return Math.log1p(direct)+proc+rescue+meat-curse;
  }
  return {can,value,melee,range,ice};
}


function measurable(card){
  if(amatsuIds.has(card?.id))return amatsuCard(card);
  if(abbeyEffects.has(card?.id))return effectSignature(card)===abbeyEffects.get(card.id);
  return card && !card.uniquePerCharacter && card.bonuses?.length>0 &&
    card.bonuses.every(b=>measuredGroups.has(b.group?.id)&&Number.isFinite(b.group.value));
}
// The loaded registry also includes event and extension cards not defined in the core bundle.
export function indexCardUpdates(registry,jobs=LOADOUT_JOBS){
  if(cardIndexes.has(registry)&&jobs===LOADOUT_JOBS)return cardIndexes.get(registry);
  const changes=new Set(),review=[],profiles=new Map(),pool=[];
  for(const card of Object.values(registry)){
    if(!card?.id || originalEffects[card.id]===effectSignature(card))continue;
    changes.add(card.id);
    if(measurable(card)&&Object.values(SLOT_COMPOUND).includes(card.compound))pool.push(card);
    else review.push(card.id);
  }
  for(const job of jobs)for(const [mode,spec] of Object.entries(job.modes)){
    const slots={};
    for(const slot of SLOTS){
      if(!spec.cards?.[slot]?.length)continue;
      slots[slot]=pool.filter(c=>c.compound===SLOT_COMPOUND[slot] &&
        !(mode==="boss"&&c.bonuses.every(b=>[3,11].includes(b.group.id)))).map(c=>c.id);
    }
    profiles.set(job.id+"/"+mode,slots);
  }
  const result={changes,review,profiles};
  if(jobs===LOADOUT_JOBS)cardIndexes.set(registry,result);
  return result;
}

// Only built-in loadouts use this draft. No inventory writes or crafts during scoring.
// Compare only the intended sockets. A dual-wield offhand has weapon cards.
const shieldPool=[4128,4138,4253];
const hasFlowCards=spec=>spec.cards?.weapon?.includes(4625)||
  spec.cards?.shield?.some(id=>shieldPool.includes(id));

// Use stage rosters, not the name of the map or a blanket large-boss assumption.
// Equal weights within each group are estimates; skip unknown rosters.
export function raidLargeShare(ctx,stageId,bossShare){
  const stage=ctx.stageCatalog?.find(s=>s.id===stageId);
  if(!stage||!ctx.mobTraits)return null;
  const ratio=group=>{
    if(!group.length)return null;
    const sizes=group.map(m=>ctx.mobTraits[m?.id??m]?.size);
    if(sizes.some(s=>!["small","medium","large"].includes(s)))return null;
    return sizes.filter(s=>s==="large").length/sizes.length;
  };
  const regular=ratio(stage.monsters??[]);
  const bosses=ratio([...(stage.minis??[]),stage.mvp].filter(Boolean));
  if(regular==null||bosses==null)return null;
  return regular*(1-bossShare)+bosses*bossShare;
}

// Reuse the same encounter log at equip/settlement time. No per-frame work.
export function waveHeadProfile(ctx,mode,spec,profile,history){
  if(mode!=="clear"&&mode!=="raid")return profile;
  const nightmare=mode==="raid"&&Number(ctx.raidTier??ctx.session?.plan?.raidChoice?.raid??history?.tier)===3;
  const slow=history?.n>=6&&history.waveSlow;
  const risk=history?.n>=3&&Math.max(history.deaths||0,history.revives||0)>=history.n*.5;
  const tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
  const wide=tags.includes("area")||tags.includes("multi")||spec.skill==="finger_offensive"||spec.skill==="bowling_bash";
  return {...profile,nightmare,slow,risk,
    area:profile.area*(wide?1:.8)+(slow?.24:0)+(nightmare?.12:0),
    cycle:profile.cycle+(nightmare?.08:0),
    life:risk?Math.max(profile.life,nightmare?.22:.5):profile.life};
}
// Use actual stats after talents, gear, and cards. Haste has diminishing
// relative returns in log space. Preserve the preset coverage as a soft floor.
function headOutput(s,p,mastery){
  const area=Math.max(.01,s.areaMult??1);
  return Math.log(expectedCrit(s,s.critChance,s.critMult,mastery))+
    p.cycle*Math.log1p(Math.max(0,s.haste))+p.area*Math.log(area)+
    (p.nightmare||p.slow?.65:.28)*Math.log(Math.min(area,1.65));
}
// Use the active kit, including secondary spells and advanced attacks with no cdBase.
const cardSkillTiming=new WeakMap();
export function accessoryTiming(ctx,spec){
  let cast=false,cooldown=false;
  for(const id of new Set([...(spec.skillIds||[]),spec.skill])){
    const def=ctx.skillRegistry?.[id];
    if(!def?.create)continue;
    if(!cardSkillTiming.has(def)){
      try{
        const skill=def.create();
        cardSkillTiming.set(def,{cast:skill.castTime>0,cooldown:skill.cdBase>0});
      }catch{continue}
    }
    const t=cardSkillTiming.get(def);
    cast ||= t.cast;
    cooldown ||= t.cooldown;
  }
  return {cast,cooldown};
}
function attackAccessories(cards){
  const out={...cards};
  for(const slot of ["acc1","acc2"])if(cards?.[slot]?.includes(4145))
    out[slot]=cards[slot].map(id=>id===4145?4225:id);
  return out;
}
export function balancedCooldown(before,after){
  return after.haste>before.haste && after.output>before.output*1.001 &&
    after.hit>=before.hit*.95 && after.life>=before.life*.95 && after.value>before.value;
}
// The user's raid policy uses the same four accessory cards as the
// current clear reference, independently of raid skill, weapon or variant.
export function copyClearRaidAccessories(job,mode,cards){
  const gear=mode==="raid"&&VERIFIED_LOADOUTS[job?.id+"/clear"]?.gear;
  if(!gear||!cards)return cards;
  return {...cards,acc1:gear.acc1.cards.slice(),acc2:gear.acc2.cards.slice()};
}
export function hasCopiedRaidAccessories(target,job){
  const desired=copyClearRaidAccessories(job,"raid",{});
  return ["acc1","acc2"].every(slot=>JSON.stringify(target.inventory?.find(x=>x.uid===target.equipped?.[slot])?.cards)===JSON.stringify(desired[slot]));
}
export function canCopyRaidAccessories(ctx,target,desired,previous={}){
  const pool={...target.cards}, seen=new Set(), slots=["acc1","acc2"];
  for(const slot of slots){
    const uid=target.equipped?.[slot],item=target.inventory?.find(x=>x.uid===uid);
    if(!item||item.cards?.length!==desired[slot]?.length)return false;
    if((item.locked||item.cardLocked||item.socketLocked)&&JSON.stringify(item.cards)!==JSON.stringify(desired[slot]))return false;
    if(desired[slot].some(id=>ctx.cardsRegistry?.[id]?.compound!=="accessory"))return false;
    for(const ref of [uid,previous[slot]]){
      if(!ref||seen.has(ref))continue;
      const old=target.inventory.find(x=>x.uid===ref);
      if(!old||ref!==uid&&(old.locked||old.cardLocked||old.socketLocked||ctx.unequipHolder?.(target,ref)))continue;
      seen.add(ref);
      for(const id of old.cards||[])if(id)pool[id]=(pool[id]||0)+1;
    }
  }
  for(const slot of slots)for(const id of desired[slot])if(!(pool[id]>0)){if(!nativeOwnerSupply(ctx))return false;}else pool[id]--;
  return true;
}
// The draft may only draw loose cards and cards that releaseSockets can recover.
export function verifyCardStock(ctx,hero,plan,previous,spec,delivered=null){
  const pool={...hero.cards},need=new Map(),used=new Set(),slots=new Map();
  for(const [slot,uid] of Object.entries(hero.equipped))if(uid)slots.set(uid,slot);
  const retired=new Set(Object.values(previous)),occupied={};
  for(const item of hero.inventory){
    const slot=slots.get(item.uid),locked=item.locked||item.cardLocked||item.socketLocked;
    if(slot&&plan[slot]?.some((id,i)=>id&&i>=(item.cards?.length||0)))throw Error((SLOT_LABELS[slot]||slot)+"卡槽不足，保留原配裝。");
    if(slot&&locked&&plan[slot]&&JSON.stringify(item.cards)!==JSON.stringify(plan[slot]))
      throw Error((SLOT_LABELS[slot]||slot)+"卡槽已鎖定，保留原配裝。");
    const recover=slot||retired.has(item.uid)&&!locked&&!ctx.unequipHolder?.(hero,item.uid);
    const bag=recover?pool:occupied;
    for(const id of item.cards||[])if(id)bag[id]=(bag[id]||0)+1;
    if(slot)used.add(slot);
  }
  for(const slot of used){
    const ids=plan[slot]||[],required=spec.cards[slot]||[];
    for(let i=0;i<Math.max(required.length,ids.length);i++){
      const id=ids[i]||required[i];if(!id)continue;
      const entry=need.get(id)||{slot,count:0};entry.count++;need.set(id,entry);
    }
  }
  const missing=[];
  for(const [id,{slot,count}] of need){
    const available=pool[id]||0;
    if(count>available&&delivered&&nativeOwnerSupply(ctx)&&ctx.cardsRegistry[id]){
      const n=count-available;hero.cards[id]=(hero.cards[id]||0)+n;delivered.set(id,(delivered.get(id)||0)+n);
    }else if(count>available)missing.push((SLOT_LABELS[slot]||slot)+" "+(ctx.cardName?.(id)||"卡片")+" #"+id+" 需要 "+count+" 張，可用 "+available+" 張，缺 "+(count-available)+" 張"+(occupied[id]?"（另有 "+occupied[id]+" 張在其他裝備）":""));
  }
  if(missing.length)throw Error("缺少卡片，保留原配裝。"+missing.join("、"));
}
// Recommendation policy only; never override user-locked equipment or manufacture stock.
const defensiveCardGroups=new Set([4,5,6,10,16,27,46,93,94,97,100,102,104,107,108,113]);
// Automatic bulk optimization cannot remove survival sockets. The exact local
// history one-card evaluator can subsequently test any ordinary owned socket.
// Explicit user/NPC application is still allowed to install a full reference.
export function protectSurvivalCardPlan(ctx,hero,plan,mode){
  for(const [slot,row] of Object.entries(plan)){
    const item=hero.inventory?.find(it=>it.uid===hero.equipped?.[slot]);
    if(!item||!Array.isArray(row))continue;
    if(mode==="raid"&&slot.startsWith("acc"))continue;
    const protectedRow=plan[slot]=row.slice();
    for(const [i,id] of (item.cards||[]).entries()){
      if(i>=row.length||id===row[i]||!id||mode==="raid"&&slot==="armor"&&(i===0||id===4386))continue;
      const def=ctx.cardsRegistry?.[id];
      if(def?.bonuses?.some(b=>defensiveCardGroups.has(b.group?.id)&&b.group.value>0))protectedRow[i]=id;
    }
  }
  return plan;
}
export function limitRecommendedCards(ctx,target,plan,spec,mode,previous={}){
  const active=new Map(Object.entries(target.equipped||{}).map(([slot,uid])=>[uid,slot]));
  const old=new Set(Object.values(previous||{})),items={},stock={...target.cards};
  for(const it of target.inventory||[]){
    const slot=active.get(it.uid);
    if(slot)items[slot]=it;
    if(slot||old.has(it.uid)&&!it.locked&&!it.cardLocked&&!it.socketLocked&&!ctx.unequipHolder?.(target,it.uid))
      for(const id of it.cards||[])if(id)stock[id]=(stock[id]||0)+1;
  }
  for(const [slot,it] of Object.entries(items))for(const id of plan[slot]||it.cards||[])if(id)stock[id]=(stock[id]||0)-1;
  for(const [slot,row] of Object.entries(plan)){
    const it=items[slot];if(!it||it.locked||it.cardLocked||it.socketLocked||!Array.isArray(row))continue;
    const compound=expectedCardCompound(ctx,slot,it);
    const limited=compound==="weapon"?4626:mode==="raid"&&slot==="armor"?4386:0;
    if(!limited||!ctx.cardsRegistry?.[limited])continue;
    let seen=false;plan[slot]=row.slice();
    for(const [i,id] of row.entries()){
      if(id!==limited)continue;
      if(!seen&&!(limited===4626&&mode==="boss")){seen=true;continue;}
      const picks=limited===4386?[4299,4419,4054,4216]:mode==="boss"?[4140,4137,4305,4126,4147]:[4137,spec.cards?.[slot]?.[i],4305,4147,4126,4140];
      const replacement=picks.find(x=>x&&x!==limited&&ctx.cardsRegistry?.[x]?.compound===compound&&stock[x]>0)|| (nativeOwnerSupply(ctx)?picks.find(x=>x&&x!==limited&&ctx.cardsRegistry?.[x]?.compound===compound):null);
      if(!replacement){ // Preserve current gear when there is no legal stock; never empty a socket to enforce a preference.
        return false;
      }
      plan[slot][i]=replacement;stock[replacement]--;stock[id]=(stock[id]||0)+1;
    }
  }
  return plan;
}
// Per-encounter rows are only used while planning. Never persist this index.
const reviewRuns=new WeakMap();
function reviewSlots(job,mode,focus,stage){
  if(mode!=="boss"){
    if(job==="assassin_cross"&&mode==="raid"&&stage==="abyss_03"&&focus==="venom_knife")return ["shield"];
    if(job==="sniper"||job==="stalker"||job==="gunslinger"&&stage==="abbey_03"&&focus==="ground_drift")return ["shoes"];
  }else{
    if(["sniper","clown","gypsy","ninja","gunslinger"].includes(job))return ["shoes"];
    if(job==="paladin")return ["acc2","shoes"];
    if(["champion","creator","lord_knight","stalker","whitesmith","star_gladiator"].includes(job))return ["acc2"];
  }
  return [];
}
function reviewRule(job,mode,spec,stage){
  const fixed=mode!=="boss"&&["clown","gypsy"].includes(job)&&spec.skill==="arrow_vulcan"?"shoes":
    mode==="boss"&&job==="assassin_cross"&&spec.skill==="sonic_blow"?"acc2":null;
  const slots=fixed?[fixed]:reviewSlots(job,mode,spec.skill,stage);
  if(!slots.length)return;
  const path=job+"/"+mode+(mode==="raid"?"/"+stage:"");
  const row=[VERIFIED_LOADOUTS[path],VERIFIED_LOADOUTS[path+"/dual"],...Object.entries(VERIFIED_ALTERNATIVES).filter(([k])=>k.startsWith(path+"/")).map(([,v])=>v)]
    .find(r=>r?.focus===spec.skill&&r.deity===spec.deity&&r.skills.length===spec.skillIds?.length&&r.skills.every(id=>spec.skillIds.includes(id)));
  if(row)return {slots,row,fixed};
}
const reviewLocked=it=>it.locked||it.socketLocked||it.cardLocked;
function reviewEvidence(rows,hero,rule,stage,mode){
  const build=buildSignature(hero);
  return rows.filter(r=>r.build===build&&r.stage===stage&&r.mode===mode&&
    r.activeSkills?.length===rule.row.skills.length&&rule.row.skills.every(id=>r.activeSkills.includes(id)))
    .sort((a,b)=>b.at-a.at).slice(0,5);
}
const cleanRun=r=>r.win&&r.deaths===0&&r.revives===0&&(r.shieldMiss===0||r.shieldMiss==null&&r.squad===1&&r.mode!=="raid");
function reviewGain(ctx,spec,rows,a,b,slot){
  const registry=ctx.skillRegistry;
  let sum=0,total=0;
  const mastery=spec.skillIds.includes("advanced_katar_mastery");
  const ratio=(x,y)=>(1+(x||0))/(1+(y||0));
  const crit=s=>expectedCrit(s,s.critChance,s.critMult,mastery);
  const common=b.damageMult/a.damageMult*crit(b)/crit(a);
  const regular=slot==="shield"?raidLargeShare(ctx,rows[0].stage,0):0;
  const bosses=slot==="shield"?raidLargeShare(ctx,rows[0].stage,1):0;
  if(regular==null||bosses==null)return 0;
  for(const r of rows){
    if(!(r.total>0)||!Array.isArray(r.sums))return 0;
    total+=r.total;
    let counted=0;
    for(const [id,n] of r.sums){
      if(!(n>0))continue;
      counted+=n;
      let gain=common;
      const family=amatsuShares(registry,id),power=skillPower(ctx,id);
      if(slot==="shield"&&!family)return 0;
      if(power&&attackPower(a,power)>0)gain*=attackPower(b,power)/attackPower(a,power);
      if(family==="range")gain*=ratio(b.ext?.xmasRangedPhysicalDamage,a.ext?.xmasRangedPhysicalDamage);
      if(family==="melee")gain*=ratio(b.ext?.newYearMeleeDamage,a.ext?.newYearMeleeDamage);
      if(registry?.[id]?.tags?.includes("magic"))gain*=ratio(b.ext?.magicDamage,a.ext?.magicDamage);
      if(id==="advanced_martyr")gain*=martyrBase(id,b.maxHp)/martyrBase(id,a.maxHp);
      if(a.haste!==b.haste||a.castHaste!==b.castHaste){
        const timing=spellTiming(registry?.[id]);
        const period=s=>(timing?.cd||1)/(1+Math.max(0,s.haste||0))+(timing?
          timing.cast*Math.max(0,1-s.dex/timing.dex)*Math.max(0,1-(s.ext?.darkIllusion||0))/(1+Math.max(0,s.castHaste||0)):0);
        gain*=period(a)/period(b);
      }
      if(slot==="shield"){
        // Boss time is only a proxy. Do not assume that regular targets are elites.
        if(!(r.seconds>0&&r.mvpSeconds>0))return 0;
        const pressure=Math.min(1,r.mvpSeconds/r.seconds);
        const size=family?ratio(b.ext?.physicalLargeDamage,a.ext?.physicalLargeDamage)-1:0;
        gain*=(1-pressure)*(1+regular*size)+pressure*(1+bosses*size)*b.bossEliteMult/a.bossEliteMult;
      }
      sum+=n*gain;
    }
    if(counted>r.total*1.001||slot==="shield"&&counted<r.total*.99)return 0;
    sum+=(r.total-counted)*Math.min(1,common);
  }
  return total?sum/total-1:0;
}
// Both entry points use the same one-socket decision. Keep the incumbent until
// five matching outcomes; a new trial needs a fresh fingerprint thereafter.
// One reversible gem experiment per verified kit. No new save fields: reconstruct
// the baseline and trial fingerprints from the actual equipment and run history.
// Static native-panel comparison, not predicted combat DPS. Include the DR cap
// and the effective value of both flat and maximum-HP-based recovery.
export function gemLife(s){
  if(!Number.isFinite(s?.maxHp)||s.maxHp<=0||!Number.isFinite(s.damageReduction))return null;
  const incoming=1-Math.max(0,Math.min(.6,s.damageReduction));
  const regen=Math.max(0,s.regen||0)+Math.max(0,s.regen5||0)/5+Math.max(0,s.regenPct5||0)*s.maxHp/5;
  return {hp:s.maxHp,ehp:s.maxHp/incoming,recovery:regen/incoming,life30:(s.maxHp+30*regen)/incoming};
}
const gemExactContext=ctx=>typeof ctx.gemEvidenceContext==="string"&&/^[0-9a-f]{16}$/.test(ctx.gemEvidenceContext)?ctx.gemEvidenceContext:null;
const gemSampleValid=r=>Number.isFinite(r?.time)&&r.time>=30&&Number.isFinite(r.dps)&&r.dps>0&&Number.isSafeInteger(r.kills)&&r.kills>=0&&
  [r.deaths,r.revives,r.shield,r.allyDown].every(n=>Number.isSafeInteger(n)&&n>=0)&&(r.win===0||r.win===1||typeof r.win==="boolean");
const gemClean=r=>gemSampleValid(r)&&!!r.win&&!r.deaths&&!r.revives&&!r.shield&&!r.allyDown;
const gemMean=(rs,key)=>rs.reduce((n,r)=>n+r[key],0)/rs.length;
const gemKillRate=rs=>rs.reduce((n,r)=>n+r.kills/r.time,0)/rs.length;
const gemShare=(rs,id)=>rs.length&&rs.every(r=>Array.isArray(r.top)&&r.top.some(([k,v])=>k===id&&Number.isFinite(v)&&v>=0&&v<=100))?
  rs.reduce((n,r)=>n+r.top.find(([k])=>k===id)[1],0)/(100*rs.length):0;
const gemDeclined=(trial,baseline,mode)=>trial.some(r=>!gemClean(r))||trial.length>=3&&baseline.length>=3&&(
  gemMean(trial,"dps")<.98*gemMean(baseline,"dps")||mode!=="boss"&&(gemMean(trial,"time")>1.05*gemMean(baseline,"time")||gemKillRate(trial)<.95*gemKillRate(baseline)));
const gemNoBenefit=(trial,base,mode)=>trial.length>=5&&trial.every(gemClean)&&gemMean(trial,"dps")<1.02*gemMean(base,"dps")&&
  (mode==="boss"||gemMean(trial,"time")>.98*gemMean(base,"time")&&gemKillRate(trial)<1.02*gemKillRate(base));
const gemLocked=it=>!!(it?.locked||it?.socketLocked||it?.jewelLocked||it?.gemLocked);
function gemFocusGain(ctx,spec,before,after,beforeMods,afterMods){
  const focus=spec.skill,power=skillPower(ctx,focus),mastery=usesMastery(ctx,spec);
  const a=attackPower(before,power),b=attackPower(after,power);
  if(!(a>0&&b>0)||![before.critChance,before.critMult,after.critChance,after.critMult,before.haste,after.haste].every(Number.isFinite))return null;
  const m1=beforeMods?.[focus]||{},m2=afterMods?.[focus]||{};
  const speed=(s,m)=>1+Math.max(0,(s.haste||0)+(m.cd||0));
  const timing=spellTiming(ctx.skillRegistry?.[focus]);
  const period=(s,m)=>{const cd=(timing?.cd||1)/speed(s,m);return cd+(timing?timing.cast*Math.max(0,1-(s.dex||0)/timing.dex)*Math.max(0,1-(s.ext?.darkIllusion||0))/(1+Math.max(0,s.castHaste||0)):0)};
  const crit=s=>expectedCrit(s,s.critChance,s.critMult,mastery);
  const output=b/a*(after.damageMult||1)/(before.damageMult||1)*crit(after)/crit(before)*period(before,m1)/period(after,m2)*
    (1+(m2.dmg||0))/(1+(m1.dmg||0))*martyrBase(focus,after.maxHp)/martyrBase(focus,before.maxHp);
  return Number.isFinite(output)&&output>0?output-1:null;
}
function gemHasCoverage(ctx,spec){
  const tags=ctx.skillRegistry?.[spec.skill]?.tags||[],recipe=ctx.skillJewels?.official?.lookup?.(spec.skill);
  return tags.includes("area")||recipe?.utils?.includes("area");
}
// Exact-context local evidence and a device receipt are required for every
// learning swap. Historic cloud summaries may be displayed, never authorize it.
export function reviewGemPlan(ctx,hero,mode,spec,history,stock,rows=reviewRuns.get(history)||[]){
  if(!spec.verifiedGear||!ctx.stats||!stock||!ctx.parseJewel||!spec.skillIds?.includes(spec.skill))return;
  const focus=spec.skill,stage=(mode==="raid"?ctx.raidStage:null)||ctx.flowStage||history?.stage,live=ctx.session?.plan;
  if(!stage||live&&(live.focus!==focus||live.deity!==spec.deity||live.skills?.length!==spec.skillIds.length||!spec.skillIds.every(id=>live.skills.includes(id))))return;
  const storage=ctx.learningStorage??ctx.storage,context=gemExactContext(ctx),manual=ctx.session?.manualSkills||live?.editedSkills;
  const localMvp=ctx.localMvp===true;
  const localMvpStage=typeof stage==="string"&&/^local-mvp:[\w-]+$/.test(stage);
  if(localMvp!==localMvpStage||localMvp&&(mode!=="boss"||ctx.isOwner!==true||live?.stage!==stage))return;
  const native=ctx.skillJewels?.official,primary=(spec.skill==="advanced_martyr"?["vit"]:wavePowerStats[skillPower(ctx,focus)]||spec.gemPrimaryStats||spec.primaryStats||[]).filter(x=>ATTRS.includes(x));
  const byId=new Map(hero.inventory.map(it=>[it.uid,it])),slots=[],changes=[];
  for(const [slot,g] of Object.entries(spec.verifiedGear)){
    const it=byId.get(hero.equipped[slot]),basePair=recommendedJewelsForSlot({...spec,gemTrial:null},mode,slot,ctx.skillJewels);
    if(!it||it.itemId!==g.id||it.jewels?.length!==basePair.length)return;
    for(const [i,base] of basePair.entries()){
      const key=it.jewels[i],h={slot,it,i,key,base};
      if(!key?.endsWith(".4")||!base?.endsWith(".4"))return;
      slots.push(h);if(key!==base)changes.push(h);
    }
  }
  if(changes.length>1)return;
  const decision=(h,key,note)=>({slot:h.slot,i:h.i,key,note:(SLOT_LABELS[h.slot]||h.slot)+" · "+note});
  const copy=(h,key)=>({...hero,inventory:hero.inventory.map(it=>it===h.it?{...it,jewels:it.jewels.map((v,i)=>i===h.i?key:v)}:it)});
  const legal=(h,key)=>{
    const gem=ctx.parseJewel(key);if(!gem||!key.endsWith(".4"))return false;
    const [color,what,util]=key.split(".");
    if(color==="g")return ATTRS.includes(what)&&primary.includes(what);
    if(color==="b")return bodySlots.includes(h.slot)&&["hp","dr"].includes(what);
    if(color==="o")return h.slot.startsWith("head_")&&["crit","critDmg","cd","area"].includes(what);
    if(!native||what!==focus||!native.canCraft(hero,gem)||!native.canUse(hero,gem))return false;
    const recipe=native.lookup?.(focus);
    return color==="r"&&["weapon","shield"].includes(h.slot)&&recipe?.dmg||color==="y"&&h.slot.startsWith("acc")&&recipe?.utils?.includes(util);
  };
  const group=(h,hash=context)=>hash?localGemEvidence(h,{mode,stage,focus,deity:spec.deity,context:hash},storage)[0]:null;
  const recent=g=>g?.samples?.slice(-5)||[];
  const stable=g=>!g?.invalid&&recent(g).length===5&&recent(g).every(gemClean);
  const receipt=localGemTrial(hero,{focus,deity:spec.deity},storage);
  if(changes.length){
    const h=changes[0],hold=note=>decision(h,h.key,note);
    const legacy=localRangeGemTrial(hero,focus,spec.deity,storage);
    if(!receipt&&legacy&&legacy.slot===h.slot&&legacy.index===h.i&&h.base==="o.area.4"&&h.key==="o.critDmg.4"&&!gemLocked(h.it)&&!manual){
      if(ctx.deferResolvedGemTrial)return hold("等待實際關卡與隊伍確認");
      return stock[h.base]>0&&legal(h,h.base)?{...decision(h,h.base,"舊版試換紀錄已失效，恢復原寶石"),rangeAction:"rollback"}:hold("原寶石不足，保留目前寶石");
    }
    if(gemLocked(h.it)||!receipt||receipt.slot!==h.slot||receipt.index!==h.i||receipt.base!==h.base||receipt.key!==h.key||manual)
      return hold("手動或鎖定寶石，保持原樣");
    if(ctx.deferResolvedGemTrial)return hold("等待實際關卡與隊伍確認");
    const act=(key,note,gemAction)=>({...decision(h,key,note),gemAction,base:h.base,focus,deity:spec.deity,mode:receipt.mode,stage:receipt.stage,context:receipt.context});
    const revert=note=>stock[h.base]>0&&legal(h,h.base)?act(h.base,note,"rollback"):hold("原寶石不足或不合法，保留目前寶石");
    if(ctx.rollbackOnly||!context||receipt.context!==context)return revert("實際關卡或隊伍改變，恢復原寶石");
    const base=group(copy(h,h.base)),trial=group(hero);
    if(!stable(base))return revert("原基準證據失效或已清除，恢復原寶石");
    if(trial?.invalid)return revert("試換證據無效，恢復原寶石");
    if(!trial)return hold("尚無足夠相同條件的試換結果");
    const b=recent(base),t=recent(trial).filter(r=>r.trial===receipt.token);
    if(gemDeclined(t,b,mode))return revert("試換後生存、破盾或輸出惡化，恢復原寶石");
    if(!(h.base.startsWith("b.")&&h.key.startsWith("b.")&&Number.isFinite(receipt.defensiveBenefit)&&receipt.defensiveBenefit>.01)&&gemNoBenefit(t,b,mode))return revert("試換五場未達改善門檻，恢復原寶石");
    if(t.length===5&&t.every(gemClean)&&receipt.status!=="accepted")return act(h.key,"相同條件五場改善，保留已驗證寶石","accept");
    return hold(receipt.status==="accepted"?"相同條件已驗證寶石":"單孔試換中，等待實際戰績");
  }
  if(ctx.rollbackOnly||ctx.deferResolvedGemTrial||!context||manual||receipt||!trainingLearningEnabled()||!readPref("autoSockets",true)||hasLocalPending(hero.id,storage))return;
  const proof=group(hero);if(!stable(proof))return;
  const baseline=recent(proof),share=gemShare(baseline,focus),before=ctx.stats(hero),life=gemLife(before);
  if(!life)return;
  const beforeMods=ctx.gemSkillStats?.(hero),recipe=native?.lookup?.(focus),coverage=gemHasCoverage(ctx,spec);
  const rates=baseline.map(r=>r.kills/r.time),sorted=rates.slice().sort((a,b)=>a-b),mid=sorted[2]||0;
  const coverageStable=mode!=="boss"&&mid>0&&rates.every(x=>x>=.85*mid)&&share>=.35;
  const lowCoverage=mode!=="boss"&&mid>0&&(rates[3]+rates[4])/2<.85*Math.max(mid,(rates[0]+rates[1])/2);
  const options=h=>{
    if(bodySlots.includes(h.slot)&&h.base.startsWith("b."))return ["b.hp.4","b.dr.4",...primary.map(id=>"g."+id+".4")];
    if(h.base.startsWith("o."))return ["o.crit.4","o.critDmg.4","o.cd.4",...(mode==="boss"?[]:["o.area.4"])];
    if(["weapon","shield"].includes(h.slot)&&/^[rg]\./.test(h.base)&&recipe?.dmg)return ["r."+focus+".4",...primary.map(id=>"g."+id+".4")];
    if(h.slot.startsWith("acc")&&/^[yg]\./.test(h.base))return [...(recipe?.utils||[]).filter(u=>u==="haste"||u==="area"&&mode!=="boss"&&!spec.cooldownOnly).map(u=>"y."+focus+"."+u+".4"),...primary.map(id=>"g."+id+".4")];
    return [];
  };
  let best=.01,pick;const seen=new Set();
  for(const h of slots){if(gemLocked(h.it))continue;
    for(const key of options(h)){
      if(key===h.key||!(stock[key]>0)||!legal(h,key))continue;
      const signature=h.key+"/"+key+"/"+(ctx.jewelMultiplier?.(h.it.itemId)??1);
      if(seen.has(signature))continue;seen.add(signature);
      const candidate=copy(h,key),past=group(candidate);if(past&&(past.invalid||gemDeclined(past.samples,baseline,mode)||!(h.base.startsWith("b.")&&key.startsWith("b."))&&gemNoBenefit(past.samples,baseline,mode)))continue;
      const after=ctx.stats(candidate),nextLife=gemLife(after);if(!nextLife)continue;
      const wantsSkill=/^[ry]\./.test(key)||/^[ry]\./.test(h.key),afterMods=ctx.gemSkillStats?.(candidate);
      if(wantsSkill&&(!beforeMods||!afterMods||share<.35))continue;
      const output=gemFocusGain(ctx,spec,before,after,beforeMods,afterMods),area=Number.isFinite(after.areaMult)&&before.areaMult>0?after.areaMult/before.areaMult:1;
      const damageGain=output===null?0:share*output;
      let gain,note;
      if(key.startsWith("b.")){
        const burst=nextLife.ehp/life.ehp-1,sustain=nextLife.life30/life.life30-1;
        // HP scaling is additional output, not just a defensive improvement.
        if(burst<0||sustain<(localMvp?0:-.01)||focus==="advanced_martyr"&&output!==null&&output<0)continue;
        gain=(mode==="boss"?.35:1)*Math.min(burst,Math.max(0,sustain))+(focus==="advanced_martyr"?damageGain:0);
        note="有效生命、減傷上限與持續回血比較";
      }else{
        if(share<.35||output===null||nextLife.ehp<life.ehp*(localMvp?1:mode==="boss"?.96:.97)||nextLife.life30<life.life30*(localMvp?1:mode==="boss"?.96:.97))continue;
        if(key.startsWith("g.")){
          if(focus==="advanced_martyr")continue;
          gain=damageGain;note="依專注技能實際主屬與傷害占比比較";
        }else if(key.startsWith("o.")){
          if(h.key==="o.area.4"&&key!==h.key){
            if(!abbeyRangeGemProfile(mode,stage,focus)||!coverageStable||lowCoverage||key!=="o.critDmg.4"||area<.94)continue;
          }
          if(key==="o.area.4"&&(!coverage||!lowCoverage))continue;
          gain=damageGain+(key==="o.area.4"?Math.max(0,area-1)*share:0);
          note="爆擊期望、爆傷、冷卻與實際清怪覆蓋比較";
        }else{
          const areaGem=key.includes(".area.");
          if(areaGem&&(!coverage||!lowCoverage||spec.cooldownOnly))continue;
          const beforeArea=beforeMods?.[focus]?.area||0,afterArea=afterMods?.[focus]?.area||0;
          if(!areaGem&&h.key.includes(".area.")&&(!coverageStable||lowCoverage||(1+afterArea)/(1+beforeArea)<.94))continue;
          gain=damageGain+(areaGem?Math.max(0,(1+afterArea)/(1+beforeArea)-1)*share:0);
          note="原生專注技能傷害、冷卻及範圍配方比較";
        }
      }
      if(Number.isFinite(gain)&&gain>best){best=gain;pick={...decision(h,key,note),gemAction:"start",base:h.base,focus,deity:spec.deity,mode,stage,context,defensiveBenefit:key.startsWith("b.")&&h.base.startsWith("b.")?gain:null};}
    }
  }
  return pick;
}
// NPC contexts carry a resolved version string, while native training
// adapters supply a getter. Both must refer to the same evidence ruleset.
export function resolveLearningRuleset(ctx){
  const value=typeof ctx?.learningRuleset==="function"?ctx.learningRuleset():ctx?.learningRuleset;
  return typeof value==="string"?value:"";
}
export function reviewCardPlan(ctx,hero,job,mode,spec,plan,history,rows=reviewRuns.get(history)||[]){
  const stage=(mode==="raid"?ctx.raidStage:null)||ctx.flowStage||history?.stage;
  const rule=reviewRule(job,mode,spec,stage);
  if(!rule||!ctx.cardsRegistry||!hero.inventory)return;
  const live=ctx.session?.plan;
  if(live&&(live.focus&&live.focus!==spec.skill||live.deity&&live.deity!==spec.deity||
    live.skills&&(live.skills.length!==spec.skillIds.length||!spec.skillIds.every(id=>live.skills.includes(id)))))return;
  const wanted=new Set(rule.slots.map(s=>hero.equipped?.[s]));
  const equipment=new Map();for(const it of hero.inventory)if(wanted.has(it.uid))equipment.set(it.uid,it);
  const current=slot=>equipment.get(hero.equipped?.[slot]);
  const trials=[];
  let active=false;
  for(const slot of rule.slots){
    const item=current(slot),ref=rule.row.gear[slot];
    if(!item||!ref||item.itemId!==ref.id||item.cards?.length!==ref.cards.length)continue;
    const base=ref.cards.slice(),worn=item.cards;
    if(reviewLocked(item)){plan[slot]=worn.slice();continue}
    const next=slot==="shield"?4137:slot==="acc2"?4175:job==="paladin"?4319:4160;
    if(!ctx.cardsRegistry[next]||!localCardVerified(ctx,next))continue;
    if(rule.fixed){
      if(slot==="shoes"&&!(item.refine>=9)){if(worn.every(Boolean))plan[slot]=worn.slice();continue;}
      if(live&&worn.some((id,i)=>id&&id!==base[i]&&id!==(slot==="shoes"?300297:4225))){plan[slot]=worn.slice();continue}
      const available=(hero.cards?.[next]||0)+worn.filter(id=>id===next).length;
      if(available>=base.filter(id=>id===next).length)plan[slot]=base;
      else if(worn.every(Boolean))plan[slot]=worn.slice();
      continue;
    }
    const indices=base.map((id,i)=>[slot==="shield"?4126:slot==="shoes"?300297:4331,...(slot==="acc2"?[4145]:[])].includes(id)?i:-1).filter(i=>i>=0);
    const changed=base.map((id,i)=>worn[i]!==id?i:-1).filter(i=>i>=0);
    const trial=changed.length===1&&indices.includes(changed[0])&&worn[changed[0]]===next;
    if(changed.length&&!trial){
      if(live&&worn.every(Boolean))plan[slot]=worn.slice();
      else if(!worn.some(Boolean))plan[slot]=base;
      continue;
    }
    plan[slot]=worn.slice();
    if(trial)active=true;
    for(const i of trial?changed:indices)trials.push({slot,item,i,id:trial?base[i]:next,trial});
  }
  if(!trials.length||!rows.length||!ctx.stats)return;
  const recent=reviewEvidence(rows,hero,rule,stage,mode);
  if(!recent.length)return;
  const sameContext=r=>r.distance===recent[0].distance&&r.teamMode===recent[0].teamMode;
  if(!recent.every(sameContext))return;
  const stable=recent.length===5&&recent.every(cleanRun);
  const before=ctx.stats(hero);
  let best=.01,pick;
  for(const t of trials){
    const {item,slot,i,id,trial}=t;
    if(active!==trial||!(hero.cards?.[id]>0)||!localCardVerified(ctx,id))continue;
    if(!trial&&(!stable||slot==="shoes"&&id===4160&&!(item.refine>=9)))continue;
    const cards=item.cards.slice();cards[i]=id;
    const copy={...hero,inventory:hero.inventory.map(it=>it===item?{...it,cards}:it)};
    const past=reviewEvidence(rows,copy,rule,stage,mode).filter(sameContext);
    const bad=rs=>rs.some(r=>!r.win||r.deaths>0||r.revives>0||r.shieldMiss>0);
    const mean=(rs,key)=>rs.reduce((v,r)=>v+r[key],0)/rs.length;
    const worse=(x,y)=>x.length>=3&&y.length>=3&&(mean(x,"dps")<.98*mean(y,"dps")||
      mode!=="boss"&&mean(x,"seconds")>1.05*mean(y,"seconds"));
    if(trial&&(bad(recent)||worse(recent,past))){plan[slot]=cards;return}
    if(trial||!stable||bad(past)||worse(past,recent))continue;
    const after=ctx.stats(copy);
    if(after.maxHp<before.maxHp||after.damageReduction<before.damageReduction||after.flee<before.flee)continue;
    const gain=reviewGain(ctx,spec,recent,before,after,slot);
    if(gain>best){best=gain;pick={slot,cards}}
  }
  if(pick)plan[pick.slot]=pick.cards;
}
function planCards(ctx,target,job,mode,spec,desired,jewels,previous,history,accessoriesOnly=false){
  const planned=planCardsAdaptive(spec.verifiedGear&&!nativeOwnerSupply(ctx)?{...ctx,isOwner:false}:ctx,target,job,mode,spec,desired,jewels,previous,history,accessoriesOnly);
  // The verified preset and adaptive armor pass already reserve the first ward socket.
  const result={...copyClearRaidAccessories(job,mode,planned)};
  if(!accessoriesOnly&&!ctx.deferCardReview)reviewCardPlan(ctx,target,job.id,mode,spec,result,history);
  if(ctx.session&&!accessoriesOnly)protectSurvivalCardPlan(ctx,target,result,mode);
  if(!accessoriesOnly&&!limitRecommendedCards(ctx,target,result,spec,mode,previous))throw Error("卡片庫存不足，無法在不重複堆疊的情況下完成配裝，已保留原配裝。");
  // Only the two double Water Turtle presets trade HP for one ranged card.
  // Do not let generic one-hole proposals stack a second copy or waive the HP floor elsewhere.
  if(!accessoriesOnly&&gunnerPair(job.id,mode,spec)){
    const item=target.inventory.find(it=>it.uid===target.equipped.shoes);
    if(item&&!item.locked&&!item.socketLocked&&!item.cardLocked&&item.cards?.length===2&&item.cards.every(Boolean)){
      const valid=amatsuCard(ctx.cardsRegistry?.[4160])&&amatsuShares(ctx.skillRegistry,spec.skill)==="range";
      const managed=item.cards.every(id=>id===4319||id===4160);
      if(managed)result.shoes=gunnerShoes(mode,history,item.cards,target.cards,item.refine,valid);
      else if(ctx.session)result.shoes=item.cards.slice();
    }
  }
  // Legacy multi-socket optimizers can move a card to another hole of the same
  // group. Freeze locked items before preview and before the stock check.
  // A mandatory slot conflict must still be rejected, never silently bypassed.
  const slots=new Map(Object.entries(target.equipped).map(([k,uid])=>[uid,k]));
  for(const item of target.inventory){
    if(!item.locked&&!item.socketLocked&&!item.cardLocked)continue;
    const slot=slots.get(item.uid);
    if(!slot||!item.cards)continue;
    if(slot==="acc1"&&requireOsiris(ctx)&&item.cards[0]!==4144)continue;
    if(mode==="raid"&&(slot.startsWith("acc")||slot==="armor"&&item.cards[0]!==4386))continue;
    if(item.cards.every(Boolean)&&item.cards.length===result[slot]?.length)result[slot]=item.cards.slice();
  }
  return result;
}
function planCardsAdaptive(ctx, target, job, mode, spec, desired, jewels, previous, history, accessoriesOnly=false) {
  if(requireOsiris(ctx))spec={...spec,cards:fixedOsirisCards(spec.cards)};
  const timingKit=accessoryTiming(ctx,spec);
  if(!timingKit.cast)spec={...spec,cards:attackAccessories(spec.cards)};
  const stalkerBoss=job.id==="stalker"&&mode==="boss";
  if(mode==="raid"&&(!spec.verifiedGear||spec.cards.armor?.[0]!==4386))spec={...spec,cards:{...spec.cards,armor:raidArmor(spec.cards.armor)}};
  if (!ctx.stats || !ctx.cardsRegistry || !target.stats) return spec.cards;
  const scan=indexCardUpdates(ctx.cardsRegistry);
  const extra=scan.profiles.get(job.id+"/"+mode)||{};
  const current={};
  const cards={}, stock={...jewels}, free={...target.cards};
  const draft={...target,inventory:[]}, green=[], orange=[], blue=[];
  const gear={}, active=new Map(Object.entries(target.equipped).map(([slot,uid])=>[uid,slot]));
  const old=new Set(Object.values(previous));
  for (const item of target.inventory) {
    const slot=active.get(item.uid);
    if (!slot && (!old.has(item.uid) || item.locked || item.cardLocked || item.socketLocked || ctx.unequipHolder?.(target,item.uid))) continue;
    for (const cid of item.cards||[]) if(cid) free[cid]=(free[cid]||0)+1;
    for (const key of item.jewels||[]) if(key) stock[key]=(stock[key]||0)+1;
    if (!slot) continue;
    current[slot]=item.cards||[];
    cards[slot]=(accessoriesOnly?current[slot]:spec.cards[slot]||[]).slice(0,item.cards?.length||0);
    const copy={...item,cards:cards[slot],jewels:[]};
    draft.inventory.push(copy);
    gear[slot]=copy;
  }
  // Reproduce the measured reference instead of repeatedly re-optimizing
  // its cards into untested permutations. Different gear, stats, missing
  // stock, protected current cards or actual combat history still use the
  // existing adaptive optimizer.
  const proof=spec.verifiedDefault&&!accessoriesOnly&&!history?.n&&verifiedRow(ctx,job,mode,spec);
  if(proof&&(timingKit.cast||!Object.values(proof.gear).some(it=>it.cards.includes(4145)))&&ATTRS.every(k=>target.stats[k]===proof.attributes[k])&&
     Object.keys(gear).length===Object.keys(proof.gear).length&&
     Object.entries(gear).every(([slot,it])=>it.itemId===proof.gear[slot]?.id&&it.cards.length===proof.gear[slot].cards.length&&
        !current[slot].some((cid,i)=>cid&&(!spec.verifiedGear||cid!==proof.gear[slot].cards[i])&&scan.changes.has(cid)&&!measurable(ctx.cardsRegistry[cid])))){
    const need=new Map();
    for(const item of Object.values(proof.gear))for(const id of item.cards)need.set(id,(need.get(id)||0)+1);
    if(nativeOwnerSupply(ctx)||[...need].every(([id,n])=>(free[id]||0)>=n))return Object.fromEntries(Object.entries(proof.gear).map(([slot,it])=>[slot,it.cards.slice()]));
  }
  for(const [slot,row] of Object.entries(cards))for(const [i,id] of row.entries()){
    const worn=current[slot][i];
    if(requireOsiris(ctx)&&slot==="acc1"&&i===0){row[i]=4144;free[4144]=(free[4144]||0)-1;continue}
    if(mode==="raid"&&slot==="armor"&&(i===0||spec.cards.armor?.[i]===4386)){row[i]=4386;free[4386]=(free[4386]||0)-1;continue}
    if(worn && scan.changes.has(worn) && !measurable(ctx.cardsRegistry[worn]))row[i]=worn;
    if(!ctx.isOwner && !(free[row[i]]>0)){
      if((stalkerBoss||venomSpec(spec)) && (slot==="acc1"||slot==="acc2") && row[i]===4331 && !worn && free[4225]>0)row[i]=4225;
      else row[i]=worn||null;
    }
    free[row[i]]=(free[row[i]]||0)-1;
  }
  // A Time Holder already occupying another hole counts toward the same limit.
  const fallback=mode==="clear"?4121:4137;
  let timeHeld=false;
  for(const row of Object.values(cards))for(const [i,id] of row.entries()){
    if(id!==4625)continue;
    if(timeHeld){
      row[i]=ctx.isOwner||free[fallback]>0?fallback:null;
      free[4625]++;
      if(row[i])free[fallback]=(free[fallback]||0)-1;
    }else timeHeld=true;
  }
  const available=want=>{
    const prefix=want.slice(0,-1);
    const key=[4,3,2,1,0].map(q=>prefix+q).find(k=>stock[k]>0);
    if(key)stock[key]--;
    return key||(ctx.isOwner?prefix+"0":null);
  };
  for(const [slot,item] of Object.entries(gear)){
    const holes=ctx.jewelHoles?.(item.tier,item.quality)||0;
    desired(slot).slice(0,holes).forEach((want,i)=>{
      item.jewels[i]=null;
      if(critGem(want,spec))orange.push({item,i});
      else if(want==="b.dr.4")blue.push({item,i});
      else if(want.startsWith("g."))green.push({item,i,want});
      else item.jewels[i]=available(want);
    });
  }
  if(green.length)planGreen(ctx,draft,green,stock,mode,spec,history).forEach((key,k)=>{
    const {item,i}=green[k];item.jewels[i]=available(key);
  });
  const focus=spec.skill||desired("weapon").find(key=>key.startsWith("r."))?.split(".")[1];
  const tags=ctx.skillRegistry?.[focus]?.tags||[];
  const hybrid=tags.includes("hybrid")||focus==="advanced_acid_bomb"||focus==="advanced_soul_rend";
  const magic=tags.includes("magic")||(!tags.length&&spec.primaryStats.includes("int"));
  const ranged=mode!=="boss"&&tags.length?waveRanged(focus,tags):!magic&&!hybrid&&!tags.includes("melee")&&job.id!=="star_gladiator"&&
    (tags.includes("physical")||(!tags.length&&spec.primaryStats.includes("dex")));
  const power=(mode!=="boss"?spec.wavePower??skillPower(ctx,focus):skillPower(ctx,focus))??(hybrid?"powerHybrid":magic?"powerMagic":ranged?"powerRanged":"powerMelee");
  const defend=mode!=="raid"&&history?.style==="防禦",attack=mode==="raid"||history?.style==="攻擊"&&history.survivalEvidence!==false;
  const profile=waveHeadProfile(ctx,mode,spec,scoringProfile(mode,activeParty(target,mode,ctx),history),history);
  const abbey=abbeyContext(ctx,mode==="boss"&&!(history?.n>=3)?{...spec,skillIds:[focus]}:spec,mode,history,profile);
  const physicalShare=power==="powerHybrid"?.5:power==="powerMagic"?0:1;
  const raid=mode==="raid";
  const [mob=0,mini=0,mvp=0]=history?.rx||[];
  const bossPressure=raid&&history?.n>=3&&mini+mvp>=2&&mini+mvp>mob&&!profile.slow;
  const bossWeight=bossPressure?Math.max(.48,profile.boss):profile.boss;
  const large=raid?raidLargeShare(ctx,ctx.flowStage??history?.stage??"abyss_03",bossWeight):mode==="boss"&&ctx.mobTraits?.[ctx.flowStage]?.size==="large"?1:mode==="boss"&&ctx.flowStage==="world_boss"?1:null;
  const year=amatsuPolicy(ctx.skillRegistry,focus,spec.skillIds,mode,history,bossWeight);
  const base=target.stats;
  const body=waveBodyPolicy(mode,job.id,history,ctx.flowStage||ctx.raidStage,scoreParty(activeParty(target,mode,ctx)));
  const whisper=body?base.str>=80:[base.str,base.vit,base.luk].some(v=>v>=80);
  let latestCardStats=null,latestCardLife=0;
  function score(){
    for(const {item,i} of [...orange,...blue])item.jewels[i]=null;
    const initial=ctx.stats(draft);
    if(!Number.isFinite(attackPower(initial||{},power))||!Number.isFinite(initial.critChance)||!Number.isFinite(initial.critMult))return NaN;
    const owned=chooseOrange(initial,stock,orange.length,false,usesMastery(ctx,spec),venomSpec(spec),profile.area);
    const picks=ctx.isOwner&&owned.length<orange.length?chooseOrange(initial,stock,orange.length,true,usesMastery(ctx,spec),venomSpec(spec),profile.area):owned;
    orange.forEach(({item,i},k)=>{
      const pick=picks[k];
      item.jewels[i]=pick?.missing?pick.key.slice(0,-1)+"0":pick?.key||null;
    });
    let dr=initial.damageReduction;
    const used={};
    for(const {item,i} of blue){
      const prefix=dr>=.6-1e-9?"b.hp.":"b.dr.";
      const key=[4,3,2,1,0].map(q=>prefix+q).find(k=>stock[k]>(used[k]||0))||(ctx.isOwner?prefix+"0":null);
      if(!key)continue;
      item.jewels[i]=key;used[key]=(used[key]||0)+1;
      if(prefix==="b.dr.")dr+=[.005,.0075,.01,.0125,.015][Number(key.at(-1))];
    }
    const s=ctx.stats(draft);latestCardStats=s;
    const crit=expectedCrit(s,s.critChance,s.critMult,usesMastery(ctx,spec));
    const output=mode==="boss"?Math.pow(1+Math.max(0,s.haste),profile.cycle)*crit:
      Math.exp(headOutput(s,profile,usesMastery(ctx,spec))-profile.area*Math.log(s.areaMult??1));
    const atk=attackPower(s,power)*s.damageMult*output*
      Math.exp(year.value(s));
    const bossShare=bossWeight;
    // Alice amplifies incoming mob hits and reduces boss hits. Boss-only fights have no waves.
    const mobShare=bossPressure?mob/(mob+mini+mvp):profile.crowd/(profile.crowd+bossShare);
    const physical=(1-(s.ext?.physicalResist||0))*(1+(2*mobShare-1)*(s.ext?.aliceGuard||0));
    const magical=(1-(s.ext?.magicResist||0))*(1-(s.ext?.magicWardChance||0))*(mode==="raid"?1-(s.ext?.spellBreakChance||0):1);
    const exposure=Math.max(.05,physical*(1-profile.magic)+magical*profile.magic);
    const life=s.maxHp/((1-Math.min(.6,s.damageReduction))*(1-Math.min(.5,s.flee)*(mode==="raid"?1-profile.magic:1))*exposure);
    latestCardLife=life*(1+(s.armor||0)/100);
    const coverage=(mode==="raid"?.65*Math.log(Math.min(1.4,s.areaMult??1)):0)+profile.area*Math.log(s.areaMult??1)+profile.move*Math.log(s.speedMult??1);
    const boss=Math.log(s.bossUndeadMult??1)+Math.log(s.bossEliteMult??1)+
      physicalShare*Math.log1p(s.ext?.physicalBossDamage||0);
    // Weight Minorous only by the estimated large-target share of physical damage.
    const sizeBonus=physicalShare*(large??0)*Math.log1p(s.ext?.physicalLargeDamage||0);
    const physicalBonus=physicalShare*Math.log1p(s.ext?.physicalDamage||0);
    const sustain=Math.log1p((s.armor??0)/100)+Math.log1p(5*(s.regen??0)/s.maxHp);
    const footwear=body&&cards.shoes?.includes(4123)?Math.min(.13,Math.max(0,body.move-(s.speedMult??1)+.12)):0;
    const defense=body?(body.risk?1.6:body.life*(body.slow?.75:1)):1;
    const ext=s.ext||{}, magicShare=1-physicalShare;
    // Conditional effects are weighted only for the selected damage family and encounter.
    // Wraith's DoT effect is deliberately not scored as direct venom_knife damage.
    const conditional=Math.log1p(magicShare*bossShare*(ext.magicBossDamage||0))+
      Math.log1p(physicalShare*(1-bossShare)*(ext.physicalMobDamage||0))+
      (["arrow_vulcan","dissonance"].includes(focus)?Math.log1p(ext.performerDamage||0):0)+
      (["fire_pillar","meteor_storm"].includes(focus)?Math.log1p(ext.wizardFireDamage||0):0);
    const timing=spellTiming(ctx.skillRegistry?.[focus]);
    let cast=0;
    if(timing){
      const cd=timing.cd/(1+Math.max(0,s.haste||0)),base=timing.cast*Math.max(0,1-(s.dex||0)/timing.dex);
      // abbey.score already includes cast haste, so this term covers only actual variable cast reduction.
      cast=Math.log((base+cd)/(base*Math.max(0,1-(ext.darkIllusion||0))+cd));
    }
    return footwear+abbey.score(s)+Math.log(atk)+sizeBonus+physicalBonus+bossShare*boss+coverage+defense*profile.life*(Math.log(life)+sustain)+
      conditional+cast+Math.log(martyrBase(focus,s.maxHp));
  }
  let best=score();
  if(!Number.isFinite(best))return spec.cards;
  const fullAuditRegistry=!!(ctx.cardsRegistry[4001]?.bonuses&&ctx.cardsRegistry[4626]?.bonuses&&ctx.cardsRegistry[4419]?.bonuses);
  const initialPlan=Object.fromEntries(Object.entries(cards).map(([slot,row])=>[slot,row.slice()]));
  const initialLife=latestCardLife,initialHp=latestCardStats?.maxHp||0;

  // Enumerate equivalent splits instead of permuting identical sockets. Each trial
  // goes through the same character stats and actual orange-gem optimizer.
  const katar=job.id==="assassin_cross"&&ctx.stats(draft).critChanceScale===2;
  function optimizeSplit(group,first,second,limit){
    const holes=[];
    for(const slot of group)for(const [i,id] of (cards[slot]||[]).entries()){
      if(id!==first&&id!==second)continue;
      if(scan.changes.has(id)&&!measurable(ctx.cardsRegistry[id]))continue;
      holes.push([slot,i,id]);
    }
    if(!holes.length)return;
    const compound=expectedCardCompound(ctx,holes[0][0],gear[holes[0][0]]);
    if([first,second].some(id=>ctx.cardsRegistry[id]?.compound!==compound))return;
    holes.sort((a,b)=>Number(b[2]===first)-Number(a[2]===first));
    const initial=holes.filter(h=>h[2]===first).length;
    let winner=initial;
    const set=n=>holes.forEach(([slot,i],k)=>{cards[slot][i]=k<n?first:second;});
    for(let n=0;n<=Math.min(limit,holes.length);n++){
      if(n===initial)continue;
      if(!ctx.isOwner&&(n-initial>(free[first]||0)||initial-n>(free[second]||0)))continue;
      set(n);
      const value=score();
      if(value>best+1e-7){best=value;winner=n;}
    }
    set(winner);
    free[first]=(free[first]||0)+initial-winner;
    free[second]=(free[second]||0)+winner-initial;
  }
  // Compare same-slot candidates; keep proc, revival, skill and dungeon-specific cards locked.
  for(const slot of accessoriesOnly?[]:SLOTS){
    const row=cards[slot]||[];
    for(let i=0;i<row.length;i++){
      const original=row[i];
      if(mode==="raid"&&((slot==="armor"&&i===0)||slot==="acc1"&&[4144,4384].includes(original)||slot==="shoes"&&original===4123))continue;
      let options=[];
      if(slot.startsWith("acc")&&[4144,4384,4145].includes(original))continue;
      if(!original || (scan.changes.has(original)&&!measurable(ctx.cardsRegistry[original])))continue;
      if(defend&&slot==="shoes"&&original===300297)options=[4123,4378];
      if(slot==="shield"&&shieldPool.includes(original)&&expectedCardCompound(ctx,slot,gear[slot])==="shield"){
        // score() rebuilds DR gems for each trial and caps mitigation at 60%.
        if(mode!=="boss"&&i===0)options=bossPressure?[4138,4128,4253]:[4138,4128];
      }
      if(slot==="weapon"&&original===4625&&physicalShare===1)options=[fallback];
      if(slot==="garment"&&[4303,4174].includes(original))options=[4174,4525,4183,4328,4415];
      if(mode==="raid"&&slot==="garment"&&original===4415&&job.id==="paladin"&&i===0&&profile.spikes)options=[4174];
      if([4148,4330].includes(original))options=defend?[4148,4330,4372,4112]:[4148,4330];
      if([4372,4112].includes(original))options=attack?[4372,4112,4148,4330]:[4372,4112];
      const lockedSplit=(katar||stalkerBoss||venomSpec(spec))&&[4331,4225].includes(original);
      if(!lockedSplit&&[4331,4225,4418,4297].includes(original))options=[4331,4225,4418,...(ranged?[4297]:[])];
      // Compare offensive sockets while retaining at least one Baphomet for waves.
      const raidWeapon=raid&&slot==="weapon";
      if(raidWeapon){
        const flex=spec.cards.weapon.findIndex(id=>id===4305||id===4147);
        const bossId=spec.cards.weapon.includes(4140)?4140:4137;
        if(i===flex)options=physicalShare===1?[4305,4147,bossId]:[4147,bossId];
        if(original===4126&&large!=null)options=[4140];
      }
      if(mode==="clear"&&slot==="weapon"&&original===4318&&!defend)options.push(4147);
      if(mode==="raid"&&(slot==="weapon"||slot==="shield"&&expectedCardCompound(ctx,slot,gear[slot])==="weapon")&&[4126,4140,4137,4305,4147].includes(original)){
        options.push(4147,4121);
        if(physicalShare===1)options.push(4305);
      }
      if(mode==="raid"&&slot.startsWith("head_")&&[4148,4330,4372,4112].includes(original)){
        options.push(4148,4330,4229);
      }
      if(mode!=="boss"&&slot==="weapon"&&original===4147&&row.filter(id=>id===4147).length===1)continue;
      const worn=current[slot][i];
      const protect=scan.changes.has(worn)&&measurable(ctx.cardsRegistry[worn]);
      if(measurable(ctx.cardsRegistry[original])&&!(raidWeapon&&[4126,4140,4137].includes(original))){
        options.push(...(extra[slot]||[]).filter(id=>!amatsuIds.has(id)&&!abbeyEffects.has(id)&&!lockedSplit));
        if(protect)options.push(worn);
      }
      const special=abbeyOptions(original,slot,mode,abbey,history);
      if(expectedCardCompound(ctx,slot,gear[slot])==="weapon"&&abbeyWeaponIds.includes(original)){
        if((magic||hybrid)&&measurable(ctx.cardsRegistry[4440])){
          special.push(4440);
          if(mode==="boss")options.push(4137,4121);
        }else if(mode==="boss"&&[4137,4121,4440].includes(original))options.push(4140,4126);
        if(original===4440)options.push(...(mode==="boss"?[4137,4140,4126]:[4147,4121,4305]));
      }
      for(const id of special)if(!abbeyEffects.has(id)||extra[slot]?.includes(id)||id===4440&&expectedCardCompound(ctx,slot,gear[slot])==="weapon")options.push(id);
      if(body&&slot==="garment"&&[4303,4183,4174].includes(original)){
        if(!body.stable&&!body.risk&&(original!==4303||whisper))continue;
        options=body.risk?[4183,4174,4525,4129]:[4183,4129];
        if(whisper&&base.str>=80&&i===0)options.push(4303);
        if(body.risk&&i===1&&original!==4174&&ctx.cardsRegistry[4174]?.compound==="garment"&&(ctx.isOwner||free[4174]>0))options=[4174];
      }
      if(body&&slot==="shoes"&&i===0&&original===300297)continue;
      if(body&&slot==="shoes"&&i===1&&[300297,4100,4123,4441,4435].includes(original))
        options=[300297,4100,4123,...special];
      if(body&&slot==="armor"&&i===(raid?1:0)){
        if(!body.risk&&!body.stable)continue;
        const guard=body.guard;
        options=guard?[guard]:[4008,4419];
      }
      if(body&&slot==="armor"&&i!==(raid?1:0))continue;
      const forceGuard=body?.risk&&options.length===1&&["armor","garment"].includes(slot);
      let chosen=original,high=forceGuard?-Infinity:original===4303&&!whisper?-Infinity:best;
      for(const id of new Set(options)){
        if(id===4128&&mode==="boss")continue;
        if(id===4625&&(!magic&&!hybrid||Object.values(cards).some(row=>row.includes(4625))))continue;
        const fresh=scan.changes.has(id);
        if(abbeyEffects.has(id)){
          if(!special.includes(id)||!measurable(ctx.cardsRegistry[id]))continue;
          // Avoid concentrating conditional effects in every flexible socket.
          if(id!==4440&&Object.values(cards).some(row=>row.includes(id)))continue;
        }
        if(fresh&&(!measurable(ctx.cardsRegistry[id])||(!ctx.makeOwnerItem&&!(free[id]>0))||(!special.includes(id)&&!measurable(ctx.cardsRegistry[original]))))continue;
        if(id===original||ctx.cardsRegistry[id]?.compound!==expectedCardCompound(ctx,slot,gear[slot])||(!ctx.isOwner&&!(free[id]>0)))continue;
        row[i]=id;
        const value=score();
        if(Number.isFinite(value)&&(value>high+1e-7 || (protect&&id===worn&&value>=high))){chosen=id;high=value;}
      }
      row[i]=chosen;
      if(chosen!==original){free[original]++;free[chosen]=(free[chosen]||0)-1;best=high;}
    }
  }
  // Re-evaluate the complete crit/damage split after other cards are settled.
  if(!accessoriesOnly)optimizeSplit(["head_top","head_mid","head_low"],4330,4148,6);
  {
    // Keep revival, ward and conditional effects in place. Compare all flexible
    // sockets jointly, including Beelzebub's actual haste even on physical skills.
    // Known revised signatures are eligible; unknown future signatures stay locked.
    const holes=[];
    const available={...free};
    for(const slot of ["acc1","acc2"])for(const [i,id] of (cards[slot]||[]).entries()){
      if(gear[slot]?.locked||gear[slot]?.socketLocked||gear[slot]?.cardLocked)continue;
      if(!waveCards.includes(id)||scan.changes.has(id)&&!measurable(ctx.cardsRegistry[id]))continue;
      holes.push({slot,i,id});available[id]=(available[id]||0)+1;
    }
    const options=waveCards.filter(id=>(id!==4175||year.melee>0&&amatsuCard(ctx.cardsRegistry[id]))&&(id!==4145||timingKit.cast)&&ctx.cardsRegistry[id]?.compound==="accessory"&&
      (!scan.changes.has(id)||measurable(ctx.cardsRegistry[id]))&&(id!==4297||ranged));
    if(holes.length&&holes.length<=3&&options.length){
      const original=holes.map(h=>h.id);
      // Compare the full three-socket mix with native capped critical chance,
      // physical hit share, and actual haste. Keep the fourth socket for Osiris.
      let winner=original,high=score(),noBeelz=original.includes(4145)?null:{row:original.slice(),score:high};
      const set=row=>holes.forEach(({slot,i},k)=>cards[slot][i]=row[k]);
      const row=[];
      function compare(from){
        if(row.length===holes.length){
          set(row);
          const value=score();
          if(value>high+1e-7){winner=row.slice();high=value;}
          if(!row.includes(4145)&&(!noBeelz||value>noBeelz.score))noBeelz={row:row.slice(),score:value};
          return;
        }
        for(let k=from;k<options.length;k++){
          const id=options[k];
          if((!ctx.isOwner||amatsuIds.has(id))&&!(available[id]>0))continue;
          available[id]=(available[id]||0)-1;row.push(id);
          compare(k);row.pop();available[id]++;
        }
      }
      compare(0);
      // Do not keep a variable-cast card for an instant skill when its
      // genuine cooldown/other stat benefit is negligible. Real cooldown
      // gains (including magic instant skills) still compete normally.
      const timing=spellTiming(ctx.skillRegistry?.[focus]);
      set(winner);score();
      const instant=!timing||(latestCardStats.ext?.darkIllusion||0)>=1||latestCardStats.dex>=timing.dex;
      if(instant&&noBeelz&&high-noBeelz.score<=.012)winner=noBeelz.row;
      set(winner);
      for(const id of original)free[id]=(free[id]||0)+1;
      for(const id of winner)free[id]=(free[id]||0)-1;
    }
  }

  // Compare complete six-socket plans, not six independent local maxima.
  // Locked effects such as Dark Illusion and special proc cards stay in place.
  if(!accessoriesOnly&&(mode==="clear"||mode==="raid")){
    const slots=["head_top","head_mid","head_low"];
    const pool=[4148,4330,4524,4372,4112,4143];
    const holes=slots.flatMap(slot=>(cards[slot]||[]).map((id,i)=>({slot,i,id})))
      .filter(h=>h.id!==4109&&pool.includes(h.id)&&!scan.changes.has(h.id));
    const n=holes.length;
    if(n&&slots.every(s=>cards[s]?.length===2)){
      const available={...free};
      for(const h of holes)available[h.id]=(available[h.id]||0)+1;
      const candidates=new Map();
      function add(row){
        const cost={};
        for(const id of row){
          if(ctx.cardsRegistry[id]?.compound!=="headgear"||scan.changes.has(id))return;
          cost[id]=(cost[id]||0)+1;
          if(!ctx.isOwner&&cost[id]>(available[id]||0))return;
        }
        candidates.set(row.slice().sort().join(),row);
      }
      const desired=magic&&!hybrid?[4330]:hybrid?[4148,4330]:[4148];
      if(job.id==="creator"&&!magic&&!hybrid)desired.push(4524);
      for(const core of desired){
        add(Array(n).fill(core));
        if(profile.risk)for(const guard of [4112,4372])for(let count=1;count<=Math.min(n,2);count++)add(Array(n-count).fill(core).concat(Array(count).fill(guard)));
      }
      if(hybrid)for(let i=1;i<n;i++)add(Array(i).fill(4330).concat(Array(n-i).fill(4148)));
      const set=row=>holes.forEach(({slot,i},k)=>cards[slot][i]=row[k]);
      let winner=holes.map(h=>h.id);
      const before=score();
      // Ignore tiny gains to avoid socket churn between consecutive runs.
      let high=before+.005;
      for(const row of candidates.values()){
        set(row);
        const value=score();
        if(value>high){winner=row;high=value;}
      }
      set(winner);
    }
  }
  if(!accessoriesOnly&&mode!=="boss"){
    const dual=cards.shield?.length===4&&gear.shield&&expectedCardCompound(ctx,"shield",gear.shield)==="weapon";
    const slots=dual?["weapon","shield"]:["weapon"];
    const holes=slots.flatMap(slot=>(cards[slot]||[]).map((id,i)=>({slot,i,id})))
      .filter(h=>(waveWeaponIds.includes(h.id)&&!scan.changes.has(h.id)||h.id===4440&&measurable(ctx.cardsRegistry[h.id])));
    if(holes.length&&slots.every(slot=>cards[slot]?.length===4)){
      const available={...free};
      for(const h of holes)available[h.id]=(available[h.id]||0)+1;
      const set=row=>holes.forEach(({slot,i},k)=>cards[slot][i]=row[k]);
      let winner=holes.map(h=>h.id),high=score()+.005;
      for(const row of waveWeaponPlans(holes.length,{physicalShare,ranged,raid,pressure:bossPressure,slow:profile.slow,necromancer:(magic||hybrid)&&measurable(ctx.cardsRegistry[4440])})){
        const need={};
        if(row.some(id=>{
          need[id]=(need[id]||0)+1;
          const def=ctx.cardsRegistry[id];
          return def?.compound!=="weapon"||scan.changes.has(id)&&(id!==4440||!measurable(def))||def.uniquePerCharacter&&need[id]>1||
            !ctx.isOwner&&need[id]>(available[id]||0);
        }))continue;
        set(row);
        const value=score();
        if(value>high){high=value;winner=row;}
      }
      set(winner);
    }
  }
  // The full ordinary-card audit is a bounded between-run comparison, not per-frame work.
  // Every candidate must match its reviewed upstream signature; prize cards are excluded.
  if(fullAuditRegistry){
    const protectedIds=new Set([4144,4384,4386,4115,4318,4625,4109,4166,4168,4299,4136,4146,4190]);
    const simpleGroups=new Set([1,2,3,4,5,6,7,9,10,11,16,18,19,27,35,36,37,38,39,40,100]);
    const verified=id=>!!auditedCardEffects[id]&&ctx.cardsRegistry[id]&&effectSignature(ctx.cardsRegistry[id])===auditedCardEffects[id];
    const candidates=(compound)=>{
      const result=[];
      for(const key of Object.keys(auditedCardEffects)){
        const id=Number(key),c=ctx.cardsRegistry[id];
        if(!verified(id)||c.compound!==compound||protectedIds.has(id))continue;
        if(amatsuIds.has(id)){
          if(year.can(id,latestCardStats))result.push(id);
          continue;
        }
        if(c.uniquePerCharacter)continue;
        if(id===4251){if(physicalShare<1&&bossWeight>0)result.push(id);continue;}
        if(id===4626){if(physicalShare>0&&bossWeight<1)result.push(id);continue;}
        if(id===4169){if(spellTiming(ctx.skillRegistry?.[focus]))result.push(id);continue;}
        if(id===4277){if(["arrow_vulcan","dissonance"].includes(focus))result.push(id);continue;}
        if(id===4438){if(soulSpells.has(focus))result.push(id);continue;}
        if(id===4297){if(ranged)result.push(id);continue;}
        if(id===4305){if(physicalShare>0)result.push(id);continue;}
        if(id===4145||id===4440){if(id===4145?timingKit.cast:physicalShare<1)result.push(id);continue;}
        if(id===4303||id===4126||id===4140){if(id===4303||physicalShare>0&&bossWeight>0)result.push(id);continue;}
        if(c.bonuses?.length&&c.bonuses.every(b=>simpleGroups.has(b.group.id)))result.push(id);
      }
      return result;
    };
    score();const floorLife=Math.max(latestCardLife,initialLife)*.95,floorHp=Math.max(latestCardStats?.maxHp||0,initialHp)*.95;
    const safe=()=>latestCardLife>=floorLife&&(latestCardStats?.maxHp||0)>=floorHp;
    const groups=accessoriesOnly?[["acc1","acc2"]]:[["weapon",...(gear.shield&&expectedCardCompound(ctx,"shield",gear.shield)==="weapon"?["shield"]:[])],...(gear.shield&&expectedCardCompound(ctx,"shield",gear.shield)==="shield"?[["shield"]]:[]),["head_top","head_mid","head_low"],["armor"],["garment"],["shoes"],["acc1","acc2"]];
    // Rebuild stock from original worn items, rather than trusting counters from earlier trial passes.
    const reserve={...target.cards};
    for(const item of target.inventory){
      if(active.has(item.uid)||old.has(item.uid)&&!ctx.unequipHolder?.(target,item.uid))
        for(const id of item.cards||[])if(id)reserve[id]=(reserve[id]||0)+1;
    }
    for(const row of Object.values(cards))for(const id of row)if(id)reserve[id]=(reserve[id]||0)-1;
    let baph=mode!=="boss"?cards.weapon?.indexOf(4147):-1;
    for(const slots of groups){
      const holes=slots.flatMap(slot=>(cards[slot]||[]).map((id,i)=>({slot,i,id}))).filter(h=>{
        const item=gear[h.slot];
        if(item?.locked||item?.cardLocked||item?.socketLocked)return false;
        if(mode==="raid"&&h.slot.startsWith("acc"))return false;
        if(!verified(h.id)||protectedIds.has(h.id)||h.slot==="weapon"&&h.i===baph)return false;
        if(body?.risk&&(h.slot==="armor"&&h.id===body.guard||h.slot==="garment"&&h.id===4174))return false;
        return true;
      });
      if(!holes.length)continue;
      const compound=expectedCardCompound(ctx,holes[0].slot,gear[holes[0].slot]);
      const pool=candidates(compound);
      const ranked=new Map();
      // Screen all modeled candidates at one representative hole, then compare
      // the strongest candidates at the remaining holes. Retain the current card.
      for(let n=0;n<holes.length;n++){
        const h=holes[n],row=cards[h.slot],original=row[h.i];
        const beforeTrial=score();let winner=original,high=beforeTrial+.005;
        const shortlist=n===0?pool:[...ranked].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([id])=>id);
        for(const id of shortlist){
          if(id===original||(!ctx.isOwner&&!(reserve[id]>0))||id===4626&&row.includes(4626))continue;
          if(ctx.cardsRegistry[id]?.uniquePerCharacter&&Object.values(cards).some(a=>a.includes(id)))continue;
          if(amatsuIds.has(id)&&(!(reserve[id]>0)||!year.can(id,latestCardStats)))continue;
          row[h.i]=id;
          const value=score();
          row[h.i]=original;
          if(n===0)ranked.set(id,value);
          if(id===4145&&(!spellTiming(ctx.skillRegistry?.[focus])||(latestCardStats.ext?.darkIllusion||0)>=1)&&value-beforeTrial<=.012)continue;
          if(Number.isFinite(value)&&safe()&&value>high){winner=id;high=value;}
        }
        row[h.i]=winner;
        if(winner!==original){reserve[original]=(reserve[original]||0)+1;reserve[winner]=(reserve[winner]||0)-1;}
      }
    }
    score();
  }
  if(fullAuditRegistry&&!ctx.session&&target.id&&trainingLearningEnabled()){
    // Explicit NPC application uses local evidence only for the exact already
    // worn winner with the same selected skills, stage and team configuration.
    const p=planForAudit(ctx,target),stage=ctx.flowStage||ctx.raidStage||p?.stage;
    const sameSkills=Array.isArray(p?.skills)&&Array.isArray(spec.skillIds)&&p.skills.length===spec.skillIds.length&&p.skills.every(id=>spec.skillIds.includes(id));
    const champion=sameSkills&&p.focus===spec.skill&&p.deity===spec.deity?
      localAcceptedCard(target,mode,stage,p,localPartyConfigKey(readPref("squad."+target.id,null)),undefined,resolveLearningRuleset(ctx)):null;
    if(champion&&!(champion.index===0&&(champion.slot==="acc1"||mode==="raid"&&champion.slot==="armor"))&&current[champion.slot]?.[champion.index]===champion.b&&
       cards[champion.slot]?.length>champion.index&&localCardVerified(ctx,champion.b)){
      const row=cards[champion.slot],i=champion.index,prior=row[i];
      row[i]=champion.b;
      score();
      const available=(target.cards?.[champion.b]||0)+Object.values(current).flat().filter(id=>id===champion.b).length;
      const required=Object.values(cards).flat().filter(id=>id===champion.b).length;
      if(required>available||latestCardLife<initialLife*.95||(latestCardStats?.maxHp||0)<initialHp*.95)row[i]=prior;
    }
  }
  if(fullAuditRegistry){
    score();
    // The legacy and expanded passes must collectively respect the same floor,
    // not just a floor relative to the last trial. Keep explicit historical
    // emergency protection if it responds to hazards not represented by EHP.
    if(!body?.risk&&(latestCardLife<initialLife*.95||(latestCardStats?.maxHp||0)<initialHp*.95)){
      for(const [slot,row] of Object.entries(initialPlan))cards[slot].splice(0,cards[slot].length,...row);
      score();
    }
  }
  // Trial cooldown across slots after attack, gems and mitigation have been scored.
  // Never add a variable-cast card for instant attacks solely on its printed stats.
  if(fullAuditRegistry&&(!timingKit.cast||mode!=="boss"&&history?.style==="防禦")){
    const spare={...target.cards};
    for(const it of target.inventory)if(active.has(it.uid)||old.has(it.uid)&&!ctx.unequipHolder?.(target,it.uid))
      for(const id of it.cards||[])if(id)spare[id]=(spare[id]||0)+1;
    for(const row of Object.values(cards))for(const id of row)if(id)spare[id]=(spare[id]||0)-1;
    const available=id=>spare[id]>0&&ctx.cardsRegistry[id]&&effectSignature(ctx.cardsRegistry[id])===auditedCardEffects[id];
    const flexible=[];
    for(const slot of ["acc1","acc2"])for(const [i,id] of (cards[slot]||[]).entries()){
      if(!timingKit.cast&&id===4145){
        const attack=[4225,4331].find(available);
        if(!attack)continue;
        cards[slot][i]=attack;spare[attack]--;spare[id]++;
      }
      if(!gear[slot]?.locked&&!gear[slot]?.socketLocked&&!gear[slot]?.cardLocked&&waveCards.includes(cards[slot][i]))flexible.push([slot,i]);
    }
    const sample=()=>{
      const value=score(),s=latestCardStats;
      const hit=attackPower(s,power)*s.damageMult*expectedCrit(s,s.critChance,s.critMult,usesMastery(ctx,spec))*Math.exp(year.value(s))*martyrBase(focus,s.maxHp);
      return {value,hit,life:latestCardLife,haste:s.haste,output:hit*(1+Math.max(0,s.haste))};
    };
    if(!timingKit.cast&&timingKit.cooldown&&flexible.length){
      const baseline=sample();
      let best=baseline,choice;
      const seen=new Set();
      const trial=(slot,i,id)=>{
        const row=cards[slot],old=row[i],key=id+":"+old;
        if(!available(id)||seen.has(key)||gear[slot]?.locked||gear[slot]?.cardLocked||gear[slot]?.socketLocked)return;
        seen.add(key);row[i]=id;
        const next=sample();row[i]=old;
        if(balancedCooldown(baseline,next)&&next.value>best.value){choice={row,i,id};best=next}
      };
      if(!accessoriesOnly)for(const slot of ["head_top","head_mid","head_low","armor"])
        for(const [i,id] of (cards[slot]||[]).entries()){
          if(slot==="armor"){if([4001,4008,4047,4054,4216,4417].includes(id))trial(slot,i,4419)}
          else if([4148,4112,4372].includes(id))trial(slot,i,4330);
        }
      for(const [slot,i] of flexible)trial(slot,i,4145);
      if(choice)choice.row[choice.i]=choice.id;
    }
    if(mode!=="boss"&&history?.style==="防禦"&&history.n>=3&&!bossPressure&&available(4324)&&
       !Object.values(cards).some(row=>row.includes(4324))){
      let best=-Infinity,pick;
      for(const [slot,i] of flexible){
        const row=cards[slot],prior=row[i];
        if(gear[slot]?.locked||gear[slot]?.cardLocked||gear[slot]?.socketLocked)continue;
        row[i]=4324;const value=score();row[i]=prior;
        if(value>best){best=value;pick=[row,i]}
      }
      if(pick)pick[0][pick[1]]=4324;
    }
  }
  if(mode==="raid"&&cards.armor)cards.armor=raidArmor(cards.armor);
  return requireOsiris(ctx)?fixedOsirisCards(cards):cards;
}

// Only called between completed local training runs, on a freshly read character.
// Share the existing cloud combat log. Never pool different stages, parties or difficulties.
// Scenario endpoints mirror the game, without guessing how many times a skill hit.
const isolated = {enemies:[],time:0};
const surrounded = {enemies:Array.from({length:4},()=>({x:1,y:1,hp:1})),time:0};
const victim = {x:0,y:0};
export function flowFactor(id,mode){
  const factor=id==="venom_dust"?poisonDamageFactor:skillDamageFactor;
  const hit={src:id};
  // Piercing and finishing are conditional. Compare their potential only
  // in the relevant part of the rotation, never as a blanket multiplier.
  const solo=factor(isolated,victim,hit);
  const crowd=factor(surrounded,victim,{...hit,pierced:true});
  const weight=objectives[mode]?.crowd??.5;
  let value=solo+(crowd-solo)*weight;
  if(id==="advanced_chain_crush"){
    const last={...hit,finisher:true};
    const finish=(1-weight)*factor(isolated,victim,last)+weight*factor(surrounded,victim,last);
    value=(5*value+CHAIN_CRUSH_FINISHER*finish)/(5+CHAIN_CRUSH_FINISHER);
  }
  return value;
}
// Newest first. Ignore legacy records with no kill count and short starts.
export function wavePressure(rows,profile,history){
  if(profile.crowd<.7)return false;
  if(history?.rx){
    const [mob=0,mini=0,mvp=0,,pool=0,spell=0]=history.rx;
    if(mini+mvp>mob||spell>=2||pool>=2)return false;
    if(mob>=2)return true;
  }
  if(history?.style==="防禦"&&!history?.rx)return true;
  const rates=rows.filter(r=>Number.isFinite(r.kills)&&r.kills>=0&&r.seconds>=30).map(r=>r.kills/r.seconds);
  if(rates.length<6)return false;
  const median=a=>a.sort((x,y)=>x-y)[1];
  return median(rates.slice(0,3))<.85*median(rates.slice(3,6));
}

// Only revisit a verified preset or the last single-point variant produced here.
// Never touch custom allocations, progression points or learned skill unlocks.
const talentVariants=new Map();
const talentSignature=t=>JSON.stringify(Object.entries(t).filter(([,n])=>n>0).sort());
// Evaluate after gear, gems and skill selection, never in the combat loop.
export function waveTalentReview(ctx,c,mode,p,h,manual=false,report=null){
  if(!["clear","raid"].includes(mode)||c.jobLevel!==100||(!manual&&!(h?.n>=3))||
    !ctx.talentsRegistry||!ctx.lineage||!ctx.flowSkills||!ctx.stats||!ctx.validateTalents||
    !ctx.canRankTalent||!ctx.talentSelection||!p?.skills?.includes(p.focus))return "";
  const party=scoreParty(activeParty(c,mode,ctx));
  const risk=mode==="raid"&&ctx.raidTier===3?.3:.5;
  const danger=h?.n>=3&&(h.style==="防禦"||Math.max(h.deaths||0,h.revives||0)>=
    h.n*(risk+(party.members.some(m=>m.role==="heal")?.1:0)));
  // Leave the survival allocation produced by tuneFlowTalents intact under pressure.
  if(danger)return "";
  const selected=new Set([...p.skills,p.focus,p.deity,"basic","@basic"]);
  const reg=ctx.talentsRegistry, lineage=ctx.lineage(c.job), stats=ctx.stats(c);
  const crit=Math.min(1,stats.critChance||0);
  const poison=["enchant_poison","advanced_deadly_poison","venom_knife","advanced_create_poison"].some(id=>selected.has(id));
  const area=stats.areaMult||1;
  const weight=t=>{
    if(t.id==="thief.2.ambush")return crit>=.5?6*crit:0;
    if(t.id==="thief.0.toxicology")return poison?2*Math.max(1,stats.poisonIntX||1):0;
    const id=t.mod?.skill,per=t.mod?.per;
    if(!per||!p.skills.includes(id))return 0;
    const coverage=(per.area||0)/area*(p.deity===id?1.5:1)*(h?.waveSlow?2:1);
    return (id===p.focus?3:id===p.deity?2:1)*(coverage+(per.count||0)*.3+(per.dmg||0)+(per.cd||0));
  };
  const sel=ctx.talentSelection(c,[c.spec,c.secondarySpec].filter(Number.isInteger));
  const candidates=Object.values(reg).filter(t=>lineage.includes(t.job)&&!t.learn&&!t.path&&
    (c.talents[t.id]||0)<t.maxRank&&weight(t)>0).sort((a,b)=>weight(b)-weight(a));
  let ranks=c.talents,checks=0;
  const notes=[];
  outer:for(const to of candidates){
    for(const id of Object.keys(ranks)){
      const from=reg[id],s=from?.mod?.skill;
      if(!s||selected.has(s)||s.includes(":")||from.learn||from.path||from.job!==to.job||
        Object.keys(ranks).some(k=>reg[k]?.req===id))continue;
      if(++checks>24)break outer;
      const next={...ranks};
      if(!--next[id])delete next[id];
      if(!ctx.canRankTalent(to,c.job,c.jobLevel,next,sel))continue;
      next[to.id]=(next[to.id]||0)+1;
      const valid=ctx.validateTalents(Object.entries(next),c.job,c.jobLevel,sel);
      if(talentSignature(valid)!==talentSignature(next))continue;
      const options=ctx.flowSkills({...c,talents:valid});
      if(!p.skills.every(k=>options.has(k))||!options.get(p.focus)?.deity||!options.get(p.deity)?.deity)continue;
      ranks=valid;notes.push(from.name+" → "+to.name);
      if(notes.length===2)break outer;
      break;
    }
  }
  if(!notes.length)return "";
  c.talents=ranks;
  if(report)report.moved=notes.length;
  return "清怪天賦 · "+notes.join("、");
}
export function tuneFlowTalents(ctx,hero,entry,mode,spec,history,profile){
  if((entry.id==="sniper"&&mode==="clear")||(entry.id==="stalker"&&mode==="raid"))
    return ""; // right attack path is fixed; never toggle to the old reset path
  if(mode!=="raid"&&!["lord_knight","paladin","high_priest"].includes(entry.id)&&!(entry.id==="champion"&&mode==="boss"))return "";
  if(!hero.id||hero.jobLevel!==100||!history?.key||history.n<5||!spec.calibration||
    !ctx.stats||!ctx.canRankTalent||!ctx.talentSelection||!ctx.validateTalents||!ctx.talentsRegistry)return "";
  const trial={...hero,talents:{...hero.talents}};
  const gear=slot=>ctx.itemsRegistry?.[hero.inventory.find(i=>i.uid===hero.equipped[slot])?.itemId];
  const type=gear("weapon")?.wtype;
  if(!type)return "";
  const validWeapon=t=>(!t.weapons||t.weapons.includes(type))&&(!t.needsShield||gear("shield")?.slot==="shield");
  const key=JSON.stringify([hero.id,entry.id,mode]),sig=talentSignature(hero.talents);
  planTalents(ctx,entry,mode,trial);
  const preset=talentSignature(trial.talents);
  if(trial.spec!==hero.spec||trial.secondarySpec!==hero.secondarySpec||
    (sig!==preset&&talentVariants.get(key)!==sig))return "";
  const registry=ctx.talentsRegistry,baseline=trial.talents;
  const selection=ctx.talentSelection(trial,[trial.spec,trial.secondarySpec].filter(Number.isInteger));
  const skills=new Set([...spec.skillIds,spec.skill,spec.deity,...(spec.gearSkills||[]),"basic"]);
  const raid=mode==="raid",loss=raid&&history.rx||[];
  const sealed=new Set(raid?hero.sealedSkills||[]:[]);
  const unused=t=>!!t.mod?.skill&&sealed.has(t.mod.skill)&&!skills.has(t.mod.skill);
  const {shares={},pressure}=spec.calibration;
  const danger=history.style==="防禦"||raid&&((loss[1]||0)+(loss[2]||0)>=2||loss[5]>=2||loss[4]>=2);
  const weights={...profile,life:profile.life*(danger?1.3:1),area:profile.area*(pressure?1.4:1)};
  const impact=t=>{
    if(!validWeapon(t))return -1;
    if(unused(t))return -.8;
    if(!t.mod)return 0;
    const id=t.mod.skill,per=t.mod.per||{};
    if(!skills.has(id))return -.1;
    const share=shares[id]??(id===spec.skill?0.15:0);
    return share*((per.dmg||0)+weights.cycle*(per.cd||0)+weights.area*(per.area||0));
  };
  const originalStats=ctx.stats(trial);
  const score=talents=>{
    const s=ctx.stats({...trial,talents});
    if(s.maxHp<originalStats.maxHp*.95||danger&&(s.maxHp<originalStats.maxHp||s.damageReduction<originalStats.damageReduction||s.speedMult<originalStats.speedMult))return -Infinity;
    const tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
    const power=s[!raid?(entry.id==="high_priest"?"powerMagic":"powerMelee"):
      tags.includes("hybrid")?"powerHybrid":tags.includes("magic")||spec.primaryStats?.[0]==="int"?"powerMagic":
      spec.primaryStats?.[0]==="dex"&&!tags.includes("melee")?"powerRanged":"powerMelee"];
    return outfitValue(s,weights,false,entry.id)+Math.log(power||1);
  };
  const start=score(baseline);
  if(!Number.isFinite(start))return "";
  const pool=Object.values(registry).filter(t=>!t.learn&&!t.advanced&&!t.path&&
    (t.job===hero.job||ctx.lineage(hero.job)[0]===t.job));
  const donors=pool.filter(t=>baseline[t.id]&&t.id!=="swordsman.1.double_slash"&&
    (raid?(!validWeapon(t)||unused(t)):(!validWeapon(t)||!t.mod||!skills.has(t.mod.skill))))
    .sort((a,b)=>impact(a)-impact(b));
  if(raid&&!donors.length&&sig===preset)return "";
  const receivers=pool.filter(t=>t.id!=="swordsman.1.berserk"&&validWeapon(t)&&!sealed.has(t.mod?.skill)&&(baseline[t.id]||0)<t.maxRank&&(!t.mod||skills.has(t.mod.skill)))
    .sort((a,b)=>impact(b)-impact(a));
  const candidates=[],nodes=Object.keys(baseline).map(k=>registry[k]);
  // Avoid full tree reconstruction for each hypothetical move.
  let budget=16;
  outer:for(const from of donors){
    if(nodes.some(t=>t.req===from.id||t.req2===from.id))continue;
    const reduced={...baseline};
    if(!--reduced[from.id])delete reduced[from.id];
    for(const to of receivers){
      if(to.job!==from.job||from.id===to.id||!ctx.canRankTalent(to,hero.job,hero.jobLevel,reduced,selection))continue;
      const ranks={...reduced,[to.id]:(reduced[to.id]||0)+1};
      const gain=score(ranks)-start+Math.max(0,impact(to));
      if(Number.isFinite(gain)&&gain>.002)candidates.push({from,to,ranks,gain});
      if(--budget===0)break outer;
    }
  }
  let winner;
  for(const {from,to,ranks} of candidates.sort((a,b)=>b.gain-a.gain).slice(0,3)){
    const legal=ctx.validateTalents(Object.entries(ranks),hero.job,hero.jobLevel,selection);
    if(talentSignature(legal)===talentSignature(ranks)){winner={from,to,legal};break;}
  }
  const next=winner?.legal||baseline;
  if(raid&&ctx.flowSkills){
    const options=ctx.flowSkills({...hero,talents:next});
    if(!options||spec.skillIds.some(id=>!options.has(id))||!options.get(spec.deity)?.deity)return "";
  }
  if(sig===talentSignature(next))return "";
  hero.talents=next;
  talentVariants.set(key,talentSignature(next));
  return winner?"天賦 · "+winner.from.name+" → "+winner.to.name+" 1 點 · "+
    (!validWeapon(winner.from)?"武器限制":unused(winner.from)?"封印技能":danger?"保留生存能力":pressure?"清怪":"配裝與技能收益"):"天賦 · 回復流派預設";
}



// Limit this policy to the nine reviewed presets. The other modes keep
// the existing learned ordering, including manual plans and Venom Knife.
// Only the reviewed flows use pulse / reset samples. Never infer missing counters.
const reviewedFlows=new Set(["high_wizard/raid","soul_linker/raid","sniper/boss",
  "stalker/raid","sniper/clear","star_gladiator/boss","ninja/raid"]);
function reviewSkills(ctx,hero,job,mode,spec,history,rows){
  const key=job.id+"/"+mode;
  if(!reviewedFlows.has(key))return spec;
  const base=job.modes[mode],cal=spec.calibration,allowed=ctx.flowSkills?.(hero);
  const share=id=>cal.shares[id]||0;
  const samples=rows.filter(r=>r.pulseStats);
  const metric=(field,id)=>samples.map(r=>r.pulseStats[field]?.[id]).filter(n=>Number.isFinite(n)&&n>=0);
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const pulses=id=>{
    const a=samples.filter(r=>r.pulseStats.p?.[id]>0);
    if(a.length<5)return null;
    return a.reduce((n,r)=>n+(r.pulseStats.h?.[id]||0),0)/a.reduce((n,r)=>n+r.pulseStats.p[id],0);
  };
  const area=key==="high_wizard/raid"?"meteor_storm":"flaming_petals";
  const hits=pulses(area);
  const stable=history.style!=="防禦"&&!history.deaths;
  const crowded=mode!=="boss"&&cal.pressure;
  const slots=base.skillIds.slice(),labels=base.slots5.slice();
  let focus=slots.includes(spec.skill)&&allowed?.get(spec.skill)?.deity?spec.skill:base.skill;
  const notes=[];
  if(hits!=null)notes.push("每波命中 "+hits.toFixed(1)+" 隻");
  const reset=key.startsWith("stalker/")?"back_stab":key==="sniper/clear"?"detecting":null;
  if(reset){
    const opportunities=metric("k",reset),actual=metric("r",reset);
    const viable=opportunities.length>=5&&sum(opportunities)>=3*opportunities.length;
    // Compare the last five alternate runs only after the alternate has actually been used.
    const sustained=actual.length>=5&&sum(actual.slice(0,5))>=10;
    const lastAlternate=samples[0]?.pulseStats?.r?.[reset]!=null;
    if(opportunities.length>=5){
      cal.resetOpportunity=viable&&(lastAlternate?(actual.length<5||sustained):crowded&&actual.length<5)&&
        (reset==="detecting"||share(reset)>=.1);
      // Keep telemetry, but never recommend switching the fixed attack path.
      cal.useReset=attackPathMode(mode)?false:cal.resetOpportunity;
    }
    if(actual.length>=5)notes.push("近五場有效重置 "+sum(actual.slice(0,5))+" 次");
  }
  if(key==="star_gladiator/boss"||key==="ninja/raid"){
    const star=job.id==="star_gladiator",old=star?"counter_kick":"lightning_strike";
    const next=star?"warmth_sun":"flaming_petals",index=slots.indexOf(old);
    const trial=star?stable:crowded&&(!history.rx||history.rx[0]>=2||history.style!=="防禦");
    const observed=Object.hasOwn(cal.shares,next),weak=Object.hasOwn(cal.shares,old)&&share(old)<.08;
    // Periodic damage is already attributed to the source in dmgLog.
    const burn=sum(metric("b",next))/Math.max(1,sum(samples.map(r=>r.total)));
    const useful=share(next)>=Math.max(.06,share(old)+.01)&&(star||hits==null||hits>=1.5);
    if(index>=0&&(!star||hero.talents?.["star_gladiator.0.s1bf"]>0)&&allowed?.has(next)&&!slots.includes(next)&&
       (observed?useful:weak&&trial)&&(star?stable:!history.rx||!(history.rx[1]+history.rx[2]>history.rx[0]||history.rx[5]>=2||history.rx[4]>=2))){
      if(focus===old)focus=base.skill;
      slots[index]=next;labels[index]=star?"太陽的溫暖（二轉·分支0）":"紅炎華（範圍補傷）";
      notes.push(star?"太陽天賦配合近身持續輸出":"紅炎華補足清怪範圍");
      if(burn)notes.push("燃燒占總傷害 "+(burn*100).toFixed(1)+"%");
    }
  }
  // Use a single target for focus, deity and any compatible skill gems.
  if(key==="high_wizard/raid"){
    const alt="advanced_napalm_vulcan";
    if(hits!=null)focus=base.skill;
    if(!crowded&&hits!=null&&hits<1.5&&share(alt)>share(area)+.12&&allowed?.get(alt)?.deity)focus=alt;
    if(focus!==base.skill)notes.push("範圍命中偏低，改強化首領輸出");
  }
  const tuned={};
  for(const slot of ["weapon","shield","acc1","acc2"]){
    const old=recommendedJewelsForSlot(base,mode,slot,ctx.skillJewels);
    if(old.length!==2||!old.every(k=>/^[ry]\./.test(k)))continue;
    const recipe=ctx.skillJewels?.lookup?.(focus);
    const pair=old.map(k=>k.replace(/^[ry]\.[^.]+/,k[0]+"."+focus));
    if(base.gear[slot]?.length&&pair.every(k=>(k[0]==="r"?recipe?.dmg:recipe?.utils?.includes(k.split(".")[2]))&&(!ctx.parseJewel||ctx.parseJewel(k))))tuned[slot]=pair;
  }
  cal.tuned=tuned;
  cal.skillReason=notes.join(" · ")||"保留流派核心技能";
  return {...spec,skill:focus,deity:focus,slots5:labels,skillIds:slots,testedJewels:{...base.testedJewels,...tuned}};
}

function skillPolicyFor(id,mode){
  return id==="paladin"||id==="champion"&&mode==="boss"||
    id==="lord_knight"&&["raid"].includes(mode)||
    mode==="raid"&&["professor","high_wizard"].includes(id);
}
function applySkillPolicy(ctx,hero,job,mode,spec,history){
  if(!skillPolicyFor(job.id,mode)||!spec.calibration||!hero)return spec;
  const base=job.modes[mode],cal=spec.calibration;
  const allowed=ctx.flowSkills?.(hero);
  if(!allowed||base.skillIds.some(id=>!allowed.has(id)))return {...spec,skill:base.skill,deity:base.deity,skillIds:base.skillIds,slots5:base.slots5};
  const profile=scoringProfile(mode,activeParty(hero,mode,ctx),history);
  const supported=profile.party.members.some(m=>["tank","cover","heal","reserve"].includes(m.role)||m.stance);
  const risk=history?.style==="防禦"||(history?.deaths||0)/Math.max(1,history?.n||0)>=(supported?.4:.2);
  const slots=base.skillIds.slice(),labels=base.slots5.slice();
  let focus=slots.includes(spec.skill)&&allowed.get(spec.skill)?.deity?spec.skill:base.skill,reason=focus===base.skill?"沿用流派技能":"按傷害占比調整專注及神祈";
  const replace=(old,id,label)=>{
    const index=slots.indexOf(old);
    if(old===focus||index<0||!allowed.has(id)||slots.includes(id)||[base.skill,base.deity,...base.gearSkills,...base.weaponSkills].includes(old))return;
    slots[index]=id;labels[index]=label;reason="近期死亡偏多，恢復防禦技能";
  };
  if(risk&&mode==="boss"){
    if(job.id==="champion")replace("advanced_zen","advanced_steel_body","金剛不壞（進階·分支2）");
    if(job.id==="paladin")replace("spear_quicken","advanced_defender","光之盾（進階·分支0）");
  }
  if(job.id==="lord_knight"&&slots.includes("advanced_spiral")&&slots.includes("bowling_bash")){
    const equipped=Object.values(hero.equipped||{}).filter(Boolean).map(uid=>hero.inventory?.find(it=>it.uid===uid)).filter(Boolean);
    const affinity=id=>{
      let weight=0;
      for(const [key,n] of Object.entries(hero.talents||{})){
        const node=ctx.talentsRegistry?.[key];
        if(node?.mod?.skill===id||node?.learn===id)weight+=n;
      }
      const lines=equipped.filter(it=>it.affixes?.some(a=>affixId(a)===id)).length;
      const gems=equipped.flatMap(it=>it.jewels||[]).filter(k=>k?.split(".")[1]===id&&/^[ry]\./.test(k)).length;
      return Math.min(10,weight)*.004+Math.min(10,lines)*.007+Math.min(8,gems)*.008;
    };
    const mob="bowling_bash",single="advanced_spiral",share=cal.shares||{};
    const advantage=(share[mob]||0)-(share[single]||0)+affinity(mob)-affinity(single)
      +(cal.pressure?.13:0)+(risk?.045:0)+profile.crowd*.04-(supported?.035:0);
    if(slots.includes(mob)&&allowed.get(mob)?.deity&&advantage>.06&&
       (share[mob]>=.12||cal.pressure&&share[mob]>0)){
      focus=mob;reason="怪物互擊清怪收益較高";
    }else {focus=single;reason="保留螺旋擊刺的頭目輸出";}
  }
  return {...spec,skill:focus,deity:focus,skillIds:slots,slots5:labels,
    calibration:{...cal,skillReason:reason}};
}

// Raid decisions use the same character/stage/difficulty/party/weapon samples as cardHistory.

const raidOptions={
  high_wizard:["advanced_gravity","meteor_storm"],
  clown:["advanced_tarot","advanced_marionette"],gypsy:["advanced_tarot","advanced_marionette"],
  creator:["advanced_cultivation"],gunslinger:["desperado"],star_gladiator:["solar_burst"]
};
export function raidFocusIds(id){
  const primary=LOADOUT_JOBS.find(j=>j.id===id)?.modes.raid.skill;
  return primary?[...new Set([primary,...(raidOptions[id]||[]),...(id==="assassin_cross"?["venom_knife"]:[]),...Object.entries(VERIFIED_LOADOUTS).filter(([key])=>key.startsWith(id+"/raid/")).map(([,row])=>row.focus)])]:[];
}
function areaReview(job,spec){
  const base=job.modes.raid;
  const id=raidFocusIds(job.id).includes(spec.skill)&&spec.skillIds.includes(spec.skill)?spec.skill:base.skill;
  const missing=!spec.skillIds.includes(id);
  const skills=missing?base.skillIds:spec.skillIds;
  const labels=missing?base.slots5:spec.slots5;
  const order=skills.map((_,i)=>i).sort((a,b)=>Number(skills[b]===id)-Number(skills[a]===id));
  const gems={...spec.testedJewels},cal=spec.calibration;
  const tuned={...cal?.tuned};
  for(const slot of ["weapon","shield","acc1","acc2"]){
    const pair=base.testedJewels?.[slot];
    if(pair?.every(k=>/^[ry]\./.test(k))){
      gems[slot]=pair.map(x=>x.replace("."+base.skill+".","."+id+"."));
      if(tuned[slot])tuned[slot]=gems[slot];
    }
  }
  return {...spec,skill:id,deity:id,skillIds:order.map(i=>skills[i]),slots5:order.map(i=>labels[i]),
    testedJewels:gems,...(cal?{calibration:{...cal,tuned,skillReason:(cal.skillReason||"")+" · 特殊副本優先範圍清群"}}:{})};
}

export function raidSkillReview(ctx,hero,job,spec,history,rows=[]){
  if(!spec.calibration||history?.n<5)return spec;
  const selected=areaReview(job,raidTeamReview(ctx,hero,job,spec,history,rows));
  return ctx.skillRegistry&&ctx.flowSkills?compatibleWaveKit(ctx,hero,job.id,"raid",selected,false):selected;
}
function raidTeamReview(ctx,hero,job,spec,history,rows=[]){
  const cal=spec.calibration,base=job.modes.raid;
  if(!(cal?.samples>=5)||!(history?.n>=5)||venomSpec(base))return spec;
  const allowed=ctx.flowSkills?.(hero);
  if(!allowed||base.skillIds.some(k=>!allowed.has(k)))return spec;
  const party=scoreParty(activeParty(hero,"raid",ctx));
  const heal=party.members.some(m=>m.role==="heal");
  const tank=party.tank||party.members.some(m=>m.stance||m.role==="tank");
  const [mob=0,mini=0,mvp=0,hit=0,pool=0,spell=0]=history.rx||[];
  const danger=history.style==="防禦"||mini+mvp>=2||spell>=2||pool>=2;
  const bossRisk=mini+mvp>mob||spell>=2||pool>=2;
  const assist=party.members.some(m=>m.role==="aid"||m.role==="cover"||m.role==="reserve");
  const stable=!danger&&history.deaths===0;
  const density=id=>{
    const measured=rows.map(r=>r.pulseStats?.raid?.[id]).filter(x=>Number.isFinite(x)&&x>=0);
    return measured.length>=5?measured.reduce((a,b)=>a+b,0)/measured.length/10:null;
  };
  const dense=base.skillIds.some(id=>density(id)>=3);
  const wave=!bossRisk&&(mob>=2||dense||cal.pressure&&history.style!=="防禦");
  const slots=spec.skillIds.slice(),labels=spec.slots5.slice(),notes=[];
  const sealed=new Set(hero.sealedSkills||[]);
  let pins=[];
  try{const a=JSON.parse((ctx.storage??globalThis.localStorage)?.getItem("ro.seal.pins."+hero.id)||"[]");if(Array.isArray(a))pins=a}catch{}
  if(slots.some(id=>pins.includes(id)&&!base.skillIds.includes(id)))return base;
  for(const id of pins)sealed.add(id);
  const shares=cal.shares||{},items=Object.values(hero.equipped||{}).map(uid=>hero.inventory?.find(it=>it.uid===uid)).filter(Boolean);
  const affinity=id=>{
    const lines=items.reduce((n,it)=>n+(it.affixes?.some(a=>affixId(a)===id)?1:0),0);
    const gems=items.reduce((n,it)=>n+(it.jewels||[]).filter(k=>k?.split(".")[1]===id).length,0);
    let pts=0;
    for(const [k,n] of Object.entries(hero.talents||{}))if(ctx.talentsRegistry?.[k]?.mod?.skill===id)pts+=n;
    return Math.min(.12,.007*lines+.008*gems+.004*pts);
  };
  const support=new Set(["advanced_soul_burn","advanced_mind_breaker","advanced_full_strip","advanced_lex_aeterna","advanced_close_confine","advanced_scream","advanced_cultivation","heal","benedictio","kaizel","advanced_defender","advanced_steel_body","mirror_image","advanced_gospel","advanced_meditatio","advanced_frost_joke","advanced_scream","advanced_reject_sword","advanced_parrying","advanced_gravity","hiding","sprint","advanced_cart_boost"]);
  const locked=new Set([base.skill,base.deity,...base.gearSkills,...base.weaponSkills,...support]);
  const area=new Set(["bowling_bash","grand_cross","advanced_palm_strike","axe_tornado","storm_gust","desperado","spread_attack","huuma","advanced_sharpshot","heavens_drive","solar_burst","grimtooth"]);
  const score=id=>(shares[id]||0)+affinity(id);
  let focus=spec.skill;
  // Restore the five protected slots before swapping a weak offensive skill.
  for(const id of base.skillIds){
    if(slots.includes(id)||!(support.has(id)||wave&&area.has(id)))continue;
    const i=slots.findIndex(k=>!base.skillIds.includes(k)&&!locked.has(k)&&k!==focus);
    if(i>=0){slots[i]=id;labels[i]=base.slots5[base.skillIds.indexOf(id)]}
  }
  if(job.id==="high_priest"){
    const crit=stable&&heal?ctx.stats?.(hero)?.critChance:null;
    const amplify=stable&&heal&&party.count>1&&Number.isFinite(crit)&&crit>=.95;
    const selfCare=danger&&(!heal||bossRisk||history.deaths/history.n>=.4);
    const next=selfCare?"heal":amplify?"benedictio":null;
    const i=slots.indexOf("advanced_gloria");
    if(next&&i>=0&&allowed.has(next)&&!sealed.has(next)&&!slots.includes(next)&&!locked.has(slots[i])){
      slots[i]=next;labels[i]=next==="heal"?"治癒術":"聖母之祈福";
      notes.push(next==="heal"?"近期生存吃緊，治癒術自保":"有補且爆擊接近上限，聖母之祈福增加敵方承傷");
    }
  }
  // Control and decoy utility never count as boss mitigation.
  if((bossRisk||mini+mvp>0&&!wave)&&["mirror_image","advanced_frost_joke","advanced_scream","advanced_close_confine","advanced_tarot"].includes(focus))focus=base.skill;
  if(job.id==="ninja"&&bossRisk)notes.push("分身只誘導小怪，王戰不計誘敵防護");
  const preferred={high_wizard:"advanced_gravity",clown:"advanced_tarot",gypsy:"advanced_tarot",star_gladiator:"solar_burst",gunslinger:"desperado",lord_knight:"bowling_bash",paladin:"grand_cross",champion:"advanced_palm_strike",whitesmith:"axe_tornado"}[job.id];
  const balance=rows.map(r=>r.pulseStats?.hpBalance).filter(Number.isFinite);
  const deficit=balance.length>=5&&balance.reduce((a,b)=>a+b,0)>0;
  const protect=job.id==="paladin"&&(danger||deficit&&!heal||history.deaths>=2);
  if(protect){
    const guard=(!heal||deficit)?["advanced_gospel","advanced_defender"]:["advanced_defender","advanced_gospel"];
    const pick=guard.find(id=>slots.includes(id)&&allowed.get(id)?.deity&&!sealed.has(id));
    if(pick){
      focus=pick;
      const i=slots.indexOf(pick);slots.unshift(slots.splice(i,1)[0]);labels.unshift(labels.splice(i,1)[0]);
      notes.push((deficit?"技能耗血高於施放回復":"近期倒地風險高")+"，優先"+(pick==="advanced_gospel"?"聖音回復與減傷":"光之盾減傷"));
    }
  }else if(job.id==="professor"&&bossRisk&&danger&&slots.includes("advanced_soul_burn")&&allowed.get("advanced_soul_burn")?.deity){
    focus="advanced_soul_burn";notes.push("王戰風險高，精神耗弱術降低敵方傷害");
  }else if(preferred&&wave&&slots.includes(preferred)&&allowed.get(preferred)?.deity&&shares[preferred]>0&&
    (density(preferred)===null||density(preferred)>=1.5)&&
    score(preferred)+(mob>=2?.14:.06)+(tank&&heal?0:assist?.02:.04)>=score(base.skill)){
    focus=preferred;notes.push(dense?"多目標命中穩定，優先範圍輸出":"怪群壓力，優先範圍輸出");
  }else if(!wave&&mini+mvp>=2&&allowed.get(base.skill)?.deity&&score(base.skill)+.08>=score(focus)){
    focus=base.skill;notes.push("王戰倒地，保留主攻與防禦技能");
  }
  if(!slots.includes(focus)||!allowed.get(focus)?.deity||sealed.has(focus))focus=base.skill;
  if(!waveSkillLimit(slots)||slots.some(k=>!allowed.has(k))||!slots.includes(focus)||!allowed.get(focus)?.deity)return spec;
  const tuned={...cal.tuned},testedJewels={...spec.testedJewels};
  if(focus!==base.skill||focus!==spec.skill){
    const recipe=protect?null:ctx.skillJewels?.lookup?.(focus);
    for(const slot of ["weapon","shield","acc1","acc2"]){
      if(!spec.gear[slot]?.length)continue;
      const old=recommendedJewelsForSlot(base,"raid",slot,ctx.skillJewels);
      if(old.length!==2||!old.every(k=>/^[ry]\./.test(k)))continue;
      const pair=old.map(k=>k.replace(/^[ry]\.[^.]+/,k[0]+"."+focus));
      if(pair.every(k=>(k[0]==="r"?recipe?.dmg:recipe?.utils?.includes(k.split(".")[2]))&&(!ctx.parseJewel||ctx.parseJewel(k)))){
        tuned[slot]=testedJewels[slot]=pair;
      }else{delete tuned[slot];testedJewels[slot]=old}
    }
  }
  return {...spec,skillIds:slots,slots5:labels,skill:focus,deity:focus,testedJewels,
    calibration:{...cal,tuned,skillReason:notes.join("、")||cal.skillReason||"依武器、技能詞條與隊伍保留主攻"}};
}


export function learnFlow(ctx, hero, job, mode, history, source) {
  const base=job.modes[mode];
  if (!base || base.verifiedGear || !history || history.n<5) return base;
  const rows=(source??readPref("combat."+hero.id,[])).filter(r=>r?.auto&&r.job===job.id&&r.mode===mode&&matchingRun(r,job.id,mode,Number(venomSpec(base)))&&
    rowKey(r)===history.key&&r.total>0&&Array.isArray(r.sums)).slice(0,10);
  if(rows.length<5)return base;
  // Cloaking, Hiding and both buffs must not compete with direct damage.
  if(venomSpec(base)){
    const share=rows.reduce((sum,r)=>sum+(r.sums.find(x=>canonicalSkill(x[0])===base.skill)?.[1]||0)/r.total,0)/rows.length;
    return {...base,calibration:{samples:rows.length,top:base.skill,share,tuned:{}}};
  }
  const candidates=new Set(Object.values(job.modes).flatMap(s=>s.skillIds));
  candidates.add("basic");
  const scores=new Map();
  for(const id of candidates){
    const shares=[];
    for(const r of rows){
      const value=r.sums.find(x=>canonicalSkill(x[0])===(id==="basic"?r.basicId:id))?.[1]||0;
      if(value>0||id==="basic"&&r.basicId||r.activeSkills?.includes(id))shares.push(Math.min(1,Math.max(0,value/r.total)));
    }
    if(shares.length>=5)scores.set(id,shares.reduce((a,b)=>a+b,0)/shares.length);
  }
  const score=id=>scores.get(id)??0;
  // Recorded damage already includes multipliers. Only break close rankings
  // (at most one percentage point). All eligibility thresholds use raw shares.
  const factors=new Map([...scores.keys()].map(id=>[id,flowFactor(id,mode)]));
  const flowProfile=scoringProfile(mode,activeParty(hero,mode,ctx),history);
  const coverage=id=>ctx.skillJewels?.lookup?.(id)?.utils?.includes("area")?flowProfile.area:0;
  const rank=id=>score(id)+Math.min(.01,score(id)*.05)*Math.min(1,Math.max(0,Math.log2(factors.get(id)??1)/3));
  const order=ids=>[...ids].sort((a,b)=>rank(b)-rank(a));
  const prefer=ids=>{
    const first=order(ids)[0];
    return (ids[0]!=="basic"||scores.has("basic"))&&score(first)>=.12&&score(first)>score(ids[0])+.06?[first,...ids.filter(x=>x!==first)]:ids.slice();
  };
  const allowed=ctx.flowSkills?.(hero);
  let ids=base.skillIds.slice();
  // Only replace an observed low-damage attack. Never evict utility, builds' core or affix skills.
  const protectedIds=new Set([base.skill,base.deity,...base.weaponSkills,...base.gearSkills]);
  const spare=order([...scores.keys()]).find(id=>!ids.includes(id)&&allowed?.has(id)&&score(id)>=.15);
  const weakest=order(ids).reverse().find(id=>!protectedIds.has(id)&&scores.has(id)&&score(id)>0&&score(id)<.04&&
    ctx.skillRegistry?.[id]?.kind==="weapon"&&!ctx.skillRegistry[id].tags?.includes("support"));
  if(!reviewedFlows.has(job.id+"/"+mode)&&!skillPolicyFor(job.id,mode)&&spare&&weakest&&allowed.get(spare).deity)ids[ids.indexOf(weakest)]=spare;
  const attacks=order(ids.filter(id=>allowed?.get(id)?.deity&&score(id)>0));
  const top=attacks[0];
  const focus=top&&score(top)>=.2&&score(top)>score(base.skill)+.08&&scores.has(base.skill)?top:base.skill;
  if(top&&score(top)>=.15){
    const positions=ids.map((id,i)=>attacks.includes(id)?i:-1).filter(i=>i>=0);
    positions.forEach((p,i)=>{ids[p]=attacks[i]});
  }
  const labels=new Map(Object.values(job.modes).flatMap(s=>s.skillIds.map((id,i)=>[id,s.slots5[i]])));
  const gearSkills=prefer(base.gearSkills),weaponSkills=prefer(base.weaponSkills);
  const spec={...base,gearSkills,weaponSkills,gearSkill:gearSkills[0],skill:focus,deity:focus,skillIds:ids,
    slots5:ids.map(id=>base.slots5[base.skillIds.indexOf(id)]??labels.get(id)??id)};
  const tuned={};
  const pressure=wavePressure(rows,flowProfile,history);
  spec.calibration={samples:rows.length,top,share:score(top),factor:factors.get(top),shares:Object.fromEntries(scores),pressure,tuned};
  const reviewed=reviewedFlows.has(job.id+"/"+mode)?reviewSkills(ctx,hero,job,mode,spec,history,rows):applySkillPolicy(ctx,hero,job,mode,spec,history);
  const final=mode==="raid"?raidSkillReview(ctx,hero,job,reviewed,history,rows):reviewed;
  const selected=ctx.skillRegistry&&ctx.flowSkills?compatibleWaveKit(ctx,hero,job.id,mode,final,false):final;
  return ctx.skillJewels?.lookup?alignFocusJewels(ctx,hero,selected,mode,history):selected;
}

// Only these presets opt into comparing their previous headgear.
const headRules=[
  {
    "mode": "boss",
    "slot": "head_low",
    "primary": 2288,
    "alternate": 2292,
    "jobs": [
      "paladin",
      "high_wizard",
      "professor",
      "sniper",
      "clown",
      "gypsy",
      "high_priest",
      "champion",
      "whitesmith",
      "star_gladiator",
      "soul_linker",
      "ninja",
      "gunslinger"
    ]
  },
  {
    "mode": "boss",
    "slot": "head_top",
    "primary": 5038,
    "alternate": 2234,
    "jobs": [
      "lord_knight",
      "high_wizard",
      "professor",
      "clown"
    ]
  }
];

// Use final game stats, including its diminishing returns on haste and crit damage.
export function headValue(s,profile,mastery){
  if(![s?.critChance,s?.critMult,s?.haste,s?.damageMult,s?.damageReduction].every(Number.isFinite))return NaN;
  return Math.log(s.damageMult*expectedCrit(s,s.critChance,s.critMult,mastery))+
    profile.cycle*Math.log1p(Math.max(0,s.haste))+
    profile.boss*Math.log(s.bossUndeadMult??1)-
    profile.life*Math.log1p(-Math.min(.6,s.damageReduction));
}

// Evaluate only equivalent, socket-compatible alternatives. Keep weapon hands out.
function outfitRules(spec,mode,job,profile,history){
  const rules=[];
  const add=(slot,ids,why)=>{
    const primary=spec.gear[slot]?.[0];
    if(ids.includes(primary))rules.push({slot,primary,ids,why});
  };
  if(!spec.twoHand)add("shield",[2110,2107,2115],"減傷上限與護甲");
  add("shoes",[2418,2419],"生命、移速與護甲");
  if(mode==="boss"&&job==="paladin")add("acc1",[2678,2679],"捨命攻擊與最大生命");
  else add("acc2",mode==="boss"&&["star_gladiator","whitesmith"].includes(job)
    ?[2678,2679,2616]:[2678,2679],"傷害、冷卻與有效爆擊");
  const risk=history?.style==="防禦"||history?.deaths>0;
  const support=profile.party?.members?.some(x=>["tank","heal","cover","reserve"].includes(x.role));
  const safe=!risk&&(history?.style==="攻擊"&&history.survivalEvidence!==false||support);
  if(mode!=="boss"){
    const reason=risk?"近期死亡，提高生存權重":safe?"隊伍支援或穩定通關":"依單人及隊伍生存需求";
    const fur=(mode==="raid"&&risk)||["lord_knight","paladin","high_priest"].includes(job);
    add("armor",fur?[2353,2311,2367]:[2353,2367],fur?reason+"，比較生命、護甲、回血與減傷上限":reason);
    const head=spec.gear?.head_top?.[0];
    const flexible=["clown","gypsy","high_priest","champion","whitesmith","creator","soul_linker"].includes(job);
    if(mode==="raid"&&job==="gypsy"&&(risk||profile.spikes))
      add("head_top",[5038,18893],"王戰重擊，比較龍之爪頭盔的有效減傷");
    else if(head===5013||flexible&&[5038,2234].includes(head))
      add("head_top",[5013,5038,2234],"範圍輸出占比、清怪效率、爆擊及冷卻");
    add("garment",[2527,2507,2515],reason);
    for(const r of rules)if(["armor","garment"].includes(r.slot))r.safe=safe;
  }
  return rules;
}

function raidAttackProfile(ctx,spec,profile){
  const tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
  const hybrid=tags.includes("hybrid")||["advanced_acid_bomb","advanced_soul_rend"].includes(spec.skill);
  const power=spec.wavePower??skillPower(ctx,spec.skill)??(hybrid?"powerHybrid":tags.includes("magic")||(!tags.length&&spec.primaryStats?.includes("int"))?"powerMagic":
    tags.includes("melee")||spec.primaryStats?.includes("str")?"powerMelee":"powerRanged");
  return {...profile,life:0,move:0,power};
}
function outfitValue(s,profile,mastery,job){
  if(!(s?.maxHp>0))return NaN;
  if(profile.power)return headValue(s,profile,mastery)+Math.log(attackPower(s,profile.power)||1)+profile.area*Math.log(s.areaMult??1);
  const hp=Math.log(s.maxHp);
  const survival=hp+Math.log1p((s.armor??0)/100)+Math.log1p(5*(s.regen??0)/s.maxHp)
    -Math.log1p(-Math.min(.5,s.flee??0));
  return headValue(s,profile,mastery)+profile.life*survival+
    profile.move*Math.log(s.speedMult??1)+profile.area*Math.log(s.areaMult??1)+
    (job==="paladin"?hp:0);
}


// Final pass after cards, talents and equipment. Only compare owned legendary
// gems. Each trial uses the entire outfit and never touches the live stash.
export function refineGemSet(ctx,hero,job,mode,spec,profile,history,stock){
  if(!ctx.stats||!ctx.skillJewels||!stock)return "";
  const draft={...hero,inventory:hero.inventory.slice()},holes=[];
  for(const slot of SLOTS){
    const uid=hero.equipped[slot];if(!uid)continue;
    const i=hero.inventory.findIndex(x=>x.uid===uid),item=hero.inventory[i];
    if(!item?.jewels?.length)continue;
    const copy=draft.inventory[i]={...item,jewels:item.jewels.slice()};
    const wants=recommendedJewelsForSlot(spec,mode,slot,ctx.skillJewels);
    for(const [index,key] of copy.jewels.entries()){
      if(!key?.endsWith(".4")||key[0]!==wants[index]?.[0]&&!(mode!=="boss"&&bodySlots.includes(slot)&&wants[index]?.startsWith("b.")&&key.startsWith("g.")))continue;
      holes.push({copy,index,slot,want:wants[index]});
    }
  }
  const mastery=usesMastery(ctx,spec),tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
  spec=waveAttributes(ctx,job,mode,spec);
  const power=spec.wavePower??(tags.includes("hybrid")?"powerHybrid":tags.includes("magic")?"powerMagic":
    spec.primaryStats?.includes("dex")&&!tags.includes("melee")?"powerRanged":"powerMelee");
  if(mode==="raid")profile={...raidAttackProfile(ctx,spec,profile),power};
  profile=waveHeadProfile(ctx,mode,spec,profile,history);
  const score=s=>outfitValue(s,profile,mastery,job)-(mode==="boss"?0:waveCast(ctx,spec,s))+(profile.power?0:Math.log(attackPower(s,power)||1))+
    (mode==="boss"?0:headOutput(s,profile,mastery)-Math.log(expectedCrit(s,s.critChance,s.critMult,mastery))-
       profile.cycle*Math.log1p(Math.max(0,s.haste))-profile.area*Math.log(s.areaMult??1));
  const bag={...stock},moves=[];
  const danger=history?.style==="防禦";
  // Skill-specific haste/area are not represented in the global stat block.
  // Use the learned recipe and leave one cooldown pair for burst windows.
  const options=h=>{
    const key=h.copy.jewels[h.index];
    switch(key[0]){
      case "o":return ["o.crit.4","o.critDmg.4","o.cd.4",...(profile.area>0?["o.area.4"]:[])];
      case "b":return ["b.dr.4","b.hp.4"];
      case "g":return skillGemSlots.has(h.slot)&&h.want?.startsWith("g.")?[h.want]:[...new Set([...(spec.primaryStats||[]),...(spec.secondaryStats||[])])].map(x=>"g."+x+".4");
      default:return [];
    }
  };
  const put=(h,key)=>{
    const old=h.copy.jewels[h.index];
    bag[old]=(bag[old]||0)+1;bag[key]--;h.copy.jewels[h.index]=key;
    moves.push([old,key]);
  };
  for(const h of holes){
    const key=h.copy.jewels[h.index];
    if(!/^[ry]\./.test(key)||venomSpec(spec)||!spec.calibration?.tuned?.[h.slot])continue;
    if(h.want!==key&&bag[h.want]>0&&(!ctx.parseJewel||ctx.parseJewel(h.want)))put(h,h.want);
  }
  // Compare every feasible crit split on the actual final gear, including
  // changes in DEX/LUK. Keep stock and sockets unchanged during trials.
  const critHoles=holes.filter(h=>["o.crit.4","o.critDmg.4"].includes(h.copy.jewels[h.index]));
  if(critHoles.length===6){
    const rate="o.crit.4",damage="o.critDmg.4";
    const original=critHoles.map(h=>h.copy.jewels[h.index]);
    const n=original.filter(k=>k===rate).length;
    let winner=n,best=score(ctx.stats(draft));
    for(let count=Math.max(0,n-(bag[damage]||0));count<=Math.min(6,n+(bag[rate]||0));count++){
      critHoles.forEach((h,i)=>h.copy.jewels[h.index]=i<count?rate:damage);
      const value=score(ctx.stats(draft));
      if(value>best+1e-7){winner=count;best=value;}
    }
    critHoles.forEach((h,i)=>h.copy.jewels[h.index]=original[i]);
    for(const h of critHoles){
      if(winner>n&&h.copy.jewels[h.index]===damage){put(h,rate);winner--;}
      else if(winner<n&&h.copy.jewels[h.index]===rate){put(h,damage);winner++;}
    }
  }
  // Compare at most two universal stat gems with the actual post-card blue sockets.
  const body=waveBodyPolicy(mode,job,history,ctx.flowStage||ctx.raidStage,scoreParty(activeParty(hero,mode,ctx)));
  const flexible=holes.filter(h=>bodySlots.includes(h.slot)&&h.want?.startsWith("b."));
  if(body&&flexible.length){
    const greens=()=>flexible.filter(h=>h.copy.jewels[h.index].startsWith("g."));
    if(body.risk){
      for(const h of greens()){
        const dr=ctx.stats(draft).damageReduction;
        const key=["b.dr.4","b.hp.4"].find(k=>bag[k]>0&&(k!=="b.dr.4"||dr<.6));
        if(key)put(h,key);
      }
    }else if(body.stable){
      // Reconsider previously fitted green gems on a skill or weapon change.
      for(const h of greens()){
        const old=h.copy.jewels[h.index];
        let best=old,rank=score(ctx.stats(draft));
        for(const stat of spec.waveGreen||spec.primaryStats||[]){
          const key="g."+stat+".4";
          if(!bag[key]||ctx.parseJewel&&!ctx.parseJewel(key))continue;
          h.copy.jewels[h.index]=key;
          const next=score(ctx.stats(draft));
          if(next>rank+1e-7){rank=next;best=key}
        }
        h.copy.jewels[h.index]=old;
        if(best!==old)put(h,best);
      }
      for(let i=greens().length;i<2;i++){
        const before=ctx.stats(draft);
        let winner,high=0;
        const seen=new Set();
        for(const h of flexible){
          const old=h.copy.jewels[h.index];
          if(!["b.hp.4","b.dr.4"].includes(old)||seen.has(old))continue;
          seen.add(old);
          for(const stat of spec.waveGreen||spec.primaryStats||[]){
            const key="g."+stat+".4";
            if(!(bag[key]>0)||ctx.parseJewel&&!ctx.parseJewel(key))continue;
            h.copy.jewels[h.index]=key;
            const next=ctx.stats(draft);
            h.copy.jewels[h.index]=old;
            if(old==="b.dr.4"&&next.damageReduction<.6-1e-9)continue;
            const gain=score(next)-score(before)+(1-body.life)*profile.life*Math.log(before.maxHp/next.maxHp);
            if(gain>high+1e-7){winner={h,key};high=gain;}
          }
        }
        if(!winner)break;
        put(winner.h,winner.key);
      }
    }
  }
  // Revisit prior colours when a later change alters a cap or crit return.
  let current=ctx.stats(draft);
  if(!Number.isFinite(score(current)))return "";
  for(let round=0;round<12;round++){
    let best,rank=score(current)+1e-7;
    const tried=new Set();
    for(const h of holes){
      const old=h.copy.jewels[h.index];
      if(tried.has(old))continue;
      tried.add(old);
      for(const key of options(h)){
        if(body&&bodySlots.includes(h.slot)&&old.startsWith("g."))continue;
        if(key===old||!(bag[key]>0)||ctx.parseJewel&&!ctx.parseJewel(key))continue;
        if(old==="g.vit.4"&&(danger||mode==="raid"&&job==="ninja"))continue;
        if(mode==="raid"&&old==="g.dex.4"&&spec.primaryStats.includes("dex")&&holes.filter(v=>v.copy.jewels[v.index]===old).length<=2)continue;
        if(old==="o.area.4"&&profile.crowd>=.7&&holes.filter(x=>x.copy.jewels[x.index]===old).length<=2)continue;
        h.copy.jewels[h.index]=key;
        const next=ctx.stats(draft);
        h.copy.jewels[h.index]=old;
        if(old==="b.dr.4"&&next.damageReduction<.6-1e-9)continue;
        const value=score(next);
        if(value>rank){rank=value;best={h,key,next};}
      }
    }
    if(!best)break;
    put(best.h,best.key);current=best.next;
  }
  if(!moves.length)return "";
  Object.assign(stock,bag);
  hero.inventory=draft.inventory;
  return "配卡後五色重算 · "+moves.length+" 次調整"+(body&&moves.some(([a,b])=>a[0]!==b[0])?(body.risk?" · 倒地風險升高，恢復藍寶石":" · 生存穩定，改用主屬綠寶石"):"");
}


// A dagger pair is one decision. Never apply half a trial or borrow a socketed spare.
function compareAbbeyDaggers(ctx,hero,job,mode,spec,profile,used){
  const dual=job==="assassin_cross"&&venomSpec(spec);
  if(!dual&&job!=="stalker"||!ctx.stats||!ctx.equipItem||!ctx.gearRules||!ctx.unequipHolder)return "";
  if(dual&&raidHands(hero)!==1)return "";
  if(spec.verifiedGear)return "";
  const slots=dual?["weapon","shield"]:["weapon"];
  const equipped=slots.map(slot=>hero.inventory.find(x=>x.uid===hero.equipped[slot]));
  if(equipped.some(x=>!x||x.locked||x.unid||x.tier!==4||x.quality!==5||!(dual?verifiedDualIds.has(x.itemId):x.itemId===1219)||!Array.isArray(x.cards)))return "";
  // Both ID families have the same base ATK. K5 includes refine, crit caps and the actual hand rules.
  const value=trial=>{
    const s=ctx.stats(trial);
    if(s?.critChanceScale===2)return NaN;
    return headValue(s,profile,false)+Math.log(s.powerMelee??1);
  };
  let best=value(hero),winner=null;
  for(const pair of dual?[...verifiedDualIds].flatMap(id=>[...verifiedDualIds].map(off=>[id,off])):[[1219]]){
    let trial=hero;
    for(const [i,slot] of slots.entries()){
      if(equipped[i].itemId===pair[i])continue;
      const candidate=gearTrial(ctx,trial,spec,slot,equipped[i],pair[i],true);
      if(!candidate){trial=null;break;}
      trial=candidate.trial;
    }
    if(!trial||trial===hero)continue;
    const score=value(trial);
    if(score>best+1e-8){best=score;winner={trial,pair};}
  }
  if(!winner)return "";
  for(const item of equipped)used?.delete(item.uid);
  for(const slot of slots)used?.add(winner.trial.equipped[slot]);
  hero.inventory=winner.trial.inventory;
  hero.equipped=winner.trial.equipped;
  return "短劍改用 "+winner.pair.map(id=>ctx.gearName?.(id)||"#"+id).join("＋")+"（比較傷害、有效爆擊與爆傷）";
}

// Weight actual area hits by damage, not by the number of skills in a build.
// Until there is enough history use the chosen focus and deity as a prior.
export function abbeyHeadProfile(ctx,spec,profile,history){
  const registry=ctx.skillRegistry||{};
  const area=id=>registry[id]?.tags?.includes("area")||registry[id]?.type==="aoe";
  let total=0,aoe=0;
  if(history?.n>=3)for(const [id,n] of history.damage||[]){
    if(!(n>0)||!Number.isFinite(n))continue;
    total+=n;
    if(area(id))aoe+=n;
  }
  if(!total)for(const id of spec.skillIds||[]){
    const w=1+3*Number(id===spec.skill)+Number(id===spec.deity);
    total+=w;
    if(area(id))aoe+=w;
  }
  const kps=history?.n>=3&&history.seconds>0&&history.kills>0?history.kills/history.seconds:0;
  const pressure=kps?Math.min(1.2,.85+kps/150):1;
  return {...profile,area:profile.area*(total?aoe/total:0)*pressure};
}

// Socket transfer is stricter than equip selection: neither the donor nor
// the receiver may be locked or reserved for another character.
const gearTransferBlocked=(ctx,hero)=>{
  if(ctx.protectedUids)return ctx.protectedUids;
  try{
    const native=ctx.bagBlocked?.(hero);
    if(ctx.bagBlocked&&(!native||typeof native.has!=="function"))return null;
    const blocked=new Set(native??[]);
    for(const [id,uids] of Object.entries(ctx.readAccount?.()?.kafraBag?.byHero??{}))
      if(id!==hero.id&&Array.isArray(uids))for(const uid of uids)blocked.add(uid);
    return blocked;
  }catch{return null;}
};
const gearTransferProtected=(hero,item,blocked)=>!item||!item.uid||!blocked||blocked.has(item.uid)||
  !!(item.locked||item.cardLocked||item.jewelLocked||item.gemLocked||item.socketLocked||item.owner&&item.owner!==hero.id);
function gearTrial(ctx,hero,spec,slot,old,id,strict){
  const blocked=gearTransferBlocked(ctx,hero);
  if(gearTransferProtected(hero,old,blocked))return null;
  const skills=slotSkills(spec,slot).map(canonicalSkill);
  const rank=x=>skills.findIndex(k=>x.affixes?.some(a=>affixId(a)===k&&a.value>=.2));
  const stat=x=>(x.affixes||[]).reduce((n,a)=>n+(spec.primaryStats?.includes(a.stat)?2:spec.secondaryStats?.includes(a.stat)?1:0)*a.value,0);
  const pool=ctx.gearRules.pool(id,hero.job,4)??[];
  const win=hero.inventory.filter(x=>x.itemId===id&&x.tier===4&&x.quality===5&&!gearTransferProtected(hero,x,blocked)&&!x.unid&&
    !Object.values(hero.equipped).includes(x.uid)&&!ctx.unequipHolder(hero,x.uid)&&
    x.cards?.length===old.cards.length&&!x.cards.some(Boolean)&&!x.jewels?.some(Boolean)&&
    (spec.verifiedGear||x.affixes?.some(a=>a.stat==="cd"&&a.value>=.04))&&rank(x)>=0&&
    (skills[rank(x)]==="basic"||pool.includes(skills[rank(x)]))&&
    (!strict||((x.refine||0)>=(old.refine||0)&&stat(x)>=stat(old)&&
      (rank(old)<0||rank(x)<=rank(old)))))
    .sort((a,b)=>rank(a)-rank(b)||stat(b)-stat(a)||(b.refine||0)-(a.refine||0))[0];
  if(!win)return null;
  const trial={...hero,equipped:{...hero.equipped},inventory:hero.inventory.slice()};
  delete trial.equipped[slot];
  if(!trySlot(ctx,trial,trial.equipped,slot,[win]))return null;
  // Compare with the same sockets and only commit the winning inventory.
  trial.inventory[hero.inventory.indexOf(old)]={...old,cards:win.cards.slice(),jewels:[...(win.jewels||[])]};
  trial.inventory[hero.inventory.indexOf(win)]={...win,cards:old.cards.slice(),jewels:[...(old.jewels||[])]};
  return {trial,win};
}

// Compare equivalent T4 items with the actual final selected focus, deity,
// talent tree, cards and gems. This is a numerical estimate, not battle DPS.
// The inventory scan is limited to owned, empty, socket-compatible items;
// requirements, manual locks and existing protected hands stay unchanged.
export function equipmentFocusValue(ctx,stats,spec,mode,profile,job){
  const power=skillPower(ctx,spec.skill),p=waveHeadProfile(ctx,mode,spec,profile,null),ext=stats.ext||{};
  const attack=attackPower(stats,power);
  if(!(attack>0)||!(stats.maxHp>0))return null;
  const physical=power==="powerHybrid"?.5:power==="powerMagic"?0:1;
  const magic=1-physical,boss=Math.min(1,Math.max(0,p.boss||0));
  const mobShare=p.crowd/(p.crowd+boss||1);
  const incomingPhysical=(1-(ext.physicalResist||0))*(1+(2*mobShare-1)*(ext.aliceGuard||0));
  const incomingMagic=(1-(ext.magicResist||0))*(1-(ext.magicWardChance||0))*(mode==="raid"?1-(ext.spellBreakChance||0):1);
  const exposure=Math.max(.05,incomingPhysical*(1-p.magic)+incomingMagic*p.magic);
  const life=stats.maxHp*(1+(stats.armor||0)/100)/
    ((1-Math.min(.6,stats.damageReduction||0))*(1-Math.min(.5,stats.flee||0)*(mode==="raid"?1-p.magic:1))*exposure);
  const mastery=usesMastery(ctx,spec);
  const rhythm=mode==="boss"?Math.log(expectedCrit(stats,stats.critChance,stats.critMult,mastery))+p.cycle*Math.log1p(Math.max(0,stats.haste||0)):headOutput(stats,p,mastery);
  const output=Math.log(attack)+Math.log(stats.damageMult||1)+rhythm+
    boss*(Math.log(stats.bossUndeadMult||1)+Math.log(stats.bossEliteMult||1)+physical*Math.log1p(ext.physicalBossDamage||0))+
    physical*Math.log1p(ext.physicalDamage||0)+Math.log1p(magic*boss*(ext.magicBossDamage||0))+
    Math.log1p(physical*(1-boss)*(ext.physicalMobDamage||0))+
    (power==="powerRanged"?Math.log1p(ext.xmasRangedPhysicalDamage||0):0)+
    (["arrow_vulcan","dissonance"].includes(spec.skill)?Math.log1p(ext.performerDamage||0):0)+
    (["fire_pillar","meteor_storm"].includes(spec.skill)?Math.log1p(ext.wizardFireDamage||0):0)+
    Math.log(martyrBase(spec.skill,stats.maxHp));
  const large=mode==="raid"?raidLargeShare(ctx,ctx.flowStage??ctx.raidStage,boss):mode==="boss"?1:0;
  const timing=spellTiming(ctx.skillRegistry?.[spec.skill]);
  let cast=0;
  if(timing){
    const cd=timing.cd/(1+Math.max(0,stats.haste||0)),base=timing.cast*Math.max(0,1-(stats.dex||0)/timing.dex);
    cast=Math.log((base+cd)/Math.max(.001,base*Math.max(0,1-(ext.darkIllusion||0))+cd));
  }
  const focusContext=abbeyContext(ctx,{...spec,skillIds:[spec.skill]},mode,null,p);
  const value=output+focusContext.score(stats)+physical*(large??0)*Math.log1p(ext.physicalLargeDamage||0)+cast+
    p.move*Math.log(stats.speedMult||1)+p.life*(Math.log(life)+Math.log1p(5*(stats.regen||0)/stats.maxHp));
  return Number.isFinite(value)&&Number.isFinite(life)?{value,life,hp:stats.maxHp,dr:stats.damageReduction??0,speed:stats.speedMult??1}:null;
}
export function reviewManagedEquipment(ctx,hero,job,mode,spec,profile,history,used){
  if(!ctx.equipmentCatalog||!ctx.stats||!ctx.gearRules||!ctx.flowSkills||!ctx.equipItem||!ctx.unequipHolder||
     !ctx.skillRegistry?.[spec.skill]||spec.skill!==spec.deity)return "";
  const choices=ctx.flowSkills(hero);
  if(!choices.get(spec.skill)?.deity||!spec.skillIds.every(id=>choices.has(id)))return "";
  const jobEntry=LOADOUT_JOBS.find(j=>j.id===job);
  if(!jobEntry)return "";
  const catalog=new Set(ctx.equipmentCatalog()),notes=[],blocked=gearTransferBlocked(ctx,hero);
  if(!blocked)return "";
  // Retain existing fixed boss-mask handling on previously applied outfits.
  if(!spec.verifiedGear&&mode==="boss"&&spec.gear.head_mid?.[0]===5090){
    const fixedNote=compareGear(ctx,hero,spec,profile,used,[{slot:"head_mid",primary:5090}],job,mode);
    if(fixedNote&&hero.inventory.find(x=>x.uid===hero.equipped.head_mid)?.itemId===5090)notes.push(fixedNote);
  }
  const score=h=>equipmentFocusValue(ctx,ctx.stats(h),spec,mode,profile,job);
  const baseline=score(hero);if(!baseline)return "";
  const manualWeapon=mode==="raid"&&job==="assassin_cross"?raidWeapon(ctx,hero)!=="auto":
    (ctx.pendingWeapons?.[weaponKey(hero,job,mode)]??savedWeapon(ctx,weaponKey(hero,job,mode)))!=="auto";
  let current=baseline;
  const dual=job==="assassin_cross"&&venomSpec(spec);
  if(dual&&spec.verifiedGear&&!spec.verifiedGladius&&!manualWeapon&&(history?.n>=3||!exactVerifiedEquipment(hero,spec))){
    const slots=["weapon","shield"],old=slots.map(slot=>hero.inventory.find(i=>i.uid===hero.equipped[slot]));
    if(old.every(x=>!gearTransferProtected(hero,x,blocked)&&!x.unid&&verifiedDualIds.has(x.itemId))){
      const ids=[...new Set(old.map(i=>i.itemId).concat(hero.inventory.filter(i=>i.tier===4&&i.quality===5&&!gearTransferProtected(hero,i,blocked)&&!i.unid&&verifiedDualIds.has(i.itemId)).map(i=>i.itemId)))];
      let best=null;
      for(const main of ids)for(const off of ids){
        let trial=hero;const pair=[main,off];
        for(const [i,slot] of slots.entries()){
          if(pair[i]===old[i].itemId)continue;
          const option=gearTrial(ctx,trial,spec,slot,old[i],pair[i],true);
          if(!option){trial=null;break}
          trial=option.trial;
        }
        if(!trial||trial===hero||raidHands(trial)!==1)continue;
        const available=ctx.flowSkills(trial),after=score(trial);
        if(!available.get(spec.skill)?.deity||!spec.skillIds.every(id=>available.has(id))||!after||
           after.hp<baseline.hp*.95||after.life<baseline.life*.95||
           mode==="raid"&&baseline.dr>=.6-1e-9&&after.dr<.6-1e-9||
           after.value<=current.value+Math.log(1.01)||best&&after.value<=best.after.value)continue;
        best={trial,after,pair};
      }
      if(best){
        for(const item of old)used?.delete(item.uid);
        hero.inventory=best.trial.inventory;hero.equipped=best.trial.equipped;current=best.after;
        for(const slot of slots)used?.add(hero.equipped[slot]);
        notes.push("雙刀整組改用 "+best.pair.map(id=>ctx.gearName?.(id)||"#"+id).join(" ＋ "));
      }
    }
  }
  // Each candidate receives the same sockets; use the original whole-outfit
  // survival floor, not an accumulating 5% loss at each slot.
  for(const slot of SLOTS){
    const uid=hero.equipped[slot],old=hero.inventory.find(x=>x.uid===uid),def=ctx.itemsRegistry[old?.itemId];
    if(!def||gearTransferProtected(hero,old,blocked)||old.unid||old.tier!==4||old.quality!==5||!Array.isArray(old.cards))continue;
    if(requestedGear(job,mode,spec,slot))continue;
    if(slot==="weapon"&&(manualWeapon||dual||!spec.verifiedGear&&(fixedLoadoutWeapon(jobEntry,mode)||job==="assassin_cross"&&mode==="raid")))continue;
    if(slot==="shield"&&def.slot==="weapon")continue;
    if(!spec.verifiedGear&&slot==="head_mid"&&mode==="boss"&&spec.gear.head_mid?.[0]===5090)continue;
    if(!spec.verifiedGear&&slot==="head_low"&&job==="assassin_cross"&&mode==="clear")continue;
    const ids=[...new Set(hero.inventory.filter(x=>x.itemId!==old.itemId&&catalog.has(x.itemId)&&!gearTransferProtected(hero,x,blocked)&&!x.unid&&x.tier===4&&x.quality===5).map(x=>x.itemId))];
    let best=null;
    for(const id of ids){
      const candidate=ctx.itemsRegistry[id];
      if(!candidate||candidate.slot!==def.slot||slot==="weapon"&&job==="sniper"&&!sniperBow(ctx,id)||def.slot==="weapon"&&(!spec.verifiedGear&&candidate.wtype!==def.wtype||ctx.twoHand?.(candidate)!==ctx.twoHand?.(def))||
         ctx.canUseWeapon&&!ctx.canUseWeapon(hero,candidate))continue;
      const pool=ctx.gearRules.pool(id,hero.job,4).map(canonicalSkill);
      const preferred=[spec.skill,...spec.skillIds].find(k=>pool.includes(k));
      const trialSpec=preferred?{...spec,slotAffixes:{...spec.slotAffixes,[slot]:[preferred]}}:spec;
      // verifyKit expects the current bound affix. Never swap to a different
      // affix unless the whole kit was explicitly rebuilt for that skill.
      if(preferred&&!slotSkills(spec,slot).map(canonicalSkill).includes(preferred))continue;
      const option=gearTrial(ctx,hero,trialSpec,slot,old,id,true);if(!option)continue;
      const valid=ctx.flowSkills(option.trial);
      if(!valid.get(spec.skill)?.deity||!spec.skillIds.every(k=>valid.has(k)))continue;
      const after=score(option.trial);
      if(!after||after.hp<baseline.hp*.95-1e-8||after.life<baseline.life*.95-1e-8)continue;
      if(mode==="raid"&&baseline.dr>=.6-1e-9&&after.dr<.6-1e-9||
         mode==="raid"&&profile.raidLoss&&after.speed<baseline.speed)continue;
      // Small estimated differences are not sufficient to disturb a proven outfit.
      if(after.value<=current.value+Math.log(1.01)||best&&after.value<=best.after.value)continue;
      best={...option,after};
    }
    if(!best)continue;
    hero.inventory=best.trial.inventory;hero.equipped=best.trial.equipped;
    used?.delete(old.uid);used?.add(best.win.uid);current=best.after;
    notes.push((SLOT_LABELS[slot]||slot)+"改用 "+(ctx.gearName?.(best.win.itemId)||"#"+best.win.itemId));
  }
  return notes.length?"全身裝備依 "+(ctx.skillName?.(spec.skill)||SKILL_ZH[spec.skill]||spec.skill)+" 及神祈評估："+notes.join("、"):"";
}

export function adaptOutfit(ctx,hero,job,mode,spec,profile,history,used){
  if(mode==="raid")profile=raidAttackProfile(ctx,spec,profile);
  const rules=outfitRules(spec,mode==="raid"?"clear":mode,job,profile,mode==="raid"?null:history);
  const daggers=compareFlowWeapons(ctx,hero,job,mode,spec,profile,used);
  const hats=rules.filter(r=>r.slot==="head_top");
  const clothes=compareGear(ctx,hero,spec,profile,used,rules.filter(r=>r.slot!=="head_top"),job,mode);
  const head=hats.length?compareGear(ctx,hero,spec,abbeyHeadProfile(ctx,spec,profile,history),used,hats,job,mode):"";
  return [daggers,clothes,head].filter(Boolean).join("、");
}

export function adaptHeads(ctx,hero,job,mode,spec,profile,used){
  if(!ctx.stats||!ctx.equipItem||!ctx.gearRules||!ctx.unequipHolder)return "";
  if(mode==="raid")profile=raidAttackProfile(ctx,spec,profile);
  const rules=headRules.filter(r=>r.mode===(mode==="raid"?"clear":mode)&&r.jobs.includes(job));
  if(mode==="boss")rules.unshift({slot:"head_mid",primary:5090});
  return compareGear(ctx,hero,spec,profile,used,rules,job,mode);
}

function compareGear(ctx,hero,spec,profile,used,rules,job,mode){
  if(!ctx.stats||!ctx.equipItem||!ctx.gearRules||!ctx.unequipHolder)return "";
  const notes=[];
  const mastery=usesMastery(ctx,spec);
  for(const {slot,primary,alternate,ids,why,safe} of rules){
    if(spec.gear[slot]?.[0]!==primary)continue;
    const old=hero.inventory.find(x=>x.uid===hero.equipped[slot]);
    if(!old||old.locked||!Array.isArray(old.cards))continue;
    if(alternate&&![primary,alternate].includes(old.itemId))continue;
    if(mode==="raid"&&ids&&slot==="armor"&&old.itemId===2311&&!ids.includes(2311))ids.push(2311);
    if(mode==="raid"&&ids&&slot==="head_top"&&job==="gypsy"&&old.itemId===18893&&!ids.includes(18893))ids.push(18893);
    if(ids&&(!ids.includes(old.itemId)||old.tier!==4||old.quality!==5))continue;
    let best=null,threshold=1e-8;
    let before;
    for(const id of ids||[old.itemId===primary?alternate:primary]){
      if(id===old.itemId)continue;
      if(!id)continue;
      const option=gearTrial(ctx,hero,spec,slot,old,id,!!(alternate||ids));
      if(!option){
        if(!alternate&&!ids)notes.push("缺少可直接換上的哥布靈首領面具，請回配裝 NPC 檢查");
        continue;
      }
      const {trial,win}=option;
      if(profile.power&&!(outfitValue(ctx.stats(trial),profile,mastery,job)>outfitValue(ctx.stats(hero),profile,mastery,job)+1e-8))continue;
      if(ids){
        before??=ctx.stats(hero);
        const after=ctx.stats(trial);
        // Defensive preset stays in place until supported or consistently safe.
        if(!profile.power&&safe===false&&[2353,2527,2515].includes(primary)&&[2367,2507].includes(id))continue;
        if(slot==="garment"&&mode==="raid"&&!profile.power&&id===2507&&after.damageReduction<.6-1e-9)continue;
        if(mode==="raid"&&slot==="shoes"&&profile.raidLoss&&(after.speedMult??1)<(before.speedMult??1))continue;
        const gain=outfitValue(after,profile,mastery,job)-outfitValue(before,profile,mastery,job);
        if(!(gain>threshold))continue;
        threshold=gain;
      }else if(alternate){
        const gain=headValue(ctx.stats(trial),profile,mastery)-headValue(ctx.stats(hero),profile,mastery);
        if(!(gain>1e-8||Math.abs(gain)<=1e-8&&id===primary))continue;
      }
      best={trial,win};
    }
    if(!best)continue;
    const {trial,win}=best;
    hero.inventory=trial.inventory;
    hero.equipped[slot]=win.uid;
    used?.delete(old.uid);
    used?.add(win.uid);
    notes.push(SLOT_LABELS[slot]+"改用 "+(ctx.itemName?.(win)||ctx.gearName?.(win.itemId)||"#"+win.itemId)+
      "（"+(why||(alternate?"爆擊、爆傷、冷卻與減傷綜合收益":"對頭目 +12%"))+"）");
  }
  return notes.join("、");
}

function swapTrainingAffixes(ctx,draft,base,spec){
  if(!ctx.equipItem||!ctx.gearRules||!spec.calibration)return false;
  const blocked=gearTransferBlocked(ctx,draft);if(!blocked)return false;
  let changed=false;
  for(const [slot,uid] of Object.entries(draft.equipped)){
    const order=slotSkills(spec,slot);
    if(order.length<2)continue;
    const old=draft.inventory.find(x=>x.uid===uid);
    if(gearTransferProtected(draft,old,blocked)||!old.affixes?.some(a=>order.includes(affixId(a)))||old.affixes?.some(a=>affixId(a)===order[0]))continue;
    const stat=item=>(item.affixes||[]).reduce((n,a)=>n+(spec.primaryStats.includes(a.stat)?2:spec.secondaryStats.includes(a.stat)?1:0)*a.value,0);
    const win=draft.inventory.find(x=>x.itemId===old.itemId&&x.uid!==uid&&!gearTransferProtected(draft,x,blocked)&&!x.unid&&
      !Object.values(draft.equipped).includes(x.uid)&&x.tier===4&&x.quality===5&&(x.refine||0)>=(old.refine||0)&&
      x.cards?.length===old.cards?.length&&!x.cards?.some(Boolean)&&!x.jewels?.some(Boolean)&&
      x.affixes?.some(a=>a.stat==="cd"&&a.value>=.04)&&x.affixes.some(a=>affixId(a)===order[0]&&a.value>=.2)&&
      stat(x)>=stat(old)&&ctx.gearRules.pool(x.itemId,draft.job,4).includes(order[0])&&!ctx.unequipHolder(draft,x.uid));
    if(!win)continue;
    const equipped={...draft.equipped};
    if(!ctx.equipItem(draft,win.uid,slot)||draft.equipped[slot]!==win.uid||
       Object.keys(equipped).some(s=>s!==slot&&draft.equipped[s]!==equipped[s])){draft.equipped=equipped;continue;}
    const i=draft.inventory.indexOf(old),j=draft.inventory.indexOf(win);
    draft.inventory[i]={...old,cards:win.cards.slice(),jewels:[...(win.jewels||[])]};
    draft.inventory[j]={...win,cards:old.cards.slice(),jewels:[...(old.jewels||[])]};
    changed=true;
  }
  return changed;
}

// Rank actual native selected skill attributes before inventory-location convenience.
// For dual-primary hybrid skills, coverage of both eligible attributes matters;
// max(melee,magic) kick skills use the stronger one, not artificial split rolls.
// Compare verified +10 readiness before main rolls, unless native preparation will refine.
export const compareFlowRefine=(a,b)=>Number((b.refine??0)>=10)-Number((a.refine??0)>=10);
const compareFlowReadiness=(a,b)=>Number((a.affixes??[]).some(x=>x.stat==="discovery"))-Number((b.affixes??[]).some(x=>x.stat==="discovery"))||compareFlowRefine(a,b);
// Explicit NPC preparation can fund a guaranteed +10 before replacing an old +10.
export function hasFlowPrimaryRoll(item,spec){
  const primary=[...new Set((spec.primaryStats??[]).map(k=>String(k).toLowerCase()))].filter(k=>STAT_AFFIXES.has(k));
  if(!primary.length)return true;
  const present=k=>(item?.affixes??[]).some(r=>String(r.stat).toLowerCase()===k&&Number.isFinite(Number(r.value))&&Number(r.value)>0);
  return spec.wavePower==="powerKick"?primary.some(present):primary.every(present);
}
export function compareFlowSecondaryStats(a,b,spec){
  const primary=new Set((spec.primaryStats??[]).map(k=>String(k).toLowerCase()));
  const secondary=(spec.secondaryStats??[]).filter(k=>!primary.has(String(k).toLowerCase()));
  return compareFlowMainStats(a,b,{primaryStats:secondary,wavePower:null});
}
export const npcPrimaryOrder=(ctx,a,b,spec,hero)=>ctx.preparePrimaryItem&&ctx.isOwner?compareFlowMainStats(a,b,spec)||compareFlowSecondaryStats(a,b,spec)||((b.refine??0)-(a.refine??0))||((ctx.itemGearScore?.(hero,b)??0)-(ctx.itemGearScore?.(hero,a)??0)):compareFlowReadiness(a,b)||compareFlowMainStats(a,b,spec)||compareFlowSecondaryStats(a,b,spec);
// Sorting thousands of equivalent rolls must not recompute native GS on every
// comparator call. Scope the cache to one immutable selection pass: equipment,
// talent and socket changes between slots or subsequent clicks can change GS.
export function cachedNpcPrimaryOrder(ctx,hero){
  const scores=new WeakMap();
  const selected={...ctx,itemGearScore:(_,item)=>{
    if(!scores.has(item))scores.set(item,ctx.itemGearScore?.(hero,item)??0);
    return scores.get(item);
  }};
  return (a,b,spec)=>npcPrimaryOrder(selected,a,b,spec,hero);
}
export function compareFlowMainStats(a,b,spec){
  const primary=[...new Set((spec.primaryStats??[]).map(k=>String(k).toLowerCase()))].filter(k=>STAT_AFFIXES.has(k));
  if(!primary.length)return 0;
  const rank=item=>{
    const values=primary.map(k=>(item.affixes??[]).reduce((sum,r)=>String(r.stat).toLowerCase()===k&&Number.isFinite(Number(r.value))&&Number(r.value)>0?sum+Number(r.value):sum,0));
    const coverage=values.filter(v=>v>0).length,total=values.reduce((sum,v)=>sum+v,0);
    return spec.wavePower==="powerKick"?[Math.max(0,...values),coverage,total]:[coverage,total];
  };
  const left=rank(a),right=rank(b);
  for(let i=0;i<left.length;i++)if(left[i]!==right[i])return right[i]-left[i];
  return 0;
}
// Per-character equipment lists reference the shared stock. Never copy item data.
export function syncFlowBag(ctx,hero,account,active){
  const job=LOADOUT_JOBS.find(j=>j.id===resolveLoadoutJobId(hero));
  if(!job||!ctx.bagBlocked||!ctx.isOwner||!ctx.gearRules)return null;
  const blocked=gearTransferBlocked(ctx,hero), worn=new Set(Object.values(hero.equipped||{}));
  if(!blocked)return null;
  const bag={...account.kafraBag}, prior=bag.byHero?.[hero.id]??bag.gear??[];
  const carried=new Set(prior), pool=new Map(), selected=new Set(), added=[];
  const register=x=>{
    if(!x.uid||blocked.has(x.uid)||ctx.excludedSocketSpareUids?.has(x.uid)||x.owner&&x.owner!==hero.id||x.unid||x.tier!==4||x.quality!==5)return;
    for(const a of x.affixes){
      const skill=affixId(a);
      if(!skill||!(a.value>=.2))continue;
      const key=x.itemId+"."+skill;
      if(!pool.has(key))pool.set(key,[]);
      pool.get(key).push(x);
    }
  };
  hero.inventory.forEach(register);
  const order=x=>worn.has(x.uid)?0:carried.has(x.uid)?1:2;
  const canIssue=ctx.makeOwnerItem&&readPref("flowSupply",true);
  const presets=Object.keys(job.modes).map(mode=>{
    const c=mode===ctx.equipMode?ctx:{...ctx,pendingWeapons:null};
    const shown=fullVerifiedEntry(c,stageBuild(mode==="raid"&&job.id==="assassin_cross"?raidVariant(job,pickRaid(hero,c.cardSelections?.["assassin_cross/raid"],c)):job,mode,c.raidStage),mode,hero);
    const spec=flowWeapons(c,hero,job.id,mode,classAffixes(job.id,mode,shown.modes[mode])).spec;
    const proof=verifiedRow(c,shown,mode,spec);
    if(!proof)return waveAttributes(ctx,job.id,mode,spec);
    const slots=Object.entries(proof.gear);
    return waveAttributes(ctx,job.id,mode,{...spec,skill:proof.focus,deity:proof.deity,skillIds:proof.skills.slice(),
      primaryStats:proof.primary.slice(),secondaryStats:proof.secondary.slice(),
      gear:{...spec.gear,...Object.fromEntries(slots.map(([slot,it])=>[slot,[spec.fixedWeapon?.[slot]??it.id]]))},
      slotAffixes:Object.fromEntries(slots.map(([slot,it])=>[slot,[it.affix]])),
      inactiveAffixes:slots.filter(([,it])=>it.inactive).map(([slot])=>slot)});
  });
  const primaryOrder=cachedNpcPrimaryOrder(ctx,hero);
  for(const spec of [...presets,...(active?[active]:[])]){
    const used=new Set();
    for(const [slot,ids] of Object.entries(spec.gear)){
      if(slot==="shield"&&spec.twoHand)continue;
      const id=ids[0],skill=slotSkills(spec,slot)[0],def=ctx.itemsRegistry[id];
      if(!id||!skill||!def||!(def.slot===(ITEM_SLOT[slot]??slot)||slot==="shield"&&def.slot==="weapon"))continue;
      if(skill!=="basic"&&((!spec.skillIds.includes(skill)&&!spec.allowInactiveAffix&&!spec.inactiveAffixes?.includes(slot))||!ctx.gearRules.pool(id,hero.job,4).includes(skill)))continue;
      const score=x=>(x.refine||0)+(x.affixes||[]).reduce((n,a)=>n+(spec.primaryStats.includes(a.stat)?30:spec.secondaryStats.includes(a.stat)?10:0),0);
      const options=(pool.get(id+"."+skill)||[]).filter(x=>spec.verifiedGear||x.affixes?.some(a=>a.stat==="cd"&&a.value>=.04));
      // Only the first ranked item is needed here. A stable linear scan keeps
      // the same tie order as Array.sort, without sorting the entire stock.
      const compare=(a,b)=>primaryOrder(a,b,spec)||(ctx.preparePrimaryItem&&ctx.isOwner?0:score(b)-score(a))||order(a)-order(b);
      let item;
      for(const x of options)if(!used.has(x.uid)&&(!x.locked||hero.equipped?.[slot]===x.uid)&&(!item||compare(x,item)<0))item=x;
      // The explicit owner NPC supply may issue one legal active-slot item only
      // when no unused accessible correctly rolled candidate exists.
      const current=hero.inventory.find(x=>x.uid===hero.equipped?.[slot]);
      const needsPrimary=ctx.preparePrimaryItem&&spec===active&&nativeOwnerSupply(ctx)&&!hasFlowPrimaryRoll(item,spec)&&
        (!current||!gearTransferProtected(hero,current,blocked));
      if((!item||needsPrimary)&&canIssue&&(!spec.verifiedGear&&!active?.verifiedGear||nativeOwnerSupply(ctx)&&spec===active)){
        const issued=issueFlowItem(ctx,hero,id,skill,spec,added);
        if(issued){item=issued;register(item);}
      }
      if(item){used.add(item.uid);selected.add(item.uid)}
    }
  }
  const ids=[...selected];
  const changed=added.length>0||!!bag.gear||ids.length!==prior.length||ids.some(uid=>!carried.has(uid));
  if(changed){
    delete bag.gear;
    bag.byHero={...bag.byHero,[hero.id]:ids};
    account.kafraBag=bag;
  }
  return {changed,added,selected,blocked};
}
function nativeOwnerSupply(ctx){return ctx.nativeOwnerSupply===true&&ctx.isOwner===true&&readPref("flowSupply",true);}
function issueFlowItem(ctx,target,itemId,skill,spec,added){
    const stats=[...new Set([...spec.primaryStats,...spec.secondaryStats,"vit","dex"])].filter(x=>/^(str|agi|vit|int|dex|luk)$/.test(x)).slice(0,2);
    const item=ctx.makeOwnerItem(target,itemId);
    if(!item)return null;
    Object.assign(item,{tier:4,quality:5,ilvl:72,refine:0,isNew:true,affixes:[
      ...stats.map(stat=>({stat,value:4})),{stat:"cd",value:.04},{stat:"spd",value:.04},
      skill==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill,value:.2}]});
    target.inventory.push(item);
    added.push((ctx.gearName?.(itemId)||"#"+itemId)+"（"+(skill==="basic"?"普攻":ctx.skillRegistry?.[skill]?.name||skill)+" +20%）");
    return item;
}
// Issue only the canonical catalog item, never arbitrary IDs from a saved plan.
export function supplyGear(ctx,target,spec,account) {
  const added=[];
  if(spec.verifiedGear&&!nativeOwnerSupply(ctx)||!ctx.isOwner||!ctx.makeOwnerItem||!ctx.gearRules||!ctx.itemsRegistry||!readPref("flowSupply",true))return added;
  const seen=new Map(),claimed=new Set(account.unlocks||[]);
  for(const [slot,ids] of Object.entries(spec.gear)){
    if(slot==="shield"&&spec.twoHand)continue;
    const itemId=ids[0],skill=slotSkills(spec,slot)[0],def=ctx.itemsRegistry[itemId];
    const dualOffhand=slot==="shield"&&def?.slot==="weapon";
    if(!itemId||!skill||def?.slot!==(dualOffhand?"weapon":(ITEM_SLOT[slot]??slot)))continue;
    if(skill!=="basic"&&((!spec.skillIds.includes(skill)&&!spec.allowInactiveAffix&&!spec.inactiveAffixes?.includes(slot))||!ctx.gearRules.pool(itemId,target.job,4).includes(skill)))continue;
    const key="flowGear."+itemId+"."+skill;
    const count=(seen.get(key)||0)+1;seen.set(key,count);
    const tag=key+"."+count;
    if(claimed.has(tag)||target.inventory.filter(x=>x.itemId===itemId&&x.tier===4&&x.quality===5&&
      x.affixes?.some(a=>a.stat==="cd"&&a.value>=.04)&&x.affixes.some(a=>affixId(a)===skill&&a.value>=.20)).length>=count)continue;
    if(issueFlowItem(ctx,target,itemId,skill,spec,added))claimed.add(tag);
  }
  if(added.length)account.unlocks=[...claimed];
  return added;
}
export function notifySupply(ctx,hero,gear,delivered){
  if(ctx.preview||(!gear.length&&!delivered.size))return;
  if(ctx.afterSave)return ctx.afterSave(live=>notifySupply(live,hero,gear,delivered));
  const lines=[...gear,...Array.from(delivered,([id,n])=>(ctx.cardName?.(id)||"#"+id)+" ×"+n)];
  try{
    const key="leiji.delivery.v1."+hero.id,store=ctx.storage??globalThis.localStorage;
    const list=JSON.parse(store.getItem(key)||"[]");
    store.setItem(key,JSON.stringify([{at:Date.now(),lines},...list.slice(0,19)]));
    if(typeof document==="undefined")return;
    const el=document.createElement("div");
    el.setAttribute("role","status");
    el.style.cssText="position:fixed;z-index:2147483647;top:10%;left:50%;transform:translateX(-50%);width:min(88vw,480px);background:#122041ef;color:#fff;padding:12px;border:1px solid #86e4aa;border-radius:12px;font-size:14px;max-height:35vh;overflow:auto;pointer-events:none";
    el.textContent="已補發至背包 · "+lines.join("、")+"。詳見配裝 NPC 補發紀錄。";
    document.body.append(el);setTimeout(()=>el.remove(),8500);
  }catch{}
}
function supplyHistory(ctx,hero){
  try{
    const key="leiji.delivery.v1."+hero.id;
    const rows=JSON.parse((ctx.storage??globalThis.localStorage).getItem(key)||"[]");
    return rows.length?'<details class="lm-meta"><summary>背包補發紀錄（本機）</summary>'+rows.map(r=>'<p>'+esc(new Date(r.at).toLocaleString()+" · "+r.lines.join("、"))+'</p>').join("")+'</details>':"";
  }catch{return ""}
}
// Snapshot only equipped slots. Keep immutable values; socket operations mutate the originals.
function analysisState(ctx,hero,plan){
  const slots={},worn=new Map(Object.entries(hero.equipped||{}).map(([s,id])=>[id,s]));
  for(const item of hero.inventory||[]){
    const slot=worn.get(item.uid);
    if(!slot)continue;
    const affix=item.affixes?.find(a=>affixId(a));
    slots[slot]={uid:item.uid,id:item.itemId,level:item.refine||0,skill:affix&&affixId(affix),
      pct:Math.round((affix?.value||0)*100),cards:[...(item.cards||[])],gems:[...(item.jewels||[])]};
  }
  return {slots,skills:[...(plan?.skills||[])],focus:plan?.focus,deity:plan?.deity};
}
function planForAudit(ctx,hero){
  try{return JSON.parse(ctx.storage.getItem("leiji.plan.v1."+hero.id)||"null")}catch{return null}
}
const traceKey=id=>"ro.custom.tools.v1.analysis."+id;
function readTrace(id){
  try{const rows=JSON.parse(localStorage.getItem(traceKey(id))||"[]");return Array.isArray(rows)?rows:[]}catch{return []}
}
function rememberTrace(id,round,title,reason,text){
  if(!id)return;
  const rows=readTrace(id),last=rows[0],now=Date.now();
  if(round>1&&!text&&last?.[2]===round-1&&last[3]===title&&last[4]===reason&&!last[5]){
    last[0]=now;last[2]=round;
  }else rows.unshift([now,round,round,title.slice(0,120),reason.slice(0,320),text.length>3200?text.slice(0,2700)+"…\n"+text.slice(-480):text]);
  const encoder=new TextEncoder();
  let used=2,limit=0;
  for(const row of rows){
    used+=encoder.encode(JSON.stringify(row)).length+1;
    if(used>12288||limit===200)break;
    limit++;
  }
  localStorage.setItem(traceKey(id),JSON.stringify(rows.slice(0,limit)));
}
function auditChanges(ctx,id,before,after,meta){
  const {round=0,history,spec}=meta;
  const skill=k=>!k?"無":k==="basic"||k==="@basic"?"普通攻擊":ctx.skillRegistry?.[k]?.name||SKILL_ZH[k]||k;
  const gear=a=>a?("+"+a.level+" "+(ctx.gearName?.(a.id)||"#"+a.id)+(a.skill?" · "+skill(a.skill)+" +"+a.pct+"%":"")):"空";
  const card=k=>k?(ctx.cardName?.(k)||"#"+k):"空";
  const gem=k=>k?(ctx.jewelName?.(k)||k):"空";
  const lines=[],why=new Set();
  const stats=history?history.n+" 場、死亡 "+history.deaths+" 次 · "+history.style:"尚無相同條件樣本";
  const cal=spec?.calibration;
  const summary=history||spec?[stats]:[];
  if(cal?.top)summary.push(skill(cal.top)+" 平均傷害占比 "+Math.round(cal.share*100)+"%"+(cal.factor>1?" · 流派情境倍率參考 ×"+cal.factor.toFixed(2):""));
  if(meta.teamReport)summary.push(meta.teamReport);
  if(meta.note)summary.push(meta.note);
  else if(!cal)summary.push("技能與詞條沿用流派預設，需同條件 5 場");
  for(const slot of SLOTS){
    const a=before.slots[slot],b=after.slots[slot],label=SLOT_LABELS[slot]||slot;
    if(a?.uid!==b?.uid){
      lines.push("裝備 · "+label+"　"+gear(a)+" → "+gear(b));
      why.add(round?"裝備依實戰詞條順位調整，同款且精煉不降低":"裝備依流派、技能順位、冷卻與主次屬性選擇");
    }
    for(const [key,format] of [["cards",card],["gems",gem]]){
      const x=a?.[key]||[],y=b?.[key]||[],counts=new Map();
      for(let i=0;i<Math.max(x.length,y.length);i++){
        if((x[i]||null)===(y[i]||null))continue;
        const change=format(x[i])+" → "+format(y[i]);
        counts.set(change,(counts.get(change)||0)+1);
        if(key==="cards")why.add("卡片依"+(history?.style||"均衡")+"策略及可用卡片配對");
        else{
          const color=(y[i]||x[i]||"")[0];
          why.add(({g:"綠石比較主次屬性、攻擊與生存",o:"橘石依流派及爆擊、爆傷收益配置",b:"藍石依死亡次數與減傷 60% 上限配置"})[color]||
            (cal?.tuned?.[slot]?"紅黃石強化高傷害占比技能":"依流派配方及可用寶石補齊"));
        }
      }
      for(const [change,n] of counts)lines.push((key==="cards"?"卡片":"寶石")+" · "+label+"　"+change+(n>1?" ×"+n:""));
    }
  }
  if(before.skills.join()!==after.skills.join())lines.push("五技能順序　"+(before.skills.map(skill).join("、")||"無")+" → "+after.skills.map(skill).join("、"));
  for(const [key,label] of [["focus","專注"],["deity","Lv.20 神祈"]])if(before[key]!==after[key])lines.push(label+"　"+skill(before[key])+" → "+skill(after[key]));
  if(lines.some(x=>/^(五技能|專注|Lv)/.test(x)))why.add(cal?"按已解鎖技能與傷害占比校準":"同步所選流派技能");
  if(meta.manual)summary.push("保留手動技能設定");
  if(meta.short)summary.push("材料不足或配方不可用，部分寶石未替換");
  if(meta.added?.length)lines.push("補發裝備　"+meta.added.join("、"));
  if(meta.cards?.length)lines.push("補發卡片　"+meta.cards.join("、"));
  if(meta.added?.length||meta.cards?.length)why.add("補發缺少的推薦裝備或卡片");
  if(!lines.length&&!meta.note)summary.push(cal?"沒有需要套用的差異，或無符合條件的替代品":"維持目前配置");
  if(why.size)lines.push("原因 · "+[...why].join("。"));
  const title=[meta.stage,meta.difficulty,meta.job,spec?.label].filter(Boolean).join(" · ");
  rememberTrace(id,round,title,summary.join("。"),lines.join("\n"));
}
export function trainingTrace(ctx,hero,session,stage,between){
  const before=analysisState(ctx,hero,session.plan);
  const meta={round:session.round||1,stage,note:between?"尚未套用調整":"首場使用目前配置"};
  return {meta,finish(after,error){
    try{
      if(error)meta.note="調整未完成，保留已儲存的配置";
      auditChanges(ctx,hero.id,before,analysisState(ctx,after,session.plan),meta);
    }catch(err){console.warn("無法寫入連戰紀錄",err)}
  }};
}
// The local A/B phase changes at most one already-owned ordinary card. This
// does not touch skills, gear, affixes, gems, attributes, locks or virtual teammates.
function localFlow(hero,session,storage,exactMode=null){
  let rec;
  try{rec=JSON.parse(storage?.getItem("leiji.loadout.v1."+hero.id)||"null")}catch{}
  const synced=readPref("flow."+hero.id,null);
  if(!rec||synced&&(rec.jobId!==synced.jobId||rec.mode!==synced.mode))rec=synced;
  const currentJob=resolveLoadoutJobId(hero);
  if((!rec||rec.jobId!==currentJob||rec.mode!==exactMode)&&["clear","raid"].includes(exactMode))rec={jobId:currentJob,mode:exactMode,manualPick:true};
  const job=LOADOUT_JOBS.find(j=>j.id===rec?.jobId&&j.id===currentJob),mode=rec?.mode;
  if(!job?.modes[mode])return null;
  const stage=session?.plan?.stage;
  const entry=mode==="raid"?stageBuild(raidVariant(job,raidHands(hero)),mode,stage):job;
  const spec=entry.modes[mode];
  return {job:job.id,mode,rec,spec,managed:!!session?.plan&&!session.manualSkills&&!session.plan.editedSkills&&
    !rec.manualPick&&managedSkills({session},rec,spec)};
}
export function startLocalFlowLearning(game,hero,storage,environment,stageTitle,ruleset="",gemEnvironment,autonomousTrial){
  if(!game?._m7Q||!hero?.id||!trainingLearningEnabled()&&!hasLocalPending(hero.id)&&!autonomousTrial)return;
  const flow=localFlow(hero,game._m7Q,storage,autonomousTrial?.mode);
  if(flow)beginLocalLearning(game,hero,{job:flow.job,mode:flow.mode},{build:buildSignature(hero),environment,stageTitle,ruleset,gemEnvironment,autonomousTrial:autonomousTrial?.mode===flow.mode?autonomousTrial:null,config:localPartyConfigKey(readPref("squad."+hero.id,null))});
}
const localProtectedCards=new Set([4144,4384,4386,4109,4115,4318,4625,4166,4168,4299,4136,4146,4190]);
const localReviewSlots=new Set(["head_top","head_mid","head_low","weapon","shield","armor","garment","shoes","acc1","acc2"]);
// These observations are from the exact build, encounter, difficulty and team
// in local learning, not a count of all historical runs in the stage.
export function stableCardHistory(samples){
  return Array.isArray(samples)&&samples.length>=5&&samples.slice(-5).every(r=>r.win&&r.deaths===0&&r.revives===0&&r.shield===0);
}
export function safeCardTrial(initial,after,stable){
  if(!after||!initial||!(initial.hp>0&&initial.life>0))return false;
  const sacrificing=after.hp<initial.hp*.99||after.life<initial.life*.99;
  return (!sacrificing||stable)&&after.hp>=initial.hp*(stable?.90:.95)&&after.life>=initial.life*(stable?.90:.95);
}
const localCardGroups=new Set([1,2,3,4,5,6,7,9,10,11,16,18,19,27,35,36,37,38,39,40,100]);
function localCardVerified(ctx,id){
  const c=ctx.cardsRegistry?.[id];
  return !!c&&!!auditedCardEffects[id]&&effectSignature(c)===auditedCardEffects[id];
}
function legalLocalCard(ctx,hero,t,id){
  // Instant kits can only introduce #4145 via the joint comparison, never a one-hole trial.
  if(id===t.b&&id===4145&&!accessoryTiming(ctx,{skillIds:ctx.session?.plan?.skills,skill:ctx.session?.plan?.focus}).cast)return false;
  const item=hero.inventory?.find(x=>x.uid===hero.equipped?.[t.slot]);
  if(!item||!localReviewSlots.has(t.slot)||item.uid!==t.uid||item.itemId!==t.itemId||
    item.locked||item.cardLocked||item.socketLocked||!localCardVerified(ctx,id)||
    localProtectedCards.has(id)||ctx.cardsRegistry[id].uniquePerCharacter)return false;
  const compound=expectedCardCompound(ctx,t.slot,item);
  if(id===t.b&&id===4626&&(t.mode==="boss"||item.cards.some((c,i)=>i!==t.index&&c===4626)))return false;
  if(t.mode!=="boss"&&id===t.b&&t.a===4147&&compound==="weapon"){
    const hands=hero.inventory.filter(i=>["weapon","shield"].some(slot=>hero.equipped?.[slot]===i.uid));
    if(hands.flatMap(i=>i.cards||[]).filter(c=>c===4147).length<=1)return false;
  }
  return ctx.cardsRegistry[id].compound===compound;
}
export function chooseLocalCardTrial(ctx,hero,flow,samples,allowed=()=>true){
  const mode=flow.mode,focus=ctx.session?.plan?.focus||flow.spec.skill;
  const power=skillPower(ctx,focus);
  if(!power||!ctx.stats||!ctx.cardsRegistry||!ctx.itemsRegistry)return null;
  const ranged=power==="powerRanged",magic=power==="powerMagic";
  const stable=stableCardHistory(samples);
  const danger=samples.some(r=>r.deaths>0||r.revives>0||r.shield>0||!r.win);
  const samplesSummary={n:samples.length,wins:samples.filter(x=>x.win).length,deaths:danger?1:0,
    revives:samples.reduce((n,x)=>n+(x.revives||0),0),meat:samples.reduce((n,x)=>n+(x.meat||0),0),
    seconds:samples.reduce((n,x)=>n+(x.seconds||0),0)};
  const year=amatsuPolicy(ctx.skillRegistry,focus,ctx.session?.plan?.skills||flow.spec.skillIds,mode,samplesSummary,mode==="boss"?1:0);
  const physicalShare=power==="powerHybrid"?.5:magic?0:1;
  const bossWeight=mode==="boss"?1:mode==="raid"?.45:.18;
  const large=mode==="raid"?raidLargeShare(ctx,ctx.session?.plan?.stage||"abyss_03",bossWeight):mode==="boss"&&ctx.mobTraits?.[ctx.session?.plan?.stage]?.size==="large"?1:0;
  const base=ctx.stats(hero),math=s=>{
    const hp=s.maxHp,life=hp/Math.max(.05,(1-Math.min(.6,s.damageReduction||0))*(1-Math.min(.5,s.flee||0)*(mode==="raid"?.4:.68)))*
      (1+(s.armor||0)/100)*(1+5*(s.regen||0)/Math.max(1,hp));
    const atk=attackPower(s,power)*s.damageMult*(1+Math.max(0,s.haste||0))*
      expectedCrit(s,s.critChance,s.critMult,false);
    if(!(hp>0&&life>0&&atk>0))return null;
    let output=Math.log(atk);
    output+=year.value(s)+Math.log(martyrBase(focus,hp));
    if(magic)output+=Math.log1p(s.ext?.magicDamage||0);
    const ext=s.ext||{};
    output+=physicalShare*(Math.log1p(ext.physicalDamage||0)+bossWeight*Math.log1p(ext.physicalBossDamage||0)+(1-bossWeight)*Math.log1p(ext.physicalMobDamage||0));
    output+=bossWeight*Math.log(s.bossEliteMult||1)+physicalShare*(large||0)*Math.log1p(ext.physicalLargeDamage||0);
    const timing=spellTiming(ctx.skillRegistry?.[focus]);
    if(timing){
      const cd=timing.cd/(1+Math.max(0,s.haste||0)),cast=timing.cast*Math.max(0,1-(s.dex||0)/timing.dex)*Math.max(0,1-(s.ext?.darkIllusion||0));
      output+=Math.log((timing.cast+cd)/(cast/(1+Math.max(0,s.castHaste||0))+cd));
    }
    if(mode!=="boss")output+=.3*Math.log(s.areaMult||1)+.1*Math.log(s.speedMult||1);
    return {hp,life,output,value:output+(danger?.8:mode==="boss"?.1:.3)*Math.log(life)};
  },initial=math(base);
  if(!initial)return null;
  let best=initial.value+.01,proposal=null;
  const guarded=reviewRule(flow.job,mode,flow.spec,ctx.session?.plan?.stage||ctx.raidStage||ctx.flowStage)?.slots;
  for(const slot of localReviewSlots){
    if(guarded?.includes(slot))continue;
    if(mode==="raid"&&(slot==="acc1"||slot==="acc2"))continue; // raid follows the clear accessory kit
    const extraSlot=slot.startsWith("head_")||slot==="weapon"||slot==="shield";
    if(extraSlot&&!stable)continue;
    const uid=hero.equipped?.[slot],index=hero.inventory?.findIndex(x=>x.uid===uid),item=hero.inventory?.[index];
    if(!item||item.locked||item.cardLocked||item.socketLocked)continue;
    if(slot==="shoes"&&mode!=="boss"&&flow.job==="gunslinger"&&item.cards?.includes(4319))continue;
    let checked=0;const seenPrior=new Set();
    for(let i=0;i<(item.cards?.length||0);i++){
      const prior=item.cards[i];
      // Start from a known managed preset socket, not a hand-entered card.
      const stage=ctx.session?.plan?.stage,refKey=flow.job+"/"+mode+(mode==="raid"?"/"+stage:"");
      const refs=Object.entries({...VERIFIED_LOADOUTS,...VERIFIED_ALTERNATIVES}).filter(([k,r])=>(k===refKey||k.startsWith(refKey+"/"))&&r.focus===focus);
      const managed=flow.spec.cards?.[slot]?.includes(prior)||refs.some(([,r])=>r.gear[slot]?.id===item.itemId&&r.gear[slot].cards.includes(prior));
      if(!prior||localProtectedCards.has(prior)||!localCardVerified(ctx,prior)||!managed)continue;
      if(prior===4372&&!stable||seenPrior.has(prior))continue;
      seenPrior.add(prior);
      for(const key of Object.keys(hero.cards||{})){
        const id=Number(key),c=ctx.cardsRegistry[id];
        if(!(hero.cards[id]>0)||id===prior||!c||c.uniquePerCharacter)continue;
        const proposalKey={mode,slot,index:i,uid,itemId:item.itemId,a:prior,b:id,an:ctx.cardName?.(prior)||"#"+prior,bn:ctx.cardName?.(id)||"#"+id};
        if(!legalLocalCard(ctx,hero,proposalKey,id)||!allowed(proposalKey))continue;
        if(id===4297&&!ranged)continue;
        if(id===4169&&!spellTiming(ctx.skillRegistry?.[focus]))continue;
        if(amatsuIds.has(id)){if(!amatsuCard(c)||!year.can(id,base))continue;}else if(![4145,4303,4297,4169,4140,4137,4126,4305,4626].includes(id)&&(!c.bonuses?.length||!c.bonuses.every(b=>localCardGroups.has(b.group?.id))))continue;
        if(++checked>48)break;
        const copy={...hero,inventory:hero.inventory.slice()};
        copy.inventory[index]={...item,cards:item.cards.slice()};copy.inventory[index].cards[i]=id;
        const after=math(ctx.stats(copy));
        if(!safeCardTrial(initial,after,stable))continue;
        const reduced=after.hp<initial.hp*.99||after.life<initial.life*.99;
        const value=stable&&reduced?initial.value+after.output-initial.output:after.value;
        if(value>best){best=value;proposal=proposalKey;}
      }
    }
  }
  return proposal;
}
function activeRangeGemVariant(hero,flow,plan,stage){
  if(!abbeyRangeGemProfile(flow.mode,stage,plan?.focus))return false;
  const key=flow.job+"/raid/"+stage,byId=new Map((hero.inventory??[]).map(i=>[i.uid,i]));
  return Object.entries({...VERIFIED_LOADOUTS,...VERIFIED_ALTERNATIVES}).some(([k,row])=>{
    if(!(k===key||k.startsWith(key+"/"))||row.focus!==plan.focus||row.deity!==plan.deity)return false;
    if(row.skills.length!==plan.skills?.length||!row.skills.every(id=>plan.skills.includes(id)))return false;
    let changed=0;
    for(const [slot,g] of Object.entries(row.gear)){
      const item=byId.get(hero.equipped?.[slot]);if(!item||item.itemId!==g.id||item.jewels?.length!==g.jewels.length)return false;
      for(const [i,base] of g.jewels.entries()){
        if(item.jewels[i]===base)continue;
        if(base!=="o.area.4"||item.jewels[i]!=="o.critDmg.4"||++changed>1)return false;
      }
    }
    return changed===1;
  });
}
export function finishLocalFlowLearning(game,hero,won,ctx){
  const flow=localFlow(hero,game?._m7Q,ctx.storage,ctx.nativeOutcome?.autonomousTrial?.mode);
  if(!game?._m7Q||!flow)return null;
  const permitted=()=>ctx.canMutate?ctx.canMutate()===true:true;
  return settleLocalLearning(game,hero,won,{
    socketCard:(...args)=>permitted()?ctx.socketCard(...args):"authority-revoked",
    legal:(h,t,id)=>permitted()&&legalLocalCard({...ctx,session:game._m7Q},h,t,id),
    managed:()=>permitted()&&flow.managed&&!localGemTrial(hero,{focus:game._m7Q.plan.focus,deity:game._m7Q.plan.deity},ctx.learningStorage??ctx.storage)&&!activeRangeGemVariant(hero,flow,game._m7Q.plan,game.stageId)&&trainingLearningEnabled()&&readPref("autoSockets",true)&&ctx.isOwner,
    manualChanged:()=>!permitted()||!flow.managed,
    choose:(h,_,samples,allowed)=>chooseLocalCardTrial({...ctx,session:game._m7Q},h,flow,samples,allowed),
  },{storage:ctx.learningStorage,gemEnvironment:ctx.gemEnvironment,nativeOutcome:ctx.nativeOutcome,deferDone:!!ctx.learningStorage,enabled:trainingLearningEnabled()&&readPref("autoSockets",true)&&ctx.isOwner});
}
function renderLocalLearning(host,id,node){
  const box=node(host,"details");
  box.dataset.localLearning="";
  box.style.cssText="color:#d6e7ff;background:#101e35;border:1px solid #467697;border-radius:9px;padding:10px;margin:7px 0;font:14px/1.55 system-ui;overflow-wrap:anywhere";
  node(box,"summary","本機 AI 自我學習 · 原始戰報不上傳雲端").style.cssText="color:#91e8ff;font-weight:700;cursor:pointer";
  const content=node(box,"section");content.style.cssText="display:grid;gap:8px;margin-top:8px";
  function show(){
    content.replaceChildren();
    const data=localLearningSummary(id);
    node(content,"small","全裝置合計 "+Math.ceil(data.bytes/1024)+"／96 KB；只記錄摘要，沒有額外雲端請求。");
    const label=node(content,"label"),toggle=node(label,"input");label.style.cssText="display:block;color:#a7f3d0;font-weight:600";
    toggle.type="checkbox";toggle.checked=data.enabled;toggle.dataset.localTrialToggle="";
    label.append(" 啟用單卡 A/B 自動試驗（預設關閉）");
    toggle.onchange=()=>{
      if(!setLocalTrialEnabled(id,toggle.checked)){toggle.checked=!toggle.checked;return;}
      show();
    };
    node(content,"p","只在相同角色、裝備、技能、關卡、難度、速度與實際隊友配置比較。自動試驗只用背包現有一般卡；每次一洞，使用既有結算存檔，不多做同步。停止／改配裝時不強迫覆寫。");
    if(data.trial)node(content,"p","進行中："+data.trial.an+" ↔ "+data.trial.bn+" · A "+data.trial.as.length+" 場／B "+data.trial.bs.length+" 場"+(data.trial.blocked?" · 缺少回退所需卡片，請檢查背包":data.enabled?"":" · 下次相符的正常結算還原基準"));
    for(const g of data.groups){
      node(content,"div",g.stageTitle+" · "+({clear:"推圖",raid:"副本",boss:"打王"})[g.mode]+" · "+g.n+" 場 · 通關 "+Math.round(g.wins*100)+"% · 平均死亡 "+g.deaths.toFixed(1)+" · 中位 DPS "+g.dps.toLocaleString("zh-TW"));
      if(g.top.length)node(content,"small","最近主攻："+g.top.map(([id,pct])=>(SKILL_ZH[id]||id)+" "+pct+"%").join("、"));
      if(g.loss.some(Boolean))node(content,"small","近期受擊原因："+raidReason(g.loss));
      if(g.shield>0)node(content,"small","平均破盾失敗 "+g.shield.toFixed(1));
    }
    if(!data.groups.length)node(content,"p","尚未完成可比較的本機實戰。");
    for(const r of data.results)node(content,"div",(r.stageTitle||r.stage)+" · "+r.an+" → "+r.bn+" · "+({accept:"採用候選",reject:"退回基準",cancelled:"取消",changed:"配裝或角色已改變"})[r.status]+" · A "+r.aSamples+" 場／B "+r.bSamples+" 場");
  }
  box.ontoggle=()=>{if(box.open)show()};
  show();
}
export function analysisPanel(host,id){
  if(!host||!id)return;
  host.replaceChildren();
  const node=(parent,tag,text)=>{
    const el=document.createElement(tag);if(text)el.textContent=text;
    parent.append(el);return el;
  };
  renderLocalLearning(host,id,node);
  const box=node(host,"details");
  box.style.cssText="color:#d6e7ff;background:#101e35;border:1px solid #446183;border-radius:10px;margin:6px 0;font:14px/1.55 system-ui;overflow-wrap:anywhere;white-space:normal";
  node(box,"summary","AI 動態分析紀錄").style.cssText="padding:10px;color:#91e8ff;cursor:pointer;font-weight:700";
  box.ontoggle=()=>{
    if(!box.open)return;
    while(box.children.length>1)box.lastChild.remove();
    const rows=readTrace(id);
    const body=node(box,"section");
    body.style.cssText="padding:0 10px 10px;max-height:42dvh;overflow:auto;overscroll-behavior:contain";
    const combat=readPref("combat."+id,[]);
    const recent=Array.isArray(combat)&&combat.filter(r=>r?.kitLog?.length).slice(0,5);
    if(recent?.length){
      const stats=node(body,"details");
      node(stats,"summary","隊友戰報 · 最近 "+recent.length+" 場");
      for(const r of recent){
        node(stats,"strong",new Date(r.at).toLocaleTimeString()+" · "+(r.stageTitle||r.stage));
        for(const [job,role,kit,falls,damage,heal,crits,avoided,resets] of r.kitLog){
          const name=LOADOUT_JOBS.find(j=>j.id===job)?.name||job;
          node(stats,"div",name+" · "+(kitModes[kit]||kit)+" · 倒地 "+falls+" · 輸出 "+damage.toLocaleString()+" · 治療 "+heal.toLocaleString()+(crits==null?"":" · 爆擊 "+crits+" · 迴避／格擋 "+avoided+" · 重置 "+resets));
        }
      }
    }
    node(body,"small",rows.length?"依開場或套用時間排序，連續相同結果合併。每角色保留最近 12 KiB。":"尚無紀錄。下次套用流派或開始掛機時會記錄。");
    let offset=0;
    function more(){
      for(const [at,start,end,title,why,text] of rows.slice(offset,offset+10)){
        const item=node(body,"details");item.style.borderTop="1px solid #38506e";
        const name=start?"第 "+start+(start===end?"":"–"+end)+" 場":"配裝 NPC";
        const head=node(item,"summary",name+" · "+(text?"有調整":"無變更")+" · "+new Date(at).toLocaleString("zh-TW"));
        head.style.cssText="cursor:pointer;padding:10px 0;text-align:left;color:"+(text?"#98f4bd":"#c5d3ed");
        node(item,"strong",title);
        node(item,"p",why).style.cssText="color:#ffdf9d;margin:5px 0";
        if(text)node(item,"section",text).style.cssText="white-space:pre-line;line-height:1.8;padding-bottom:8px";
      }
      offset+=10;
      if(offset<rows.length){const btn=node(body,"button","顯示更早紀錄");btn.type="button";btn.onclick=()=>{btn.remove();more()}}
    }
    more();
  };
}


function managedSkills(ctx,rec,base){
  if(rec.manualPick||ctx.session?.manualSkills)return false;
  const p=ctx.session?.plan;
  if(!Array.isArray(p?.skills))return false;
  const same=(a,b)=>a?.length===b?.length&&a.every(x=>b.includes(x));
  const managed=[rec.synced,rec,ctx.session.flowLast,{skills:base.skillIds,focus:base.skill,deity:base.deity}].some(s=>
    s&&same(p.skills,s.skills)&&p.focus===(s.focus??s.skill)&&p.deity===s.deity);
  return managed;
}
function trainingPlan(ctx,rec,spec,base,reviewed=false){
  const p=ctx.session?.plan;
  if(!p||(!spec.calibration&&!(reviewed&&ctx.session.flowLast))||!Array.isArray(p.skills))return;
  if(!managedSkills(ctx,rec,base)){if(ctx.trace)ctx.trace.manual=true;return;}
  const patch={skills:spec.skillIds.slice(),focus:spec.skill,deity:spec.deity};
  Object.assign(p,patch);ctx.session.flowLast=patch;
}


// Native writes await IndexedDB. Previews and synchronous test adapters stay synchronous.
function publishLoadout(target, source) {
  for (const key of Object.keys(target)) if (!Object.hasOwn(source,key)) delete target[key];
  Object.assign(target,source);
}
function withLoadoutDraft(ctx,target,run) {
  if (!target || ctx.preview || ctx.inLoadoutDraft) return run(ctx,target);
  const commit=ctx.beginLoadout?.(target);
  if(ctx.beginLoadout && typeof commit!=="function")throw Error("無法確認存檔版本");
  const draft=structuredClone(target), events=[], writes=new Map(),protectedUids=gearTransferBlocked(ctx,target);
  if(!protectedUids)throw Error("無法確認裝備保留狀態，已保留原配置。");
  const store=ctx.storage??globalThis.localStorage;
  const session=ctx.session && {...ctx.session,plan:structuredClone(ctx.session.plan),
    flowLast:structuredClone(ctx.session.flowLast)};
  let staged,stock,ready=false;
  const safe={...ctx,inLoadoutDraft:true,protectedUids,session,refreshInventory:null,
    trace:ctx.trace && {...ctx.trace},bagReady:()=>{ready=true},
    afterSave:fn=>events.push(fn),
    refreshAvatar:id=>events.push(()=>ctx.refreshAvatar?.(id)),
    storage:{
      getItem:key=>writes.has(key)?writes.get(key):store?.getItem?.(key)??null,
      setItem:(key,value)=>writes.set(key,String(value)),removeItem:key=>writes.set(key,null)
    },
    readAccount:()=>structuredClone(stock??=structuredClone(ctx.readAccount?.()??{})),
    saveCharacterWithStash:(hero,account)=>{
      if(staged||hero.id!==target.id)throw Error("配裝提交對象錯誤或重複提交");
      staged={hero,account};
      return true;
    }
  };
  const result=run(safe,draft);
  if(!staged || result===false){
    if(ctx.trace)Object.assign(ctx.trace,safe.trace);
    if(ready)ctx.bagReady?.();
    return result;
  }
  const {hero,account}=staged;
  assertProtectedOutfit(ctx,target,hero,protectedUids);
  if(ctx.includeSeals && result.flow && ctx.stageSeals){
    const spec=result.flow;
    result.seals=ctx.stageSeals(hero,spec,result.history,ctx.includeSeals,ctx.scoringParty);
  }
  const complete=ok=>{
    if(ok===false || (commit && ok!==true))throw Error("配裝儲存失敗，請檢查裝置空間後重試。");
    publishLoadout(target,hero);
    if(session){
      if(session.plan)Object.assign(ctx.session.plan,session.plan);
      for(const key of ["flowLast","lastStatReview"])if(key in session)ctx.session[key]=session[key];
    }
    if(ctx.trace)Object.assign(ctx.trace,safe.trace);
    if(ready)events.push(()=>ctx.bagReady?.());
    // Preferences and UI are downstream of durable progress. Never retry the
    // item purchase when only a secondary preference failed.
    const report=error=>{
      if(typeof result==="object"&&result)result.syncFailed=true;
      if(ctx.trace)ctx.trace.syncFailed=true;
      console.warn("配裝已儲存，部分顯示或偏好未同步",error);
    };
    for(const [key,value] of writes)try{
      if(value===null)store.removeItem(key);else store.setItem(key,value);
    }catch(error){report(error)}
    for(const fn of events)try{fn(ctx)}catch(error){report(error)}
    return result;
  };
  if(commit)return Promise.resolve(commit(target,hero,account)).then(complete);
  // Compatibility with synchronous adapters whose revision is keyed by identity.
  const original={...target};
  const restore=error=>{publishLoadout(target,original);throw error};
  try{
    publishLoadout(target,hero);
    const ack=ctx.saveCharacterWithStash(target,account);
    if(ack?.then){publishLoadout(target,original);return Promise.resolve(ack).then(complete)}
    return complete(ack);
  }catch(error){return restore(error)}
}

// Optional local MVP AI uses only an already-applied verified boss plan. A
// missing/stale record or incompatible native skills never invents a new plan.
function localMvpBossRow(hero,plan){
  const job=resolveLoadoutJobId(hero),key=job+"/boss";
  if(!hero?.id||!Array.isArray(plan?.skills)||new Set(plan.skills).size!==plan.skills.length||!plan.skills.includes(plan.focus)||!plan.skills.includes(plan.deity))return null;
  const byId=new Map((hero.inventory||[]).map(it=>[it.uid,it]));
  const slots=Object.values(hero.equipped||{}).filter(Boolean);
  if(new Set(slots).size!==slots.length)return null;
  return Object.entries({...VERIFIED_LOADOUTS,...VERIFIED_ALTERNATIVES}).find(([k,r])=>(k===key||k.startsWith(key+"/"))&&
    r.focus===plan.focus&&r.deity===plan.deity&&r.skills.length===plan.skills.length&&r.skills.every(id=>plan.skills.includes(id))&&
    Object.keys(r.gear).length===slots.length&&Object.entries(r.gear).every(([slot,g])=>byId.get(hero.equipped[slot])?.itemId===g.id))?.[1]??null;
}
export function localMvpBossPlan(hero,storage,flowSkills){
  if(!hero?.id||typeof flowSkills!=="function")return null;
  try{
    const rec=JSON.parse(storage?.getItem("leiji.loadout.v1."+hero.id)||"null"),job=resolveLoadoutJobId(hero),synced=readPref("flow."+hero.id,null);
    if(rec?.jobId!==job||rec.mode!=="boss"||synced&&(synced.jobId!==job||synced.mode!=="boss"))return null;
    const plan={skills:rec.skills,focus:rec.skill,deity:rec.deity},row=localMvpBossRow(hero,plan),native=flowSkills(hero);
    if(!row||!native?.get?.(plan.deity)?.deity||!plan.skills.every(id=>native.has(id))||![...native].every(([id,info])=>!info.starting||plan.skills.includes(id)))return null;
    return {...plan,skills:plan.skills.slice(),slots5:Array.isArray(rec.slots5)?rec.slots5.slice():[]};
  }catch{return null;}
}
// Final resolved launch preflight: exactly one socket, no card/gear/talent/stat
// changes and no skill-plan rewrite. A start receipt is durable before the
// inventory commit, and restored if the inventory commit fails.
export function adjustResolvedGem(ctx,hero,stage,diff,raid=false){
  if(ctx.preview||!hero?.id||!ctx.session?.plan||!ctx.readAccount)return false;
  const device=ctx.learningStorage??ctx.storage??globalThis.localStorage;
  const plan=ctx.session.plan,manual=ctx.session.manualSkills||plan.editedSkills;
  const localMvp=ctx.localMvp===true,localMvpStage=typeof stage==="string"&&/^local-mvp:[\w-]+$/.test(stage);
  if(localMvp!==localMvpStage||localMvp&&(raid||ctx.isOwner!==true||plan.stage!==stage))return false;
  let stagedReceipt=null;
  const restore=()=>{if(!stagedReceipt)return;try{
    const [before,after]=stagedReceipt;if(device.getItem(LOCAL_LEARNING_KEY)!==after)return;
    if(before==null)device.removeItem(LOCAL_LEARNING_KEY);else device.setItem(LOCAL_LEARNING_KEY,before);
  }catch{}};
  const execute=(safe,draft)=>{
    const local={...safe,learningStorage:device,deferResolvedGemTrial:false,flowStage:stage,raidStage:raid?stage:undefined};
    const receipt=localGemTrial(draft,{focus:plan.focus,deity:plan.deity},device),context=gemExactContext(local);
    const account=safe.readAccount(),stock=account?.jewels;
    if(!stock)return false;
    let move;
    const legacy=!receipt&&localRangeGemTrial(draft,plan.focus,plan.deity,device);
    if(!manual&&legacy){
      const item=draft.inventory.find(it=>it.uid===draft.equipped[legacy.slot]);
      if(!item||gemLocked(item)||item.jewels?.[legacy.index]!==legacy.key||!(stock[legacy.base]>0)||!ctx.parseJewel?.(legacy.base))return false;
      move={rangeAction:"rollback",slot:legacy.slot,i:legacy.index,key:legacy.base,note:"舊版試換紀錄已失效，恢復原寶石"};
    }else if(!manual&&receipt&&(ctx.rollbackOnly||!context||receipt.context!==context)){
      const item=draft.inventory.find(it=>it.uid===draft.equipped[receipt.slot]);
      const gem=ctx.parseJewel?.(receipt.base),native=ctx.skillJewels?.official;
      if(!item||gemLocked(item)||item.jewels?.[receipt.index]!==receipt.key||!(stock[receipt.base]>0)||!gem||
        (/^[ry]\./.test(receipt.base)&&(!native?.canCraft(draft,gem)||!native.canUse(draft,gem))))return false;
      move={gemAction:"rollback",slot:receipt.slot,i:receipt.index,key:receipt.base,base:receipt.base,focus:receipt.focus,deity:receipt.deity,mode:receipt.mode,stage:receipt.stage,context:receipt.context,note:"實際關卡或隊伍改變，恢復原寶石"};
    }else{
      if(ctx.rollbackOnly)return false;
      if(localMvp){
        const selected=localMvpBossPlan(draft,safe.storage,safe.flowSkills);
        if(!selected||selected.focus!==plan.focus||selected.deity!==plan.deity||selected.skills.length!==plan.skills?.length||!selected.skills.every(id=>plan.skills.includes(id)))return false;
      }
      const job=localMvp?LOADOUT_JOBS.find(j=>j.id===resolveLoadoutJobId(draft)):null;
      const flow=localMvp?(job?{job:job.id,mode:"boss",spec:job.modes.boss}:null):localFlow(draft,safe.session,safe.storage);
      const key=flow?.job+"/"+flow?.mode+(raid?"/"+stage:"");
      if(!flow||raid!== (flow.mode==="raid"))return false;
      const byId=new Map(draft.inventory.map(it=>[it.uid,it]));
      const row=localMvp?localMvpBossRow(draft,plan):Object.entries({...VERIFIED_LOADOUTS,...VERIFIED_ALTERNATIVES}).find(([k,r])=>(k===key||k.startsWith(key+"/"))&&
        r.focus===plan.focus&&r.deity===plan.deity&&r.skills.length===plan.skills?.length&&r.skills.every(id=>plan.skills.includes(id))&&
        Object.keys(r.gear).length===Object.values(draft.equipped).filter(Boolean).length&&Object.entries(r.gear).every(([slot,g])=>byId.get(draft.equipped[slot])?.itemId===g.id))?.[1];
      if(!row)return false;
      const spec=alignFocusJewels(local,draft,{...flow.spec,skill:plan.focus,deity:plan.deity,skillIds:plan.skills.slice(),
        verifiedGear:row.gear,verifiedFocus:row.focus,gear:Object.fromEntries(Object.entries(row.gear).map(([s,g])=>[s,[g.id]])),twoHand:!row.gear.shield,
        primaryStats:row.primary,secondaryStats:row.secondary,cooldownOnly:flow.mode==="boss"},flow.mode);
      move=reviewGemPlan(local,draft,flow.mode,spec,{stage},stock,[]);
    }
    if(!move?.gemAction&&!move?.rangeAction)return false;
    const item=draft.inventory.find(it=>it.uid===draft.equipped[move.slot]);
    if(!item||gemLocked(item))return false;
    const old=item.jewels[move.i];
    if(move.gemAction==="accept"&&old===move.key){recordGemDecision(draft,move,device);return false;}
    if(old===move.key||!(stock[move.key]>0))return false;
    item.jewels=item.jewels.slice();item.jewels[move.i]=move.key;if(--stock[move.key]===0)delete stock[move.key];stock[old]=(stock[old]||0)+1;
    if(move.gemAction==="start"){
      let before;try{before=device.getItem(LOCAL_LEARNING_KEY)}catch{return false;}
      if(!recordGemDecision(draft,move,device))return false;
      try{stagedReceipt=[before,device.getItem(LOCAL_LEARNING_KEY)]}catch{return false;}
    }else safe.afterSave?.(()=>{if(move.gemAction)recordGemDecision(draft,move,device);else recordRangeGemDecision(draft,move,device)});
    safe.saveCharacterWithStash(draft,account);
    if(safe.trace)safe.trace.note=move.note;
    return true;
  };
  try{const result=withLoadoutDraft(ctx,hero,execute);return result?.then?result.catch(e=>{restore();throw e}):result;}
  catch(e){restore();throw e}
}
export function adjustTrainingSockets(ctx,hero,stage,diff,raid=false){
  return withLoadoutDraft(ctx,hero,(safe,draft)=>adjustTrainingInner(safe,draft,stage,diff,raid));
}
function adjustTrainingInner(ctx,hero,stage,diff,raid){
  const pendingPlan=ctx.session?.plan;
  if(ctx.deferResolvedGemTrial&&pendingPlan&&(localGemTrial(hero,{focus:pendingPlan.focus,deity:pendingPlan.deity},ctx.learningStorage??ctx.storage)||localRangeGemTrial(hero,pendingPlan.focus,pendingPlan.deity,ctx.learningStorage??ctx.storage)))return false;
  const meta=ctx.trace;
  if(meta)meta.note="未套用相符的內建流派";
  if(meta&&(!trainingLearningEnabled()||!readPref("autoSockets",true)))meta.note="連戰自動調整或實戰校準已關閉";
  if(!hero?.id || !trainingLearningEnabled() || !readPref("autoSockets",true))return false;
  let rec=JSON.parse(ctx.storage.getItem("leiji.loadout.v1."+hero.id)||"null");
  const synced=readPref("flow."+hero.id,null);
  if(synced&&synced.jobId===resolveLoadoutJobId(hero)&&(!rec||rec.jobId!==synced.jobId||rec.mode!==synced.mode)){
    const known=LOADOUT_JOBS.find(j=>j.id===synced.jobId)?.modes[synced.mode];
    if(known)rec={...synced,gearSkill:known.gearSkill};
  }
  if(!rec&&ctx.session?.plan){
    const last=readPref("combat."+hero.id,[]).find(r=>r.auto&&r.job===resolveLoadoutJobId(hero)&&r.mode);
    const built=LOADOUT_JOBS.find(j=>j.id===last?.job)?.modes[last?.mode];
    if(built&&ctx.session.plan.skills?.every(id=>built.skillIds.includes(id))&&waveSkillLimit(ctx.session.plan.skills))
      rec={jobId:last.job,mode:last.mode,gearSkill:built.gearSkill};
  }
  let job=LOADOUT_JOBS.find(j=>j.id===rec?.jobId);
  const mode=rec?.mode;
  const optionalKey=job?.id+"/"+mode,optionalPlan=ctx.session?.plan;
  const priorProfessorChoice=professorAbyssPriorChoice(optionalKey,rec?.raidStage||optionalPlan?.stage,rec,optionalPlan);
  const chosenVerifiedOption=(rec?.manualPick&&measuredChoices(optionalKey,rec.raidStage).find(({row})=>
    rec.skill===row.focus&&rec.deity===row.deity&&sameSkills({ ...rec,focus:rec.skill },row)))||priorProfessorChoice;
  // Existing automatic advanced plans must never switch gear because the public preference changed.
  // Exact matching legacy builds can continue with the retained measured option; others stay untouched.
  if(priorProfessorChoice?.value==="advanced-original"&&!rec.manualPick&&(!exactVerifiedEquipment(hero,{verifiedGear:priorProfessorChoice.row.gear})||talentSignature(hero.talents||{})!==talentSignature(priorProfessorChoice.row.talents))){
    if(meta)meta.note="保留舊有深淵湖技能與裝備；需重新選擇配裝方案才套用新版偏好。";return false;
  }
  if(chosenVerifiedOption){
    if(chosenVerifiedOption.row.weaponPlan&&hero.inventory?.find(it=>it.uid===hero.equipped?.weapon)?.itemId!==chosenVerifiedOption.row.gear.weapon.id){
      if(meta)meta.note="主武器已變更，保留目前配裝。";return false;
    }
    if((mode==="raid"&&((rec.raidStage||"abyss_03")!==stage||optionalPlan?.stage&&optionalPlan.stage!==stage))||
      !sameSkills(optionalPlan,chosenVerifiedOption.row)||ctx.session?.manualSkills||optionalPlan.editedSkills){
      if(meta)meta.note="關卡或手動技能已變更，保留目前配裝，請至配裝 NPC 確認。";
      return false;
    }
    ctx={...ctx,skillChoices:{...ctx.skillChoices,[optionalKey]:chosenVerifiedOption.value}};
  }
  if(job?.id==="sniper"&&(!sniperBow(ctx,hero.inventory?.find(i=>i.uid===hero.equipped?.weapon)?.itemId)||hero.equipped?.shield)){if(meta)meta.note="神射手三大流派限定弓，請先重新套用弓配置；保留目前手動裝備";return false;}
  if(mode==="raid")ctx={...ctx,raidStage:stage,flowStage:stage,raidTier:diff.raid};
  job=stageBuild(job,mode,stage);let base=job?.modes[mode];
  if(!base || !rec.gearSkill || resolveLoadoutJobId(hero)!==job.id)return false;
  if(venomFlow(job.id,mode)&&raidHands(hero)!==1){
    if(meta)meta.note="請先套用合法雙刀毒刃流";
    return false;
  }
  const squad=activeParty(hero,mode,ctx);
  if(mode!=="boss"&&raid&&typeof diff.raidTank==="boolean")ctx={...ctx,scoringParty:{...squad,stance:diff.raidTank}};
  const party=scoreParty(activeParty(hero,mode,ctx)),count=party.count;
  const difficulty=diff.raid!=null?"副本等級 "+diff.raid:raid?"固定":diff.easy===1?"簡單":"普通";
  const key=encounterKey(stage,difficulty,count,party.key);
  if(raid&&job.id==="assassin_cross"&&mode==="raid"){
    const current=raidHands(hero),next=pickRaid(hero,key,{...ctx,raidStage:stage});
    if(raidWeapon(ctx,hero)!=="auto"&&current!==next){if(meta)meta.note="固定武器與穿戴不同，請重新套用特殊副本推圖流";return false;}
    if(current==null){if(meta)meta.note="保留手動武器";return false;}
    const currentSpec=raidVariant(job,current).modes.raid;
    job=stageBuild(raidVariant(job,next),mode,stage);base=job.modes.raid;
    const p=ctx.session?.plan;
    if(current!==next){
      const managed=!rec.manualPick&&!ctx.session?.manualSkills&&p&&[rec.synced,rec,ctx.session.flowLast,{skills:currentSpec.skillIds,focus:currentSpec.skill,deity:currentSpec.deity}].some(s=>
        s&&waveSkillLimit(s.skills)&&s.skills.length===p.skills?.length&&p.skills.every(id=>s.skills.includes(id))&&p.focus===(s.focus??s.skill)&&p.deity===s.deity);
      if(!managed||!ctx.talentsRegistry){if(meta)meta.note="保留手動技能或目前天賦";return false;}
      const raidHistory=cardHistory(ctx,hero,job.id,mode,next).find(row=>row.key===key);
      try{
        const copy=structuredClone(hero);
        const result=applyBuiltInLoadout({...ctx,raidVariant:next,raidHistory,session:null,
          readAccount:()=>structuredClone(ctx.readAccount()),
          makeOwnerItem:readPref("flowSupply",true)?ctx.makeOwnerItem:null,
          isOwner:ctx.isOwner&&readPref("flowSupply",true),
          loadoutJeweler:readPref("autoLegendary",true)?ctx.loadoutJeweler:undefined,
          saveCharacterWithStash:(c,a)=>{
            const allowed=ctx.flowSkills?.(c);
            if(raidHands(c)!==next||allowed&&base.skillIds.some(id=>!allowed.has(id)))throw Error("武器或技能尚未解鎖");
            ctx.saveCharacterWithStash(c,a);
          }},job,mode,copy);
        const spec=result.flow;
        publishLoadout(hero,copy);
        const patch={skills:spec.skillIds.slice(),slots5:spec.slots5.slice(),focus:spec.skill,deity:spec.deity};
        Object.assign(p,patch);ctx.session.flowLast=patch;
        try{
          const planKey="leiji.plan.v1."+hero.id;
          const prior=JSON.parse(ctx.storage.getItem(planKey)||"null");
          if(prior){
            if(prior.profiles?.[stage])Object.assign(prior.profiles[stage],patch);
            if(!prior.stage||prior.stage===stage)Object.assign(prior,patch);
            ctx.storage.setItem(planKey,JSON.stringify(prior));
          }
        }catch{if(meta)meta.syncFailed=true;}
        if(meta)Object.assign(meta,{spec,history:raidHistory,job:job.name,difficulty,note:next?"切換預設雙短劍毒刃（同關卡／難度／隊伍比較）":"依近期通關與死亡紀錄試用拳刃備選"});
        return true;
      }catch(err){
        // No fall-through with a partially prepared weapon switch.
        if(meta)meta.note="替代武器未能套用 · "+err.message;
        throw err;
      }
    }
  }
  const currentDefault=fullVerifiedEntry(ctx,job,mode,hero),candidate=currentDefault?.modes?.[mode];
  if(candidate?.verifiedGear&&candidate.skill===ctx.session?.plan?.focus&&
     candidate.skillIds.every(id=>ctx.session.plan.skills?.includes(id))&&
     candidate.skillIds.length===ctx.session.plan.skills?.length&&
     rec.skill===candidate.skill&&rec.deity===candidate.deity&&
     (!rec.manualPick||chosenVerifiedOption)&&ctx.flowSkills?.(hero)?.get(candidate.skill)?.deity&&
     candidate.skillIds.every(id=>ctx.flowSkills(hero).has(id))&&
     ctx.twoHand?.(ctx.itemsRegistry[hero.inventory.find(i=>i.uid===hero.equipped.weapon)?.itemId])===candidate.twoHand){

    job=currentDefault;base=candidate;
  }
  const history=cardHistory(ctx,hero,job.id,mode).find(row=>row.key===key);
  const manualRaid=ctx.session?.plan&&!managedSkills(ctx,rec,base);
  const weaponSelection=flowWeapons(ctx,hero,job.id,mode,manualRaid?base:learnFlow(ctx,hero,job,mode,history));
  if(weaponSelection.invalidChoice){if(meta)meta.note="固定武器與目前流派不相容，保留原配置。";return false}
  let spec=weaponSelection.spec;
  const runningPlan=ctx.session?.plan,proof=runningPlan&&verifiedRow(ctx,job,mode,spec);
  // A new measured website/NPC default does not automatically replace a
  // previously equipped whole kit during a running AFK session. Keep its
  // actual focus and stat opt-in until the player applies the new preset.
  const keepApplied=proof&&rec.skill&&rec.skill!==proof.focus&&runningPlan.focus===rec.skill&&runningPlan.deity===rec.deity;
  const usePlan=()=>({...spec,skillIds:runningPlan.skills.slice(),skill:runningPlan.focus||base.skill,deity:runningPlan.deity||base.deity,verifiedDefault:false});
  if(manualRaid||keepApplied)spec=usePlan();
  else if(runningPlan)try{spec=rankedFlow(ctx,hero,job,mode,spec,true)}
  catch(e){
    const allowed=ctx.flowSkills?.(hero);
    if(!allowed?.get(runningPlan.focus)?.deity||!waveSkillLimit(runningPlan.skills)||!runningPlan.skills.every(id=>allowed.has(id))){
      if(meta)meta.note=e.message;return false;
    }
    spec=usePlan();
  }
  if(ctx.gearRules&&ctx.flowSkills&&ctx.session?.plan&&(mode==="boss"||mode==="raid"||mode==="clear"&&(rec.manualPick||spec.verifiedDefault))){
    if(mode==="boss"){if((!spec.verifiedGear&&!bossFocusIds(job.id).includes(spec.skill))||spec.deity!==spec.skill)return false;spec={...spec,bossKit:true,cooldownOnly:true}}
    try{spec=bindKit(ctx,hero,spec,job.id,mode)}catch(e){if(meta)meta.note=e.message;return false}
    if(spec.verifiedGear){
      const inactive=[];
      for(const [slot,uid] of Object.entries(hero.equipped)){
        const item=hero.inventory.find(i=>i.uid===uid);
        if(!item)continue;
        const pool=nativeAffixPool(ctx,item.itemId,hero.job,4);
        const actual=item.affixes?.find(a=>a.value===.2&&pool.includes(affixId(a)));
        if(actual){const id=affixId(actual);spec.slotAffixes[slot]=[id];if(!spec.skillIds.includes(id))inactive.push(slot)}
      }
      spec.inactiveAffixes=inactive;
      spec.gearSkill=spec.slotAffixes.weapon?.[0]||spec.gearSkill;
      spec.weaponSkills=spec.slotAffixes.weapon||spec.weaponSkills;
      spec.gearSkills=spec.slotAffixes.armor||spec.gearSkills;
    }
  }
  if(mode!=="boss"&&ctx.session?.plan){
    spec=waveYellow(ctx,hero,spec,mode,history);
  }
  if(ctx.flowSkills&&ctx.session?.plan)spec=compatibleWaveKit(ctx,hero,job.id,mode,spec,false);
  spec=waveAttributes(ctx,job.id,mode,spec);
  spec=alignFocusJewels(ctx,hero,spec,mode,history);
  if(spec.verifiedGear&&!history?.n&&exactVerifiedEquipment(hero,spec)&&
     ctx.session?.plan?.focus===spec.skill&&ctx.session?.plan?.deity===spec.deity&&
     talentSignature(hero.talents)===talentSignature(spec.verifiedTalents)){
    if(meta)Object.assign(meta,{spec,note:describeVerifiedResult(hero,spec,ctx.session?.plan)+"，保留原配置"});
    return false;
  }
  if(meta)Object.assign(meta,{history,spec,job:job.name,difficulty:difficulty+" · "+count+"人",note:scoringProfile(mode,activeParty(hero,mode,ctx),history).label});
  const adapt=history?.n>=3;
  const katar=job.id==="assassin_cross"&&ctx.stats?.(hero)?.critChanceScale===2;
  const craft=(!spec.verifiedGear||nativeOwnerSupply(ctx))&&!!ctx.legendaryOnly && readPref("autoLegendary",true);
  const stalkerBoss=job.id==="stalker"&&mode==="boss";
  const profile=scoringProfile(mode,activeParty(hero,mode,ctx),history);
  const compareCrit=mode!=="boss"||katar||stalkerBoss||venomSpec(spec)||[...spec.cards.acc1,...spec.cards.acc2].some(id=>waveCards.includes(id));
  const bossCardWeapon=mode==="boss"&&measurable(ctx.cardsRegistry?.[4440])&&
    (job.id==="assassin_cross"||["advanced_soul_rend","advanced_acid_bomb"].includes(spec.skill)||ctx.skillRegistry?.[spec.skill]?.tags?.some(t=>t==="magic"||t==="hybrid"));
  const compareFlow=!!ctx.cardsRegistry&&(!!ctx.cardsRegistry[4001]?.bonuses||mode!=="boss"||bossCardWeapon||spec.cards.weapon.includes(4625)||
    (hasFlowCards(spec)&&mode!=="boss")||["head_top","head_mid","head_low"].some(k=>spec.cards[k]?.some(id=>[4148,4330].includes(id))));
  const rescoreGems=adapt||compareFlow;
  if(!reviewedFlows.has(job.id+"/"+mode)&&!skillPolicyFor(job.id,mode) && !rescoreGems && !compareCrit && !craft && !ctx.makeOwnerItem && !(ctx.gearRules&&ctx.equipItem) && mode!=="boss" && !headRules.some(r=>r.mode===mode&&r.jobs.includes(job.id)))return false;
  const rolls=new Map();
  const missing=new Map();
  const draft={...hero,equipped:{...hero.equipped},cards:{...hero.cards},inventory:hero.inventory.slice()};
  const {account,take}=jewelSupply({...ctx,isOwner:craft},draft,ctx.readAccount(),rolls,missing);
  const stock=account.jewels;
  let changed=false;
  const reserve=syncFlowBag(ctx,draft,account,spec);
  const delivered=new Map(),added=reserve?.added??supplyGear(ctx,draft,spec,account);
  changed=swapTrainingAffixes(ctx,draft,base,spec)||added.length>0||!!reserve?.changed;
  const green=[];
  const items={},originals={},desired={},blue=[],orange=[];
  for(const [slot,uid] of Object.entries(draft.equipped)){
    if(!uid)continue;
    const index=draft.inventory.findIndex(x=>x.uid===uid);
    const src=draft.inventory[index];
    if(!src || !Array.isArray(src.cards) || originals[uid])return false;
    originals[uid]=src;
    const item=items[slot]=draft.inventory[index]={...src,cards:[...src.cards],jewels:[...(src.jewels||[])]};
    const allowed=slotSkills(spec,slot).map(canonicalSkill);
    const skill=item.affixes?.map(affixId).find(id=>allowed.includes(id));
    desired[slot]=recommendedJewelsForSlot(spec,mode,slot,ctx.skillJewels,skill);
    const holes=ctx.jewelHoles(item.tier,item.quality);
    for(let i=0;i<holes;i++){
      const k=item.jewels[i], want=desired[slot][i];
      // Verified recipes are reconciled once, after equipment and talents settle.
      if(spec.verifiedGear&&ctx.skillJewels?.official)continue;
      if(skillGemSlots.has(slot)&&want&&want!==k&&(/^[ry]\./.test(want)||/^[ry]\./.test(k))){
        const replacement=take(want);
        if(replacement){
          if(k)stock[k]=(stock[k]||0)+1;
          item.jewels[i]=replacement;
          changed=true;
        }
        continue;
      }
      if(adapt&&want?.startsWith("g.")&&(!k||k.startsWith("g."))){
        green.push({item,i,want,k});continue;
      }
      if(adapt&&spec.calibration?.tuned[slot]&&want!==k&&(!k||k[0]===want[0])){
        const replacement=take(want);
        if(replacement){if(k)stock[k]=(stock[k]||0)+1;item.jewels[i]=replacement;changed=true;}
        continue;
      }
      if(craft && want && !k?.endsWith(".4") && (!ctx.parseJewel||ctx.parseJewel(want))){
        const recipe=k?k.slice(0,-1)+"4":want;
        if(rescoreGems && /^b\.(dr|hp)\.4$/.test(recipe)){
          blue.push({item,i,slot,k});continue;
        }
        const next=take(recipe);
        if(next){
          if(k)stock[k]=(stock[k]||0)+1;
          item.jewels[i]=next;
          changed=true;
        }
      }
      if(!rescoreGems&&!compareCrit)continue;
      const gem=item.jewels[i];
      if(rescoreGems&&/^b\.(dr|hp)\.4$/.test(gem))blue.push({item,i,slot,k:gem});
      if(critGem(gem,spec))orange.push({item,i,slot,k:gem});
    }
  }
  const allowCards=spec.verifiedGear?adapt:!!ctx.isOwner&&!!ctx.makeOwnerItem&&readPref("flowSupply",true);
  const plan=rescoreGems||compareCrit?{...planCards({...ctx,deferCardReview:true,flowStage:stage,isOwner:allowCards&&(!spec.verifiedGear||nativeOwnerSupply(ctx))},draft,job,mode,spec,s=>desired[s]||[],stock,{},history,(stalkerBoss||venomSpec(spec))&&!rescoreGems)}:allowCards?Object.fromEntries(Object.entries(items).map(([slot,item])=>[slot,base.cards[slot]?.map((id,i)=>item.cards[i]||id)])):{};
  if(manualRaid&&gunnerPair(job.id,mode,spec)&&items.shoes)plan.shoes=items.shoes.cards.slice();
  // Before three samples, leave all unrelated hand-picked cards alone.
  if(!adapt&&(compareCrit||compareFlow))for(const slot of Object.keys(plan)){
    if(compareCrit&&(slot==="acc1"||slot==="acc2"))continue;
    const shield=mode!=="boss"&&slot==="shield"&&spec.cards.shield?.some(id=>shieldPool.includes(id));
    const time=slot==="weapon"&&spec.cards.weapon?.includes(4625);
    if(slot==="armor"&&mode==="raid"&&job.raidStages){
      const worn=items.armor?.cards||[];
      if(worn[0]===4386&&[4099,4299,4008,4419,4001,4047,4054,4216].includes(worn[1]))continue;
      else delete plan.armor;
      continue;
    }
    const raidWeapon=mode==="raid"&&(slot==="weapon"||slot==="shield"&&spec.cards.shield?.length===4);
    const head=slot.startsWith("head_");
    const waveWeapon=mode!=="boss"&&(slot==="weapon"||slot==="shield"&&spec.cards.shield?.length===4);
    const revisedWeapon=bossCardWeapon&&slot==="weapon";
    if(compareFlow&&mode!=="boss"&&bodySlots.includes(slot)&&job.id!=="paladin"){
      const known=slot==="armor"?[4001,4008,4047,4054,4216,4417,4419,4299]:slot==="garment"?[4006,4303,4174,4183,4525,4129]:[300297,4123,4100,4441,4435,4168];
      if(items[slot]?.cards.every(id=>!id||known.includes(id)))continue;
    }
    if(!compareFlow||(!waveWeapon&&!shield&&!time&&!raidWeapon&&!head&&!revisedWeapon)){delete plan[slot];continue;}
    const worn=items[slot]?.cards||[];
    if(time&&worn.includes(4625)&&spec.cards.weapon.indexOf(4625)!==worn.indexOf(4625)){
      delete plan[slot];continue;
    }
    plan[slot]=plan[slot].map((id,i)=>{
      const prior=worn[i];
      if(!prior)return id;
      if(waveWeapon&&[...waveWeaponIds,4440].includes(prior)&&[...waveWeaponIds,4440].includes(id))return id;
      if(revisedWeapon&&abbeyWeaponIds.includes(prior)&&abbeyWeaponIds.includes(id))return id;
      if(shield&&shieldPool.includes(prior))return id;
      if(head&&mode!=="boss"&&[4109,4148,4330,4524,4372,4112,4143].includes(prior)&&[4109,4148,4330,4524,4372,4112,4143].includes(id))return id;
      if(head&&[4148,4330,4438].includes(id)&&[4109,4148,4330,4438].includes(prior))return id;
      if(raidWeapon&&[4305,4147,4140,4137,4126,4121,4318].includes(prior)&&[4305,4147,4140,4137,4126,4121,4318].includes(id))return id;
      if(time&&spec.cards.weapon[i]===4625&&[4121,4137,4625].includes(prior))return id;
      return prior;
    });
  }
  if(mode==="raid"&&items.armor){
    const worn=items.armor.cards;
    if(!worn.length||ctx.cardsRegistry?.[4386]?.compound!=="armor"){
      if(meta)meta.note="護甲無可用卡槽或缺少迪塔勒泰晤勒斯卡片資料，保留原配裝";
      return false;
    }
    const next=plan.armor||worn;
    if(!worn.includes(4386)&&!(draft.cards[4386]>0)&&!nativeOwnerSupply(ctx)){if(meta)meta.note="缺少必備迪塔勒泰晤勒斯卡片，保留原配裝";return false}
    if(!allowCards&&worn.includes(4386))plan.armor=worn[0]===4386?worn.slice():[4386,worn[0]];
    else {
      if(!allowCards&&!(draft.cards[4386]>0)&&!nativeOwnerSupply(ctx)){if(meta)meta.note="缺少必備迪塔勒泰晤勒斯卡片，保留原配裝";return false}
      plan.armor=allowCards?raidArmor(next).slice(0,worn.length):[4386,...worn.slice(1)];
    }
  }
  if(allowCards&&!manualRaid)reviewCardPlan({...ctx,flowStage:stage},draft,job.id,mode,spec,plan,history);
  if(allowCards)protectSurvivalCardPlan(ctx,draft,plan,mode);
  if(allowCards&&!limitRecommendedCards(ctx,draft,plan,spec,mode)){if(meta)meta.note="卡片庫存不足，保留原配裝";return false;}
  const requiredAccessorySlots=new Set();
  if(requireOsiris(ctx)&&!hasFixedOsiris(draft)){
    if(!items.acc1?.cards?.length||items.acc1.locked||
      (!draft.cards[4144]&&!["acc1","acc2"].some(s=>items[s]?.cards?.includes(4144))&&!nativeOwnerSupply(ctx))||
      ["acc1","acc2"].some(s=>items[s]?.locked&&items[s]?.cards?.includes(4144))){
      if(meta)meta.note="缺少必備俄塞里斯卡片或飾品已鎖定，保留原配裝";return false;
    }
    const currentAcc=Object.fromEntries(["acc1","acc2"].filter(s=>items[s]).map(s=>[s,items[s].cards.slice()]));
    const required=fixedOsirisCards(currentAcc);
    for(const s of Object.keys(required))if(JSON.stringify(required[s])!==JSON.stringify(currentAcc[s])){
      // Both release and socket operations must be staged atomically; don't
      // touch unrelated holes when only restoring the fixed card.
      plan[s]=required[s];requiredAccessorySlots.add(s);
    }
  }
  // A pre-update managed preset may still wear Beelzebub before the third run.
  // Only repair that socket from existing attack-card stock. Respect manual locks.
  if(!allowCards&&!manualRaid&&!accessoryTiming(ctx,spec).cast){
    const available={...draft.cards};
    for(const slot of ["acc1","acc2"]){
      const item=items[slot];
      if(!item||item.locked||item.cardLocked||item.socketLocked)continue;
      const next=(requiredAccessorySlots.has(slot)?plan[slot]:item.cards).slice();
      for(const [i,id] of next.entries()){
        if(id!==4145||plan[slot]?.[i]===4145)continue;
        const pick=[plan[slot]?.[i],4225,4331].find(x=>[4225,4331].includes(x)&&available[x]>0&&ctx.cardsRegistry[x]?.compound==="accessory");
        if(!pick)continue;
        next[i]=pick;available[pick]--;plan[slot]=next;requiredAccessorySlots.add(slot);
      }
    }
  }
  if(requireOsiris(ctx)&&plan.acc1?.length){
    Object.assign(plan,fixedOsirisCards(plan));
  }
  if(mode==="raid"&&VERIFIED_LOADOUTS[job.id+"/clear"]){
    const required=copyClearRaidAccessories(job,mode,plan);
    if(!canCopyRaidAccessories(ctx,draft,required)){
      if(meta)meta.note="缺少通關推圖飾品卡片、卡槽不足或飾品已鎖定，保留原配裝";
      return false;
    }
    for(const slot of ["acc1","acc2"]){
      plan[slot]=required[slot];
      if(JSON.stringify(items[slot].cards)!==JSON.stringify(plan[slot]))requiredAccessorySlots.add(slot);
    }
  }
  // Reserve unchanged sockets too, so a retained card cannot fund another slot.
  if(spec.verifiedGear){
    const effective={};
    for(const [slot,item] of Object.entries(items)){
      const edit=allowCards||requiredAccessorySlots.has(slot)||mode==="raid"&&slot==="armor"&&item.cards[0]!==4386;
      if(!edit)delete plan[slot];
      effective[slot]=item.cards.map((prior,i)=>plan[slot]?.[i]||(!plan[slot]||prior!==4144?prior:null));
      if(plan[slot]?.some((id,i)=>id&&i>=item.cards.length)){if(meta)meta.note="卡槽不足，保留原配裝";return false}
    }
    try{verifyCardStock(ctx,draft,effective,{},{cards:effective},delivered)}
    catch(error){if(meta)meta.note=error.message;return false}
  }
  for(const [slot,item] of Object.entries(items)){
    if(!allowCards&&!requiredAccessorySlots.has(slot)&&!(mode==="raid"&&slot==="armor"&&item.cards[0]!==4386))continue;
    for(const [i,id] of (plan[slot]||[]).entries()){
      const prior=item.cards[i];
      if(!id&&prior===4144&&requiredAccessorySlots.has(slot)){
        draft.cards[4144]=(draft.cards[4144]||0)+1;item.cards[i]=null;changed=true;continue;
      }
      if(!id||i>=item.cards.length||prior===id||ctx.cardsRegistry[id]?.compound!==expectedCardCompound(ctx,slot,item))continue;
      if(item.locked||item.socketLocked||item.cardLocked)return false;
      if(prior){draft.cards[prior]=(draft.cards[prior]||0)+1;item.cards[i]=null;}
    }
  }
  for(const [slot,item] of Object.entries(items)){
    for(const [i,id] of (plan[slot]||[]).entries()){
      if((nativeOwnerSupply(ctx)||id!==4144&&id!==4386&&!spec.verifiedGear&&allowCards)&&id&&i<item.cards.length&&item.cards[i]!==id&&!(draft.cards[id]>0)&&ctx.cardsRegistry[id]?.compound===expectedCardCompound(ctx,slot,item)){
        draft.cards[id]=1;delivered.set(id,(delivered.get(id)||0)+1);
      }
      if(!id || i>=item.cards.length || item.cards[i]===id || !(draft.cards[id]>0))continue;
      if(ctx.socketCard(draft,item.uid,i,id)||item.cards[i]!==id)return false;
      changed=true;
    }
  }
  if(mode==="raid"&&items.armor&&items.armor.cards[0]!==4386)return false;
  if(spec.verifiedGear&&Object.entries(plan).some(([slot,ids])=>ids?.some((id,i)=>id&&items[slot]?.cards?.[i]!==id)))return false;
  if(meta&&compareFlow){
    const notes=[];
    if(Object.values(items).some(item=>item?.cards?.some(id=>abbeyEffects.has(id))))notes.push("無名島卡片 · "+(history?.n>=3?"同關卡輸出與生存紀錄":"依技能及隊伍預估"));
    if(items.weapon?.cards.includes(4625))notes.push("時間支配者 ×1 · 魔法輸出");
    if(items.shield?.cards.some(id=>shieldPool.includes(id)))notes.push("盾卡依怪群、物理／魔法及 60% 減傷上限評估");
    if(mode==="clear"||mode==="raid")notes.push((ctx.raidTier===3?"噩夢攻擊優先 · ":"")+"頭飾六洞與橘寶石 · "+(history?.waveSlow?"清怪變慢，加強範圍":history?.style==="防禦"?"比較生存收益":"比較爆擊與施放頻率"));
    if(mode!=="boss"&&items.acc1&&items.acc2)notes.push(mode==="raid"?"飾品四洞 · 沿用通關推圖": "飾品四洞 · "+(waveRanged(spec.skill,ctx.skillRegistry?.[spec.skill]?.tags)?"遠程物理":"爆擊與傷害")+" · "+(desired.acc2?.[0]?.includes(".area.")?"冷卻＋範圍":desired.acc1?.[0]?.startsWith("y.")?"主攻冷卻":"屬性寶石"));
    if(mode!=="boss"&&items.weapon)notes.push((spec.cards.shield?.length===4?"雙刀八洞":"武器四洞")+" · "+(history?.waveSlow?"加強清群":history?.rx?.[1]+history?.rx?.[2]>=2?"比較頭目壓力":"依主攻、範圍與爆擊評估"));
    if(notes.length)meta.note+=" · "+notes.join("、");
  }
  // Credit each removed gem once. A failed replacement can reclaim the original.
  for(const {item,i,k} of [...blue,...orange]){
    if(k)stock[k]=(stock[k]||0)+1;
    item.jewels[i]=null;
  }
  if(green.length){
    const keys=planGreen(ctx,draft,green,legendaryStock(stock),mode,spec,history);
    for(const [index,{item,i,k}] of green.entries()){
      if(keys[index]===k)continue;
      const key=take(keys[index]);if(!key)continue;
      if(k)stock[k]=(stock[k]||0)+1;
      item.jewels[i]=key;changed=true;
    }
  }
  const stats=ctx.stats(draft);
  if(![stats.damageReduction,stats.critChance,stats.critMult].every(Number.isFinite))return false;
  const picks=chooseOrange(stats,legendaryStock(stock),orange.length,false,usesMastery(ctx,spec),venomSpec(spec),profile.area);
  function put(hole,k){
    if(!(stock[k]>0))throw Error("缺少寶石");
    stock[k]--;
    hole.item.jewels[hole.i]=k;
    changed ||= k!==hole.k;
  }
  orange.forEach((hole,i)=>put(hole,picks.length===orange.length?picks[i].key:hole.k));
  let dr=stats.damageReduction;
  const blueBase=blue.filter(h=>desired[h.slot]?.[h.i]==="b.dr.4").length;
  const goal=mode==="raid"&&job.id==="star_gladiator"&&history?.style==="防禦"?Math.max(3,blueBase):history?.style==="防禦"?Math.min(blue.length,blueBase+Math.ceil(history.deaths/history.n)):blueBase;
  // Refill occupied legendary sockets before upgrading lower grades or filling gaps.
  blue.sort((a,b)=>Number(!!b.k?.endsWith(".4"))-Number(!!a.k?.endsWith(".4")) || Number(!!b.k)-Number(!!a.k));
  let allocated=0;
  for(const hole of blue){
    const want=allocated<goal && dr<.6-1e-9;
    const key=take(want?"b.dr.4":"b.hp.4");
    if(key){
      hole.item.jewels[hole.i]=key;
      changed ||= key!==hole.k;
    }else if(hole.k && stock[hole.k]>0)put(hole,hole.k);
    else {
      const spare=want?"b.hp.4":"b.dr.4";
      if(stock[spare]>0)put(hole,spare);
    }
    const k=hole.item.jewels[hole.i];
    if(k?.startsWith("b.dr.")){allocated++;dr+=[.005,.0075,.01,.0125,.015][Number(k.at(-1))];}
  }
  const headNote=ctx.equipmentCatalog?"":adaptHeads(ctx,draft,job.id,mode,spec,profile);
  const outfitNote=ctx.equipmentCatalog?"":adaptOutfit(ctx,draft,job.id,mode,spec,profile,history);
  if(outfitNote){
    changed=true;
    if(meta)meta.note+=" · "+outfitNote;
  }
  if(headNote){
    changed ||= Object.keys(draft.equipped).some(slot=>draft.equipped[slot]!==hero.equipped[slot]);
    if(meta)meta.note+=" · "+headNote;
  }
  let talentNote=manualRaid||reviewedFlows.has(job.id+"/"+mode)&&!managedSkills(ctx,rec,base)?"":tuneFlowTalents(ctx,draft,job,mode,spec,history,profile);
  if(talentNote){
    changed=true;
    if(meta)meta.note+=" · "+talentNote;
  }
  if(attackPathMode(mode)&&ctx.session?.plan){
    const moved=ensureRightTalentPaths(ctx,draft,mode,spec.skillIds,spec.skill,spec.deity);
    if(moved){changed=true;talentNote+=" · 右側攻擊天賦 "+moved+" 點";if(meta)meta.note+=" · 右側攻擊天賦 "+moved+" 點";}
  }
  // Only reallocate after an opted-in NPC application. Respect later manual edits.
  const auto=rec.autoStats;
  let assignedStats=false;
  // Invalidate only the affected Creator review marker so an older opt-in
  // STR allocation can be reviewed once; explicit/manual locks still win.
  const acidReview=["skill-stat-v2",spec.skillIds.slice().sort(),...(job.id==="creator"&&mode==="clear"&&spec.skill==="advanced_acid_bomb"?["creator-hybrid-v1"]:[])];
  const mark=auto&&JSON.stringify([key,hero.level,spec.skill,raidHands(hero),history?.style,history?.waveSlow,history?.n>=3&&Math.max(history.deaths||0,history.revives||0)>=history.n*.5,...acidReview]);
  if(mark&&auto?.last&&ctx.statRules&&ctx.stats&&history?.n>=3&&auto.mark!==mark&&ctx.session?.lastStatReview!==mark&&
     ATTRS.every(k=>hero.stats?.[k]===auto.last[k])){
    const allocation=planDynamicStats({...ctx,waveHistory:history},draft,{...job,modes:{...job.modes,[mode]:spec}},mode,auto.limits||{});
    if(ctx.session)ctx.session.lastStatReview=mark;
    assignedStats=ATTRS.some(k=>allocation.result.stats[k]!==hero.stats[k]);
    if(assignedStats){
      draft.stats=allocation.result.stats;
      if(meta)meta.note+=" · 六大屬性 "+attrLine(draft.stats);
    }
  }
  if(!spec.verifiedGear&&(rescoreGems||compareCrit||ctx.skillJewels)){
    const note=refineGemSet(ctx,draft,job.id,mode,spec,profile,history,stock);
    if(note){changed=true;if(meta)meta.note+=" · "+note;}
  }
  if(mode==="raid"&&!fixedRaidArmor(draft)){
    if(meta)meta.note="未能保留迪塔勒泰晤勒斯卡片，取消本次自動換裝";
    return false;
  }
  if(spec.slotAffixes&&!ctx.skillJewels?.official)try{verifyKit(ctx,draft,spec)}catch(e){if(meta)meta.note=e.message;return false}
  if(meta)meta.short=!!missing.size;
  const beforePlan=ctx.session?.plan?{skills:ctx.session.plan.skills?.slice(),focus:ctx.session.plan.focus,deity:ctx.session.plan.deity}:null;
  const beforeFlowLast=ctx.session?.flowLast;
  if(spec.alternatives||mode==="raid"||skillPolicyFor(job.id,mode)||reviewedFlows.has(job.id+"/"+mode)){
    if(!manualRaid&&!spec.lockedVenom&&!spec.alternatives&&spec.calibration&&mode!=="raid")Object.assign(spec,applySkillPolicy(ctx,draft,job,mode,spec,history));
    if(ctx.flowSkills)Object.assign(spec,compatibleWaveKit(ctx,draft,job.id,mode,spec,false));
    const choices=ctx.flowSkills?.(draft);
    if(waveSkillLimit(spec.skillIds)&&[spec.skill,spec.deity].every(id=>spec.skillIds.includes(id))&&
       spec.skillIds.every(id=>choices?.has(id))){
      trainingPlan(ctx,rec,spec,base,true);
      if(meta&&!meta.manual&&spec.calibration?.skillReason)meta.note+=" · "+spec.calibration.skillReason;
    }
  }else trainingPlan(ctx,rec,spec,base);
  if(mode!=="boss"&&ctx.session?.plan){
    const review=waveTalentReview(ctx,draft,mode,ctx.session.plan,history);
    if(review){changed=true;talentNote+=review;if(meta)meta.note+=" · "+review;}
  }
  if(ctx.skillJewels?.official){
    const p=ctx.session?.plan,actual=p?.skills?.includes(p.focus)?{...spec,skill:p.focus,deity:p.deity,skillIds:p.skills.slice()}:spec;
    const final=alignFocusJewels(ctx,draft,waveAttributes(ctx,job.id,mode,actual),mode,history);
    if(final.verifiedGear&&(!manualRaid||chosenVerifiedOption)&&!assignedStats){
      const move=reviewGemPlan({...ctx,flowStage:stage},draft,mode,final,history,stock);
      if(move){
        const item=draft.inventory.find(it=>it.uid===draft.equipped[move.slot]);
        const old=item.jewels[move.i];
        final.gemTrial=move;
        if(old!==move.key&&stock[move.key]>0){
          stock[move.key]--;stock[old]=(stock[old]||0)+1;
          item.jewels=item.jewels.slice();item.jewels[move.i]=move.key;
          if(move.gemAction?!recordGemDecision(draft,move,ctx.learningStorage??ctx.storage):!recordRangeGemDecision(draft,move,ctx.learningStorage??ctx.storage))throw Error("範圍寶石試驗設定無法保存");
          changed=true;
          if(meta)meta.note+=" · "+move.note;
        }
      }
    }
    const settled=reconcileFocusSockets(ctx,draft,final,mode,stock,take);
    if(settled.missing.length){
      if(beforePlan&&ctx.session?.plan){Object.assign(ctx.session.plan,beforePlan);ctx.session.flowLast=beforeFlowLast}
      if(meta)meta.note="缺少正確技能寶石，保留完整原配裝 · "+settled.missing.join("、");
      return false;
    }
    changed ||= settled.changed>0;
    const gearNote=reviewManagedEquipment({...ctx,flowStage:stage},draft,job.id,mode,final,profile,history);
    if(gearNote){changed=true;if(meta)meta.note+=" · "+gearNote}
    if(restoreVerifiedGemPlacement(ctx,draft,job,mode,final,history,stock)>0)changed=true;
    if(final.slotAffixes)try{verifyKit(ctx,draft,final)}catch(error){
      if(beforePlan&&ctx.session?.plan){Object.assign(ctx.session.plan,beforePlan);ctx.session.flowLast=beforeFlowLast}
      if(meta)meta.note=error.message;return false;
    }
    if(meta){meta.spec=final;const verifiedNote=describeVerifiedResult(draft,final,ctx.session?.plan);if(verifiedNote)meta.note+=" · "+verifiedNote;}
  }
  if(mode==="raid"&&VERIFIED_LOADOUTS[job.id+"/clear"]&&!hasCopiedRaidAccessories(draft,job)){
    if(beforePlan&&ctx.session?.plan){Object.assign(ctx.session.plan,beforePlan);ctx.session.flowLast=beforeFlowLast}
    if(meta)meta.note="通關推圖飾品卡片未完整套用，取消本次自動換裝";
    return false;
  }
  if(requireOsiris(ctx)&&!hasFixedOsiris(draft)){
    if(beforePlan&&ctx.session?.plan){Object.assign(ctx.session.plan,beforePlan);ctx.session.flowLast=beforeFlowLast}
    if(meta)meta.note="未能保留俄塞里斯卡片（飾品1第一孔），取消本次自動換裝";
    return false;
  }
  if(Object.entries(hero.equipped).some(([slot,uid])=>{
    const old=hero.inventory.find(i=>i.uid===uid);
    if(!old?.locked)return false;
    const next=draft.inventory.find(i=>i.uid===uid);
    return draft.equipped[slot]!==uid||JSON.stringify(old)!==JSON.stringify(next);
  })){
    if(beforePlan&&ctx.session?.plan){Object.assign(ctx.session.plan,beforePlan);ctx.session.flowLast=beforeFlowLast}
    if(meta)meta.note="鎖定裝備保留，取消本次自動調整";
    return false;
  }
  if(!changed && !rolls.size && !assignedStats){ctx.bagReady?.();return false;}
  // A preliminary allocation can be undone by the final pass. Skip a no-op save.
  if(!assignedStats&&!reserve?.changed&&!talentNote&&!rolls.size&&!added.length&&!delivered.size&&draft.inventory.length===hero.inventory.length&&
    SLOTS.every(s=>draft.equipped[s]===hero.equipped[s])&&
    draft.inventory.every((item,i)=>item===hero.inventory[i]||
      JSON.stringify(item)===JSON.stringify(hero.inventory[i])))return false;
  if(talentNote)hero.talents=draft.talents;
  hero.equipped=draft.equipped;
  // Keep the original character's revision token for the shared stash writer.
  hero.inventory=draft.inventory;
  hero.cards=draft.cards;
  if(assignedStats)persistOutfit(ctx,hero,{...account,jewels:stock},draft.stats);
  else ctx.saveCharacterWithStash(hero,{...account,jewels:stock});
  if(assignedStats)try{
    const id="leiji.loadout.v1."+hero.id,record=JSON.parse(ctx.storage.getItem(id));
    if(record?.jobId===job.id&&record.mode===mode&&record.autoStats)
      ctx.storage.setItem(id,JSON.stringify({...record,autoStats:{...auto,last:hero.stats,mark}}));
  }catch{if(meta)meta.syncFailed=true}
  if(meta)Object.assign(meta,{added,cards:Array.from(delivered,([id,n])=>(ctx.cardName?.(id)||"#"+id)+" ×"+n)});
  notifySupply(ctx,hero,added,delivered);
  return true;
}

export function applyBuiltInLoadout(ctx, jobEntry, mode, target) {
  return withLoadoutDraft(ctx,target,(safe,draft)=>{
    // An unworn protected spare may win the gear ranking but be unable to
    // accept the final exact socket plan. Retry at most once from the same
    // untouched draft/account snapshot with only those spare UIDs excluded.
    // The retry is before any socket spend or durable save; active locks and
    // the ordinary atomic protection guard remain unchanged.
    const worn=new Set(Object.values(draft?.equipped??{}));
    const mightRetry=draft?.inventory?.some(i=>!worn.has(i.uid)&&!i.locked&&(i.cardLocked||i.jewelLocked||i.gemLocked||i.socketLocked));
    const original=mightRetry?(draft===target?structuredClone(target):target):null;
    try{return applyBuiltInLoadoutInner(safe,jobEntry,mode,draft)}
    catch(error){
      if(!original||error.code!=="loadout-incompatible-protected-spare"||!error.spareUids?.length)throw error;
      publishLoadout(draft,structuredClone(original));
      return applyBuiltInLoadoutInner({...safe,excludedSocketSpareUids:new Set(error.spareUids)},jobEntry,mode,draft);
    }
  });
}
function applyBuiltInLoadoutInner(ctx, jobEntry, mode, target) {
  const variant=target&&jobEntry.id==="assassin_cross"&&mode==="raid"
    ?ctx.confirmedHands??ctx.raidVariant??pickRaid(target,ctx.cardSelections?.["assassin_cross/raid"],ctx):null;
  if(variant!=null)jobEntry=raidVariant(jobEntry,variant);
  jobEntry=fullVerifiedEntry(ctx,stageBuild(jobEntry,mode,ctx.raidStage||ctx.flowStage),mode,target);
  if(target&&jobEntry.id==="sniper"){
    const key=weaponKey(target,"sniper",mode),wanted=ctx.pendingWeapons?.[key]??savedWeapon(ctx,key);
    if(wanted!=="auto"&&!sniperBow(ctx,Number(wanted)))throw Error("神射手僅允許弓，請先重新選擇流派武器。已保留原配裝。");
  }
  const handChoice=target&&jobEntry.id==="assassin_cross"&&mode==="raid"?raidWeapon(ctx,target):"auto";
  const history=ctx.raidVariant!=null?ctx.raidHistory:target?selectedHistory(ctx,target,jobEntry.id,mode):null;
  const selection=flowWeapons(ctx,target,jobEntry.id,mode,learnFlow(ctx,target,jobEntry,mode,history));
  if(selection.invalidChoice)throw Error("固定武器與目前流派不相容，請選擇合法武器或 AI 自動。已保留原配置。");
  const spec=selection.spec&&(ctx.flowSkills?classAffixes(jobEntry.id,mode,{...selection.spec}):{...selection.spec});
  if (!spec) throw new Error("找不到對應流派設定。");
  if (!target) throw new Error(`帳號中沒有「${jobEntry.name}」角色，請先建立或切換該職業。`);

  const profile=scoringProfile(mode,activeParty(target,mode,ctx),history);
  const requiredAffixes = spec.requiredAffixes ?? [{ stat: "cd", min: 0.04 }];

  const copyClear=useClearTree(ctx,jobEntry,mode);
  const linked=ctx.gearRules&&ctx.flowSkills&&ctx.skillRegistry&&(mode==="boss"||mode==="raid"||mode==="clear"&&ctx.skillChoices);
  if(linked){
    const trial={...target,talents:{...target.talents}};
    planTalents(ctx,jobEntry,copyClear?"clear":mode,trial);
    Object.assign(spec,bindKit(ctx,trial,rankedFlow(ctx,trial,jobEntry,mode,spec,false),jobEntry.id,mode));
  }
  Object.assign(spec,waveAttributes(ctx,jobEntry.id,mode,spec));
  if (ctx.inventorySkillsFor) {
    const issues = validateRecommendation(ctx,linked?{...jobEntry,modes:{...jobEntry.modes,[mode]:spec}}:jobEntry,mode,target);
    if (issues.length) throw Error("攻略資料不符，已取消換裝：" + issues.join("、"));
  }

  // Plan the outfit before touching talents, cards or training settings.
  const usedUids = new Set();
  ctx.refreshInventory?.(target);
  const supplyAccount={...ctx.readAccount?.()};
  if(ctx.makeOwnerItem)target.inventory=target.inventory.slice();
  const reserve=syncFlowBag({...ctx,equipMode:mode},target,supplyAccount,spec);
  const added=reserve?.added??supplyGear(ctx,target,spec,supplyAccount);
  const previous = { ...target.equipped };
  if(spec.verifiedGear&&spec.twoHand&&target.inventory.find(x=>x.uid===previous.shield&&x.locked))
    throw Error("副手裝備已鎖定，請保留目前武器或先解除鎖定。");
  const equipped = {};
  let weaponNotice = "";
  let equippedCount = 0;
  const missingSlots = [];
  const cooldownRejectedSlots = [];
  const actualVerifiedAffixes={},primaryRefined=[],missingPrimary=[],spareFallbacks=new Set();
  const previouslyWorn=new Set(Object.values(previous));
  // Selection runs synchronously against one draft. Other heroes cannot change
  // mid-pass; reject foreign reservations from the same verified snapshot.
  const selectionBlocked=reserve?.blocked??gearTransferBlocked(ctx,target);
  // A request selects one job and tier. The native pool depends only on item ID.
  const nativePools=new Map();
  const poolFor=itemId=>{
    if(!nativePools.has(itemId))nativePools.set(itemId,nativeAffixPool(ctx,itemId,target.job,4));
    return nativePools.get(itemId);
  };

  for (const slot of SLOTS) {
    if (spec.twoHand && slot === "shield") continue;
    const dualOffhand = slot === "shield" && (spec.gear.shield ?? []).some(id => ctx.itemsRegistry[id]?.slot === "weapon");
    const expectedItemSlot = dualOffhand ? "weapon" : (ITEM_SLOT[slot] ?? slot);
    const selectedWeapon=spec.fixedWeapon?.[slot];
    const fixed = (selectedWeapon?{id:selectedWeapon,name:ctx.gearName?.(selectedWeapon)||"#"+selectedWeapon}:null)??(spec.verifiedGear?requestedGear(jobEntry.id,mode,spec,slot):null)??(spec.verifiedGladius&&["weapon","shield"].includes(slot)&&spec.gear[slot]?.[0]===1219
      ? {id:1219,name:"長柄短劍"} : spec.verifiedGear?null:slot === "head_mid" && mode === "boss" && spec.gear.head_mid?.[0] === 5090
      ? {id:5090,name:"哥布靈首領面具"} : slot === "head_low" && jobEntry.id === "assassin_cross" && ["clear"].includes(mode)
      ? {id:2288,name:"整人面具"} : venomSpec(spec)&&slot==="shield" ? {id:spec.gear.shield[0],name:ctx.gearName?.(spec.gear.shield[0])||"長柄短劍"}
      : slot === "weapon" && (selection.choice||fixedLoadoutWeapon(jobEntry, mode,handChoice)));
    const preferredIds = fixed ? [fixed.id] : spec.gear[slot] ?? [];
    const locked=spec.verifiedGear&&target.inventory.find(x=>x.uid===target.equipped[slot]&&x.locked);
    const candidates = target.inventory.filter(item => {
      if (item.unid||fixed && item.itemId !== fixed.id||usedUids.has(item.uid)||ctx.excludedSocketSpareUids?.has(item.uid)) return false;
      const def = ctx.itemsRegistry[item.itemId];
      if (!def || def.slot !== expectedItemSlot) return false;
      const protection=loadoutLocks(ctx,target,item,selectionBlocked);
      if(protection.foreign||protection.whole&&target.equipped[slot]!==item.uid)return false;
      if(spec.verifiedGear){

        if(locked&&locked.uid!==item.uid||item.locked&&target.equipped[slot]!==item.uid)return false;
      }
      if(jobEntry.id==="sniper"&&slot==="weapon"&&!sniperBow(ctx,item.itemId))return false;
      if(spec.verifiedGear&&slot==="weapon"&&(ctx.twoHand?.(ctx.itemsRegistry[item.itemId])!==!!spec.twoHand||
         !ctx.canUseWeapon?.(target,ctx.itemsRegistry[item.itemId])||spec.skillIds.some(id=>{
           const skill=ctx.skillRegistry?.[id],weapon=ctx.itemsRegistry[item.itemId];
           return skill?.weapons&&!skill.weapons.includes(weapon?.wtype)||skill?.needsShield&&spec.twoHand;
         })))return false;
      if(spec.verifiedGear&&dualOffhand&&(!ctx.canUseWeapon?.(target,ctx.itemsRegistry[item.itemId])||ctx.twoHand?.(ctx.itemsRegistry[item.itemId])))return false;
      if(spec.verifiedGear&&jobEntry.id==="assassin_cross"&&venomSpec(spec)&&["weapon","shield"].includes(slot)&&!verifiedDualIds.has(item.itemId))return false;
      return true;
    });

    const allowed = [...new Set([...slotSkills(spec,slot).map(canonicalSkill),
      ...(spec.verifiedGear?[spec.skill,...spec.skillIds,"basic"]:[])])];
    const computeMatch = item => {
      const rows=item.affixes||[];
      if(!spec.verifiedGear)return rows.find(af=>allowed.includes(affixId(af)));
      const pool=poolFor(item.itemId);
      return allowed.map(id=>rows.find(a=>affixId(a)===id&&a.value===.2&&pool.includes(id))).find(Boolean)
        ||rows.find(a=>a.value===.2&&pool.includes(affixId(a)));
    };
    // The sort comparator reuses this immutable per-slot affix match.
    const matches=new Map();
    const match=item=>{
      if(!matches.has(item))matches.set(item,computeMatch(item));
      return matches.get(item);
    };
    const skillCandidates = candidates.filter(item => {
      if (item.tier !== 4 || item.quality !== 5) return false;
      const af = match(item);
      if (!af) return false;
      if (spec.verifiedGear&&af.value!==.2)return false;
      if (af.stat === "basic") return af.value === .2;
      return !ctx.gearRules || ctx.gearRules.pool(item.itemId,target.job,4).includes(affixId(af));
    });
    const affixCandidates = skillCandidates.filter(item => requiredAffixes.every(required =>
      item.affixes?.some(affix => String(affix.stat).toLowerCase() === String(required.stat).toLowerCase() &&
        Number(affix.value ?? 0) >= Number(required.min ?? 0))
    ));
    const primaryStats = (spec.primaryStats ?? jobEntry.primaryStats ?? []).map(stat => String(stat).toLowerCase());
    const secondaryStats = (spec.secondaryStats ?? jobEntry.secondaryStats ?? []).map(stat => String(stat).toLowerCase());
    // Skill and +4% cooldown are required. Main/secondary stat affixes only
    // improve priority so a usable T4 item is not rejected for an off-stat.
    const compatibleCandidates = affixCandidates;

    if (fixed && !compatibleCandidates.length && !(ctx.preview && slot === "head_mid")) {
      const reason = !target.inventory.some(item=>item.itemId===fixed.id) ? "背包中沒有這件裝備"
        : !candidates.length ? "裝備已由其他角色使用或無法選取"
        : !skillCandidates.length ? "需 T4 聖物與符合流派的詞條（"+allowed.map(id=>id==="basic"?"普攻 +20%":(SKILL_ZH[id] || ctx.skillName?.(id) || id)).join("／")+"）"
        : "缺少 +4% 冷卻縮減詞條";
      const error = new Error(spec.label+" 指定 "+fixed.name+"（#"+fixed.id+"）。"+reason+"。已保留原裝備與設定。");
      error.code = "loadout-missing-required-gear";
      error.missingSlots = [slot];
      throw error;
    }
    if (!compatibleCandidates.length) {
      missingSlots.push(slot);
      if (skillCandidates.length) cooldownRejectedSlots.push(slot);
      continue;
    }

    const rankCache=new Map(), primaryOrder=cachedNpcPrimaryOrder(ctx,target);
    compatibleCandidates.sort((a, b) => {
      const score = item => {
        if(rankCache.has(item))return rankCache.get(item);
        let s = (item.tier ?? 0) * 20 + (item.quality ?? 0) * 5 + (item.refine ?? 0);
        const prefIdx = preferredIds.indexOf(item.itemId);
        if (prefIdx !== -1) s += 1000 - prefIdx * 50;
        if(spec.verifiedGear?.[slot]){
          s+=(item.refine||0)*20;
          for(const roll of spec.verifiedGear[slot].roll||[])
            if(item.affixes?.some(a=>a.stat===roll.stat&&Number(a.value)>=roll.value))s+=180;
        }
        const skillAf = match(item);
        if (skillAf) s += 500 + Math.round((skillAf.value ?? 0) * 1000);
        if (item.affixes?.some(af => af.stat === "cd")) s += 60;
        if (item.affixes?.some(af => String(af.stat).toLowerCase() === "discovery")) s -= 80;
        for (const af of item.affixes ?? []) {
          const stat = String(af.stat).toLowerCase();
          if (primaryStats.includes(stat)) s += 160 + (af.value ?? 0) * 10;
          else if (secondaryStats.includes(stat)) s += 60 + (af.value ?? 0) * 5;
          else if (STAT_AFFIXES.has(stat)) s -= 40;
        }
        rankCache.set(item,s);return s;
      };
      const priority = item => {const index=allowed.indexOf(affixId(match(item)));return index<0?allowed.length:index};
      const preferred = spec.verifiedGear?preferredIds[0]:(slot==="head_top"&&preferredIds[0]===5013 || slot==="shield"&&preferredIds[0]===2110 ||
        slot==="shoes"&&preferredIds[0]===2418 || slot==="acc2"&&mode==="boss"&&preferredIds[0]===2678)
        ? preferredIds[0] : priorityArmor[jobEntry.id+"/"+mode]?.[slot];
      if ((!ctx.preparePrimaryItem||spec.verifiedGear)&&preferred && preferredIds.includes(preferred) && (a.itemId === preferred) !== (b.itemId === preferred)) return a.itemId === preferred ? -1 : 1;
      const skillOrder=priority(a)-priority(b);
      if(skillOrder)return skillOrder;
      if(ctx.preparePrimaryItem&&ctx.isOwner){const order=primaryOrder(a,b,{...spec,primaryStats,secondaryStats});if(order)return order;return Number(b.uid===previous[slot])-Number(a.uid===previous[slot])||Number(reserve?.selected.has(b.uid)??false)-Number(reserve?.selected.has(a.uid)??false)||a.uid.localeCompare(b.uid);}
      const reserveOrder=preferredIds.includes(a.itemId)&&preferredIds.includes(b.itemId)&&reserve?Number(reserve.selected.has(b.uid))-Number(reserve.selected.has(a.uid)):0;
      // Within the same native item/skill, actual main rolls and full score
      // beat the old wardrobe preference. Only exact ties prefer the carried
      // item; different equipment families retain the existing ordering.
      const mainOrder=a.itemId===b.itemId?compareFlowMainStats(a,b,{...spec,primaryStats}):0;
      return a.itemId===b.itemId?primaryOrder(a,b,{...spec,primaryStats,secondaryStats})||score(b)-score(a)||reserveOrder:
        reserveOrder||score(b)-score(a);
    });

    const chosen = trySlot(ctx, target, equipped, slot, compatibleCandidates);
    if (!chosen && fixed) {
      const error = new Error("目前無法穿戴指定裝備「"+fixed.name+"」，已保留原裝備與設定。");
      error.code = "loadout-missing-required-gear";
      error.missingSlots = [slot];
      throw error;
    }
    if (!chosen) {
      missingSlots.push(slot);
      continue;
    }
    const chosenProtection=loadoutLocks(ctx,target,chosen,selectionBlocked);
    if(spec.verifiedGear&&!previouslyWorn.has(chosen.uid)&&(chosenProtection.card||chosenProtection.jewel)&&
       compatibleCandidates.some(candidate=>{
         if(candidate.uid===chosen.uid)return false;
         const locks=loadoutLocks(ctx,target,candidate,selectionBlocked);
         return !locks.whole&&!locks.card&&!locks.jewel;
       }))spareFallbacks.add(chosen.uid);
    const priorItem=target.inventory.find(x=>x.uid===previous[slot]),priorMatch=priorItem&&computeMatch(priorItem),chosenMatch=computeMatch(chosen);
    if(ctx.preparePrimaryItem&&ctx.isOwner&&priorItem&&priorItem.uid!==chosen.uid&&priorItem.itemId===chosen.itemId&&priorMatch?.value===.2&&chosenMatch?.value===.2&&affixId(priorMatch)===affixId(chosenMatch)&&
       (priorItem.refine??0)>=10&&(chosen.refine??0)<10&&ctx.canRefinePrimaryItem?.(chosen)!==false){
      if(spareFallbacks.has(chosen.uid)&&!ctx.excludedSocketSpareUids){
        const error=Error("未穿戴的候選裝備孔位已鎖定，無法安全精煉。");
        error.code="loadout-incompatible-protected-spare";error.spareUids=[chosen.uid];throw error;
      }
      const result=ctx.preparePrimaryItem(target,chosen,supplyAccount);
      if(!result?.ok)throw Error((SLOT_LABELS[slot]||slot)+"主屬性正確的替代裝備尚未精煉至+10；已保留原配置。"+(result?.reason||"無法安全精煉"));
      primaryRefined.push((SLOT_LABELS[slot]||slot)+" +10（"+(result.costText||"")+"）");
    }
    if(!hasFlowPrimaryRoll(chosen,spec))missingPrimary.push(SLOT_LABELS[slot]||slot);
    usedUids.add(chosen.uid);
    if(spec.verifiedGear)actualVerifiedAffixes[slot]=affixId(computeMatch(chosen));
    equippedCount++;
    if (slot === "weapon" && preferredIds.length && !preferredIds.includes(chosen.itemId)) {
      const action = previous.weapon === chosen.uid ? "保留原武器" : "改用背包替代武器";
      weaponNotice = "推薦武器缺少或無法穿戴，" + action + "：" + (ctx.itemName?.(chosen) || "#" + chosen.itemId);
    }
  }
  if (missingSlots.length && !ctx.preview) {
    const labels = missingSlots.map(slot => SLOT_LABELS[slot] || slot).join("、");
    const gearSkillName = [...new Set(missingSlots.map(slot =>
      slotSkills(spec,slot).map(skill => skill === "basic" ? "普通攻擊" :
        SKILL_ZH[canonicalSkill(skill)] || ctx.skillName?.(skill) || skill).join("／")))].join("、");
    const cooldownNote = !spec.verifiedGear&&cooldownRejectedSlots.length
      ? `另因缺少 +4% 冷卻縮減詞條而排除：${cooldownRejectedSlots.map(slot => SLOT_LABELS[slot] || slot).join("、")}。`
      : "";
    const error = new Error(`背包缺少符合「T4 聖物＋${gearSkillName}${spec.verifiedGear?" ＋20%":"＋+4% 冷卻縮減"}」的裝備：${labels}。其他詞條僅作優先排序，不是必備條件。${cooldownNote}已取消整套套用並取消換裝，原裝備與設定保留。`);
    error.code = "loadout-missing-required-gear";
    error.missingSlots = missingSlots.slice();
    throw error;
  }
  if (!equipped.weapon && !ctx.preview) throw Error(noWeapon);

  if(variant!=null&&!missingSlots.length&&raidHands({...target,equipped})!==variant)
    throw Error("武器與所選天賦不符，已取消套用。請檢查主手與副手。");
  const {validatedTalents,before,after}=planTalents(ctx,jobEntry,copyClear?"clear":mode,target);
  target.equipped = equipped;
  if(!linked&&mode==="raid"&&spec.calibration&&!venomSpec(spec)){
    // Re-evaluate eligibility on the new weapon and talent tree before socketing.
    const applied=learnFlow(ctx,target,jobEntry,mode,history);
    Object.assign(spec,{skillIds:applied.skillIds,slots5:applied.slots5,skill:applied.skill,deity:applied.deity,
      calibration:applied.calibration,testedJewels:applied.testedJewels});
  }
  if(ctx.flowSkills&&ctx.skillRegistry)Object.assign(spec,rankedFlow(ctx,target,jobEntry,mode,spec,true));
  if(linked)Object.assign(spec,bindKit(ctx,target,spec,jobEntry.id,mode));
  if(spec.verifiedGear){
    spec.slotAffixes=Object.fromEntries(Object.entries(actualVerifiedAffixes).map(([s,id])=>[s,[id]]));
    spec.inactiveAffixes=Object.entries(actualVerifiedAffixes).filter(([,id])=>id!=="basic"&&!spec.skillIds.includes(id)||id==="basic"&&!spec.skillIds.includes("basic")).map(([s])=>s);
    spec.gearSkill=spec.slotAffixes.weapon?.[0]||spec.gearSkill;
    spec.weaponSkills=spec.slotAffixes.weapon||spec.weaponSkills;
    spec.gearSkills=spec.slotAffixes.armor||spec.gearSkills;
  }
  if(ctx.skillJewels?.lookup&&spec.skillIds?.includes(spec.skill))Object.assign(spec,alignFocusJewels(ctx,target,spec,mode,history));
  // 3. Socket recommended cards & jewels (auto-deliver missing cards/jewels for owner)
  const deliveredCards = new Map();
  const missingCards = new Map();
  const craftedJewels = new Map();
  const missingJewels = new Map();
  let socketedCount = 0;
  let alreadyCards = 0;
  let jewelCount = 0;
  let alreadyJewels = 0;
  let noRecipe=false;
  const openSockets = [];
  const {account,take,materialShortage} = jewelSupply(ctx,target,ctx.readAccount?.() ?? {},craftedJewels,missingJewels);
  const stashJewels = account.jewels;
  const restoreUnfilled=rememberJewels(ctx,target);

  // Defer DR until every card and talent is in place. Count only actual socketed quality.
  const pendingGreen=[];
  const flexibleGreen=(slot,k)=>!spec.verifiedGear&&ctx.stats && ["weapon","shield","acc1","acc2"].includes(slot) && k?.startsWith("g.");
  const pendingOrange = [];
  const pendingDR = [];
  let hpSwaps = 0;
  const desiredJewelsForSlot = slot => {
    const item = target.inventory.find(candidate => candidate.uid === equipped[slot]);
    const allowed = slotSkills(spec,slot).map(canonicalSkill);
    const actualSkill = item?.affixes?.map(affixId).find(id => allowed.includes(id));
    const desired=recommendedJewelsForSlot(spec, mode, slot, ctx.skillJewels, actualSkill);
    return spec.verifiedGear?desired:raidBlue(desired,slot,mode,jobEntry.id,history);
  };

  const planned=planCards(ctx,target,jobEntry,mode,spec,desiredJewelsForSlot,stashJewels,previous,history);
  if(spec.verifiedGear&&!ctx.excludedSocketSpareUids&&spareFallbacks.size){
    const differs=(a,b)=>{a=Array.isArray(a)?a:[];b=Array.isArray(b)?b:[];return Array.from({length:Math.max(a.length,b.length)},(_,i)=>(a[i]??null)!==(b[i]??null)).some(Boolean)};
    const incompatible=Object.entries(equipped).filter(([slot,uid])=>{
      if(!spareFallbacks.has(uid))return false;
      const item=target.inventory.find(x=>x.uid===uid),locks=loadoutLocks(ctx,target,item,selectionBlocked);
      const holes=ctx.jewelHoles?.(item.tier,item.quality)??0;
      return locks.card&&differs(item.cards,planned[slot])||locks.jewel&&differs(item.jewels,desiredJewelsForSlot(slot).slice(0,holes));
    }).map(([,uid])=>uid);
    if(incompatible.length){
      const error=Error("未穿戴的候選裝備孔位已鎖定且不符合此流派。");
      error.code="loadout-incompatible-protected-spare";error.spareUids=incompatible;throw error;
    }
  }
  if(spec.verifiedGear){
    verifyCardStock(ctx,target,planned,previous,spec,deliveredCards);
    if(history?.n&&Object.entries(spec.verifiedGear).every(([slot])=>previous[slot]===target.equipped[slot]&&
        String(planned[slot])===String(target.inventory.find(it=>it.uid===previous[slot])?.cards))){
      spec.gemTrial=reviewGemPlan(ctx,target,mode,spec,history,stashJewels);
    }
  }
  if(mode==="raid"&&VERIFIED_LOADOUTS[jobEntry.id+"/clear"]&&!ctx.preview&&
     !canCopyRaidAccessories(ctx,target,planned,previous))
    throw Error("缺少通關推圖飾品卡片、卡槽不足或飾品已鎖定，已保留原配裝。");
  if(mode==="raid"){
    const armor=target.inventory.find(item=>item.uid===target.equipped.armor);
    if((!ctx.preview||armor)&&(!armor?.cards?.length||ctx.cardsRegistry?.[4386]?.compound!=="armor"))throw Error("特殊副本護甲需要可用的迪塔勒泰晤勒斯卡槽，已取消換裝。");
  }
  if(Object.entries(previous).some(([slot,uid])=>uid&&target.equipped[slot]!==uid&&target.inventory.find(x=>x.uid===uid)?.locked))
    throw Error("鎖定裝備不能移動，已取消換裝。");
  if(Object.entries(equipped).some(([slot,uid])=>{
    const item=target.inventory.find(x=>x.uid===uid);
    return item?.locked&&(JSON.stringify(item.cards)!==JSON.stringify(planned[slot])||
      JSON.stringify(item.jewels)!==JSON.stringify(desiredJewelsForSlot(slot)));
  }))throw Error("鎖定裝備的卡片或寶石與推薦不同，已保留原配置。");
  const changes=[];
  for(const [slot,row] of Object.entries(planned))row.forEach((id,i)=>{
    if(id!==spec.cards[slot]?.[i])changes.push((SLOT_LABELS[slot]||slot)+" "+(ctx.cardName?.(id)||"#"+id));
  });
  let cardNote=profile.label+(spec.gemTrial?" · "+spec.gemTrial.note:"")+" · "+(history?history.label:"均衡配卡")+(changes.length?" · 建議 "+changes.join("、"):" · 沿用預設卡片");
  if(spec.verifiedGear){
    const fallback=Object.entries(spec.verifiedGear).filter(([slot,g])=>{
      const item=target.inventory.find(i=>i.uid===equipped[slot]);
      return !item||item.itemId!==g.id||item.refine!==10||!g.roll.every(r=>item.affixes?.some(a=>a.stat===r.stat&&a.value===r.value))||
        actualVerifiedAffixes[slot]!==g.affix;
    }).map(([slot])=>SLOT_LABELS[slot]||slot);
    if(fallback.length)cardNote+=" · 庫存合法替代（不等同完整實測配置）："+fallback.join("、");
    if(spec.inactiveAffixes?.length)cardNote+=" · 無主攻加成的合法備用詞條："+spec.inactiveAffixes.map(s=>SLOT_LABELS[s]||s).join("、");
  }
  releaseSockets(ctx,target,previous,stashJewels,(slot,uid,item) => {
    const keys = desiredJewelsForSlot(slot);
    const holes = ctx.jewelHoles?.(item.tier,item.quality) ?? 0;
    const usable = holes && keys.length && keys.every(k => !ctx.parseJewel || ctx.parseJewel(k));
    return [planned[slot] ?? [], usable ? keys.slice(0,holes).map(k => !spec.verifiedGear&&ctx.stats && (k === "b.dr.4" || critGem(k,spec) || flexibleGreen(slot,k)) ? null : k) : null];
  });
  for (const slot of SLOTS) {
    const uid = target.equipped[slot];
    if (!uid) continue;
    const item = target.inventory.find(x => x.uid === uid);
    if (!item) continue;

    // Cards
    if (Array.isArray(item.cards) && item.cards.length) {
      const targetCards = planned[slot] ?? [];
      const expectedCompound = expectedCardCompound(ctx, slot, item);

      for (let i = 0; i < item.cards.length; i++) {
        const cid = targetCards[i];
        if (!cid) continue;
        if (item.cards[i] === cid) { alreadyCards++; continue; }
        const cardDef = ctx.cardsRegistry[cid];
        if (!cardDef || cardDef.compound !== expectedCompound) continue;
        if ((target.cards[cid] ?? 0) <= 0) {
          if (nativeOwnerSupply(ctx)||cid!==4144&&cid!==4386&&!spec.verifiedGear&&ctx.isOwner && readPref("flowSupply",true)) {
            target.cards[cid] = (target.cards[cid] ?? 0) + 1;
            deliveredCards.set(cid, (deliveredCards.get(cid) ?? 0) + 1);
          } else {
            missingCards.set(cid, (missingCards.get(cid) ?? 0) + 1);
            continue;
          }
        }
        const err = ctx.socketCard(target, uid, i, cid);
        if (!err) socketedCount++;
      }
    }

    // Jewels
    const holes = ctx.jewelHoles ? ctx.jewelHoles(item.tier, item.quality) : 0;
    if (holes > 0) {
      const wantJewels = desiredJewelsForSlot(slot);
      if (!wantJewels.length) { noRecipe=true; continue }
      const invalid=wantJewels.find(k=>ctx.parseJewel&&!ctx.parseJewel(k));
      if(invalid){missingJewels.set(invalid,(missingJewels.get(invalid)??0)+1);continue}
      item.jewels = Array.from({ length: holes }, (_, i) => item.jewels?.[i] ?? null);
      for (let i = 0; i < holes; i++) {
        const want = wantJewels[i];
        if (!want) continue;
        if(flexibleGreen(slot,want)){
          pendingGreen.push({item,i,want});
          continue;
        }
        if(!spec.verifiedGear&&ctx.stats && critGem(want,spec)){
          pendingOrange.push({item,i,want});
          continue;
        }
        if (!spec.verifiedGear&&ctx.stats && want === "b.dr.4") {
          pendingDR.push({item,i});
          continue;
        }
        if (item.jewels[i] === want) { alreadyJewels++; continue; }

        item.jewels[i] = take(want);
        if (item.jewels[i]) jewelCount++;
      }
    }
  }

  let greenNote="";
  if(pendingGreen.length){
    const keys=planGreen(ctx,target,pendingGreen,ctx.legendaryOnly?legendaryStock(stashJewels):stashJewels,mode,spec,history);
    const counts={};
    for(const [index,{item,i}] of pendingGreen.entries()){
      const key=take(keys[index]);
      item.jewels[i]=key;
      if(key){
        const stat=key.split(".")[1].toUpperCase();
        counts[stat]=(counts[stat]||0)+1;
        jewelCount++;
      }
    }
    if(Object.keys(counts).length)greenNote="綠寶石 · "+Object.entries(counts).map(([stat,n])=>stat+" ×"+n).join("、");
  }
  for (const {item,i} of pendingDR) {
    const capped = ctx.stats(target)?.damageReduction >= 0.60 - 1e-9;
    let key = take(capped ? "b.hp.4" : "b.dr.4");
    if (capped && key) hpSwaps++;
    if (!key) {
      // Reuse a spare instead of leaving an empty socket. No additional fallback crafts.
      const other = capped ? "b.dr." : "b.hp.";
      const spare = (ctx.legendaryOnly?[4]:[4,3,2,1,0]).map(q => other+q).find(k => stashJewels[k]>0);
      if (spare) { stashJewels[spare]--; key=spare; }
    }
    item.jewels[i] = key;
    if (key) jewelCount++;
  }
  let orangeNote="";
  if(pendingOrange.length){
    const stats=ctx.stats(target);
    if(Number.isFinite(stats?.critChance) && Number.isFinite(stats?.critMult) && stats.critMult>=1){
      const size=pendingOrange.length;
      // Only pay for missing gems in the winning split, never for hypothetical trials.
      for(let attempt=0;ctx.isOwner && attempt<size;attempt++){
        if(chooseOrange(stats,ctx.legendaryOnly?legendaryStock(stashJewels):stashJewels,size,false,usesMastery(ctx,spec),venomSpec(spec),profile.area).length===size)break;
        const plan=chooseOrange(stats,ctx.legendaryOnly?legendaryStock(stashJewels):stashJewels,size,true,usesMastery(ctx,spec),venomSpec(spec),profile.area);
        const need=plan.find(g=>g.missing);
        if(!need)break;
        // Reserve existing picks so take cannot reuse one gem for multiple holes.
        const reserved=plan.filter(g=>!g.missing);
        for(const g of reserved)stashJewels[g.key]--;
        let made;
        try { made=take(need.key); } finally { for(const g of reserved)stashJewels[g.key]++; }
        if(!made)break;
        stashJewels[made]=(stashJewels[made]??0)+1;
      }
      const picks=chooseOrange(stats,ctx.legendaryOnly?legendaryStock(stashJewels):stashJewels,size,false,usesMastery(ctx,spec),venomSpec(spec),profile.area);
      for(const [index,{item,i}] of pendingOrange.entries()){
        const key=picks[index]?.key;
        if(!key)continue;
        stashJewels[key]--;
        item.jewels[i]=key;
        jewelCount++;
      }
      const rate=picks.filter(g=>g.key.startsWith("o.crit.")).length;
      orangeNote=(stats.critChanceScale===2?"拳刃爆擊 ×2 · ":"")+"頭飾動態配石 · 爆擊 ×"+rate+"、爆傷 ×"+picks.filter(g=>g.key.startsWith("o.critDmg.")).length+(venomSpec(spec)?"、範圍 ×"+picks.filter(g=>g.key==="o.area.4").length:"");
    }else{
      for(const {item,i,want} of pendingOrange){
        item.jewels[i]=take(want);
        if(item.jewels[i])jewelCount++;
      }
    }
  }
  restoreUnfilled(stashJewels);
  const headNote=ctx.equipmentCatalog?"":adaptHeads(ctx,target,jobEntry.id,mode,spec,profile,usedUids);
  if(headNote)cardNote+=" · "+headNote;
  const outfitNote=ctx.equipmentCatalog?"":adaptOutfit(ctx,target,jobEntry.id,mode,spec,profile,history,usedUids);
  if(outfitNote)cardNote+=" · "+outfitNote;
  const talentNote=spec.verifiedGear||spec.bossKit||(spec.manualPick||spec.verifiedDefault)&&mode==="raid"?"":tuneFlowTalents(ctx,target,jobEntry,mode,spec,history,profile);
  if(spec.calibration?.skillReason)cardNote+=" · "+spec.calibration.skillReason;
  if(talentNote)cardNote+=" · "+talentNote;
  // Use the same projected stats in the preview and confirmation, without touching the live hero.
  const waveAllocation=ctx.statLocks&&ctx.statRules?
    planDynamicStats({...ctx,waveHistory:history},target,{...jobEntry,modes:{...jobEntry.modes,[mode]:spec}},mode,ctx.statLocks):null;
  const projectedStats=waveAllocation?.result.stats||ctx.confirmedStats;
  const gemHero=projectedStats?{...target,stats:projectedStats}:target;
  const gemNote=spec.verifiedGear?"":refineGemSet(ctx,gemHero,jobEntry.id,mode,spec,profile,history,stashJewels);
  if(gemHero!==target)target.inventory=gemHero.inventory;
  if(!spec.verifiedGear&&(spec.alternatives||spec.lockedVenom)){const moved=fitSkillTree(ctx,target,{mode:copyClear?"clear":mode,skills:spec.skillIds,focus:spec.skill,deity:spec.deity});cardNote+=" · 天賦調整 "+moved+" 點"}else if(!spec.verifiedGear&&mode!=="raid"&&spec.calibration&&skillPolicyFor(jobEntry.id,mode))Object.assign(spec,applySkillPolicy(ctx,target,jobEntry,mode,spec,history));
  gemHero.talents=target.talents;
  const review=spec.verifiedGear&&!history?.n?"":waveTalentReview(ctx,gemHero,mode,{skills:spec.skillIds,focus:spec.skill,deity:spec.deity},history,!!(spec.manualPick||spec.verifiedDefault));
  if(review){target.talents=gemHero.talents;cardNote+=" · "+review;}
  if(gemNote){
    const keys=SLOTS.flatMap(slot=>target.inventory.find(it=>it.uid===target.equipped[slot])?.jewels||[]);
    const summary=color=>Object.entries(keys.filter(k=>k?.startsWith(color+".")).reduce((a,k)=>{
      const type=k.split(".")[1];a[type]=(a[type]||0)+1;return a;
    },{})).map(([k,n])=>({cd:"冷卻",area:"範圍",crit:"爆擊",critDmg:"爆傷",hp:"HP",dr:"減傷"}[k]||k.toUpperCase())+" ×"+n).join("、");
    greenNote=summary("g")?"綠寶石 · "+summary("g"):"";
    orangeNote=gemNote+" · "+summary("o")+" · "+summary("b");
  }
  // Inspect the actual result, including preserved gems and failed crafts.
  for (const slot of SLOTS) {
    const item = target.inventory.find(x => x.uid === target.equipped[slot]);
    if (!item) continue;
    const holes = ctx.jewelHoles?.(item.tier, item.quality) ?? 0;
    const empty = holes - (item.jewels ?? []).slice(0, holes).filter(Boolean).length;
    if (empty > 0) openSockets.push(SLOT_LABELS[slot] + " ×" + empty);
  }
  if(ctx.preparePrimaryItem&&supplyAccount.materials)account.materials=supplyAccount.materials;
  if(reserve)account.kafraBag=supplyAccount.kafraBag;
  else if(added.length)account.unlocks=supplyAccount.unlocks;
  if(mode==="raid"&&(!ctx.preview||target.equipped.armor)&&!target.inventory.find(item=>item.uid===target.equipped.armor)?.cards?.includes(4386))
    throw Error("特殊副本推圖流必備迪塔勒泰晤勒斯卡片（#4386），未能裝上，已取消換裝。");
  if(ctx.skillJewels?.official){
    Object.assign(spec,alignFocusJewels(ctx,target,waveAttributes(ctx,jobEntry.id,mode,spec),mode,history));
    const settled=reconcileFocusSockets(ctx,target,spec,mode,stashJewels,take);
    jewelCount+=settled.changed;
    if(settled.missing.length&&!ctx.preview)throw Error("缺少正確技能寶石，已保留原配裝："+settled.missing.join("、"));
  }
  const reviewedGear=spec.verifiedGear&&!history?.n&&exactVerifiedEquipment(target,spec)?"":reviewManagedEquipment(ctx,target,jobEntry.id,mode,spec,profile,history,usedUids);
  if(reviewedGear)cardNote+=" · "+reviewedGear;
  restoreVerifiedGemPlacement(ctx,target,jobEntry,mode,spec,history,stashJewels);
  if(!ctx.preview&&spec.gemTrial?.gemAction&&!recordGemDecision(target,spec.gemTrial,ctx.learningStorage??ctx.storage))throw Error("無法保存寶石試換紀錄");
  if(!ctx.preview&&spec.gemTrial?.rangeAction&&!recordRangeGemDecision(target,spec.gemTrial,ctx.learningStorage??ctx.storage))throw Error("範圍寶石試驗設定無法保存");
  if(mode==="raid"&&!ctx.preview&&!fixedRaidArmor(target))throw Error("特殊副本護甲第一孔需要迪塔勒泰晤勒斯卡片（#4386），已取消換裝。");
  if(mode==="raid"&&!ctx.preview&&VERIFIED_LOADOUTS[jobEntry.id+"/clear"]&&!hasCopiedRaidAccessories(target,jobEntry))
    throw Error("通關推圖飾品卡片未完整套用，已保留原配裝。");
  if(requireOsiris(ctx)&&!ctx.preview&&!hasFixedOsiris(target))throw Error("飾品1第一孔必備俄塞里斯卡片（#4144），未能裝上，已取消換裝。");
  if(linked&&!ctx.preview)verifyKit(ctx,target,spec);
  if(!ctx.preview)ctx.stagePet?.(target,spec);
  persistOutfit(ctx,target,{ ...account, jewels: stashJewels },ctx.confirmedStats);
  if(spec.verifiedGear&&!ctx.preview)cardNote+=" · "+describeVerifiedResult(target,spec);
  notifySupply(ctx,target,added,deliveredCards);
  if (ctx.hero && target.id === ctx.hero.id) {
    ctx.refreshAvatar?.(target.id);
  }
  let syncFailed=false;
  try {
    const ls = ctx.storage ?? globalThis.localStorage;
    ls?.setItem?.(`leiji.loadout.v1.${target.id}`, JSON.stringify({
      ...(ctx.confirmedStats&&ctx.statLimits?{autoStats:{limits:ctx.statLimits,last:ctx.confirmedStats}}:{}),
      jobId: jobEntry.id, manualPick:!!spec.manualPick,
      jobName: jobEntry.name,
      mode,
      label: spec.label,
      ...(mode==="raid"&&(ctx.raidStage||ctx.flowStage||spec.verifiedGear)?{raidStage:ctx.raidStage||ctx.flowStage||"abyss_03"}:{}),
      skill: spec.skill ?? null,
      deity: spec.deity ?? spec.skill ?? null,
      gearSkill: spec.gearSkill ?? spec.skill ?? null,
      skills: spec.skillIds.slice(),
      slots5: Array.isArray(spec.slots5) ? spec.slots5.slice() : [],
      twoHand: Boolean(spec.twoHand),
      squad: spec.squad ?? null,
      at: Date.now(),
    }));
    if(!ctx.preview&&selection.key){
      ls?.setItem?.(selection.key,selection.choice?.key??"auto");
    }
    if(!ctx.preview&&jobEntry.id==="assassin_cross"&&mode==="raid"&&ctx.raidVariant==null)
      ls?.setItem?.(raidWeaponKey(target.id),handChoice);
    if(!ctx.preview)ls?.setItem?.("ro.custom.tools.v1.flow."+target.id,JSON.stringify({jobId:jobEntry.id,mode}));
    const pKey = "ro-survivors.loadout-protected.v1";
    const prevProtected = JSON.parse(ls?.getItem?.(pKey) || "{}") || {};
    prevProtected[`${target.id}:${jobEntry.id}:${mode}`] = [...usedUids];
    ls?.setItem?.(pKey, JSON.stringify(prevProtected));
    if(!ctx.preview)ctx.afterSave(()=>globalThis.window?.dispatchEvent?.(new Event("ro-loadout-updated")));
  } catch {syncFailed=true}

  const talentTotal = Object.values(validatedTalents).reduce((a, b) => a + b, 0);
  const talentPointsPending = Math.max(0, target.jobLevel - after);
  return {
    jobName: jobEntry.name,
    cardNote,greenNote,orangeNote,hpSwaps,syncFailed,noRecipe,openSockets,weaponNotice,modeLabel: mode==="raid"&&ctx.raidStage?["特殊副本推圖流",ctx.floorRaids?.find(r=>r.id===ctx.raidStage)?.name].filter(Boolean).join(" · "):spec.label,
    equippedCount,flow:spec,added,history,variant,waveAllocation,primaryRefined,missingPrimary,
    talentTotal,
    before,after,
    talentPointsPending,
    socketedCount,
    alreadyCards,
    jewelCount,
    alreadyJewels,
    deliveredCards: [...deliveredCards.entries()].map(([id, n]) => `${ctx.cardName(id)} ×${n}`),
    craftedJewels: [...craftedJewels.entries()].map(([k, n]) => `${ctx.jewelName ? ctx.jewelName(k) : k} ×${n}`),
    missingCards: [...missingCards.entries()].map(([id, n]) => `${ctx.cardName(id)} ×${n}`),
    materialShortage: materialShortage(),
    missingJewels: [...missingJewels.entries()].map(([k, n]) => `${ctx.jewelName ? ctx.jewelName(k) : k} ×${n}`),
    missingSlots,
  };
}

export function applyCustomLoadout(ctx, jobEntry, preset, target) {
  return withLoadoutDraft(ctx,target,(safe,draft)=>applyCustomLoadoutInner(safe,jobEntry,preset,draft));
}
// A saved custom plan must still be legal for the gear and talents restored
// today. Validate before sockets, stock and saved preferences are touched.
export function validCustomTrainingPlan(ctx,target,settings){
  if(!settings||!settings.skills?.length&&!settings.focus)return true;
  if(typeof ctx.flowSkills!=="function")return true; // legacy non-native adapters
  const skills=Array.isArray(settings.skills)?settings.skills.map(canonicalSkill):[],focus=canonicalSkill(settings.focus),deity=canonicalSkill(settings.deity),native=ctx.flowSkills(target);
  return native instanceof Map&&skills.length>=1&&skills.length<=5&&new Set(skills).size===skills.length&&skills.includes(focus)&&skills.includes(deity)&&
    skills.every(id=>native.has(id))&&!!native.get(deity)?.deity&&[...native].every(([id,info])=>!info.starting||skills.includes(id));
}
function applyCustomLoadoutInner(ctx, jobEntry, preset, target) {
  if (!preset) throw new Error("此自定義欄位尚未儲存配裝。");
  if (!target) throw new Error(`帳號中沒有「${jobEntry.name}」角色，請先建立或切換該職業。`);

  ctx.refreshInventory?.(target);
  const previous = { ...target.equipped };
  const equipped = {};
  let equippedCount = 0;
  const missingSlots = [];
  for (const slot of SLOTS) {
    const saved = preset.equipped?.[slot];
    if (!saved?.uid) continue;
    const matches = target.inventory.filter(item =>
      (item.uid === saved.uid || !ctx.strictUndo&&item.itemId === saved.itemId) &&
      !loadoutLocks(ctx,target,item).foreign && !item.unid && (!item.locked||previous[slot]===item.uid) && !Object.values(equipped).includes(item.uid));
    matches.sort((a,b) => Number(b.uid === saved.uid) - Number(a.uid === saved.uid));
    if (trySlot(ctx,target,equipped,slot,matches)) equippedCount++;
    else missingSlots.push(slot);
  }
  if (!equipped.weapon && preset.equipped?.weapon?.uid) throw Error(noWeapon);
  if(missingSlots.length)throw Error("自訂配置缺少裝備："+missingSlots.map(k=>SLOT_LABELS[k]||k).join("、")+"；已保留原配置。");

  // Talents
  if (preset.spec !== undefined) target.spec = preset.spec;
  else delete target.spec;
  if (preset.secondarySpec !== undefined) target.secondarySpec = preset.secondarySpec;
  else delete target.secondarySpec;

  const chosenSpecs = [target.spec, target.secondarySpec].filter(s => Number.isInteger(s));
  const incoming = { ...target, talents: preset.talents ?? {} };
  const selection = ctx.talentSelection(incoming, chosenSpecs);
  const advanced = ctx.activeAdvancedTalents(incoming, chosenSpecs);
  const entries = Object.entries(preset.talents ?? {}).filter(([id, rank]) => {
    const t = ctx.talentsRegistry[id];
    return t && Number.isInteger(rank) && rank > 0 && (!t.advanced || advanced.has(t));
  });
  target.talents = ctx.validateTalents(entries, target.job, target.jobLevel, selection);
  const recommendedTalentTotal = entries.reduce((sum, [, rank]) => sum + rank, 0);
  const talentTotal = Object.values(target.talents).reduce((sum, rank) => sum + rank, 0);
  const talentPointsPending = Math.max(0, recommendedTalentTotal - talentTotal);

  target.equipped = equipped;
  if(!validCustomTrainingPlan(ctx,target,preset.leiji))throw Error("自訂組合的雷基技能與目前裝備、天賦或職業等級不相容，已取消套用；請更新自訂組合。");
  const substitutedSlots=SLOTS.filter(slot=>equipped[slot]&&preset.equipped?.[slot]?.uid!==equipped[slot]);

  // Native jewel recipes can become incompatible after a talent/job/version
  // change. An owned loose key is not authorization to mount it. Validate
  // the entire resolved target outfit (including unchanged saved sockets)
  // before releasing or spending any card/jewel/material stock.
  // Custom/undo is an explicit player operation: preserve existing native
  // manual legacy recipes, while automatic verified kits remain official-only.
  const manualJewelCatalog=typeof ctx.skillJewels?.canUse==="function"?ctx.skillJewels:ctx.skillJewels?.official;
  for(const [slot,uid] of Object.entries(equipped)){
    const item=target.inventory.find(x=>x.uid===uid),key=preset.equipped?.[slot]?.uid;
    const saved=preset.jewels?.[uid]??preset.jewels?.[key],desired=Array.isArray(saved)?saved:item?.jewels??[];
    const definition=ctx.itemsRegistry?.[item?.itemId];
    for(const jewel of desired){
      if(jewel==null)continue;
      const parsed=ctx.parseJewel?.(jewel);
      if(typeof ctx.parseJewel==="function"&&(!parsed||typeof ctx.colorFits==="function"&&(!definition||ctx.colorFits(parsed.color,definition.slot)!==true)||
        typeof manualJewelCatalog?.canUse==="function"&&manualJewelCatalog.canUse(target,parsed)!==true))
        throw Error("自訂配置 "+(SLOT_LABELS[slot]||slot)+" 寶石不符合目前職業或裝備孔位："+jewel+"；已保留原配置。");
    }
  }

  // Cards & Jewels
  const deliveredCards = new Map();
  const missingJewels = new Map();
  const craftedJewels = new Map();
  let socketedCount = 0;
  let alreadyCards = 0;
  let jewelCount = 0;
  let alreadyJewels = 0;
  const {account,take,materialShortage} = jewelSupply(ctx,target,ctx.readAccount?.() ?? {},craftedJewels,missingJewels);
  const stashJewels = account.jewels;
  // Explicit custom snapshots preserve the exact requested empty sockets and quality.
  releaseSockets(ctx,target,previous,stashJewels,(slot,uid,item) => {
    const key = preset.equipped?.[slot]?.uid;
    const jewels = preset.jewels?.[uid] ?? preset.jewels?.[key];
    const holes = ctx.jewelHoles?.(item.tier,item.quality) ?? 0;
    return [preset.cards?.[uid] ?? preset.cards?.[key], holes && Array.isArray(jewels) ? jewels.slice(0,holes) : null];
  });
  for (const slot of SLOTS) {
    const uid = target.equipped[slot];
    if (!uid) continue;
    const item = target.inventory.find(x => x.uid === uid);
    if (!item) continue;

    const savedCards = preset.cards?.[uid] ?? preset.cards?.[preset.equipped?.[slot]?.uid];
    if (Array.isArray(savedCards)) {
      if(savedCards.length>item.cards.length&&savedCards.slice(item.cards.length).some(Boolean))throw Error("自訂配置卡片孔位不足；已保留原配置。");
      for (let i = 0; i < item.cards.length; i++) {
        const cid = savedCards[i];
        if (!cid || item.cards[i] === cid) continue;
        if ((target.cards[cid] ?? 0) <= 0 && ctx.isOwner) {
          target.cards[cid] = (target.cards[cid] ?? 0) + 1;
          deliveredCards.set(cid, (deliveredCards.get(cid) ?? 0) + 1);
        }
        if(!(target.cards[cid]>0))throw Error("自訂配置缺少卡片 #"+cid+"；已保留原配置。");
        if(ctx.socketCard(target,uid,i,cid)||item.cards[i]!==cid)throw Error("自訂配置卡片不相容或孔位已鎖定；已保留原配置。");
        socketedCount++;
      }
    }

    const savedJewels = preset.jewels?.[uid] ?? preset.jewels?.[preset.equipped?.[slot]?.uid];
    const holes = ctx.jewelHoles ? ctx.jewelHoles(item.tier, item.quality) : 0;
    if(Array.isArray(savedJewels)&&savedJewels.slice(holes).some(Boolean))throw Error("自訂配置寶石孔位不足；已保留原配置。");
    if (Array.isArray(savedJewels) && holes > 0) {
      item.jewels = Array.from({ length: holes }, (_, i) => item.jewels?.[i] ?? null);
      for (let i = 0; i < holes; i++) {
        const want = savedJewels[i];
        if (!want || item.jewels[i] === want) continue;
        // A native manual-only legacy recipe can be replayed from owned stock,
        // but automatic custom replay must never create a new non-upstream gem.
        const parsed=ctx.parseJewel?.(want),official=ctx.skillJewels?.official;
        const ownedOnly=!!parsed&&typeof official?.canCraft==="function"&&!official.canCraft(target,parsed);
        item.jewels[i] = take(want,true,ownedOnly);
        if(item.jewels[i]!==want)throw Error("自訂配置缺少"+(ownedOnly?"已持有的舊版":"")+"寶石 "+want+"；已保留原配置。");
        jewelCount++;
      }
    }
  }

  // Verify null positions too; a protected or incompatible socket cannot be silently retained.
  for(const [slot,uid] of Object.entries(equipped)){
    const item=target.inventory.find(x=>x.uid===uid),key=preset.equipped?.[slot]?.uid;
    for(const field of ["cards","jewels"]){
      const desired=preset[field]?.[uid]??preset[field]?.[key];if(!Array.isArray(desired))continue;
      const actual=item[field]??[];
      if(Array.from({length:Math.max(desired.length,actual.length)},(_,i)=>(desired[i]??null)===(actual[i]??null)).some(v=>!v))throw Error("自訂配置孔位內容不一致（可能已鎖定）；已保留原配置。");
    }
  }
  if(Object.hasOwn(ctx,"originalPet"))target.pet=ctx.originalPet;
  persistOutfit(ctx,target,{ ...account, jewels: stashJewels },ctx.restoreStats);
  if (ctx.hero && target.id === ctx.hero.id) ctx.refreshAvatar?.(target.id);
  let syncFailed=false;
  try {
    const ls = ctx.storage ?? globalThis.localStorage;
    const key = `leiji.loadout.v1.${target.id}`;
    if (preset.leiji && (preset.leiji.skills?.length || preset.leiji.focus)) {
      ls?.setItem?.(key, JSON.stringify({
        jobId: jobEntry.id,
        jobName: jobEntry.name,
        mode: preset.leiji.strategy === "crowd" ? "clear" : "boss",
        label: preset.name || "自定義組合",
        skill: canonicalSkill(preset.leiji.focus) || null,
        skills: (preset.leiji.skills ?? []).map(canonicalSkill),
        slots5: preset.leiji.slots5 ?? [],
        deity: canonicalSkill(preset.leiji.deity),
        strategy: preset.leiji.strategy,
        at: Date.now(),
      }));
    } else {
      ls?.removeItem?.(key);
    }
  } catch {syncFailed=true}

  return {
    syncFailed,jobName: jobEntry.name,
    modeLabel: preset.name || "自定義組合",
    equippedCount,
    talentTotal,
    talentPointsPending,
    socketedCount,
    alreadyCards,
    jewelCount,
    alreadyJewels,
    deliveredCards: [...deliveredCards.entries()].map(([id, n]) => `${ctx.cardName(id)} ×${n}`),
    materialShortage: materialShortage(),
    missingJewels: [...missingJewels.entries()].map(([k,n])=> (ctx.jewelName?.(k) ?? k)+" ×"+n),
    craftedJewels: [...craftedJewels.entries()].map(([k, n]) => `${ctx.jewelName ? ctx.jewelName(k) : k} ×${n}`),
    missingCards: [],
    missingSlots,substitutedSlots,
  };
}

// Replay an archived kit only with its original UIDs, rolls and exact
// sockets. Rapid flow swaps may have parked those sockets in loose stock or
// another owned outfit: move them back in one isolated draft, never mint or
// craft. The original archive is evidence, not a mutable save slot.
export function prepareLearnedLeijiOutfit(ctx,hero,row,{historical=false}={}){
  const fail=reason=>({draft:null,reason});
  const label=slot=>SLOT_LABELS[slot]||slot;
  try{
    if(!hero||row?.hero!==hero.id||!ctx.equipItem||!ctx.validateTalents||!ctx.flowSkills)return fail("無法確認原角色或配裝資料");
    const sameLevel=hero.level===row.level&&hero.jobLevel===row.jobLevel;
    if(!Number.isInteger(row.level)||!Number.isInteger(row.jobLevel)||(!sameLevel&&(!historical||hero.level<row.level||hero.jobLevel<row.jobLevel)))return fail("目前 Base／Job 等級低於原配置或無法確認原配點");
    const account=structuredClone(ctx.readAccount?.()??{}),draft=structuredClone(hero),map=new Map(draft.inventory.map(i=>[i.uid,i]));
    const rows=row.gear,expected=Object.fromEntries(rows.map(g=>[g.slot,g.uid]));
    if(map.size!==draft.inventory.length)return fail("背包裝備識別重複，無法安全還原");
    if(!expected.weapon||Object.keys(expected).length!==rows.length||new Set(Object.values(expected)).size!==rows.length||rows.some(g=>!SLOTS.includes(g.slot)))return fail("歷史裝備欄位異常");
    const own=new Set(account.kafraBag?.byHero?.[hero.id]??[]),foreign=new Set(Object.entries(account.kafraBag?.byHero??{}).filter(([id])=>id!==hero.id).flatMap(([,ids])=>Array.isArray(ids)?ids:[]));
    const blocked=ctx.bagBlocked?.(hero)??new Set();
    const protectedItem=i=>!i||i.unid||i.locked||i.cardLocked||i.jewelLocked||i.gemLocked||i.socketLocked||i.owner&&i.owner!==hero.id||blocked.has(i.uid)||foreign.has(i.uid)||!!ctx.unequipHolder?.(hero,i.uid);
    const oldSlots=Object.entries(hero.equipped??{}).filter(([,uid])=>uid);
    for(const [slot,uid] of oldSlots)if(expected[slot]!==uid&&protectedItem(map.get(uid)))return fail(label(slot)+"的目前裝備已鎖定或保留給其他角色");
    draft.equipped={};draft.stats={...row.stats};draft.talents={...row.talents};
    if(row.spec===undefined)delete draft.spec;else draft.spec=row.spec;
    if(row.secondarySpec===undefined)delete draft.secondarySpec;else draft.secondarySpec=row.secondarySpec;
    if(row.pet){if(!ctx.readPets?.()?.pets?.[row.pet])return fail("原寵物尚未擁有");draft.pet=row.pet}else if(draft.pet)delete draft.pet;
    if(!validStats(ctx.statRules,draft.level,draft.stats))return fail("原六大屬性不符合目前可用點數");
    const affixes=i=>(i.affixes??[]).map(x=>[x.stat,x.skill??null,x.value]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
    const different=(a,b)=>JSON.stringify(a??[])!==JSON.stringify(b??[]);
    const sameRoll=(i,g)=>i&&i.itemId===g.itemId&&i.tier===g.tier&&i.quality===g.quality&&(i.refine??0)===(g.refine??0)&&!different(affixes(i),affixes(g));
    const changes=[];
    for(const slot of SLOTS){
      const g=rows.find(x=>x.slot===slot);if(!g)continue;
      const item=map.get(g.uid);
      if(!sameRoll(item,g))return fail(label(slot)+"的原裝備已不在背包或精煉／詞條已變更");
      const definition=ctx.itemsRegistry?.[item.itemId];
      for(const key of g.cards??[])if(key&&(!ctx.cardsRegistry?.[key]||ctx.cardsRegistry[key].compound!==expectedCardCompound(ctx,slot,item)))return fail(label(slot)+"的原卡片已不合法");
      for(const key of g.jewels??[])if(key){const gem=ctx.parseJewel?.(key);if(!gem||!definition||ctx.colorFits?.(gem.color,definition.slot)!==true||ctx.skillJewels?.official?.canUse?.(draft,gem)!==true)return fail(label(slot)+"的原寶石已不合法");}
      const changed=different(item.cards,g.cards)||different(item.jewels,g.jewels);
      if(protectedItem(item)&&(hero.equipped?.[slot]!==item.uid||changed)||ctx.unequipHolder?.(hero,item.uid))return fail(label(slot)+"的原裝備或孔位已鎖定／由其他角色使用");
      if(!trySlot(ctx,draft,draft.equipped,slot,[item]))return fail(label(slot)+"現在無法合法穿戴");
      if(changed)changes.push({slot,item,g});
    }
    if(Object.keys(draft.equipped).length!==rows.length)return fail("原裝備組合與目前武器／副手不相容");
    const selected=[draft.spec,draft.secondarySpec].filter(Number.isInteger),legal=ctx.validateTalents(Object.entries(draft.talents),draft.job,draft.jobLevel,ctx.talentSelection(draft,selected));
    if(talentSignature(legal)!==talentSignature(draft.talents))return fail("原天賦不符合目前可用點數或解鎖條件");
    if(changes.length){
      if(!ctx.readAccount||!ctx.unsocketCard||!ctx.socketCard)return fail("無法安全核對現有卡片與寶石庫存");
      draft.cards??={};account.jewels??={};
      const stock=field=>field==="cards"?draft.cards:account.jewels;
      const totals=(inv,loose,field)=>{
        const out=new Map(Object.entries(loose??{}).map(([k,n])=>[k,n||0]));
        for(const it of inv)for(const key of it[field]??[])if(key)out.set(String(key),(out.get(String(key))||0)+1);
        return JSON.stringify([...out].filter(([,n])=>n!==0).sort(([a],[b])=>a.localeCompare(b)));
      };
      const prior={cards:totals(hero.inventory,hero.cards,"cards"),jewels:totals(hero.inventory,account.jewels,"jewels")};
      const release=(item,field,i)=>{
        const key=item[field]?.[i];if(!key)return;
        if(field==="cards"){
          ctx.unsocketCard(draft,item.uid,i);
          if(item.cards[i])throw Error("卡片未能安全取下");
        }else{
          item.jewels[i]=null;account.jewels[key]=(account.jewels[key]||0)+1;
        }
      };
      // First reclaim only sockets that must change on the destination
      // items; this makes cross-slot swaps independent of traversal order.
      for(const {slot,item,g} of changes){
        if((item.cards??[]).length!==g.cards.length)return fail(label(slot)+"的原卡片孔位已變更");
        if(g.jewels.length>(ctx.jewelHoles?.(item.tier,item.quality)??0))return fail(label(slot)+"的原寶石孔位已變更");
        for(const field of ["cards","jewels"])for(const [i,key] of (item[field]??[]).entries())if(key&&key!==g[field][i])release(item,field,i);
      }
      // A previous flow may still hold an exact desired socket. Never strip
      // unrelated shared/foreign items: only current worn items being
      // retired or explicitly reserved/owned by this same hero are donors.
      const mounting=new Set(Object.values(expected)),donors=[...new Set([...oldSlots.map(([,uid])=>uid),...own,...draft.inventory.filter(i=>i.owner===hero.id).map(i=>i.uid)])]
        .filter(uid=>!mounting.has(uid)).map(uid=>map.get(uid)).filter(i=>!protectedItem(i));
      const take=(field,key)=>{
        const loose=stock(field);
        if(!(loose[key]>0)){
          const donor=donors.find(i=>i[field]?.includes(key));
          if(donor)release(donor,field,donor[field].indexOf(key));
        }
        return loose[key]>0;
      };
      for(const {slot,item,g} of changes)for(const field of ["cards","jewels"]){
        for(const [i,key] of g[field].entries()){
          if(!key||item[field]?.[i]===key)continue;
          if(field==="cards"){
            if(!ctx.cardsRegistry?.[key]||ctx.cardsRegistry[key].compound!==expectedCardCompound(ctx,slot,item))return fail(label(slot)+"的原卡片已不合法");
            if(!take(field,key))return fail(label(slot)+"缺少原卡片 #"+key+"（不會補發或動用其他角色的裝備）");
            if(ctx.socketCard(draft,item.uid,i,key)!=null||item.cards[i]!==key)return fail(label(slot)+"的原卡片無法套用");
          }else{
            const gem=ctx.parseJewel?.(key),definition=ctx.itemsRegistry?.[item.itemId];
            if(!gem||!definition||ctx.colorFits?.(gem.color,definition.slot)!==true||ctx.skillJewels?.official?.canUse?.(draft,gem)!==true)return fail(label(slot)+"的原寶石已不合法");
            if(!take(field,key))return fail(label(slot)+"缺少原寶石 "+key+"（不會製作或動用其他角色的裝備）");
            item.jewels??=[];item.jewels[i]=key;if(!--account.jewels[key])delete account.jewels[key];
          }
        }
        // Preserve null/empty positions from the actual historical kit.
        if(field==="jewels")item.jewels=g.jewels.slice();
        if(different(item[field],g[field]))return fail(label(slot)+"的原孔位無法完整還原");
      }
      if(prior.cards!==totals(draft.inventory,draft.cards,"cards")||prior.jewels!==totals(draft.inventory,account.jewels,"jewels"))return fail("卡片或寶石守恆驗證失敗");
    }
    const buildOf=h=>exactGemBuild(h,row.focus,row.deity);
    // Level-up is a manual historical candidate, never the old verified
    // build at the new level. Prove the old normalized snapshot first, then
    // retain actual earned levels and legal unspent points in the draft.
    const historicalBuild=h=>buildOf(sameLevel?h:{...h,level:row.level,jobLevel:row.jobLevel});
    // Flow changes may also recalculate native skill seals. Older archives
    // don't store the seal array, so try the existing official draft policy
    // only; accept its result exclusively when the archived hash proves it.
    if(historicalBuild(draft)!==row.build&&ctx.stageSeals){
      const probe=structuredClone(draft);
      ctx.stageSeals(probe,{skillIds:row.skills,skill:row.focus,deity:row.deity},undefined,row.mode,ctx.scoringParty);
      if(historicalBuild(probe)===row.build)draft.sealedSkills=probe.sealedSkills;
    }
    const skills=ctx.flowSkills(draft);if(!(skills instanceof Map)||!row.skills.includes(row.focus)||!row.skills.every(k=>skills.has(k))||!skills.get(row.deity)?.deity||[...skills].some(([k,v])=>v.starting&&!row.skills.includes(k)))return fail("原技能組、開場技能或神祈已不合法");
    const build=buildOf(draft);
    if(!build||historicalBuild(draft)!==row.build)return fail("原機體其他資料（例如封印、外觀或坐騎）已變更，無法證明為同一配置");
    return {draft,account,build,historical:historical||!sameLevel,socketsRestored:changes.length};
  }catch(error){return fail(error?.message||"無法確認原配置")}
}
export function learnedLeijiOutfit(ctx,hero,row){return prepareLearnedLeijiOutfit(ctx,hero,row).draft;}
export function captureCustomLoadout(target, name, storage = globalThis.localStorage) {
  const equipped = {};
  const cards = {};
  const jewels = {};
  for (const slot of SLOTS) {
    const uid = target.equipped?.[slot];
    if (!uid) continue;
    const item = target.inventory.find(x => x.uid === uid);
    if (!item) continue;
    equipped[slot] = { uid: item.uid, itemId: item.itemId };
    cards[item.uid] = [...(item.cards ?? [])];
    if (Array.isArray(item.jewels)) jewels[item.uid] = [...item.jewels];
  }
  let leiji = null;
  try {
    const raw = storage?.getItem?.(`leiji.plan.v1.${target.id}`);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        leiji = {
          skills: Array.isArray(p.skills) ? p.skills.slice() : [],
          slots5: Array.isArray(p.slots5) ? p.slots5.slice() : [],
          focus: p.focus ?? "",
          deity: p.deity ?? "",
          strategy: p.strategy || "boss",
        };
      }
    }
    const squadRaw = storage?.getItem?.(`ro.custom.tools.v1.squad.${target.id}`);
    if (squadRaw) {
      const sq = JSON.parse(squadRaw);
      if (sq && typeof sq === "object" && Array.isArray(sq.members)) {
        leiji = leiji || {};
        leiji.squad = {
          selfStance: sq.stance === true,
          members: sq.members.slice(0, 4).map(m => ({
            job: m.job,
            role: m.role,
            ...(m.stance === true ? { stance: true } : {}),
          })),
        };
      }
    }
  } catch {}
  return {
    name: name || "自定義組合",
    at: Date.now(),
    spec: target.spec,
    secondarySpec: target.secondarySpec,
    talents: { ...(target.talents ?? {}) },
    equipped,
    cards,
    jewels,
    leiji,
  };
}

const canonicalSkill = id => id === "beast_strafe" ? "beast_strafing" : id;
// The upstream gear roll chooses a skill from its damaging-skill pool OR
// the native basic attack fallback. Basic is not included in skillAffixPool.
function nativeAffixPool(ctx,itemId,job,tier=4){
  const pool=ctx.gearRules.pool(itemId,job,tier).map(canonicalSkill);
  return Number(ctx.gearRules.basic?.(tier))>=.2&&!pool.includes("basic")?[...pool,"basic"]:pool;
}

// Record the new selection only after the plan and any squad changes were saved.
export function syncTraining(storage,id,settings,squad){
  const key="leiji.plan.v1."+id, squadKey="ro.custom.tools.v1.squad."+id;
  // A squad-only custom preset has no skill recommendation to apply.
  if (!settings.skills?.length && !settings.focus) {
    if (squad) {
      const prior=JSON.parse(storage.getItem(squadKey)||"null");
      storage.setItem(squadKey,JSON.stringify(syncSquadConfig(prior,squad)));
    }
    return;
  }
  const prev=JSON.parse(storage.getItem(key)||"{}");
  const current="leiji.loadout.v1."+id;
  const rec=JSON.parse(storage.getItem(current)||"null");
  if(!rec||!prev||typeof prev!=="object"||Array.isArray(prev))throw Error("無法同步設定");
  const skills=[...new Set((settings.skills||[]).map(canonicalSkill))];
  const prefs={skills,slots5:settings.slots5||[],focus:canonicalSkill(settings.focus)||"",
    deity:canonicalSkill(settings.deity)||"",strategy:settings.strategy||"boss"};
  const raidStage=settings.raidStage||(rec.mode==="raid"&&rec.manualPick&&rec.raidStage);
  const plan=raidStage?{...prev,...prefs}:syncLeijiPlan(prev,prefs);
  if(raidStage){
    plan.stage=raidStage;
    plan.profiles={...prev.profiles,[plan.stage]:{...prev.profiles?.[plan.stage],...prefs}};
  }
  const changes=[[key,JSON.stringify(plan)]];
  if(squad)changes.push([squadKey,JSON.stringify(syncSquadConfig(JSON.parse(storage.getItem(squadKey)||"null"),squad))]);
  changes.push([current,JSON.stringify({...rec,synced:{...prefs,raidStage:raidStage||null}})]);
  const original=changes.map(([k])=>storage.getItem(k));
  let i=0;
  try{for(;i<changes.length;i++)storage.setItem(...changes[i])}
  catch(error){
    while(i-->0)original[i]===null?storage.removeItem(changes[i][0]):storage.setItem(changes[i][0],original[i]);
    throw error;
  }
}

// Leiji reopens the saved stage profile after reading the global plan.
export function syncLeijiPlan(prev, settings) {
  const next = { ...prev, ...settings };
  if (prev.profiles && typeof prev.profiles === "object") {
    next.profiles = Object.fromEntries(Object.entries(prev.profiles).map(
      ([stage, profile]) => [stage, { ...profile, ...settings }]
    ));
  }
  return next;
}

export function syncSquadConfig(prev, squadSpec) {
  const base = prev && typeof prev === "object" ? prev : {};
  if(squadSpec?.prepared)return squadSpec.prepared;
  const enabled = base.enabled === true;
  const count = enabled ? Math.max(2, Math.min(5, Number(base.count) || 5)) : 1;
  const members = Array.isArray(squadSpec?.members)
    ? squadSpec.members.slice(0, 4).map(m => ({
        job: m.job,
        role: m.role,
        ...(m.kit?{kit:m.kit,manualKit:!!m.manualKit}:{}),
        ...(m.stance === true ? { stance: true } : {}),
      }))
    : (Array.isArray(base.members) ? base.members : []);
  return {
    ...base,
    enabled,
    count,
    stance: base.locks?.some((v,i)=>v&&base.members?.[i]?.stance)?false:squadSpec?.selfStance===true,
    members:members.map((m,i)=>base.locks?.[i]&&base.members?.[i]?base.members[i]:base.locks?.some((v,k)=>v&&base.members?.[k]?.stance)?{...m,stance:false}:m),
  };
}

// Preview uses an isolated stash and the lowest possible roll, never the player's random stream.
const ATTRS = ["str","agi","vit","int","dex","luk"];
const attrLine = values => ATTRS.map(k=>k.toUpperCase()+" "+values[k]).join("  ");
function validStats(rules, level, values) {
  return Number.isInteger(level) && level>0 && ATTRS.every(k=>Number.isInteger(values?.[k]) &&
    values[k]>=rules.min && values[k]<=rules.max) && rules.left(level,values)>=0;
}

// Evaluate complete loadouts with the game calculator. Only the search weights
// come from the NPC. Keep a current allocation only when it also respects the selected build.
// Use the selected attack, including a manual or copied kit, rather than the class label.
// The engine's ActiveWeapon.power() selects these exact damage families.
// Poison is an additional invested-INT multiplier, not a magic damage family.
const waveKicks=new Set(["tornado_kick","heel_drop","roundhouse","counter_kick"]);
const wavePowerStats={powerMelee:["str"],powerRanged:["dex"],powerMagic:["int"],powerHybrid:["dex","int"],powerKick:["str","int"]};
function skillPower(ctx,id){
  if(!id)return null;
  if(id==="advanced_acid_bomb"||id==="advanced_soul_rend")return "powerHybrid";
  if(id==="advanced_create_poison")return "powerRanged";
  if(id==="venom_knife")return "powerMelee";
  // Ruwach overrides ActiveWeapon.power with max(melee, magic), as the four
  // native Taekwon kicks do. It is not an INT-only attack despite the magic tag.
  if(id==="ruwach"||waveKicks.has(id))return "powerKick";
  const tags=ctx.skillRegistry?.[id]?.tags||[];
  if(ctx.skillRegistry?.[id]?.type==="buff"||tags.includes("buff"))return null;
  return tags.includes("hybrid")?"powerHybrid":tags.includes("magic")?"powerMagic":
    tags.includes("physical")?waveRanged(id,tags)?"powerRanged":"powerMelee":null;
}
const attackPower=(s,k)=>k==="powerKick"?Math.max(s.powerMelee||0,s.powerMagic||0):s[k];
export function waveAttributes(ctx,id,mode,spec){
  if(!["clear","raid","boss"].includes(mode)||!spec)return spec;
  const power=skillPower(ctx,spec.skill);
  // Martyr explicitly scales maximum HP; the other Crusader attacks
  // use their own damage family, with VIT retained for survival.
  const tank=id==="paladin"&&spec.skill==="advanced_martyr";
  const primaryStats=tank?["vit"]:wavePowerStats[power]||spec.primaryStats;
  if(!primaryStats?.length)return {...spec,wavePower:power};
  const skillIds=[...new Set([spec.skill,...(spec.skillIds||[])])].filter(Boolean);
  const families=skillIds.map(k=>skillPower(ctx,k)).filter(Boolean);
  const poison=id==="assassin_cross"&&skillIds.some(k=>["venom_knife","advanced_create_poison","enchant_poison","advanced_deadly_poison"].includes(k))&&
    families.some(k=>["powerMelee","powerRanged","powerKick"].includes(k));
  const attackStats=families.flatMap(k=>k==="powerKick"&&families.some(v=>v==="powerMagic"||v==="powerMelee"||v==="powerHybrid")?[]:wavePowerStats[k]);
  const cast=skillIds.some(k=>ctx.skillRegistry?.[k]?.tags?.includes("cast"));
  const previous=(spec.secondaryStats||[]).filter(k=>!["str","int","dex"].includes(k)||!power||attackStats.includes(k)||k==="dex"&&(cast||power==="powerMagic"));
  // Include all selected damaging families, even when the old class preset
  // had excluded them. Support-only skills do not imply attack stats.
  const secondaryStats=[...new Set([...attackStats,...(tank?["str"]:[]),...(poison?["int"]:[]),
    ...previous,"vit","agi",...(cast||power==="powerMagic"?["dex"]:[])])].filter(k=>!primaryStats.includes(k));
  const backupPowers=[...new Set(families)].filter(k=>k!==power&&!(k==="powerKick"&&["powerMagic","powerMelee"].includes(power)));
  // For poison-field focus, the direct hit is DEX and the poison scales INT.
  return {...spec,wavePower:power,primaryStats,secondaryStats,waveGreen:primaryStats,backupPowers,poisonScale:poison};
}
// A hybrid attack may use the same two primary stats, and a Taekwon
// kick uses whichever of STR/INT is stronger. Do not add an unrelated
// attack solely to fill a slot; utility/buff skills remain eligible.
export function compatibleWaveSkill(ctx,focus,id){
  if(focus===id)return true;
  if((focus==="venom_knife"&&id==="advanced_create_poison")||(id==="venom_knife"&&focus==="advanced_create_poison"))return false;
  const main=skillPower(ctx,focus),other=skillPower(ctx,id);
  if(!main||!other)return true;
  if(other==="powerKick")return main==="powerMelee"||main==="powerMagic"||main==="powerKick";
  const allowed=focus==="advanced_create_poison"?["dex","int"]:wavePowerStats[main];
  return wavePowerStats[other].every(k=>allowed.includes(k));
}
const waveSkillLimit=ids=>Array.isArray(ids)&&ids.length>=1&&ids.length<=5&&new Set(ids).size===ids.length;
function compatibleWaveKit(ctx,c,job,mode,spec,actual){
  if(!["clear","raid","boss"].includes(mode)||!spec?.skillIds?.length||!ctx.skillRegistry)return spec;
  const dual=job==="assassin_cross"&&(mode==="clear"||venomSpec(spec));
  const focus=dual?"venom_knife":spec.skill;
  const allowed=ctx.flowSkills?.(c);
  const permitted=id=>compatibleWaveSkill(ctx,focus,id)&&(!dual||id!=="advanced_create_poison")&&(!actual||!allowed||allowed.has(id));
  const original=spec.skillIds;
  if(mode==="boss"&&ctx.skillChoices?.[job+"/boss"]==="custom"&&original.some(id=>!compatibleWaveSkill(ctx,focus,id)))throw Error("自訂技能組包含不同主屬的攻擊技能，請選擇同主屬輸出或輔助技能。");
  const skills=[...new Set(original.includes(focus)?original:[focus,...original])].filter(permitted);
  const starts=allowed?[...allowed].filter(([id,info])=>info.starting).map(([id])=>id):[];
  // The native battle grants these talent skills before the first card pick.
  // They occupy real slots: count them in the recommended five rather than
  // silently dropping the last recommended skill when entering a map.
  if(actual&&starts.some(id=>!permitted(id)))throw Error("原生開場天賦技能與主攻主屬不符，請調整天賦或主攻。");
  for(const id of starts.filter(permitted))if(!skills.includes(id)){
    if(skills.length>=5){const at=skills.findLastIndex(k=>k!==focus&&!starts.includes(k));if(at>=0)skills.splice(at,1);}
    if(skills.length<5)skills.splice(Math.max(0,skills.indexOf(focus)+1),0,id);
  }
  if(actual&&starts.some(id=>!skills.includes(id)))throw Error("原生開場技能無法納入五招，已保留原配置。");
  const available=allowed?[...allowed.keys()]:[];
  // Only fill from upstream unlocked skills. Prefer genuine non-damaging
  // support, then matching AoE/multi-hit damage and finally other matching damage.
  const ranked=available.filter(permitted).sort((a,b)=>{
    const weight=id=>!skillPower(ctx,id)?3:ctx.skillRegistry[id]?.tags?.some(x=>x==="area"||x==="multi")?2:1;
    return weight(b)-weight(a);
  });
  for(const id of ranked)if(skills.length<5&&!skills.includes(id))skills.push(id);
  if(actual&&(!skills.includes(focus)||!allowed?.get(focus)?.deity||!waveSkillLimit(skills)))throw Error("符合主屬性的主攻尚未解鎖，已保留原配置。");
  const names=id=>spec.verifiedSkillNames?.[id]||ctx.skillName?.(id)||SKILL_ZH[id]||ctx.skillRegistry[id]?.name||id;
  const gems={...spec.testedJewels};
  for(const [slot,pair] of Object.entries(gems)){
    if(!pair?.some(key=>/^[ry]\./.test(key)&&!skills.includes(key.split(".")[1])))continue;
    const recipe=ctx.skillJewels?.lookup?.(focus),red=slot==="weapon"||slot==="shield";
    const util=slot==="acc2"&&recipe?.utils?.includes("area")?"area":"haste";
    const primary=wavePowerStats[skillPower(ctx,focus)]?.[0]||spec.primaryStats?.[0]||"vit";
    const key=!customOnlyRecipes.has(focus)&&(red?recipe?.dmg:recipe?.utils?.includes(util))?(red?"r."+focus+".4":"y."+focus+"."+util+".4"):"g."+primary+".4";
    gems[slot]=[key,key];
  }
  if(dual&&focus!==spec.skill)for(const slot of ["weapon","shield","acc1","acc2"])gems[slot]=Array(2).fill(slot.startsWith("acc")?"y.venom_knife.haste.4":"r.venom_knife.4");
  const short=skills.length<5?" · 上游同主屬／輔助技能僅 "+skills.length+" 招，不混入不相容攻擊":"";
  const reason=(spec.calibration?.skillReason||"").replace(/ · 上游同主屬／輔助技能僅 \d+ 招，不混入不相容攻擊/g,"")+short;
  return waveAttributes(ctx,job,mode,{...spec,calibration:{...spec.calibration,skillReason:reason},skill:focus,deity:focus,skillIds:skills,slots5:skills.map(names),testedJewels:gems,
     ...(spec.raidMenu?{raidMenu:{...spec.raidMenu,pool:[...new Set([...spec.raidMenu.pool,...available])].filter(permitted)}}:{})});
}
function waveBackupScore(s,spec){
  const powers=(spec.backupPowers||[]).map(k=>attackPower(s,k)).filter(v=>Number.isFinite(v)&&v>0);
  // Secondary damage is not measured DPS; modest weighting avoids making
  // five unrelated attacks equally important or ignoring selected attacks.
  return powers.length?.25*powers.reduce((sum,v)=>sum+Math.log(v),0)/powers.length:0;
}
function waveCast(ctx,spec,s){
  const tags=ctx.skillRegistry?.[spec.skill]?.tags;
  if(!tags?.includes("cast")||!ctx.statRules?.cast)return 0;
  return Math.log1p(ctx.statRules.cast(tags.includes("single")?"single":"area",s))*.24;
}
function vitMinimum(ctx,hero,mode,history){
  const party=scoreParty(activeParty(hero,mode,ctx));
  const covered=party.members.some(m=>m.role==="heal"||m.role==="tank");
  const danger=history?.n>=3&&(history.style==="防禦"||Math.max(history.deaths||0,history.revives||0)>=history.n*.5);
  const base=mode==="raid"?(ctx.raidTier===3?40:34):24;
  return Math.max(1,Math.floor(hero.level/99*(base+(danger?14:0)-(covered?5:0))));
}
export function planDynamicStats(ctx, hero, job, mode, locks={}) {
  const rules=ctx.statRules, level=hero.level, spec=waveAttributes(ctx,job.id,mode,job.modes[mode]);
  if (!rules || !spec || !validStats(rules,level,hero.stats)) throw Error("等級或現有配點異常，已取消調整。");
  const floor=rules.empty(), ceiling={};
  for (const k of ATTRS) {
    const lock=locks[k];
    ceiling[k]=rules.max;
    if (!lock) continue;
    if (!["fixed","min"].includes(lock.kind) || !Number.isInteger(lock.value) ||
        lock.value<rules.min || lock.value>rules.max) throw Error(k.toUpperCase()+" 鎖定值超出範圍。");
    floor[k]=lock.value;
    if (lock.kind==="fixed") ceiling[k]=lock.value;
  }
  if (!validStats(rules,level,floor)) throw Error("鎖定值超過目前等級的點數，請先降低最低值或解除鎖定。");
  // Apply the measured survivability floor only when the player has not
  // explicitly chosen a VIT lock. Scale to level and never exceed the budget.
  if(spec.verifiedVitFloor&&!locks.vit){
    const goal=Math.min(rules.max,Math.floor(level/99*spec.verifiedVitFloor));
    for(let n=goal;n>floor.vit;n--){
      const trial={...floor,vit:n};
      const main=spec.primaryStats?.find(k=>k!=="vit"&&!locks[k]);
      if(main)trial[main]=Math.max(trial[main],n);
      if(validStats(rules,level,trial)){floor.vit=n;break;}
    }
  }
  const history=mode==="boss"?null:ctx.waveHistory;
  const profile=scoringProfile(mode,activeParty(hero,mode,ctx),history);
  const tags=ctx.skillRegistry?.[spec.skill]?.tags||[];
  const pri=spec.primaryStats?.length?spec.primaryStats:job.primaryStats||[];
  const sec=spec.secondaryStats?.length?spec.secondaryStats:job.secondaryStats||[];
  const power=spec.wavePower??(job.id==="assassin_cross"&&venomSpec(spec)?"powerMelee":tags.includes("hybrid")?"powerHybrid":tags.includes("magic")||(!tags.length&&pri.includes("int"))?"powerMagic":
    tags.includes("ranged")||pri.includes("dex")&&!tags.includes("melee")?"powerRanged":"powerMelee");
  const mastery=job.id==="assassin_cross"&&mode==="raid"?spec.skillIds.includes("advanced_katar_mastery"):usesMastery(ctx,spec);
  const wornIds=new Set(Object.values(hero.equipped||{}));
  const projected={...hero,inventory:hero.inventory?.filter(it=>wornIds.has(it.uid))};
  if (ctx.applyPet && ctx.readPets) {
    const rec=recommendedPetsForMode(job,mode,ctx.petCatalog,ctx.readPets()?.pets||{},ctx.petName,ctx.petEffects,ctx.petScore,{referenceKey:petReferenceKey(ctx,job,mode,spec)});
    let pet=null;try{pet=typeof ctx.rankPets==="function"?ctx.rankPets(projected,{focus:spec.skill,skills:spec.skillIds??[],deity:spec.deity??spec.skill},mode)?.chosen:[...rec.pets,...rec.budgetPets].find(p=>p.owned)}catch{}
    if(pet) projected.pet=pet.id;
  }
  function evaluate(v) {
    const s=ctx.stats({...projected,stats:v});
    const single=rules.cast("single",s), area=rules.cast("area",s);
    const cast=power==="powerMagic"||power==="powerHybrid" ? (mode==="boss"?single:area) : 0;
    // Only invested INT scales physical poison. Keep direct-hit damage separate.
    const poison=mode!=="boss"&&spec.poisonScale&&s.poisonIntX>1?.22*Math.log(s.poisonIntX):0;
    const delay=mode==="boss"||!tags.length?Math.log1p(cast)*.24:waveCast(ctx,spec,s);
    const score=outfitValue(s,profile,mastery,job.id)+Math.log(attackPower(s,power)||1)+poison+waveBackupScore(s,spec)-delay;
    if(!Number.isFinite(score))throw Error("角色能力尚無法計算，已保留原配點。");
    return {stats:{...v},score,power:attackPower(s,power),hp:s.maxHp,dr:s.damageReduction,armor:s.armor,
      crit:Math.min(1,s.critChance),cd:1-rules.cooldown(s.haste),single,area};
  }
  const origin=evaluate(hero.stats);
  // Prefer the measured allocation only with the complete tested kit,
  // opt-in, and no explicit lock or later combat evidence.
  const reference=level===99?spec.verifiedAttributes:level===70?spec.verifiedAttributes70:null;
  if(reference&&!Object.values(locks).some(Boolean)&&!history?.n&&exactVerifiedEquipment(hero,spec)&&validStats(rules,level,reference)){
    const result=evaluate(reference);
    return {origin,result,remaining:rules.left(level,reference),pet:projected.pet,power,pri,sec,locks};
  }
  const order=[...new Set([...pri,...sec])].filter(k=>ATTRS.includes(k));
  if(!order.length||!pri.some(k=>order.includes(k)))throw Error("流派缺少主屬性，保留原配點。");
  // Manual limits win. Never recycle a high-scoring off-build allocation.
  for(const k of ATTRS)if(!order.includes(k))ceiling[k]=floor[k];
  const primary=order.filter(k=>pri.includes(k)&&locks[k]?.kind!=="fixed");
  if(mode!=="boss"&&order.includes("vit")&&!pri.includes("vit")&&locks.vit?.kind!=="fixed"&&primary.length){
    const goal=Math.min(ceiling.vit,vitMinimum(ctx,hero,mode,history));
    // Fit the safety floor and a matching primary together, without borrowing locked points.
    for(let n=goal;n>floor.vit;n--){
      const trial={...floor,vit:n};
      trial[primary[0]]=Math.max(trial[primary[0]],n);
      if(validStats(rules,level,trial)){floor.vit=n;break}
    }
  }
  const allowed=(v,k)=>!primary.length||pri.includes(k)||v[k]<Math.max(...primary.map(p=>v[p]));
  const fits=v=>ATTRS.every(k=>v[k]>=floor[k]&&v[k]<=ceiling[k]&&
    (!primary.length||pri.includes(k)||v[k]<=Math.max(floor[k],...primary.map(p=>v[p]))));
  const spend=v=>rules.left(level,v);
  const can=(v,k)=>v[k]<ceiling[k]&&allowed(v,k)&&rules.can(level,v,k);
  // Start with a level-scaled guide allocation. Try the current build too.
  const guide={...floor};
  for (;;) {
    const choices=order.filter(k=>can(guide,k));
    if(!choices.length)break;
    const weight=k=>pri.includes(k)?4:sec.includes(k)?2:1;
    choices.sort((a,b)=>guide[a]/weight(a)-guide[b]/weight(b));
    guide[choices[0]]++;
  }
  let best=evaluate(guide);
  if(fits(hero.stats)&&origin.score>=best.score)best=origin;
  for(let round=0;round<18;round++){
    const base=best.stats;
    // Test block transfers and card activation thresholds before fine tuning.
    for(const k of order){
      if(base[k]>=ceiling[k])continue;
      for(const donor of [null,...order]){
        if(donor===k||donor&&base[donor]<=floor[donor])continue;
        let v={...base};
        const count=round<10?10:1;
        const cap=Math.min(ceiling[k],base[k]+count);
        while(v[k]<cap){
          while(!can(v,k)&&donor&&v[donor]>floor[donor])v[donor]--;
          if(!can(v,k))break;
          v[k]++;
        }
        if(v[k]===base[k])continue;
        if(donor)while(v[donor]<base[donor]&&can(v,donor))v[donor]++;
        if(!fits(v))continue;
        const next=evaluate(v);
        if(next.score>best.score+1e-8)best=next;
      }
    }
    if(best.stats===base){if(round<10)round=9;else break}
  }
  const final={...best.stats};
  while(order.some(k=>can(final,k))){
    let pick;
    for(const k of order)if(can(final,k)){
      const next=evaluate({...final,[k]:final[k]+1});
      if(!pick||next.score>pick.score)pick=next;
    }
    Object.assign(final,pick.stats);
  }
  if(!validStats(rules,level,final)||!fits(final))throw Error("配點驗證失敗。");
  const result=evaluate(final);
  return {origin,result,remaining:spend(final),pet:projected.pet,power,pri,sec,locks};
}

function statPreview(p) {
  const a=p.origin,b=p.result,pct=x=>(x*100).toFixed(1)+"%",sec=x=>x.toFixed(2)+" 秒";
  const row=(label,k,fmt=Math.round)=>label+" "+fmt(a[k])+" → "+fmt(b[k]);
  return ["動態配點 · 主屬性 "+p.pri.join("、").toUpperCase()+" · 次屬性 "+p.sec.join("、").toUpperCase(),attrLine(a.stats),"→ "+attrLine(b.stats),
    "剩餘 "+p.remaining+" 點 · "+row("攻擊能力","power")+" · "+row("HP","hp"),
    row("護甲","armor")+" · "+row("減傷","dr",pct)+" · "+row("暴擊","crit",pct),
    row("冷卻縮減","cd",pct)+" · "+row("單體詠唱","single",sec)+" · "+row("範圍詠唱","area",sec)];
}
function persistOutfit(ctx,target,account,stats){
  if(!stats)return ctx.saveCharacterWithStash(target,account);
  if(!validStats(ctx.statRules,target.level,stats))throw Error("目前等級無法使用此配點。");
  const original=target.stats;
  target.stats={...stats};
  try{return ctx.saveCharacterWithStash(target,account)}
  catch(e){target.stats=original;throw e}
}


export function previewOutfit(ctx,job,target,mode,preset){
  const copy=structuredClone(target),stock=structuredClone(ctx.readAccount());
  let next;
  const sim={...ctx,weaponStore:ctx.storage??globalThis.localStorage,raidWeapon:raidWeapon(ctx,target),preview:true,hero:null,characters:[],storage:{setItem(){},removeItem(){},getItem(){return null}},
    refreshInventory:null,refreshAvatar:null,notifyCloudCheckpoint:null,writeAccount:null,
    readAccount:()=>stock,saveCharacterWithStash:(_,v)=>{next=v},
    loadoutJeweler:(read,write)=>ctx.previewJeweler(read,write,copy)};
  const result=preset?applyCustomLoadout(sim,job,preset,copy):applyBuiltInLoadout(sim,job,mode,copy);
  const allocation=!preset && ctx.statLocks ? result.waveAllocation??planDynamicStats({...ctx,waveHistory:result.history},copy,{...job,modes:{...job.modes,[mode]:result.flow}},mode,ctx.statLocks) : null;
  if(allocation) {
    copy.stats={...allocation.result.stats};
    copy.pet=allocation.pet;
  }else if(ctx.restoreStats) copy.stats={...ctx.restoreStats};
  const before=ctx.stats(target),after=ctx.stats(copy);
  const lines=[target.name+" ｜ "+result.modeLabel,"套用前 → 預估套用後"];
  if(!preset&&ctx.bagBlocked&&ctx.isOwner)lines.push("整理三流派隨身裝備，多餘裝備回倉。預計補發 "+result.added.length+" 件。");
  if(!preset&&job.id==="assassin_cross"&&mode==="raid")lines.push("特殊副本武器："+raidBuildText(result.variant===1));
  if(result.missingPrimary?.length)lines.push("注意：未找到可用的正確主屬："+result.missingPrimary.join("、"));
  if(result.primaryRefined?.length)lines.push("確認後使用材料精煉正確主屬裝備："+result.primaryRefined.join("、"));
  if(result.weaponNotice)lines.push("⚠️ "+result.weaponNotice);
  if(!preset&&result.flow?.inactiveAffixes?.length)lines.push("部分裝備上游沒有同主屬技能詞條：保留合法詞條及冷卻，不為詞條加入不相容技能。");
  if(!preset&&result.flow?.skillIds?.length<5)lines.push("上游同主屬可用技能不足五招，空位不硬塞不同屬性。");
  const format=n=>Math.round(n).toLocaleString("zh-TW");
  for(const [k,label] of [["atk","近戰 ATK"],["atkRanged","遠程 ATK"],["matk","魔攻"],["maxHp","HP"],["haste","冷卻"]]){
    if(Number.isFinite(before[k]+after[k])){
      const show=v=>k==="haste"?(v*100).toFixed(1)+"%":format(v);
      lines.push(label+"　"+show(before[k])+" → "+show(after[k]));
    }
  }
  const itemByUid=(character,uid)=>character.inventory.find(x=>x.uid===uid);
  const name=uid=>{const item=itemByUid(target,uid);return item?(ctx.itemName?.(item)||item.itemId):"?"};
  for(const slot of SLOTS){
    const oldUid=target.equipped?.[slot],newUid=copy.equipped[slot];
    if(oldUid!==newUid)lines.push((SLOT_LABELS[slot]||slot)+" "+name(oldUid)+" ^Z "+(itemByUid(copy,newUid)?ctx.itemName?.(itemByUid(copy,newUid))||itemByUid(copy,newUid).itemId:"?"));
    const oldItem=itemByUid(target,oldUid),newItem=itemByUid(copy,newUid);
    const oldCards=oldItem?.cards??[],newCards=newItem?.cards??[];
    const changedCards=[];
    for(let i=0;i<Math.max(oldCards.length,newCards.length);i++)if(oldCards[i]!==newCards[i])changedCards.push(`${oldCards[i]&&(ctx.cardName?.(oldCards[i])||oldCards[i])||"空"} → ${newCards[i]&&(ctx.cardName?.(newCards[i])||newCards[i])||"空"}`);
    if(changedCards.length)lines.push((SLOT_LABELS[slot]||slot)+" 卡片："+changedCards.join("、"));
    const oldJewels=oldItem?.jewels??[],newJewels=newItem?.jewels??[];
    const changedJewels=[];
    for(let i=0;i<Math.max(oldJewels.length,newJewels.length);i++)if(oldJewels[i]!==newJewels[i])changedJewels.push(`${ctx.jewelName?.(oldJewels[i])||oldJewels[i]||"空"} → ${ctx.jewelName?.(newJewels[i])||newJewels[i]||"空"}`);
    if(changedJewels.length)lines.push((SLOT_LABELS[slot]||slot)+" 寶石："+changedJewels.join("、"));
  }
  const talentChanged=Object.keys({...target.talents,...copy.talents}).filter(id=>(target.talents?.[id]||0)!==(copy.talents?.[id]||0)).length;
  const talentBefore=Object.values(target.talents||{}).reduce((sum,n)=>sum+n,0),talentAfter=Object.values(copy.talents||{}).reduce((sum,n)=>sum+n,0);
  if(talentChanged)lines.push(`天賦：${talentChanged} 個節點調整 · ${talentBefore} → ${talentAfter} 點`);
  try {
    const plan=JSON.parse(ctx.storage?.getItem?.(`leiji.plan.v1.${target.id}`)||"null");
    const nextPlan=preset?.leiji||result.flow||(mode?job.modes[mode]:null);
    if(nextPlan?.slots5){const current=(plan?.slots5||[]).join("、"),next=nextPlan.slots5.join("、");if(current!==next)lines.push(`雷基技能：${current||"未設定"} → ${next}`)}
  } catch {}
  const dust=(stock.dust||0)-(next.dust||0),points=(stock.kafra||0)-(next.kafra||0);
  const count=result.craftedJewels.reduce((n,x)=>n+Number(x.split("×").pop()),0);
  lines.push("預估製作寶石 "+count+" 顆 · 消耗塵埃 "+format(dust)+" · 卡普拉點數 "+format(points));
  if(result.craftedJewels.length)lines.push("預計製作："+result.craftedJewels.join("、"));
  if(count)lines.push("按每顆一次成功估算最低費用，實際每次製作皆扣費，直到傳說或材料不足。拔下的寶石退回背包。");
  if(result.missingSlots?.length)lines.push("背包缺少裝備："+result.missingSlots.map(slot=>SLOT_LABELS[slot]||slot).join("、"));
  if(result.missingCards?.length)lines.push("缺少推薦卡片："+result.missingCards.join("、"));
  if(result.missingJewels.length)lines.push("缺少寶石／材料："+result.missingJewels.join("、"));
  if(result.materialShortage)lines.push(result.materialShortage);
  if(result.cardNote)lines.push(result.cardNote);
  if(result.greenNote)lines.push(result.greenNote);
  if(result.orangeNote)lines.push(result.orangeNote);
  if(result.hpSwaps)lines.push("常駐減傷已達 60%，改配最大 HP 寶石 ×"+result.hpSwaps);
  if(result.openSockets?.length)lines.push("尚有空孔："+result.openSockets.join("、"));
  if(result.noRecipe)lines.push("部分技能沒有對應寶石配方。");
  if(allocation)lines.splice(1,0,...statPreview(allocation));
  if(ctx.restoreStats)lines.splice(1,0,"復原屬性 · "+attrLine(ctx.restoreStats));
  return {lines,copy,count,dust,points,allocation,variant:result.variant};
}
const previousGear=new Map();
const previousPets=new Map();
function trainingEvidence(hero,jobId,mode){
  if(!hero)return "";
  if(!trainingLearningEnabled())return "實戰校準紀錄已關閉。";
  const signature=buildSignature(hero);
  const party=scoreParty(activeParty(hero,mode));
  const saved=readPref("combat."+hero.id,[]),all=(Array.isArray(saved)?saved:[]).filter(row=>sameParty(row,party)&&row.job===jobId&&row.mode===mode&&matchingRun(row,jobId,mode,raidHands(hero)??0)&&row.build&&Number.isFinite(row.dps));
  const rows=all.filter(row=>row.build===signature),latest=rows[0];
  const contextKey=row=>JSON.stringify([row.stage??"",row.cardDifficulty,row.party,row.distance??"auto",row.squad??1,row.strategy??"",row.pace??""]);
  const comparable=latest?all.filter(row=>contextKey(row)===contextKey(latest)):all;
  const groups=new Map();
  for(const row of comparable){const group=groups.get(row.build)||[];group.push(row);groups.set(row.build,group)}
  const average=group=>group.reduce((sum,row)=>sum+Number(row.dps||0),0)/Math.max(1,group.length);
  const rate=group=>group.filter(row=>row.win).length/Math.max(1,group.length);
  const avgRevives=group=>{const values=group.map(row=>Number(row.revives)).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null};
  const alternatives=[...groups.entries()].filter(([build,group])=>build!==signature&&group.length>=5)
    .sort((a,b)=>rate(b[1])-rate(a[1])||(avgRevives(a[1])??Infinity)-(avgRevives(b[1])??Infinity)||average(b[1])-average(a[1]));
  if(!rows.length)return all.length<5
    ? "相同配裝尚無實戰樣本；戰報累積於本機，已確認配裝結論才可跨裝置同步。"
    : `目前配裝尚無同條件樣本；至少累積 5 場才會比較，不會混用不同關卡、距離或隊伍資料。`;
  const sampleRows=latest?rows.filter(row=>contextKey(row)===contextKey(latest)):rows;
  const wins=sampleRows.reduce((n,row)=>n+Number(!!row.win),0);
  const avg=key=>{const values=sampleRows.map(row=>Number(row[key])).filter(Number.isFinite);return values.length?values.reduce((a,b)=>a+b,0)/values.length:null};
  const dps=avg("dps"),seconds=avg("seconds"),currentRevives=avg("revives");
  const currentRate=Math.round(wins/Math.max(1,sampleRows.length)*100),candidate=alternatives[0];
  const candidateBetter=sampleRows.length>=5&&candidate&&(
    rate(candidate[1])>=currentRate/100+.10&&average(candidate[1])>=(dps??0)*.85||
    rate(candidate[1])>=currentRate/100&&(avgRevives(candidate[1])??Infinity)<=(currentRevives??Infinity)-.5||
    rate(candidate[1])>=currentRate/100-.05&&average(candidate[1])>=(dps??0)*1.15);
  const recommendation=candidateBetter
    ? ` · 校準建議試用配裝 ${candidate[0]}（${candidate[1].length} 場、通關 ${Math.round(rate(candidate[1])*100)}%、平均 ${Math.round(average(candidate[1])).toLocaleString("zh-TW")} DPS）；只比較相同關卡、距離及隊伍條件。`
    : sampleRows.length<5?" · 同條件樣本未滿 5 場，暫不改變建議。":"";
  const leijiRows=latest?all.filter(row=>row.build===signature&&row.stage===latest.stage):[];
  const configKey=row=>JSON.stringify([row.distance??"auto",row.squad??1,row.party]);
  const configs=new Map();
  for(const row of leijiRows){const key=configKey(row),group=configs.get(key)||[];group.push(row);configs.set(key,group)}
  const currentConfig=latest?configs.get(configKey(latest))||[]:[];
  const otherConfigs=[...configs.entries()].filter(([key,group])=>key!==configKey(latest||{})&&group.length>=5)
    .sort((a,b)=>rate(b[1])-rate(a[1])||(avgRevives(a[1])??Infinity)-(avgRevives(b[1])??Infinity)||average(b[1])-average(a[1]));
  const bestConfig=otherConfigs[0],configWins=rate(currentConfig),configDps=average(currentConfig),configRevives=avgRevives(currentConfig);
  const configBetter=currentConfig.length>=5&&bestConfig&&(
    rate(bestConfig[1])>=configWins+.10&&average(bestConfig[1])>=configDps*.85||
    rate(bestConfig[1])>=configWins&&(avgRevives(bestConfig[1])??Infinity)<=(configRevives??Infinity)-.5||
    rate(bestConfig[1])>=configWins-.05&&average(bestConfig[1])>=configDps*1.15);
  let strategyAdvice="";
  if(configBetter){
    const [distance,squad]=JSON.parse(bestConfig[0]),distanceName={melee:"近戰",ranged:"遠攻",auto:"依武器"}[distance]||"依武器";
    strategyAdvice=` · 掛機校準建議試 ${distanceName}、${squad} 人隊伍（${bestConfig[1].length} 場、通關 ${Math.round(rate(bestConfig[1])*100)}%）；只比較相同關卡及配裝。`;
  }
  return `相同配裝同條件實戰 ${sampleRows.length} 場 · 通關 ${currentRate}%${dps===null?"":` · 平均 ${Math.round(dps).toLocaleString("zh-TW")} DPS`}${seconds===null?"":` · ${Math.round(seconds)} 秒`}${currentRevives===null?"":` · 復活 ${currentRevives.toFixed(1)} 次`}${recommendation}${strategyAdvice}`;
}
globalThis.window?.addEventListener?.("ro-prefs-applied",()=>{previousGear.clear();previousPets.clear()});
globalThis.window?.addEventListener?.("ro-local-save-imported",()=>{previousGear.clear();previousPets.clear()});
export function openLoadoutManager(ctx) {
  globalThis.window?.dispatchEvent?.(new Event("ro-leiji-npc-opened"));
  const scan=indexCardUpdates(ctx.cardsRegistry||{});
  ctx={...ctx,cardSelections:{},pendingWeapons:{},raidCustom:{},skillChoices:{},extraChoices:{}};
  const raids=ctx.floorRaids||[];
  // A confirmed weapon-specific preset remains selected when reopening the NPC.
  // Restore only the exact saved plan and currently worn weapon/shield; never
  // infer a choice from the profession or overwrite a manually changed plan.
  let restoredKnightChoice=null;
  let savedStage;
  try{savedStage=JSON.parse(ctx.storage.getItem("leiji.plan.v1."+ctx.hero.id))?.stage}catch{}
  if(raids.some(r=>r.id===savedStage))ctx.raidStage=savedStage;
  if(resolveLoadoutJobId(ctx.hero)==="lord_knight")try{
    const rec=JSON.parse(ctx.storage.getItem("leiji.loadout.v1."+ctx.hero.id)||"null"),plan=JSON.parse(ctx.storage.getItem("leiji.plan.v1."+ctx.hero.id)||"null");
    if(rec?.jobId==="lord_knight"&&rec.manualPick===true&&["clear","raid","boss"].includes(rec.mode)&&
      (rec.mode!=="raid"||rec.raidStage===ctx.raidStage&&plan?.stage===ctx.raidStage)){
      const key="lord_knight/"+rec.mode,weapon=ctx.hero.inventory?.find(i=>i.uid===ctx.hero.equipped?.weapon)?.itemId,shield=ctx.hero.inventory?.find(i=>i.uid===ctx.hero.equipped?.shield)?.itemId;
      const recorded={focus:rec.skill,deity:rec.deity,skills:rec.skills};
      const match=measuredChoices(key,ctx.raidStage).find(({row})=>row.weaponPlan&&sameSkills(recorded,row)&&sameSkills(rec.synced,row)&&sameSkills(plan,row)&&weapon===row.gear.weapon.id&&shield===row.gear.shield?.id);
      if(match&&savedWeapon(ctx,weaponKey(ctx.hero,"lord_knight",rec.mode))==="auto"){
        ctx.skillChoices[key]=match.value;restoredKnightChoice=key;
      }
    }
  }catch{}
  const raidTitle=()=>raids.find(r=>r.id===ctx.raidStage)?.name;
  const recommendationFor=(target,mode)=>{
    let p;try{p=JSON.parse(ctx.storage.getItem("leiji.plan.v1."+target.id)||"null")}catch{}
    const stage=mode==="raid"?ctx.raidStage||p?.stage:p?.stage;
    const prior=readPref("combat."+target.id,[]),last=Array.isArray(prior)?prior.find(r=>r.auto&&r.stage===stage&&r.mode===mode):null;
    const difficulty=mode==="boss"&&String(stage).startsWith("local-mvp:")?p?.mvpPace??2:mode==="raid"?(p&&p.stage===stage?p.raidChoice?.raid:null):last?.cardDifficulty==="簡單"?1:last?.cardDifficulty==="普通"?0:null;
    const teamConfig=localPartyConfigKey(readPref("squad."+target.id,null));
    const q={account:ctx.learningAccount,mode,stage,ruleset:resolveLearningRuleset(ctx),difficulty,teamConfig};
    // Other flows remain visible when the last LeiJi plan refers to a different stage.
    const row=localLeijiRecommendation(target,q,globalThis.localStorage)??localLeijiRecommendation(target,{...q,stage:null,difficulty:null},globalThis.localStorage);
    if(!row)return null;
    const canHistory=!!stage&&row.stage===stage&&["context","level"].includes(row.staleReason)&&
      Number.isInteger(row.level)&&Number.isInteger(row.jobLevel)&&target.level>=row.level&&target.jobLevel>=row.jobLevel;
    return {...row,replayAllowed:row.matchedContext||canHistory};
  };
  const recommendationPanel=(row,target)=>{
    if(!row)return "";
    let plan;try{plan=JSON.parse(ctx.storage.getItem("leiji.plan.v1."+target.id)||"null")}catch{}
    const current=row.matchedContext&&sameSkills(plan,row)&&exactGemBuild(target,row.focus,row.deity)===row.build;
    const names=id=>skillNameWithAttribute(id,ctx.skillName?.(id)||SKILL_ZH[id]||id);
    return '<div class="lm-meta" style="border:1px solid #4ade80;border-radius:8px;padding:8px"><b style="color:#86efac">'+(row.matchedContext?"雷基實戰優先推薦":row.staleReason==="ruleset"?"雷基歷史驗證（上游版本已更新，需重新驗證）":row.staleReason==="age"?"雷基歷史驗證（已超過七天，需重新驗證）":row.staleReason==="level"?"雷基歷史驗證（等級已變更：原 Lv"+row.level+" / Job "+row.jobLevel+"，需重新驗證）":"雷基歷史驗證（不同或未確認難度／隊伍）")+' · '+esc(ctx.stageCatalog?.[row.stage]?.name||row.stage)+'</b><div>'+
      (current?'目前已穿戴此驗證配置':row.replayAllowed?'可嘗試還原已擁有的原裝備及卡片／寶石；不會自動覆蓋':'保留目前設定；可手動套用原始預設並交雷基重新驗證')+
      '</div><div>專注 '+esc(names(row.focus))+' · 神祈 '+esc(names(row.deity))+' · '+row.confirmed.runs+' 場確認，'+row.confirmed.wins+' 場通關，死亡 '+row.confirmed.deaths+'</div>'+
      '<details><summary>實戰驗證裝備、技能、卡片、寶石與天賦</summary><p>'+esc(row.skills.map(names).join("、"))+'</p><p>'+esc(Object.entries(row.stats).map(([k,v])=>k.toUpperCase()+" "+v).join(" / "))+'</p>'+
      row.gear.map(g=>'<p>'+esc((SLOT_LABELS[g.slot]||g.slot)+"：+"+(g.refine||0)+" "+(ctx.gearName?.(g.itemId)||g.itemId)+" · 詞條 "+g.affixes.map(x=>(x.skill?names(x.skill):x.stat)+" "+(x.stat==="skill"?Math.round(x.value*100)+"%":x.value)).join("、")+" · 卡片 "+g.cards.filter(Boolean).map(id=>ctx.cardName?.(id)||id).join("、")+" · 寶石 "+g.jewels.filter(Boolean).map(id=>ctx.jewelName?.(id)||id).join("、"))+'</p>').join("")+
      '<p>'+esc(Object.entries(row.talents).map(([id,n])=>id+" "+n).join("、"))+'</p><p>驗證時隊伍：'+esc(row.team.map(m=>m.job+"/"+m.role+"/"+(m.kit||"")).join("、")||"單人")+'</p></details>'+
      '<small>原始預設僅供手動選用，未經相同實戰條件驗證的配置不會自動取代此結果。</small></div>';
  };
  const raidSelector=()=>raids.length?'<label class="lm-meta">大型遠征關卡<select data-raid-stage style="width:100%;font-size:16px;padding:8px;color:#132643;background:white"><option value="">自動 · 保留雷基關卡</option>'+raids.map(r=>'<option value="'+esc(r.id)+'" '+(ctx.raidStage===r.id?'selected':'')+'>'+esc(r.name)+'</option>').join("")+'</select></label>':"";
  function handSelector(choice,dual){
    return '<label class="lm-meta">特殊副本武器<select data-raid-weapon style="display:block;width:100%;min-height:44px;font-size:16px;padding:8px;color:#132643;background:white">'+
      [["auto","AI 自動（預設雙刀毒刃）"],["dual","固定雙刀（毒刃）"],["katar","固定拳刃（備選）"]].map(([id,name])=>'<option value="'+id+'" '+(choice===id?'selected':'')+'>'+name+'</option>').join("")+
      '</select></label><div class="lm-meta">'+raidWeaponText(choice,dual)+' · 一鍵套用後生效，固定時雷基不切換武器類型。</div>';
  }
  function cardSelector(hero,job,mode,variant){
    const rows=cardHistory(ctx,hero,job,mode,variant);
    const key=job+"/"+mode,selected=ctx.cardSelections[key]??rows[0]?.key;
    if(!rows.length)return '<div class="lm-meta">動態選卡 · 均衡，尚無可用的雷基關卡紀錄</div>';
    const options=rows.map(r=>'<option value="'+esc(r.key)+'" '+(r.key===selected?'selected':'')+'>'+esc(r.label)+'</option>').join("");
    return '<label class="lm-meta">雷基關卡校準<select data-card-key="'+esc(key)+'" style="width:100%;max-width:100%;font-size:16px;padding:6px;color:#132643;background:white">'+options+'<option value="" '+(selected===""?'selected':'')+'>均衡 · 不參考戰報</option></select></label>';
  }
  if (document.querySelector("dialog[open]")) return;

  const dialog = document.createElement("dialog");
  dialog.className = "lm-dialog";
  dialog.innerHTML = `
    <style>
      .lm-dialog{width:min(960px,95vw);max-height:90vh;background:#151822;color:#eef1f7;border:1px solid #353c52;border-radius:14px;padding:0;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.65);font-family:system-ui,-apple-system,"Microsoft JhengHei",sans-serif}
      .lm-dialog::backdrop{background:rgba(5,7,12,.72);backdrop-filter:blur(3px)}
      .lm-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;background:#1c2130;border-bottom:1px solid #2c3347}
      .lm-head h2{margin:0;font-size:18px;color:#ffd86b}
      .lm-sub{font-size:12px;color:#9aa5bf;margin-top:2px}
      .lm-close{background:#2a3145;border:1px solid #3e4763;color:#eef1f7;border-radius:8px;padding:6px 12px;cursor:pointer;font-size:13px}
      .lm-close:hover{background:#38415c}
      .lm-body{padding:14px 18px;overflow-y:auto;max-height:calc(90vh - 64px);display:flex;flex-direction:column;gap:10px}
      .lm-status{padding:10px 12px;border-radius:10px;background:#1b2838;border:1px solid #32557d;font-size:13px;line-height:1.5;display:none}
      .lm-status.show{display:block}
      .lm-status.err{background:#2e1a20;border-color:#7d3240;color:#ffb4be}
      .lm-job{border:1px solid #2c3347;border-radius:10px;background:#1a1e2b;overflow:hidden}
      .lm-job[open]{border-color:#c99a3a}
      .lm-job summary{list-style:none;cursor:pointer;padding:11px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:700;font-size:14px;background:#1f2433}
      .lm-job summary::-webkit-details-marker{display:none}
      .lm-badge{font-size:11px;padding:2px 8px;border-radius:999px;background:#2b3247;color:#b8c2db;font-weight:600}
      .lm-badge.cur{background:#664b17;color:#ffe082;border:1px solid #c99a3a}
      .lm-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;padding:12px}
      .lm-card{background:#12151f;border:1px solid #2a3042;border-radius:10px;padding:11px;display:flex;flex-direction:column;gap:7px}
      .lm-card.equipped{background:#10261e;border:1.5px solid #34d399;box-shadow:0 0 0 1px rgba(52,211,153,.22),0 6px 18px rgba(16,185,129,.12)}
      .lm-card h4{margin:0;font-size:14px;color:#ffd86b;display:flex;align-items:center;justify-content:space-between;gap:6px}
      .lm-card.equipped h4{color:#6ee7b7}
      .lm-eq-tag{font-size:11px;padding:2px 8px;border-radius:999px;background:#065f46;color:#a7f3d0;border:1px solid #34d399;font-weight:700;white-space:nowrap}
      .lm-meta{font-size:12px;color:#9aa5bf;line-height:1.45}
      .lm-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:auto;padding-top:4px}
      .lm-recommendation{border:1px solid #343d55;border-radius:8px;background:#171b27;padding:0 9px;font-size:12px;color:#cbd5e1;line-height:1.5}
      .lm-recommendation summary{min-height:40px;display:flex;align-items:center;cursor:pointer;color:#c5d5ff;font-weight:700}
      .lm-recommendation p{margin:4px 0 8px;overflow-wrap:anywhere}
      .lm-btn{border:1px solid #3c4663;background:#252c3f;color:#eef1f7;border-radius:7px;padding:6px 11px;font-size:12px;font-weight:600;cursor:pointer}
      .lm-btn:hover{background:#323b54}
      .lm-btn.primary{background:linear-gradient(135deg,#c99a3a,#9a6f1f);border-color:#e0b75c;color:#111}
      .lm-btn.primary:hover{filter:brightness(1.08)}
      .lm-btn:disabled{opacity:.45;cursor:not-allowed}
      .lm-dialog[open]{display:flex;flex-direction:column;box-sizing:border-box;max-height:90dvh;overflow-wrap:anywhere}
      .lm-dialog .lm-body{min-height:0;max-height:none;overscroll-behavior:contain}
      .lm-head,.lm-close,.lm-body>*{flex-shrink:0}
      .lm-close{white-space:nowrap}
      .lm-card,.lm-job{min-width:0}
      .lm-grid .lm-card{overflow-wrap:anywhere;gap:9px}
      .lm-card>*{min-width:0;max-width:100%;box-sizing:border-box}
      .lm-card h4{order:-1;flex-wrap:wrap;border-bottom:1px solid #30394e;padding-bottom:8px}
      .lm-card select,.lm-card button{min-width:0;max-width:100%;box-sizing:border-box;min-height:42px}
      .lm-card .lm-actions{margin-top:0}
      .lm-card .lm-actions:last-child{margin-top:auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,104px),1fr))}
      .lm-card .lm-btn{white-space:normal;overflow-wrap:anywhere}
      .lm-card .lm-recommendation summary:before{content:"▸";margin-right:5px}
      .lm-card .lm-recommendation[open]>summary:before{content:"▾"}
      .lm-card .lm-recommendation .lm-meta{margin-bottom:8px}
      @media(max-width:600px){
        .lm-grid{gap:6px;padding:6px}
        .lm-grid .lm-card{padding:8px;gap:7px}
        .lm-card .lm-btn{padding:6px 4px}
        .lm-card .lm-actions:last-child{grid-template-columns:1fr}
        .lm-card .lm-recommendation{padding:0 5px}
      }
      @media(max-height:480px){.lm-head{padding:6px 12px}.lm-sub{max-height:3em;overflow:auto}}
      @media(pointer:coarse){.lm-btn,.lm-close{min-height:44px}}
    </style>
    <div class="lm-head">
      <div>
        <h2>更換裝備員 · 展開流派看完整建議</h2>
        <div class="lm-sub" id="lm-hero-info"></div>
      </div>
      <button type="button" class="lm-close" id="lm-close">關閉</button>
    </div>
    <div class="lm-body">
      <button class="lm-btn" type="button" id="lm-undo" hidden>恢復上次穿戴（本次開啟遊戲內）</button>
      ${ctx.isOwner ? `<p>優先使用同類傳說寶石。缺少時反覆製作至傳說或材料不足，每次消耗 ${ctx.craftDust} 粉塵及 ${ctx.craftKafra} 卡普拉點。非傳說成品及拔下的寶石都回背包。</p>` : ""}
      <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#cbd5e1;margin-bottom:8px;cursor:pointer"><input type="checkbox" id="lm-sync-leiji" checked> 換裝時同步更新雷基技能與策略 <b id="lm-sync-state">開啟</b></label>
      <details style="background:#101c32;border:1px solid #375578;border-radius:10px;padding:10px;margin:6px 0;color:#e2edff">
        <summary>目前角色 · 雷基配團設定（1–5 人）</summary>
        <p>此處修改立即儲存。套用流派時依勾選狀態同步，世界王與單人副本王不帶隊友。</p>
        <div id="lm-squad"></div>
      </details>
      ${ctx.statRules?`<details style="background:#101c32;border:1px solid #375578;border-radius:10px;padding:10px;margin:6px 0;color:#e2edff">
        <summary style="cursor:pointer;font-weight:700">六大屬性 <span id="lm-stat-state">· 保留現有配點</span></summary>
        <label style="display:block;padding:10px 0"><input type="checkbox" id="lm-dynamic"> 套用內建流派時一併調整</label>
        <div class="lm-meta">只在本次開啟 NPC 時生效。依等級、預估裝備、天賦與寵物試算，按「套用」可先預覽。自動只分配流派主、次屬性，其他屬性回到基礎值。手動固定值與最低值優先，均不含裝備加成。</div>
        <fieldset id="lm-limits" disabled style="border:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(138px,1fr));gap:8px;padding:6px 0">
        ${ATTRS.map(k=>`<label style="display:flex;flex-wrap:wrap;align-items:center;gap:4px"><b>${k.toUpperCase()}</b>
        <select aria-label="${k} 配點方式" data-attr="${k}" style="min-height:34px;color:#eef5ff;background:#243855"><option value="">自動</option><option value="min">最低</option><option value="fixed">固定</option></select>
        <input aria-label="${k} 基礎點數" inputmode="numeric" type="number" id="lm-value-${k}" min="${ctx.statRules.min}" max="${ctx.statRules.max}" disabled style="width:54px;min-height:32px;background:#172741;color:#fff" placeholder="點數"></label>`).join("")}
        </fieldset>
        <div class="lm-meta">清圖偏重範圍與移速，打王偏重傷害，大型遠征提高生存權重。實際傷害依技能與敵人而異。</div>
      </details>`:""}
      <section id="lm-analysis"></section>
      <div class="lm-meta" id="lm-source-state">攻略同步：${LOADOUT_SOURCE.page} · ${LOADOUT_SOURCE.jobs} 職業 × ${LOADOUT_SOURCE.modesPerJob} 流派 · 指紋 ${LOADOUT_SOURCE.sha256}</div>
      <div class="lm-meta">AI 評分 · 推圖重清怪與生存，MVP 不計虛擬隊友，副本兼顧清怪、魔防與走位。</div><div class="lm-meta">卡片評估 · ${scan.profiles.size} 組 · 新增或異動 ${scan.changes.size} 張 · 天津 11 卡依技能、精煉與生存條件評估 · 無名島 8 卡依技能、種族、受控與續航評估 · 特殊效果待確認 ${scan.review.length} 張</div>
      <input id="lm-filter" type="search" placeholder="搜尋職業、流派或收藏名稱" style="width:100%;box-sizing:border-box;padding:10px;border-radius:8px;background:#10131b;color:#eef1f7;border:1px solid #3c4663">
      <div id="lm-recent" class="lm-meta"></div>
      <div class="lm-status" id="lm-status" role="status"></div>
      <div id="lm-list" style="display:flex;flex-direction:column;gap:8px"></div>
    </div>
  `;

  document.body.appendChild(dialog);
  const close = () => {
    dialog.close();
    dialog.remove();
  };
  dialog.addEventListener("change",event=>{
    if(event.target.matches("[data-extra-choice]")){
      ctx.extraChoices[event.target.dataset.extraChoice]=event.target.value;
      render();return;
    }
    if(event.target.matches("[data-raid-slot]")){
      const key=event.target.dataset.kit,index=Number(event.target.dataset.raidSlot);
      const skills=Array.from(dialog.querySelectorAll("[data-raid-slot]")).filter(x=>x.dataset.kit===key).map(x=>x.options[Array.from(x.options).findIndex(o=>o.defaultSelected)]?.value||x.value);
      const old=skills[index],next=event.target.value,swap=skills.indexOf(next);
      if(swap>=0)skills[swap]=old;
      skills[index]=next;if(key==="champion/raid"&&index===0){const i=skills.indexOf(next==="finger_offensive"?"asura_strike":"finger_offensive");if(i>0)skills[i]="advanced_investigate"}ctx.raidCustom[key]={focus:skills[0],skills};render();return;
    }
    if(event.target.matches("[data-skill-choice]")){
      if(event.target.dataset.skillChoice==="assassin_cross/raid"&&event.target.value==="clear-kit")ctx.raidWeapon="dual";
      delete ctx.extraChoices[event.target.dataset.skillChoice];
      const choiceKey=event.target.dataset.skillChoice,choiceMode=choiceKey.split("/")[1];
      const selected=measuredChoices(choiceKey,ctx.raidStage).find(x=>x.value===event.target.value);
      const target=[ctx.hero,...(ctx.characters||[])].find(c=>c&&resolveLoadoutJobId(c)===choiceKey.split("/")[0]);
      if(selected&&target){
        const wk=weaponKey(target,choiceKey.split("/")[0],choiceMode);
        if((ctx.pendingWeapons[wk]??savedWeapon(ctx,wk))!=="auto"){
          showStatus("請先將流派武器切換為 AI 自動，再選擇完整備選方案。",true);render();return;
        }
      }
      if(selected&&choiceMode==="raid"&&!ctx.raidStage)ctx.raidStage="abyss_03";
      if(choiceKey===restoredKnightChoice)restoredKnightChoice=null;
      ctx.skillChoices[choiceKey]=event.target.value;
      render();return;
    }
    if(event.target.matches("[data-flow-weapon]")){
      const key=event.target.dataset.flowWeapon;
      if(event.target.value!=="auto"){
        for(const choiceKey of Object.keys(ctx.skillChoices)){
          if(key.endsWith("."+choiceKey.replace("/","."))&&measuredSelection(ctx,choiceKey)){
            showStatus("目前為完整備選方案，請先改回預設技能再指定武器。",true);render();return;
          }
        }
      }
      ctx.pendingWeapons[key]=event.target.value;
      render();Array.from(dialog.querySelectorAll("[data-flow-weapon]")).find(s=>s.dataset.flowWeapon===key)?.focus({preventScroll:true});return;
    }
    if(event.target.matches("[data-raid-weapon]")){
      ctx.raidWeapon=event.target.value;delete ctx.raidCustom["assassin_cross/raid"];delete ctx.skillChoices["assassin_cross/raid"];
      delete ctx.cardSelections["assassin_cross/raid"];
      render();dialog.querySelector("[data-raid-weapon]")?.focus({preventScroll:true});return;
    }
    if(event.target.matches("[data-raid-stage]")){
      const nextStage=raids.find(r=>r.id===event.target.value)?.id;
      if(restoredKnightChoice==="lord_knight/raid"&&ctx.raidStage!==nextStage){delete ctx.skillChoices[restoredKnightChoice];restoredKnightChoice=null;}
      ctx.raidStage=nextStage;
      for(const key of Object.keys(ctx.skillChoices))if(key.endsWith("/raid")&&["clear-kit","tiger","advanced-original"].includes(ctx.skillChoices[key]))delete ctx.skillChoices[key];
      delete ctx.cardSelections[activeJobId+"/raid"];
      render();return;
    }
    const key=event.target.dataset?.cardKey;
    if(key){ctx.cardSelections[key]=event.target.value;if(key==="assassin_cross/raid")render();}
  });
  dialog.querySelector("#lm-close").onclick = close;
  dialog.addEventListener("cancel", e => {
    e.preventDefault();
    close();
  });

  const activeJobId = resolveLoadoutJobId(ctx.hero);
  const squadHost=dialog.querySelector("#lm-squad");
  const renderTeam=()=>{
    if(!ctx.hero||!squadHost)return;
    squadHost.replaceChildren();
    squadPanel(squadHost,ctx.hero,LOADOUT_JOBS.map(j=>({id:j.id,base:j.baseJob,name:j.name,gender:j.gender})),ctx.squadBuild);
  };
  if(squadHost)squadHost.parentElement.ontoggle=()=>{if(squadHost.parentElement.open)renderTeam()};
  const infoEl = dialog.querySelector("#lm-hero-info");
  infoEl.textContent = ctx.hero
    ? `目前角色：${ctx.hero.name || ctx.jobName(ctx.hero.job)}（Lv.${ctx.hero.level ?? 1} / Job Lv.${ctx.hero.jobLevel ?? 1}）｜天賦依目前 Job Lv 配點；升級後再次套用可補點`
    : "尚未選擇角色";

  const statusEl = dialog.querySelector("#lm-status");
  const showStatus = (html, isErr = false) => {
    statusEl.innerHTML = html;
    statusEl.parentElement.scrollTop = 0;
    statusEl.className = `lm-status show${isErr ? " err" : ""}`;
  };

  const ACTIVE_KEY = "ro-survivors.loadout-active.v1";
  const getActiveLoadoutKey = (target, jobId) => {
    if (!target) return "";
    const ls = ctx.storage ?? globalThis.localStorage;
    try {
      const map = JSON.parse(ls?.getItem?.(ACTIVE_KEY) || "null");
      if (map && typeof map === "object" && typeof map[target.id] === "string") return map[target.id];
      const rec = JSON.parse(ls?.getItem?.(`leiji.loadout.v1.${target.id}`) || "null");
      if (rec && rec.jobId === jobId && typeof rec.mode === "string") return rec.mode;
    } catch {}
    return "";
  };
  const setActiveLoadoutKey = (target, key) => {
    if (!target) return;
    const ls = ctx.storage ?? globalThis.localStorage;
    try {
      const map = JSON.parse(ls?.getItem?.(ACTIVE_KEY) || "{}") || {};
      if (key) map[target.id] = key;
      else map[target.id] = "";
      ls?.setItem?.(ACTIVE_KEY, JSON.stringify(map));
    } catch {}
  };

  const orderedJobs = [...LOADOUT_JOBS].sort((a, b) => (a.id === activeJobId ? -1 : b.id === activeJobId ? 1 : 0));

  let searchTerm="";
  // Render only the expanded profession. Planning all 17 x 3 previews
  // while their <details> are closed needlessly blocks the main thread.
  // Preserve by job ID across searching/sorting, not DOM position.
  const listEl = dialog.querySelector("#lm-list"), expandedJobs=new Set([activeJobId]);
  const render = () => {
    analysisPanel(dialog.querySelector("#lm-analysis"),ctx.hero?.id);
    dialog.querySelector("#lm-undo").hidden=!(previousGear.has(ctx.hero?.id)||previousPets.has(ctx.hero?.id));
    const recent=readRecentLoadouts(ctx);
    dialog.querySelector("#lm-recent").innerHTML=recent.length?`最近使用：${recent.slice(0,5).map((x,index)=>`<button type="button" class="lm-btn" data-act="apply-recent" data-recent-index="${index}" data-kind="${x.kind}" data-raid-stage="${esc(x.raidStage||"")}" data-job="${esc(x.job)}" data-mode="${esc(x.mode||"")}" data-slot="${Number(x.slot)||0}">${esc(displayFlowLabel(x)||x.job)}${x.kind==="apply-builtin"&&!x.selection?"（依目前選項）":""}</button>`).join("")}`:"最近使用：尚無紀錄";
    const customStore = readCustomStore(ctx);
    for(const row of listEl.children){
      if(!row.dataset.lmJob)continue;
      if(row.open)expandedJobs.add(row.dataset.lmJob);
      else expandedJobs.delete(row.dataset.lmJob);
    }
    const query=searchTerm.trim().toLocaleLowerCase();
    const visibleJobs=orderedJobs.filter(job=>!query||[job.name,job.id,...raids.map(r=>r.name),...Object.values(job.modes).flatMap(m=>[m.label,m.spec]),...(Array.isArray(customStore[job.id])?customStore[job.id]:[]).map(p=>p?.name||"")].join(" ").toLocaleLowerCase().includes(query));
    listEl.innerHTML = visibleJobs.map(job => {
      const target = resolveTarget(job);
      const isCurrent = job.id === activeJobId, open=expandedJobs.has(job.id);
      return `
        <details class="lm-job" data-lm-job="${esc(job.id)}" ${open?"open":""}>
          <summary>
            <span>${esc(job.name)}</span>
            <span class="lm-badge ${isCurrent?"cur":""}">${isCurrent?"目前職業":target?`角色：${esc(target.name || job.name)}`:"尚無此職業角色"}</span>
          </summary>
          <div class="lm-grid" ${open?'data-ready="1"':""}>${open?renderJobGrid(job,customStore):""}</div>
        </details>
      `;
    }).join("");
  };

  function renderJobGrid(job,customStore){
      const target = resolveTarget(job);
      const activeKey = getActiveLoadoutKey(target, job.id);
      const customSlots = Array.isArray(customStore[job.id]) ? customStore[job.id] : [null];

      const modeCards = ["clear", "raid", "boss"].map(mode => {
        const hands=target&&job.id==="assassin_cross"&&mode==="raid"?pickRaid(target,ctx.cardSelections?.["assassin_cross/raid"],ctx):undefined;
        const shown=fullVerifiedEntry(ctx,stageBuild(hands==null?job:raidVariant(job,hands),mode,ctx.raidStage),mode,target);
        const options=flowWeapons(ctx,target,job.id,mode,target?learnFlow(ctx,target,shown,mode,selectedHistory(ctx,target,job.id,mode)):shown.modes[mode]);
        const previewKit=target&&ctx.flowSkills&&ctx.gearRules&&(mode==="boss"||mode==="raid"||mode==="clear");
        const previewHero=previewKit?{...target,talents:{...target.talents}}:target;
        if(previewKit)planTalents(ctx,shown,useClearTree(ctx,shown,mode)?"clear":mode,previewHero);
        const m=rankedFlow(ctx,previewHero,shown,mode,options.spec);
        const selectedRow=measuredSelection(ctx,job.id+"/"+mode)?.row||
          (m.talentRevision?verifiedRow(ctx,shown,mode,m):null);
        if(previewKit)try{Object.assign(m,waveYellow(ctx,previewHero,bindKit(ctx,previewHero,m,job.id,mode),mode,selectedHistory(ctx,target,job.id,mode)))}catch(e){m.calibration.skillReason=e.message}
        const picker=options.options.length>1||options.invalidChoice?'<label class="lm-meta">流派武器<select data-flow-weapon="'+esc(options.key)+'" style="display:block;width:100%;min-height:44px;font-size:16px;padding:8px;color:#132643;background:white"><option value="auto">AI 自動 · '+esc(ctx.gearName?.(shown.modes[mode].gear.weapon[0])||"流派預設")+'</option>'+(options.invalidChoice?'<option value="'+esc(options.invalidChoice)+'" selected disabled>固定武器不相容 · 請重新選擇</option>':"")+options.options.map(x=>'<option value="'+x.key+'" '+(options.choice?.key===x.key?'selected':'')+'>固定 · '+esc(x.name)+'</option>').join("")+'</select></label><div class="lm-meta">一鍵套用後生效 · 雷基連戰沿用此選擇</div>':"";
        const raidInfo=selectedRow?.talentRevision?
          (job.id==="lord_knight"?(selectedRow.gear.shield?"劍盾":"雙手槍")+" · ":"")+
          selectedRow.gear.weapon.name+" · 分支 "+[...new Set(selectedRow.talentPositions.filter(t=>t.job===selectedRow.baseJob).map(t=>t.branch))].sort().join("＋"):
          mode==="raid"&&raids.length?(shown.raidStages?.[ctx.raidStage]?.spec||((raidTitle()||"深淵湖地下洞穴")+" · 依所選關卡校準")):null;
        const isEquipped = activeKey === mode && (hands==null||raidHands(target)===hands);
        const cardNames = [...new Set(Object.values(m.cards).flat())].slice(0, 6).map(id => ctx.cardName(id)).join("、");
        const focusName = m.verifiedSkillNames?.[m.skill] || ctx.skillName?.(m.skill) || SKILL_ZH[m.skill] || m.skill || "無";
        const deityId = m.deity || m.skill;
        const deityName = m.verifiedSkillNames?.[deityId] || ctx.skillName?.(deityId) || SKILL_ZH[deityId] || deityId || "無";
        const affixNames = slot => slotSkills(m,slot).map(id =>
          id === "basic" ? "普通攻擊" : ctx.skillRegistry?.[id]?.name || SKILL_ZH[id] || id
        ).join(" → ");
        const fixed = options.choice||(!m.verifiedGear&&fixedLoadoutWeapon(shown,mode,hands==null?"auto":raidWeapon(ctx,target)));
        const gearLines = Object.entries(fixed ? {...m.gear, weapon:[fixed.id]} : m.gear ?? {}).filter(([slot,ids])=>ids?.length&&!(m.twoHand&&slot==="shield"))
          .map(([slot,ids])=>`${SLOT_LABELS[slot]||slot}：${ids.map(id=>ctx.gearName?.(id)||`#${id}`).join("／")}`);
        const cardLines = Object.entries(m.cards ?? {}).filter(([,ids])=>ids?.length)
          .map(([slot,ids])=>`${SLOT_LABELS[slot]||slot}：${ids.map(id=>ctx.cardName?.(id)||`#${id}`).join("、")}`);
        const jewelLines = Object.keys(m.gear ?? {}).filter(slot=>!(m.twoHand&&slot==="shield"))
          .map(slot=>[slot,recommendedJewelsForSlot(m,mode,slot,ctx.skillJewels)])
          .filter(([,keys])=>keys.length)
          .map(([slot,keys])=>`${SLOT_LABELS[slot]||slot}：${[...new Set(keys)].map(key=>ctx.jewelName?.(key)||key).join("、")}`);
        const petGuide = recommendedPetsForMode(job, mode, ctx.petCatalog, ctx.readPets?.()?.pets, ctx.petName, ctx.petEffects, ctx.petScore,{referenceKey:petReferenceKey(ctx,job,mode,m)});
        const petButton = (pet, budget = false) => pet.owned
          ? `<button type="button" class="lm-btn" data-act="apply-pet" data-pet-id="${esc(pet.id)}" data-job="${job.id}" data-mode="${mode}" title="${budget ? "攻略平價替代" : "攻略首選"}">${budget ? "平價替代：" : "推薦："}${esc(pet.name)} · ${esc(pet.reason)}${target?.pet===pet.id?"（目前攜帶）":""}</button>`
          : `<span class="lm-badge">${esc(pet.name)}（尚未擁有）</span>`;
        const petChoices = [...petGuide.pets.map(pet=>petButton(pet)),...petGuide.budgetPets.map(pet=>petButton(pet,true))].join("")
          || `<span class="lm-badge">無法比對持有狀態，請查看攻略並於角色寵物頁手動切換</span>`;
        const learned=job.id===activeJobId?trainingEvidence(target,job.id,mode):"";
        const verified=job.id===activeJobId?recommendationFor(target,mode):null;
        return `
          <div class="lm-card${isEquipped ? " equipped" : ""}">
            ${m.calibration?.samples?'<div class="lm-meta">依同條件 '+m.calibration.samples+' 場校準 · 傷害接近時參考技能倍率</div>':""}
            ${mode==="clear"&&target?supplyHistory(ctx,target):""}
            <h4><span>${esc(mode==="raid"&&raids.length?"特殊副本推圖流":m.label)}</span>${isEquipped ? '<span class="lm-eq-tag">目前裝備中</span>' : ""}</h4>
            <div class="lm-meta"><b>專精：</b>${esc(hands!=null?raidBuildText(hands===1):raidInfo || m.spec || "標準雙專精")}</div>
            ${verified?recommendationPanel(verified,target):""}
            ${verified?'<div class="lm-meta"><b>原始預設（手動備用）</b></div>':""}
            ${fixed ? '<div class="lm-meta"><b>指定武器</b>　'+esc(fixed.name)+'（#'+fixed.id+'）</div>' : ""}
            <div class="lm-meta"><b>🎯 專注技能：</b><span style="color:#ffd86b;font-weight:700">${esc(skillNameWithAttribute(m.skill,focusName))}</span></div>
            <div class="lm-meta"><b>✨ 推薦神祈：</b><span style="color:#7dd3fc;font-weight:700">${esc(skillNameWithAttribute(deityId,deityName))}</span></div>
            <details class="lm-recommendation">
              <summary>技能與配裝詳情</summary>
              ${selectedRow?'<div class="lm-meta"><b>完整方案 · Lv99</b> '+esc(Object.entries(selectedRow.attributes).map(([k,n])=>k.toUpperCase()+" "+n).join(" / "))+
                Object.values(selectedRow.gear).map(g=>'<p>'+esc(g.name+" #"+g.id+" · "+(selectedRow.skillNames?.[g.affix]||ctx.skillName?.(g.affix)||g.affix)+" +20% · "+g.cardNames.join("、")+" · "+g.jewels.map(k=>ctx.parseJewel?.(k)?.name||k).join("、"))+'</p>').join("")+
                '<details><summary>完整天賦配點</summary>'+esc(Object.entries(selectedRow.talents).map(([id,n])=>(selectedRow.talentNames?.[id]||id)+" "+n).join("、"))+'</details></div>':""}
            <div class="lm-meta"><b>⚔️ 主要技能：</b>${esc((m.slots5 || []).map((label,i) => { const name = ctx.skillRegistry?.[m.skillIds[i]]?.name; return skillNameWithAttribute(m.skillIds[i],name && !label.startsWith(name) ? name + "〔攻略：" + label + "〕" : label); }).join("、"))}</div>
            <small>${esc(skillAttributeDetail(m.skill))}</small>
            <div class="lm-meta"><b>推薦卡片：</b>${esc(cardNames)}…</div>

              <p><b>流派用途：</b>${esc(raidInfo || m.spec || m.label)}。核心技能為 ${esc(focusName)}；主要屬性 ${esc((m.primaryStats||job.primaryStats||[]).map(x=>x.toUpperCase()).join("、")||"依角色")}${m.secondaryStats?.length?`，輔助屬性 ${esc(m.secondaryStats.map(x=>x.toUpperCase()).join("、"))}`:""}。</p>
              <p><b>裝備候選：</b>${esc(gearLines.join("；")||"未列裝備")}</p>
              <p><b>武器詞綴優先順序</b> ${esc(affixNames("weapon"))}</p>
              <p><b>防具、盾牌與飾品詞綴優先順序</b> ${esc(affixNames("armor"))}</p>
              <p><b>預設卡片（套用時依屬性及雷基戰報調整）：</b>${esc(cardLines.join("；")||"未列卡片")}</p>
              <p><b>寶石預設（綠寶石依屬性與庫存調整。套用時保留冷卻與範圍，按常駐爆擊率與爆傷調整頭飾。常駐減傷達 60% 後，其餘減傷孔改配最大 HP）：</b>${esc(jewelLines.join("；")||"此流派目前沒有可用的寶石配方")}</p>
              <p>套用時會再依背包可用裝備、技能詞條及屬性評分挑選；寶石依技能配方與流派用途配置。實際效果仍以角色可用孔位和材料為準。</p>
            <div class="lm-meta"><b>${esc(petGuide.source)}：</b>${esc(petGuide.text || "此流派尚無寵物建議資料")}</div>
            <div class="lm-meta"><b>攻略平價替代：</b>${esc(petGuide.budget || "攻略未列平價替代")}</div>
            <div class="lm-meta"><b>攻略選擇理由：</b>${esc(petGuide.reason || "攻略未提供額外理由")}</div>
            </details>
            <div class="lm-meta">🔒 飾品一第一孔固定俄塞里斯卡片 #4144</div>
            ${mode==="raid"?'<div class="lm-meta">🔒 護甲第一孔必備 · 迪塔勒泰晤勒斯卡片 #4386（受到魔法傷害 −10%）</div>':""}
            ${job.id===activeJobId&&mode==="raid"?raidSelector():""}
            ${picker}
            ${m.lockedVenom?'<label>雙刀毒刃<select data-skill-choice="assassin_cross/clear"><option value="">AI 推薦</option><option value="custom">自訂五招</option></select></label>':m.alternatives?skillChoiceMenu(ctx,job.id+"/"+mode,m):""}
            ${hands!=null?handSelector(raidWeapon(ctx,target),hands===1):""}
            ${job.id===activeJobId?cardSelector(target,job.id,mode,hands):""}
            ${learned?`<div class="lm-meta"><b>實戰校準：</b>${esc(learned)}</div>`:""}
            <div class="lm-actions">${petChoices}</div>
            <div class="lm-actions">
              ${verified?.replayAllowed?`<button type="button" class="lm-btn ${verified.matchedContext?"primary":""}" data-act="apply-learned" data-job="${job.id}" data-mode="${mode}">${verified.matchedContext?"沿用雷基實戰配置":"試用歷史配置（待重新驗證）"}</button>`:""}
              <button type="button" class="lm-btn ${verified?.matchedContext?"":"primary"}" data-act="apply-builtin" data-job="${job.id}" data-mode="${mode}" ${target ? "" : "disabled"}>${verified?"手動套用原始預設":"一鍵套用"}</button>
              <button type="button" class="lm-btn" data-act="talents-only" data-job="${job.id}" data-mode="${mode}" ${target ? "" : "disabled"}>只補天賦</button>
            </div>
          </div>
        `;
      }).join("");

      const customCards = Array.from({length:visibleCustomSlotCount(customSlots)},(_,slotIdx) => {
        const preset = customSlots[slotIdx];
        const hasGear = !!preset?.equipped && Object.keys(preset.equipped).length > 0;
        const isEquipped = hasGear && activeKey === `custom:${slotIdx}`;
        const desc = hasGear
          ? `已儲存 ${Object.keys(preset.equipped).length} 件裝備、${Object.values(preset.talents || {}).reduce((a, b) => a + b, 0)} 點天賦`
          : "尚未儲存。可將目前穿戴的裝備與天賦存到這裡。";
        return `
          <div class="lm-card${isEquipped ? " equipped" : ""}">
            <h4><span>⭐ ${esc(preset?.name || `自定義組合 ${slotIdx + 1}`)}</span>${isEquipped ? '<span class="lm-eq-tag">目前裝備中</span>' : ""}</h4>
            <div class="lm-meta">${esc(desc)}</div>
            <div class="lm-actions">
              <button type="button" class="lm-btn primary" data-act="apply-custom" data-job="${job.id}" data-slot="${slotIdx}" ${target && hasGear ? "" : "disabled"}>一鍵套用</button>
              <button type="button" class="lm-btn" data-act="save-custom" data-job="${job.id}" data-slot="${slotIdx}" ${target ? "" : "disabled"}>儲存目前配裝</button>
              <button type="button" class="lm-btn" data-act="rename-custom" data-job="${job.id}" data-slot="${slotIdx}">改名</button>
              <button type="button" class="lm-btn" data-act="clear-custom" data-job="${job.id}" data-slot="${slotIdx}" ${hasGear ? "" : "disabled"}>清空</button>
            </div>
          </div>
        `;
      }).join("");

      return modeCards+customCards;
  }
  listEl.addEventListener("toggle",event=>{
    const row=event.target;
    if(!row.matches?.(".lm-job[data-lm-job]")||!listEl.contains(row))return;
    const id=row.dataset.lmJob;
    if(!row.open){expandedJobs.delete(id);return}
    expandedJobs.add(id);
    const grid=row.querySelector(".lm-grid"),job=LOADOUT_JOBS.find(x=>x.id===id);
    if(!job||!grid||grid.dataset.ready==="1")return;
    grid.innerHTML=renderJobGrid(job,readCustomStore(ctx));
    grid.dataset.ready="1";
  },true);

  function resolveTarget(job) {
    if (ctx.hero && resolveLoadoutJobId(ctx.hero) === job.id) return ctx.hero;
    return (ctx.characters || []).find(c => resolveLoadoutJobId(c) === job.id) || null;
  }

  const dynamic=dialog.querySelector("#lm-dynamic");
  if(dynamic){
    dynamic.onchange=()=>{
      dialog.querySelector("#lm-limits").disabled=!dynamic.checked;
      dialog.querySelector("#lm-stat-state").textContent=dynamic.checked?"· 隨內建流派調整":"· 保留現有配點";
    };
    for(const input of dialog.querySelectorAll("#lm-limits select"))input.onchange=()=>{
      const value=dialog.querySelector("#lm-value-"+input.dataset.attr);
      value.disabled=!input.value;
      if(input.value)value.focus();
    };
  }
  function readLimits(){
    if(!dynamic?.checked)return null;
    const locks={};
    for(const input of dialog.querySelectorAll("#lm-limits select")){
      if(!input.value)continue;
      const k=input.dataset.attr;
      locks[k]={kind:input.value,value:dialog.querySelector("#lm-value-"+k).valueAsNumber};
    }
    return locks;
  }
  function teamFor(job,target,mode){
    const saved=readPref("squad."+target.id,null);
    const rows=readPref("combat."+target.id,[]);
    let stage;
    try{stage=JSON.parse(localStorage.getItem("leiji.plan.v1."+target.id))?.stage}catch{}
    if(mode==="raid"&&ctx.raidStage)stage=ctx.raidStage;
    const last=Array.isArray(rows)&&rows.find(r=>r?.auto&&r.job===job.id&&r.mode===mode&&(!stage||r.stage===stage));
    return planTeam(saved,job,mode,{stage:stage||last?.stage,difficulty:last?.cardDifficulty,raid:mode==="raid"||!!last?.cardDifficulty?.startsWith?.("副本"),rows,learning:trainingLearningEnabled()});
  }
  function contextForParty(job,target,mode,preset){
    const base=mode==="raid"&&ctx.raidStage?{...ctx,flowStage:ctx.raidStage}:ctx;
    if(!mode||mode==="boss"||preset||!dialog.querySelector("#lm-sync-leiji").checked)return base;
    const scoringParty=teamFor(job,target,mode).config;
    return {...base,scoringParty};
  }
  const rememberBefore=(target,job,mode,preset)=>{
    ctx.refreshInventory?.(target);
    const link=dialog.querySelector("#lm-sync-leiji").checked;
    const preview=previewOutfit({...contextForParty(job,target,mode,preset),statLocks:preset?null:readLimits()},job,target,mode,preset);
    if(link&&!preset&&mode==="raid"&&raidTitle())preview.lines.push("雷基關卡 → "+raidTitle());
    if(link&&!preset&&mode!=="boss")preview.lines.push(teamFor(job,target,mode).summary);
    if(!preset&&mode&&ctx.weaponCatalog){const shown=fullVerifiedEntry(ctx,stageBuild(job,mode,ctx.raidStage),mode,target);const option=flowWeapons(ctx,target,job.id,mode,shown.modes[mode]);if(option.key)preview.lines.push("武器："+(option.choice?"固定 "+option.choice.name:"AI 自動"));}
    if(!preview.copy.equipped.weapon)throw Error(noWeapon);
    if(!window.confirm(preview.lines.join("\n")+"\n"+(link?"同步雷基":"不變更雷基")+" · 確認套用？"))return null;
    const previous=captureCustomLoadout(target,"上次穿戴",ctx.storage);
    if(job.id==="assassin_cross"&&mode==="raid"){previous.raidWeapon=raidWeapon({...ctx,raidWeapon:null},target);previous.confirmedHands=preview.variant;}
    if(preview.allocation){
      previous.beforeStats={...target.stats};
      previous.confirmedStats={...preview.allocation.result.stats};previous.statLimits=preview.allocation.locks;
    }
    if(!preset&&mode&&ctx.weaponCatalog){previous.weaponKey=weaponKey(target,job.id,mode);previous.weaponValue=savedWeapon(ctx,previous.weaponKey);}
    previous.job=job.id;
    return previous;
  };
  // Block repeated taps while a durable write is pending.
  const begin=ctx.beginLoadout;
  if(begin)ctx={...ctx,beginLoadout:hero=>{
    const commit=begin(hero);
    return async (...args)=>{
      if(dialog.inert)throw Error("配裝儲存中");
      dialog.inert=true;
      try{return await commit(...args)}finally{dialog.inert=false}
    };
  }};
  const savePet=(hero,pet)=>withLoadoutDraft(ctx,hero,(safe,draft)=>{
    draft.pet=pet;
    safe.saveCharacterWithStash(draft,safe.readAccount());
    safe.refreshAvatar(hero.id);
    return true;
  });
  dialog.querySelector("#lm-undo").onclick=async ()=>{
    const target=ctx.hero,prior=previousGear.get(target?.id),priorPet=previousPets.get(target?.id),job=LOADOUT_JOBS.find(j=>j.id===resolveLoadoutJobId(target));
    if(priorPet?.pet&&!ctx.readPets?.()?.pets?.[priorPet.pet])return showStatus("原寵物不可用",true);
    if(!prior){
      try{if(priorPet){await savePet(target,priorPet.pet);previousPets.delete(target.id)}render()}
      catch(err){showStatus(esc(err.message),true)}
      return;
    }
    if(!job||prior.job!==job.id)return;
    try{
      ctx.refreshInventory?.(target);
      const safe={...ctx,isOwner:false,strictUndo:true,restoreStats:prior.beforeStats};
      if(prior.beforeStats && !validStats(ctx.statRules,target.level,prior.beforeStats))throw Error("目前等級無法還原原配點。");
      const preview=previewOutfit(safe,job,target,null,prior);
      for(const [slot,it] of Object.entries(prior.equipped)){
        const restored=preview.copy.inventory.find(x=>x.uid===it.uid);
        if(preview.copy.equipped[slot]!==it.uid||!restored||
           !["cards","jewels"].every(k=>(prior[k]?.[it.uid]||[]).every((v,i)=>(restored[k]?.[i]??null)===(v??null))))
          throw Error("原裝備、卡片或寶石已變動，已取消恢復。");
      }
      if(!confirm(preview.lines.join("\n")+"\n恢復穿戴與天賦？已製作的寶石保留，不退材料。"))return;
      if(priorPet)safe.originalPet=priorPet.pet;
      const restored=await applyCustomLoadout(safe,job,prior,target);
      if(priorPet)previousPets.delete(target.id);
      if(prior.weaponKey){(ctx.storage??globalThis.localStorage).setItem(prior.weaponKey,prior.weaponValue);delete ctx.pendingWeapons[prior.weaponKey];}
      if(prior.raidWeapon){(ctx.storage??globalThis.localStorage).setItem(raidWeaponKey(target.id),prior.raidWeapon);delete ctx.raidWeapon;}
      previousGear.delete(target.id);setActiveLoadoutKey(target,"");
      if(restored.syncFailed){showStatus("穿戴已恢復，雷基紀錄寫入失敗。",true);render();return}
      if(prior.leiji&&dialog.querySelector("#lm-sync-leiji").checked)syncTraining(ctx.storage,target.id,prior.leiji,prior.leiji.squad);
      showStatus("已恢復上次穿戴與天賦。");render();
    }catch(err){showStatus(esc(err.message),true)}
  };
  dialog.addEventListener("click", async e => {
    const btn = e.target.closest("button[data-act]");
    if (!btn||dialog.inert) return;
    if (btn.dataset.act === "open-character-inventory") {
      close();
      if (typeof ctx.openCharacterInventory === "function") ctx.openCharacterInventory();
      else document.getElementById("lobby-char")?.click();
      return;
    }
    const act = btn.dataset.act === "apply-recent" ? btn.dataset.kind : btn.dataset.act;
    const job = LOADOUT_JOBS.find(j => j.id === btn.dataset.job);
    if (!job) return;
    const target = resolveTarget(job);
    if (!target) return;

    if(act === "apply-pet"){
      const petId=btn.dataset.petId;
      const catalog=Array.isArray(ctx.petCatalog)?ctx.petCatalog:Object.values(ctx.petCatalog ?? {});
      if(!catalog.some(pet=>pet.id===petId)||!ctx.readPets?.()?.pets?.[petId]){showStatus("此推薦寵物尚未擁有或不可用，已保留目前攜帶寵物。",true);return}
      if(target.pet===petId){showStatus("目前已攜帶這隻寵物。");return}
      if(!window.confirm(`更換為 ${ctx.petName?.(petId)||petId}？\n可使用上方復原按鈕切回原寵物。`))return;
      const oldPet=target.pet;
      try{await savePet(target,petId)}catch(err){showStatus(esc(err.message),true);return}
      if(!previousPets.has(target.id))previousPets.set(target.id,{pet:oldPet});
      showStatus(`已攜帶 ${esc(ctx.petName?.(petId)||petId)}。可使用上方復原按鈕切回原寵物。`);render();return;
    }

    try {
      if(act==="apply-learned"){
        const row=recommendationFor(target,btn.dataset.mode);if(!row?.replayAllowed)throw Error("目前沒有相容的歷史配置，可手動套用原始預設並交雷基重新驗證。");
        if(!dialog.querySelector("#lm-sync-leiji").checked)throw Error("要沿用完整雷基方案，請勾選同步雷基。");
        ctx.refreshInventory?.(target);
        const historical=!row.matchedContext,preview=prepareLearnedLeijiOutfit(ctx,target,row,{historical});
        const fallback=reason=>reason+"；已保留目前配置與歷史戰績，可手動套用原始預設或補齊原裝備後重試。";
        if(!preview.draft)throw Error(fallback(preview.reason));
        const intro=historical?"試用雷基歷史配置？目前等級／關卡條件與實測證據不同，套用後須重新驗證。新增配點將保留未配置。":"沿用雷基已驗證的完整配裝與技能？";
        if(!confirm(intro+" 只使用原有裝備及現有庫存，必要時移回同角色其他裝備上的卡片／寶石；不發放、不製作、不消耗材料。"))return;
        const prior=captureCustomLoadout(target,"上次穿戴",ctx.storage);prior.job=job.id;prior.beforeStats={...target.stats};
        const learnedResult=await withLoadoutDraft(ctx,target,(safe,draft)=>{
          const prepared=prepareLearnedLeijiOutfit(safe,draft,row,{historical});if(!prepared.draft)throw Error(fallback(prepared.reason));
          const next=prepared.draft;
          safe.saveCharacterWithStash(next,prepared.account);
          const key="leiji.loadout.v1."+draft.id,plan=JSON.parse(safe.storage.getItem("leiji.plan.v1."+draft.id)||"{}");
          const prefs={skills:row.skills.slice(),slots5:row.skills.map(id=>ctx.skillName?.(id)||SKILL_ZH[id]||id),focus:row.focus,deity:row.deity,strategy:plan.profiles?.[row.stage]?.strategy||(row.mode==="boss"?"boss":"crowd"),raidStage:row.stage};
          const weapon=row.gear.find(g=>g.slot==="weapon"),gearSkill=weapon?.affixes.map(affixId).find(Boolean)||row.focus;
          const twoHand=ctx.twoHand?.(ctx.itemsRegistry?.[weapon?.itemId])??!next.equipped.shield;
          safe.storage.setItem(key,JSON.stringify({jobId:job.id,mode:row.mode,raidStage:row.stage,label:historical?"雷基歷史候選（待重新驗證）":"雷基實戰驗證配置",manualPick:false,skill:row.focus,gearSkill,deity:row.deity,skills:row.skills,slots5:prefs.slots5,twoHand,at:Date.now()}));
          safe.storage.setItem("ro.custom.tools.v1.flow."+draft.id,JSON.stringify({jobId:job.id,mode:row.mode}));
          syncTraining(safe.storage,draft.id,prefs,null);
          safe.refreshAvatar?.(draft.id);return {};
        });
        previousGear.set(target.id,prior);setActiveLoadoutKey(target,row.mode);
        if(learnedResult?.syncFailed){showStatus("穿戴已更新，但雷基偏好未同步。請檢查裝置空間。",true);render();return}
        showStatus(historical?"已試用雷基歷史配置，尚需實戰重新驗證；未消耗材料。":"已沿用雷基實戰驗證配置，未消耗材料。");render();return;
      }
      if (act === "talents-only") {
        const copy=structuredClone(target);
        const hands=job.id==="assassin_cross"&&btn.dataset.mode==="raid"?pickRaid(target,ctx.cardSelections?.["assassin_cross/raid"],ctx):null;
        if(hands!=null&&hands!==raidHands(copy))throw Error("所選武器與身上不同。請用一鍵套用切換武器與天賦，勾選六大屬性可一起重新配點。");
        const mode=btn.dataset.mode;
        const original=hands==null?job:raidVariant(job,hands);
        const ref=verifiedReference(ctx,original,mode,original.modes[mode]);
        let selected=original;
        if(ref?.talentRevision){
          selected=fullVerifiedEntry(ctx,stageBuild(original,mode,ctx.raidStage),mode,copy);
          const item=copy.inventory.find(it=>it.uid===copy.equipped.weapon);
          if(!selected.modes[mode]?.verifiedTalents||item?.itemId!==ref.gear.weapon.id)
            throw Error("武器與所選天賦不同。請先確認武器鎖定，再用一鍵套用切換完整方案。");
        }
        const {before,after}=planTalents(ctx,selected,useClearTree(ctx,selected,mode)?"clear":mode,copy,true);
        const changed=talentSignature(copy.talents)!==talentSignature(target.talents)||copy.spec!==target.spec||copy.secondarySpec!==target.secondarySpec;
        if(!changed){
          const mismatch=selected.modes[mode]?.verifiedTalents&&talentSignature(target.talents)!==talentSignature(selected.modes[mode].verifiedTalents);
          showStatus(mismatch?"現有天賦與推薦不同；只補天賦不會重置已分配點數，請用一鍵套用切換完整方案。":after===target.jobLevel ? "目前職業的天賦點數已用完。" : "目前專精沒有可補的節點。",!!mismatch||after!==target.jobLevel);
          return;
        }
        if(!confirm(`${target.name || job.name} · ${stageBuild(job,btn.dataset.mode,ctx.raidStage).modes[btn.dataset.mode].label}\n職業天賦 ${before} → ${after} / ${target.jobLevel} 點。保留原有天賦、裝備及雷基設定，確認補點？`))return;
        await withLoadoutDraft(ctx,target,(safe,draft)=>{
          draft.talents=copy.talents;
          draft.spec=copy.spec;
          draft.secondarySpec=copy.secondarySpec;
          safe.saveCharacterWithStash(draft,safe.readAccount());
          return true;
        });
        showStatus(after===before?`天賦專精設定已更新，目前 ${after}/${target.jobLevel} 點。`:`職業天賦已補 ${after-before} 點，目前 ${after}/${target.jobLevel} 點。`);
        render();
        return;
      }
      if (act === "apply-builtin") {
        if(btn.dataset.act==="apply-recent"){
          const recent=readRecentLoadouts(ctx)[Number(btn.dataset.recentIndex)];
          if(!recent||recent.job!==job.id||recent.mode!==btn.dataset.mode)throw Error("近期選項已更新，請重新選擇。");
          if(recent.selection&&!restoreRecentFlowSelection(ctx,target,recent))throw Error("近期方案所屬角色或副本已不同，請重新選擇。");
          if(!recent.selection&&btn.dataset.mode==="raid"&&raids.some(r=>r.id===recent.raidStage)){
            ctx.raidStage=recent.raidStage;delete ctx.cardSelections[job.id+"/raid"];
          }
        }
        const prior=rememberBefore(target,job,btn.dataset.mode,null);if(!prior)return;
        const startState=analysisState(ctx,target,planForAudit(ctx,target));
        let petRes;
        const stagePet=(draft,spec)=>{petRes=autoSwitchRecommendedPet({...ctx,applyPet:(hero,id)=>{hero.pet=id;return true}},job,btn.dataset.mode,draft,spec)};
        const res = await applyBuiltInLoadout({...contextForParty(job,target,btn.dataset.mode),stagePet,includeSeals:dialog.querySelector("#lm-sync-leiji")?.checked?btn.dataset.mode:null,confirmedHands:prior.confirmedHands,confirmedStats:prior.confirmedStats,statLimits:prior.statLimits}, job, btn.dataset.mode, target);
        previousGear.set(target.id,prior);
        if (petRes?.switched && !previousPets.has(target.id)) previousPets.set(target.id, { pet: petRes.previousPet });
        rememberRecentLoadout(ctx,{kind:"apply-builtin",job:job.id,mode:btn.dataset.mode,selection:recentFlowSelection(ctx,target,job.id,btn.dataset.mode),label:`${job.name} · ${res.flow.label} · ${ctx.skillName?.(res.flow.skill)||res.flow.skill}`,...(btn.dataset.mode==="raid"&&ctx.raidStage?{raidStage:ctx.raidStage}:{}),at:Date.now()});
        setActiveLoadoutKey(target, btn.dataset.mode);
        let sealRes = res.seals,teamPreview;
        if (!res.syncFailed && dialog.querySelector("#lm-sync-leiji")?.checked && target) {
          try {
            const spec=res.flow;
            if(btn.dataset.mode!=="boss")teamPreview=teamFor(job,target,btn.dataset.mode);
            syncTraining(ctx.storage ?? globalThis.localStorage,target.id,{raidStage:btn.dataset.mode==="raid"?ctx.raidStage:undefined,skills:spec.skillIds,slots5:spec.slots5,focus:spec.skill,deity:spec.deity,strategy:btn.dataset.mode==="boss"?"boss":"crowd"},btn.dataset.mode==="boss"?undefined:{prepared:teamPreview.config});
            if(squadHost?.parentElement.open)renderTeam();
            if (!res.seals && typeof ctx.syncSkillSeals === "function") {
              sealRes = ctx.syncSkillSeals(target, { skills: spec.skillIds, focus: spec.skill, deity: spec.deity, history: res.history });
            }
          } catch { res.syncFailed=true }
        }
        try{
          auditChanges(ctx,target.id,startState,analysisState(ctx,target,planForAudit(ctx,target)),{
            teamReport:!res.syncFailed&&dialog.querySelector("#lm-sync-leiji")?.checked&&btn.dataset.mode!=="boss"?teamPreview?.summary:"",
            history:res.history,spec:res.flow,job:job.name,stage:res.history?.title,added:res.added,cards:res.deliveredCards,
            short:!!(res.materialShortage||res.missingJewels?.length),
            note:res.syncFailed?"雷基設定未同步":!dialog.querySelector("#lm-sync-leiji")?.checked?"未勾選同步，保留雷基技能":""
          });
        }catch(error){console.warn("無法寫入配裝紀錄",error)}
        const extra = [
          res.variant!=null?"<br>"+raidBuildText(res.variant===1):"",
          prior.confirmedStats?"<br>已調整 · "+attrLine(target.stats):"",
          petRes?.switched ? `<br>🐾 已自動更換推薦寵物：<b>${esc(petRes.name)}</b>` : "",
          petRes?.already ? `<br>🐾 寵物維持推薦：${esc(petRes.name)}` : "",
          petRes?.reason === "unowned" && petRes.suggested ? `<br>🐾 尚未持有推薦寵物（${esc(petRes.suggested)}），保留目前寵物。` : "",
          sealRes?.sealed?.length ? `<br>🔒 已同步事蹟記錄者技能封印（${sealRes.sealed.length}/${sealRes.capacity}）：<b>${esc(sealRes.names.join("、"))}</b>` : "",
          res.added.length ? "<br>📦 已補發裝備："+esc(res.added.join("、")) : "",
          res.missingPrimary?.length ? "<br>⚠ 未找到可用的正確主屬："+esc(res.missingPrimary.join("、")) : "",
          res.primaryRefined?.length ? "<br>已精煉正確主屬裝備："+esc(res.primaryRefined.join("、")) : "",
          res.weaponNotice ? "<br>⚠️ "+esc(res.weaponNotice) : "",
          res.syncFailed ? "<br>⚠️ 雷基設定未同步，請檢查本機儲存空間和行程設定。" : "",
          res.deliveredCards.length ? `<br>📦 已自動補派缺少卡片：${esc(res.deliveredCards.join("、"))}` : "",
          res.cardNote ? "<br>"+esc(res.cardNote) : "",
          res.greenNote ? "<br>"+esc(res.greenNote) : "",
          res.orangeNote ? "<br>"+esc(res.orangeNote) : "",
          res.hpSwaps ? "<br>常駐減傷已達 60%，改配最大 HP 寶石 ×" + res.hpSwaps : "",
          res.openSockets?.length ? "<br>⚠️ 尚有空孔：" + esc(res.openSockets.join("、")) : "",
          res.noRecipe ? "<br>⚠️ 部分欄位無對應寶石配方，保留原有寶石。" : "",
          res.materialShortage ? "<br>⚠️ " + esc(res.materialShortage) : "",
          res.missingJewels?.length ? `<br>⚠️ 材料不足或無法製作，未裝入寶石：${esc(res.missingJewels.join("、"))}` : "",
          res.craftedJewels?.length ? `<br>💎 珠寶商製作：${esc(res.craftedJewels.join("、"))}` : "",
          `<br>職業天賦 ${res.before} → ${res.after}/${target.jobLevel} 點。` ,
          res.talentPointsPending ? `尚有 ${res.talentPointsPending} 點未配置，請查看職業面板。` : "",
          res.missingSlots?.length ? `<br>⚠️ 背包無對應裝備而空缺：${esc(res.missingSlots.map(s => SLOT_LABELS[s] || s).join("、"))}` : "",
        ].join("");
        showStatus(`✅ 已為 <b>${esc(res.jobName)}</b> 套用「<b>${esc(res.modeLabel)}</b>」：裝備 ${res.equippedCount} 件、插卡 ${res.socketedCount + (res.alreadyCards ?? 0)} 張（新插 ${res.socketedCount}）、寶石 ${res.jewelCount + (res.alreadyJewels ?? 0)} 顆（新鑲 ${res.jewelCount}）、天賦 ${res.talentTotal} 點。${extra}`);
        render();
      } else if (act === "apply-custom") {
        const store = readCustomStore(ctx);
        const preset = store[job.id]?.[Number(btn.dataset.slot)];
        const prior=rememberBefore(target,job,null,preset);if(!prior)return;
        const res = await applyCustomLoadout(ctx, job, preset, target);
        previousGear.set(target.id,prior);
        rememberRecentLoadout(ctx,{kind:"apply-custom",job:job.id,slot:Number(btn.dataset.slot),label:`${job.name} · ${preset.name||`收藏 ${Number(btn.dataset.slot)+1}`}`,at:Date.now()});
        setActiveLoadoutKey(target, `custom:${Number(btn.dataset.slot)}`);
        if (!res.syncFailed && dialog.querySelector("#lm-sync-leiji")?.checked && target && preset?.leiji) {
          try {
            syncTraining(ctx.storage ?? globalThis.localStorage,target.id,preset.leiji,preset.leiji.squad);
          } catch { res.syncFailed=true }
        }
        const extra = [
          res.syncFailed ? "<br>⚠️ 雷基設定未同步，請檢查本機儲存空間和行程設定。" : "",
          res.deliveredCards.length ? `<br>📦 已自動補派缺少卡片：${esc(res.deliveredCards.join("、"))}` : "",
          res.materialShortage ? "<br>⚠️ " + esc(res.materialShortage) : "",
          res.missingJewels?.length ? `<br>⚠️ 材料不足或無法製作，未裝入寶石：${esc(res.missingJewels.join("、"))}` : "",
          res.craftedJewels?.length ? `<br>💎 珠寶商製作：${esc(res.craftedJewels.join("、"))}` : "",
          res.talentPointsPending ? `<br>🌱 目前 Job Lv 尚有 ${res.talentPointsPending} 點推薦天賦無法配置；角色升級後再次套用此流派即可補點。` : "",
          res.substitutedSlots?.length ? "<br>⚠ 同裝備 ID 的替代品（非原始 UID／詞條，請核對）："+esc(res.substitutedSlots.map(s=>SLOT_LABELS[s]||s).join("、")) : "",
          res.missingSlots?.length ? `<br>⚠️ 背包無對應裝備而空缺：${esc(res.missingSlots.map(s => SLOT_LABELS[s] || s).join("、"))}` : "",
        ].join("");
        showStatus(`✅ 已為 <b>${esc(res.jobName)}</b> 套用「<b>${esc(res.modeLabel)}</b>」：裝備 ${res.equippedCount} 件、插卡 ${res.socketedCount} 張、寶石 ${res.jewelCount ?? 0} 顆、天賦 ${res.talentTotal} 點。${extra}`);
        render();
      } else if (act === "save-custom") {
        if (!target) throw new Error(`帳號中沒有「${job.name}」角色。`);
        const slotIdx = Number(btn.dataset.slot);
        const store = readCustomStore(ctx);
        const arr = Array.isArray(store[job.id]) ? store[job.id] : [null];
        const prevName = arr[slotIdx]?.name || `自定義組合 ${slotIdx + 1}`;
        if (arr[slotIdx]?.equipped && !window.confirm(`確定用「${target.name || job.name}」目前的配裝覆蓋「${prevName}」嗎？取消會保留舊設定。`)) return;
        ctx.refreshInventory?.(target);
        arr[slotIdx] = captureCustomLoadout(target, prevName, ctx.storage ?? globalThis.localStorage);
        store[job.id] = arr;
        await writeCustomStore(ctx, store);
        setActiveLoadoutKey(target, `custom:${slotIdx}`);
        showStatus(`💾 已將 <b>${esc(job.name)}</b> 目前配裝儲存至「<b>${esc(prevName)}</b>」（已同步記錄於存檔）。`);
        render();
      } else if (act === "rename-custom") {
        const slotIdx = Number(btn.dataset.slot);
        const store = readCustomStore(ctx);
        const arr = Array.isArray(store[job.id]) ? store[job.id] : [null];
        const cur = arr[slotIdx] ?? { name: `自定義組合 ${slotIdx + 1}` };
        const nextName = window.prompt("輸入自定義組合名稱：", cur.name || `自定義組合 ${slotIdx + 1}`);
        if (nextName === null) return;
        cur.name = nextName.trim().slice(0, 20) || `自定義組合 ${slotIdx + 1}`;
        arr[slotIdx] = cur;
        store[job.id] = arr;
        await writeCustomStore(ctx, store);
        showStatus(`✏️ 已將欄位 ${slotIdx + 1} 改名為「<b>${esc(cur.name)}</b>」。`);
        render();
      } else if (act === "clear-custom") {
        const slotIdx = Number(btn.dataset.slot);
        const store = readCustomStore(ctx);
        if (Array.isArray(store[job.id]) && store[job.id][slotIdx]) {
          const keepName = store[job.id][slotIdx].name;
          if (!window.confirm(`確定清空「${keepName || job.name}」嗎？只會刪除此組設定，裝備仍保留在角色或背包。`)) return;
          store[job.id][slotIdx] = keepName && keepName !== `自定義組合 ${slotIdx + 1}` ? { name: keepName } : null;
          await writeCustomStore(ctx, store);
          if (getActiveLoadoutKey(target, job.id) === `custom:${slotIdx}`) setActiveLoadoutKey(target, "");
          render();
        }
      }
    } catch (err) {
      if (err?.code === "loadout-missing-required-gear") {
        showStatus(`❌ ${esc(err.message)}<br>你可以先到角色面板手動整理裝備或背包，再回來套用推薦。<br><button type="button" class="lm-btn primary" data-act="open-character-inventory">前往角色裝備／背包手動換裝</button>`, true);
      } else {
        showStatus(`❌ ${esc(err?.message || err)}`, true);
      }
    }
  });

  dialog.querySelector("#lm-filter").addEventListener("input",event=>{searchTerm=event.target.value;render();const field=dialog.querySelector("#lm-filter");field.focus();field.setSelectionRange(searchTerm.length,searchTerm.length)});
  dialog.querySelector("#lm-sync-leiji").addEventListener("change",event=>{dialog.querySelector("#lm-sync-state").textContent=event.target.checked?"開啟":"關閉"});
  const refreshAdvice=()=>{if(dialog.open){const top=dialog.scrollTop;render();dialog.scrollTop=top;showStatus("已更新跨裝置雷基實戰建議。");}};
  globalThis.window?.addEventListener?.("ro-leiji-advice-synced",refreshAdvice);
  dialog.addEventListener("close",()=>globalThis.window?.removeEventListener?.("ro-leiji-advice-synced",refreshAdvice),{once:true});
  render();
  dialog.showModal();
}


// Offline dummy trials. Do not simulate during gameplay.
const classSkills={"lord_knight/clear":["auto_counter","bowling_bash","advanced_spiral","advanced_aura_blade","advanced_parrying","advanced_berserk"],"lord_knight/raid":["auto_counter","bowling_bash","advanced_spiral","advanced_aura_blade","advanced_parrying","advanced_berserk"],"lord_knight/boss":["pierce","auto_counter","advanced_spiral","advanced_aura_blade","advanced_parrying","advanced_berserk"],"paladin/clear":["spear_quicken","grand_cross","advanced_martyr","advanced_defender","advanced_pressure","advanced_gospel"],"paladin/raid":["spear_quicken","grand_cross","advanced_martyr","advanced_defender","advanced_pressure","advanced_gospel"],"paladin/boss":["spear_quicken","holy_cross","advanced_martyr","advanced_defender","advanced_pressure","advanced_gospel"],"high_wizard/clear":["meteor_storm","storm_gust","advanced_magic_power","advanced_gravity","advanced_napalm_vulcan"],"high_wizard/raid":["meteor_storm","storm_gust","advanced_magic_power","advanced_gravity","advanced_napalm_vulcan"],"high_wizard/boss":["meteor_storm","advanced_magic_power","advanced_ganbantein","advanced_gravity","advanced_napalm_vulcan"],"professor/clear":["hindsight","heavens_drive","advanced_soul_burn","advanced_double_casting","advanced_memorize"],"professor/raid":["heavens_drive","advanced_soul_burn","advanced_mind_breaker","advanced_double_casting","advanced_memorize"],"professor/boss":["earth_spike","advanced_soul_burn","advanced_mind_breaker","advanced_double_casting","advanced_memorize"],"sniper/clear":["blitz_beat","detecting","phantasmic_arrow","advanced_sharpshot","advanced_true_sight"],"sniper/raid":["beast_strafing","detecting","advanced_falcon_assault","advanced_sharpshot","advanced_true_sight"],"sniper/boss":["beast_strafing","detecting","advanced_falcon_assault","advanced_sharpshot","advanced_true_sight"],"clown/clear":["arrow_vulcan","advanced_marionette","advanced_frost_joke","advanced_tarot","advanced_special_singer"],"clown/raid":["arrow_vulcan","advanced_marionette","advanced_frost_joke","advanced_tarot","advanced_special_singer"],"clown/boss":["arrow_vulcan","drum_battlefield","advanced_marionette","advanced_tarot","advanced_special_singer"],"gypsy/clear":["arrow_vulcan","advanced_marionette","advanced_scream","advanced_tarot","advanced_special_singer"],"gypsy/raid":["arrow_vulcan","advanced_marionette","advanced_scream","advanced_tarot","advanced_special_singer"],"gypsy/boss":["arrow_vulcan","drum_battlefield","advanced_marionette","advanced_tarot","advanced_special_singer"],"high_priest/clear":["benedictio","magnus_exorcismus","advanced_meditatio","advanced_lex_aeterna","advanced_mana_recharge","advanced_gloria"],"high_priest/raid":["benedictio","magnus_exorcismus","advanced_meditatio","advanced_lex_aeterna","advanced_mana_recharge","advanced_gloria"],"high_priest/boss":["benedictio","magnus_exorcismus","advanced_meditatio","advanced_lex_aeterna","advanced_mana_recharge","advanced_gloria"],"champion/clear":["finger_offensive","advanced_zen","advanced_investigate","advanced_palm_strike","advanced_steel_body"],"champion/raid":["asura_strike","advanced_zen","advanced_investigate","advanced_palm_strike","advanced_steel_body"],"champion/boss":["fury","asura_strike","advanced_zen","advanced_investigate","advanced_palm_strike","advanced_steel_body"],"assassin_cross/clear":["enchant_poison","cloaking","venom_knife","advanced_deadly_poison"],"assassin_cross/raid":["grimtooth","advanced_soul_rend","advanced_katar_mastery","advanced_deadly_poison","advanced_create_poison"],"assassin_cross/boss":["sonic_blow","advanced_soul_rend","advanced_katar_mastery","advanced_deadly_poison","advanced_create_poison"],"assassin_cross/dual":["enchant_poison","cloaking","venom_knife","advanced_deadly_poison"],"stalker/clear":["raid","advanced_close_confine","advanced_reject_sword","advanced_full_strip","advanced_preserve"],"stalker/raid":["back_stab","advanced_close_confine","advanced_reject_sword","advanced_full_strip","advanced_preserve"],"stalker/boss":["back_stab","advanced_close_confine","advanced_reject_sword","advanced_chase_walk","advanced_strip_armor"],"whitesmith/clear":["axe_tornado","advanced_cart_termination","advanced_cart_boost","advanced_weapon_refine","advanced_overthrust_max"],"whitesmith/raid":["axe_tornado","advanced_cart_termination","advanced_cart_boost","advanced_weapon_refine","advanced_overthrust_max"],"whitesmith/boss":["axe_tornado","advanced_cart_termination","advanced_cart_boost","advanced_weapon_refine","advanced_overthrust_max","mammonite"],"creator/clear":["acid_terror","call_homunculus","advanced_acid_bomb","advanced_cultivation","advanced_berserk_pitcher"],"creator/raid":["acid_terror","call_homunculus","advanced_acid_bomb","advanced_cultivation","advanced_berserk_pitcher"],"creator/boss":["acid_terror","call_homunculus","advanced_acid_bomb","advanced_cultivation","advanced_berserk_pitcher"],"star_gladiator/clear":["warmth_sun","falling_star","solar_burst","union"],"star_gladiator/raid":["warmth_sun","falling_star","solar_burst","union"],"star_gladiator/boss":["warmth_sun","falling_star","solar_burst","union"],"soul_linker/clear":["esma","estun","estin","kaizel"],"soul_linker/raid":["esma","estun","estin","kaizel"],"soul_linker/boss":["esma","estun","estin","kaizel"],"ninja/clear":["shuriken","kunai","huuma","flaming_petals","lightning_strike"],"ninja/raid":["shuriken","kunai","huuma","flaming_petals","lightning_strike"],"ninja/boss":["shuriken","kunai","huuma","flaming_petals","lightning_strike"],"gunslinger/clear":["triple_action","rapid_shower","spread_attack","desperado","ground_drift","tracking"],"gunslinger/raid":["triple_action","rapid_shower","spread_attack","desperado","ground_drift","tracking"],"gunslinger/boss":["triple_action","rapid_shower","spread_attack","desperado","ground_drift","tracking"]};
export const venomFive=Object.freeze(["enchant_poison","advanced_deadly_poison","hiding","cloaking","venom_knife"]);
const firstSupport=new Set(["endure","hp_recovery","concentration","blessing","hiding","shadowstep","crazy_uproar","enlarge_weight","sprint"]);
function classAffixes(job,mode,spec){
  if(spec.verifiedGear)return spec;
  if(mode!=="boss"&&spec.allowInactiveAffix)return spec;
  const allowed=classSkills[job+"/"+mode];
  if(!allowed)return spec;
  const filtered=ids=>(ids||[]).filter(id=>allowed.includes(id));
  const gearSkills=filtered(spec.gearSkills);
  if(!gearSkills.length&&job==="whitesmith")gearSkills.push("axe_tornado");
  if(!gearSkills.length)return spec;
  const weapon=filtered(spec.weaponSkills);
  return {...spec,gearSkill:gearSkills[0],gearSkills,weaponSkills:weapon.length?weapon:gearSkills};
}
const benchExtras={"lord_knight/clear":["bowling_bash","advanced_spiral"],"lord_knight/raid":["bowling_bash","advanced_spiral"],"lord_knight/boss":["pierce","advanced_spiral"],"paladin/clear":["grand_cross","advanced_martyr","advanced_pressure"],"paladin/raid":["grand_cross","advanced_martyr","advanced_pressure"],"paladin/boss":["holy_cross","advanced_martyr","advanced_pressure"],"high_wizard/clear":["storm_gust","advanced_napalm_vulcan","advanced_gravity","meteor_storm"],"high_wizard/raid":["advanced_napalm_vulcan","advanced_gravity","meteor_storm","storm_gust"],"high_wizard/boss":["advanced_napalm_vulcan","advanced_gravity","meteor_storm","advanced_ganbantein"],"professor/clear":["heavens_drive","advanced_soul_burn"],"professor/raid":["heavens_drive","advanced_soul_burn","advanced_mind_breaker"],"professor/boss":["advanced_soul_burn","earth_spike","advanced_mind_breaker"],"sniper/clear":["phantasmic_arrow","advanced_sharpshot","blitz_beat"],"sniper/raid":["advanced_sharpshot","beast_strafing","advanced_falcon_assault"],"sniper/boss":["beast_strafing","advanced_sharpshot","advanced_falcon_assault"],"clown/clear":["arrow_vulcan","advanced_tarot","advanced_marionette","advanced_frost_joke"],"clown/raid":["arrow_vulcan","advanced_tarot","advanced_marionette","advanced_frost_joke"],"clown/boss":["arrow_vulcan","advanced_tarot","advanced_marionette"],"gypsy/clear":["arrow_vulcan","advanced_tarot","advanced_marionette","advanced_scream"],"gypsy/raid":["arrow_vulcan","advanced_tarot","advanced_marionette","advanced_scream"],"gypsy/boss":["arrow_vulcan","advanced_tarot","advanced_marionette"],"high_priest/clear":["magnus_exorcismus","advanced_lex_aeterna","benedictio"],"high_priest/raid":["magnus_exorcismus","advanced_lex_aeterna","benedictio"],"high_priest/boss":["magnus_exorcismus","advanced_lex_aeterna","benedictio"],"champion/clear":["advanced_palm_strike","finger_offensive","advanced_investigate"],"champion/raid":["asura_strike","advanced_palm_strike","advanced_investigate"],"champion/boss":["advanced_investigate","asura_strike","advanced_palm_strike"],"assassin_cross/clear":["venom_knife"],"assassin_cross/raid":["grimtooth","advanced_create_poison","advanced_soul_rend"],"assassin_cross/boss":["sonic_blow","advanced_create_poison","advanced_soul_rend"],"stalker/clear":["advanced_close_confine","raid","advanced_full_strip","advanced_preserve"],"stalker/raid":["back_stab","advanced_close_confine","advanced_full_strip","advanced_preserve"],"stalker/boss":["back_stab","advanced_strip_armor","advanced_close_confine"],"whitesmith/clear":["axe_tornado","advanced_cart_termination"],"whitesmith/raid":["axe_tornado","advanced_cart_termination"],"whitesmith/boss":["advanced_cart_termination","axe_tornado"],"creator/clear":["advanced_acid_bomb","advanced_cultivation","acid_terror"],"creator/raid":["advanced_acid_bomb","advanced_cultivation","acid_terror"],"creator/boss":["advanced_acid_bomb","advanced_cultivation","acid_terror"],"star_gladiator/clear":["warmth_sun","falling_star","solar_burst"],"star_gladiator/raid":["falling_star","warmth_sun","solar_burst"],"star_gladiator/boss":["warmth_sun","falling_star","solar_burst"],"soul_linker/clear":["estin","estun","esma"],"soul_linker/raid":["estin","esma","estun"],"soul_linker/boss":["estun","esma","estin"],"ninja/clear":["huuma","kunai","shuriken","flaming_petals","lightning_strike"],"ninja/raid":["huuma","kunai","shuriken","lightning_strike","flaming_petals"],"ninja/boss":["kunai","huuma","shuriken","lightning_strike","flaming_petals"],"gunslinger/clear":["desperado","spread_attack","triple_action","ground_drift","tracking","rapid_shower"],"gunslinger/raid":["desperado","spread_attack","tracking","ground_drift","triple_action","rapid_shower"],"gunslinger/boss":["rapid_shower","tracking","triple_action","spread_attack","desperado","ground_drift"],"assassin_cross/dual":["venom_knife"]};
const dummyRanks={"lord_knight/clear":[["bowling_bash",1283369,""],["advanced_spiral",256368,""]],"lord_knight/raid":[["bowling_bash",296292,""],["advanced_spiral",87697,""]],"lord_knight/boss":[["advanced_spiral",361777,""],["pierce",294474,""]],"paladin/clear":[["grand_cross",406282,""],["advanced_martyr",289942,""],["advanced_pressure",3466,""]],"paladin/raid":[["grand_cross",342025,""],["advanced_martyr",85919,""],["advanced_pressure",209,""]],"paladin/boss":[["holy_cross",408382,""]],"high_wizard/clear":[["storm_gust",453894,""],["advanced_napalm_vulcan",208073,""],["advanced_gravity",172424,""],["meteor_storm",83076,"meteor_storm.a"]],"high_wizard/raid":[["advanced_napalm_vulcan",119996,""],["advanced_gravity",116991,""],["meteor_storm",111400,"meteor_storm.a"],["storm_gust",82564,""]],"high_wizard/boss":[["advanced_napalm_vulcan",316524,""],["advanced_gravity",37561,""],["meteor_storm",14315,""],["advanced_ganbantein",5362,""]],"professor/clear":[["heavens_drive",1285523,"heavens_drive.a"],["advanced_soul_burn",286293,""]],"professor/raid":[["heavens_drive",580483,""],["advanced_soul_burn",119736,""],["advanced_mind_breaker",67999,""]],"professor/boss":[["earth_spike",83813,""]],"sniper/clear":[["phantasmic_arrow",5640561,""],["advanced_sharpshot",124315,""],["blitz_beat",94525,""]],"sniper/raid":[["beast_strafing",222717,""],["advanced_falcon_assault",135385,""],["advanced_sharpshot",42230,""]],"sniper/boss":[["beast_strafing",3000889,""],["advanced_falcon_assault",251178,""]],"clown/clear":[["arrow_vulcan",1066045,""],["advanced_tarot",16611,""],["advanced_frost_joke",13775,""],["advanced_marionette",8071,""]],"clown/raid":[["arrow_vulcan",342429,""],["advanced_frost_joke",7425,""],["advanced_tarot",6129,""],["advanced_marionette",2453,""]],"clown/boss":[["arrow_vulcan",1393323,""]],"gypsy/clear":[["arrow_vulcan",919484,""],["advanced_tarot",17908,""],["advanced_scream",12845,""],["advanced_marionette",7019,""]],"gypsy/raid":[["arrow_vulcan",361185,""],["advanced_scream",6634,""],["advanced_tarot",6453,""],["advanced_marionette",2616,""]],"gypsy/boss":[["arrow_vulcan",1307578,""]],"high_priest/clear":[["magnus_exorcismus",2297784,"magnus_exorcismus.a"],["advanced_lex_aeterna",50910,""],["benedictio",35538,""]],"high_priest/raid":[["magnus_exorcismus",1511351,""],["advanced_lex_aeterna",28276,""],["benedictio",25509,""]],"high_priest/boss":[["magnus_exorcismus",313523,""],["advanced_lex_aeterna",17207,""],["benedictio",4322,""]],"champion/clear":[["finger_offensive",842611,""],["advanced_palm_strike",472679,""],["advanced_investigate",147178,""]],"champion/raid":[["advanced_palm_strike",161997,""],["asura_strike",84572,""],["advanced_investigate",73638,""]],"champion/boss":[["advanced_investigate",182416,""],["asura_strike",92066,""]],"assassin_cross/clear":[["venom_knife",836402,"venom_knife.a"]],"assassin_cross/raid":[["advanced_create_poison",105122,""],["advanced_soul_rend",30161,""]],"assassin_cross/boss":[["sonic_blow",562847,""]],"stalker/clear":[["raid",289664,""],["advanced_full_strip",139320,""],["advanced_close_confine",135906,""],["advanced_preserve",26281,""]],"stalker/raid":[["back_stab",568178,""],["advanced_close_confine",66040,""],["advanced_full_strip",46359,""],["advanced_preserve",8756,""]],"stalker/boss":[["back_stab",594972,""]],"whitesmith/clear":[["axe_tornado",852133,"axe_tornado.a"],["advanced_cart_termination",412645,""]],"whitesmith/raid":[["axe_tornado",722699,""],["advanced_cart_termination",19271,""]],"whitesmith/boss":[["advanced_cart_termination",270024,""],["axe_tornado",27639,""]],"creator/clear":[["acid_terror",450790,"acid_terror.a"],["advanced_acid_bomb",274579,""],["advanced_cultivation",106185,""]],"creator/raid":[["advanced_acid_bomb",164087,""],["advanced_cultivation",74150,""],["acid_terror",17999,""]],"creator/boss":[["acid_terror",83890,""]],"star_gladiator/clear":[["warmth_sun",2900095,""],["falling_star",1148293,""],["solar_burst",16694,""]],"star_gladiator/raid":[["falling_star",2365937,"falling_star.a"],["warmth_sun",1116383,""],["solar_burst",12292,""]],"star_gladiator/boss":[["falling_star",267921,""]],"soul_linker/clear":[["estin",6835452,""],["estun",257247,"estun.a"],["esma",103384,"esma.a"]],"soul_linker/raid":[["estin",1372165,""],["estun",180367,""],["esma",179617,""]],"soul_linker/boss":[["esma",222616,""],["estun",164738,""]],"ninja/clear":[["huuma",2088824,""],["shuriken",107769,""],["kunai",64360,""],["lightning_strike",18932,""],["flaming_petals",2336,""]],"ninja/raid":[["huuma",284342,""],["kunai",10755,""],["shuriken",10563,""],["lightning_strike",8273,""]],"ninja/boss":[["kunai",253965,""],["huuma",144903,""],["shuriken",87845,""]],"gunslinger/clear":[["desperado",177898,""],["triple_action",80278,""],["spread_attack",59829,""],["rapid_shower",43299,""],["tracking",39950,""],["ground_drift",11143,""]],"gunslinger/raid":[["spread_attack",34752,""],["desperado",31502,""],["tracking",24686,""],["triple_action",4296,""],["rapid_shower",2044,""],["ground_drift",619,""]],"gunslinger/boss":[["rapid_shower",49004,""],["triple_action",32625,""],["tracking",25246,""]],"assassin_cross/dual":[["venom_knife",641016,"venom_knife.a"]]};
const skillMemoryKey=(c,job,mode,dual)=>"leiji.skills.v2."+JSON.stringify([c.id,job,mode,+dual]);
function readSkillMemory(storage,key){
  try{const a=JSON.parse(storage.getItem(key));return Array.isArray(a)?a.filter(x=>Array.isArray(x?.skills)).slice(0,8):[]}catch{return []}
}
export function fitSkillTree(ctx,c,p){
  const ids=[...new Set([p.focus,p.deity,...p.skills].filter(id=>id&&id!=="@basic"))];
  const reg=ctx.talentsRegistry,sel=ctx.talentSelection(c,[c.spec,c.secondarySpec].filter(Number.isInteger));
  const legal=t=>ctx.validateTalents(Object.entries(t),c.job,c.jobLevel,sel);
  const ready=t=>{const opts=ctx.flowSkills({...c,talents:t});return ids.every(id=>opts.has(id))&&(!p.deity||opts.get(p.deity)?.deity)};
  const mode=p.mode,job=resolveLoadoutJobId(c);
  // Both wave flows must follow the actual right-side branch, not the old dummy ranking.
  let ranks=attackPathMode(mode)?rightAttackPathRanks(reg,c.talents):{...c.talents};
  if(attackPathMode(mode)&&talentSignature(legal(ranks))!==talentSignature(ranks))
    throw Error("右側攻擊天賦未通過點數及解鎖檢查，已保留原配點。");
  const table=dummyRanks[job+"/"+(mode==="raid"&&job==="assassin_cross"&&raidHands(c)===1?"dual":mode)]||[];
  const locks=new Set();
  for(const id of ids){
    const pairedRight=attackPathMode(mode)&&Object.values(reg).some(t=>t.path===id+".b"&&ctx.lineage(c.job).includes(t.job));
    const path=attackPathMode(mode)?(pairedRight?id+".b":""):table.find(row=>row[0]===id)?.[2]||"";
    if(!path)continue;
    const next={...ranks};
    const nodes=Object.values(reg).filter(t=>t.path?.startsWith(id+".")&&ctx.lineage(c.job).includes(t.job));
    for(const t of nodes)delete next[t.id];
    for(const t of nodes)if(t.path===path)next[t.id]=t.maxRank;
    const sum=obj=>Object.values(obj).reduce((a,b)=>a+b,0);
    if(sum(next)!==sum(ranks))continue;
    const checked=legal(next);
    if(talentSignature(checked)===talentSignature(next)){ranks=checked;locks.add(id)}
  }
  if(!ready(ranks))throw Error("技能尚未解鎖或武器、專精不符，請重新選技。");
  const priority=id=>!id?0:id===p.focus?4:id===p.deity?3:ids.includes(id)?2:0;
  const advanced=ctx.activeAdvancedTalents(c,[c.spec,c.secondarySpec].filter(Number.isInteger));
  const receivers=Object.values(reg).filter(t=>priority(t.mod?.skill)&&
    (t.job===c.job||ctx.lineage(c.job).includes(t.job))&&(!t.advanced||advanced.has(t)))
    .filter(t=>!attackPathMode(mode)||!leftAttackPath(reg,t))
    .sort((a,b)=>priority(b.mod.skill)-priority(a.mod.skill)||a.row-b.row);
  let changed=Object.keys(ranks).reduce((n,k)=>n+Math.max(0,ranks[k]-(c.talents[k]||0)),0),checks=0;
  outer:for(const to of receivers){
    while((ranks[to.id]||0)<to.maxRank){
      let found=false;
      const donors=Object.keys(ranks).map(k=>reg[k]).filter(t=>t?.job===to.job&&t.mod?.skill&&!t.learn&&
        !locks.has(t.mod.skill)&&!priority(t.mod.skill))
        .sort((a,b)=>priority(a.mod.skill)-priority(b.mod.skill)||b.row-a.row);
      for(const from of [null,...donors]){
        if(++checks>48||changed>=12)break outer;
        const next={...ranks};
        if(from&&!--next[from.id])delete next[from.id];
        if(!ctx.canRankTalent(to,c.job,c.jobLevel,next,sel))continue;
        next[to.id]=(next[to.id]||0)+1;
        const checked=legal(next);
        if(Object.entries(next).some(([id,n])=>checked[id]!==n))continue;
        ranks=checked;changed++;found=true;break;
      }
      if(!found)break;
    }
  }
  if(changed){if(!ready(ranks))throw Error("天賦調整後技能不可用，已取消。");c.talents=ranks;}
  return changed;
}
export function prepareSkillPlan(ctx,c,p,rec,manual){
  const job=resolveLoadoutJobId(c),mode=rec?.jobId===job?rec.mode:ctx.mode,requestedDeity=p.deity;
  const keepDeity=fallback=>p.skills?.includes(requestedDeity)&&ctx.flowSkills(c).get(requestedDeity)?.deity?requestedDeity:fallback;
  // Do not re-rank a complete, already legal measured tree using legacy skill lists.
  if(!manual&&rec?.jobId===job&&ctx.flowSkills&&ctx.talentsRegistry&&ctx.validateTalents&&ctx.talentSelection){
    const key=job+"/"+mode,stage=rec.raidStage||p.stage||"abyss_03";
    const suffix=mode==="raid"?"/"+stage+(job==="assassin_cross"&&raidHands(c)===1?"/dual":""):"";
    const preserved=professorAbyssPriorChoice(key,rec.raidStage||p.stage,rec,p);
    const row=preserved?.row||(rec.manualPick?measuredChoices(key,stage).find(x=>sameSkills(p,x.row))?.row:VERIFIED_LOADOUTS[key+suffix]);
    if(row&&sameSkills(p,row)&&rec.skill===row.focus&&rec.deity===row.deity&&
       talentSignature(c.talents)===talentSignature(row.talents)){
      const active=ctx.flowSkills(c),sel=ctx.talentSelection(c,[c.spec,c.secondarySpec].filter(Number.isInteger));
      const legal=ctx.validateTalents(Object.entries(c.talents),c.job,c.jobLevel,sel);
      if(talentSignature(legal)===talentSignature(row.talents)&&active.get(row.focus)?.deity&&
        waveSkillLimit(p.skills)&&p.skills.every(id=>active.has(id)&&compatibleWaveSkill(ctx,row.focus,id))&&
        [...active].every(([id,info])=>!info.starting||p.skills.includes(id)))return {n:0,record(){}};
    }
  }
  if(attackPathMode(mode)&&rec?.jobId===job&&ctx.skillRegistry){
    const entry=LOADOUT_JOBS.find(j=>j.id===job);
    const base=mode==="raid"?raidVariant(entry,job==="assassin_cross"&&raidHands(c)===1?1:0).modes.raid:entry.modes.clear;
    if(base){
      const next=compatibleWaveKit(ctx,c,job,mode,{...base,skill:p.focus||base.skill,skillIds:p.skills||base.skillIds},true);
      Object.assign(p,{skills:next.skillIds,slots5:next.slots5,focus:next.skill,deity:next.deity});p.deity=keepDeity(p.deity);
    }
  }
  if(mode==="raid"&&rec?.jobId===job){
    const base=raidVariant(LOADOUT_JOBS.find(j=>j.id===job),job==="assassin_cross"&&raidHands(c)===1?1:0).modes.raid;
    const allowed=raidFocusIds(job).filter(id=>job!=="assassin_cross"||id===(raidHands(c)===1?"venom_knife":"advanced_create_poison"));if(rec.manualPick&&rec.skill&&(rec.skill==="auto_counter"||dummyRanks[job+"/clear"]?.some(r=>r[0]===rec.skill)))allowed.push(rec.skill);
    const id=[p.focus,p.deity,...allowed].find(k=>allowed.includes(k)&&p.skills.includes(k)&&ctx.flowSkills(c).get(k)?.deity);
    if(!id)throw Error("請重新套用特殊副本推圖流，解鎖範圍技能「"+base.slots5[0].split("（")[0]+"」。");
    p.focus=id;p.deity=keepDeity(id);
  }
  if(mode==="boss"&&rec?.jobId===job){
    const ids=bossFocusIds(job);
    if((!ids.includes(p.focus)&&!skillPower(ctx,p.focus))||!p.skills.includes(p.focus)||!ctx.flowSkills(c).get(p.focus)?.deity)
      throw Error("請重新套用極限打王 MVP 流或選擇有單王傷害紀錄的主攻。");
    p.deity=keepDeity(p.focus);
  }
  const clearKit=mode==="raid"&&rec?.manualPick&&rec.skill===p.focus&&dummyRanks[job+"/clear"]?.some(r=>r[0]===p.focus);
  const n=fitSkillTree(ctx,c,{...p,mode:clearKit?"clear":mode});
  const report={moved:0};
  if(manual)waveTalentReview(ctx,c,mode,p,ctx.waveHistory,true,report);
  return {n:n+report.moved,record(){
    if(!trainingLearningEnabled()||!manual||!dummyRanks[job+"/"+mode])return;
    const key=skillMemoryKey(c,job,mode,job==="assassin_cross"&&raidHands(c)===1);
    const prev=readSkillMemory(ctx.storage,key),row={skills:p.skills.slice(0,5),focus:p.focus,deity:p.deity};
    ctx.storage.setItem(key,JSON.stringify([row,...prev.slice(0,7)]));
  }};
}
const raidReserves={
  lord_knight:["advanced_berserk","endure"],paladin:["advanced_martyr","hp_recovery"],
  sniper:["beast_strafing","concentration"],high_priest:["advanced_lex_aeterna","blessing"],
  champion:["advanced_investigate","blessing"],assassin_cross:["advanced_soul_rend","hiding"],
  stalker:["advanced_preserve","hiding"],whitesmith:["advanced_cart_termination","crazy_uproar"],
  ninja:["shuriken","mirror_image"]
};
export function bindKit(ctx,c,spec,job,mode){
  spec=compatibleWaveKit(ctx,c,job,mode,spec,false);
  const order=[...new Set([spec.skill,...spec.skillIds])],slotAffixes={},inactiveAffixes=[];
  for(const [slot,ids] of Object.entries(spec.gear)){
    if(!ids.length||slot==="shield"&&spec.twoHand)continue;
    const pool=nativeAffixPool(ctx,ids[0],c.job,4);
    slotAffixes[slot]=order.filter(id=>pool.includes(id)).slice(0,1);
    if(!slotAffixes[slot].length){
      if(!pool.length)throw Error((SLOT_LABELS[slot]||slot)+"沒有符合技能的合法詞條。");
      // Upstream pools omit certain later skills entirely. Do not fabricate
      // a roll or force a mismatched skill into the module. Keep a legal
      // inactive affix (basic attack preferred) and the +4% cooldown.
      slotAffixes[slot]=[pool.includes("basic")?"basic":pool.find(id=>slotSkills(spec,slot).includes(id))||pool[0]];
      inactiveAffixes.push(slot);
    }
  }
  if(spec.verifiedGear){
    for(const [slot,it] of Object.entries(spec.verifiedGear)){
      const pool=nativeAffixPool(ctx,it.id,c.job,4);
      if(!pool.includes(it.affix))throw Error("已驗證詞條不符合目前上游規則");
      slotAffixes[slot]=[it.affix];
    }
    inactiveAffixes.splice(0,inactiveAffixes.length,...Object.entries(spec.verifiedGear).filter(([,it])=>it.inactive).map(([slot])=>slot));
  }
  const bound={...spec,slotAffixes,inactiveAffixes,gearSkill:slotAffixes.weapon[0],weaponSkills:slotAffixes.weapon,
    gearSkills:slotAffixes.armor,calibration:{samples:0,...spec.calibration,tuned:{}}};
  return alignFocusJewels(ctx,c,bound,mode);

}
function verifyKit(ctx,c,spec){
  const errors=[];
  if(resolveLoadoutJobId(c)==="sniper"&&(!sniperBow(ctx,c.inventory?.find(i=>i.uid===c.equipped?.weapon)?.itemId)||c.equipped?.shield))errors.push("神射手僅允許弓");
  const choices=ctx.flowSkills(c);
  if([...choices].some(([id,info])=>info.starting&&!spec.skillIds.includes(id)))errors.push("原生開場技能未納入技能組");
  if(!spec.bossKit&&spec.skill==="finger_offensive"&&!c.talents?.["monk.0.s2bf"])errors.push("死亡之指（彈指神通範圍）");
  if(!spec.bossKit&&spec.skill==="arrow_vulcan"&&!c.talents?.["bard.0.s1bf"])errors.push("盛大終章（奧義箭亂舞範圍）");
  if(spec.skill!==spec.deity||!spec.skillIds.includes(spec.skill)||!choices.get(spec.skill)?.deity||
     !waveSkillLimit(spec.skillIds)||spec.skillIds.some(x=>!choices.has(x)||!compatibleWaveSkill(ctx,spec.skill,x)))errors.push("技能與天賦");
  for(const [slot,[id]] of Object.entries(spec.slotAffixes)){
    const item=c.inventory.find(it=>it.uid===c.equipped[slot]),label=SLOT_LABELS[slot]||slot;
    if(!item||item.tier!==4||item.quality!==5||!spec.verifiedGear&&!item.affixes.some(a=>a.stat==="cd"&&a.value>=.04)||
       !item.affixes.some(a=>affixId(a)===id&&a.value>=.2)||!nativeAffixPool(ctx,item.itemId,c.job,4).includes(id))errors.push(label+"詞條");
    if(!item)continue;
    if(item.cards?.length!==spec.cards[slot].length||item.cards.some(k=>!k||ctx.cardsRegistry[k]?.compound!==expectedCardCompound(ctx,slot,item)))errors.push(label+"卡片");
    const n=ctx.jewelHoles(item.tier,item.quality);
    if(Array.from({length:n},(_,i)=>item.jewels?.[i]).some((k,i)=>{
      const want=spec.gemTrial?.slot===slot&&spec.gemTrial.i===i?spec.gemTrial.key:spec.testedJewels?.[slot]?.[i];
      return !k?.endsWith(".4")||!ctx.parseJewel(k)||(/^[ry]\./.test(want)||/^[ry]\./.test(k))&&k!==want;
    }))errors.push(label+"寶石");
  }
  if(errors.length)throw Error("技能組條件未滿足，取消套用："+errors.join("、"));
}
function clearChoices(job,base){
  const ids=base.alternatives?.filter(id=>id!=="advanced_spiral"&&id!=="advanced_investigate").slice(0,3)||[base.skill];
  if(job==="lord_knight"&&!ids.includes("auto_counter"))ids.splice(1,0,"auto_counter");
  return ids.slice(0,3);
}
function clearForm(ctx,c,job,spec,actual){
  const key=job.id+"/clear",pick=ctx.skillChoices?.[key]||"";
  const base=rankedFlow({...ctx,kitProbe:true,legacyRanking:ctx.legacyRanking||!!pick,skillChoices:{},extraChoices:{}},c,job,"clear",spec,actual);
  const list=clearChoices(job.id,base);
  // Preserve legal guide-listed skills in the self-selected menu even if the
  // historical ranking omitted them (Taekwon kicks / Ninja mirror image).
  const pool=[...new Set([...base.skillIds,...(spec.skillIds||[]),...list,...(classSkills[key]||[]),...firstSupport])];
  const options=ctx.flowSkills(c);
  const names=x=>ctx.skillName?.(x)||SKILL_ZH[x]||x;
  const skills=base.skillIds.slice();
  let id=list[0]||base.skill;
  const custom=ctx.raidCustom?.[key];
  if(pick==="custom"){
    if(custom){skills.splice(0,skills.length,...custom.skills);id=custom.focus}
  }else if(pick){
    const n=Number(pick.slice(-1))-1;
    id=list[n]||base.skill;
    if(!skills.includes(id))skills[skills.findLastIndex(x=>x!==base.gearSkill&&ctx.skillRegistry[x]?.type!=="buff")]=id;
    if(!list[n]){
      if(job.id==="champion")skills[skills.indexOf("advanced_investigate")]="blessing";
      else if(job.id==="lord_knight")skills[skills.indexOf("advanced_spiral")]="endure";
      else if(job.id==="whitesmith")skills[skills.indexOf("advanced_weapon_refine")]="crazy_uproar";
      else if(job.id==="assassin_cross")skills[skills.indexOf(n===1?"hiding":"cloaking")]="shadowstep";
      else if(job.id==="professor")skills.unshift(skills.splice(skills.indexOf("advanced_memorize"),1)[0]);
    }
  }
  if(actual&&(!list.includes(id)||!options.get(id)?.deity||!waveSkillLimit(skills)||!skills.includes(id)||skills.some(x=>!options.has(x))))
    throw Error("通關技能組尚未解鎖或武器不符，已保留原配置。");
  if(pick==="custom")skills.unshift(skills.splice(skills.indexOf(id),1)[0]);
  return {...base,skill:id,deity:id,skillIds:skills,slots5:skills.map(names),manualPick:!!pick,lockedVenom:false,
    alternatives:list,extras:[],raidMenu:{pick,pool:pool.filter(x=>options.has(x)),clear:base.skill,other:base.skill},
    calibration:{samples:0,tuned:{},top:id,skillReason:(pick==="custom"?"自訂推圖五招":"通關推圖")+" · "+names(id)}};
}
function useClearTree(ctx,job,mode){
  const selected=ctx.skillChoices?.[job.id+"/raid"];
  return !job.modes[mode]?.verifiedTalents&&mode==="raid"&&(verifiedRow(ctx,job,mode,job.modes[mode])?.treeMode==="clear"||selected==="clear-kit"||job.id==="champion"&&(selected==="second"||selected==="custom"&&ctx.raidCustom?.["champion/raid"]?.focus==="finger_offensive"));
}
function raidKit(ctx,c,job,base,actual){
  const key=job.id+"/raid",pick=ctx.skillChoices?.[key]||"";
  const choices=actual?ctx.flowSkills(c):null;
  const name=id=>ctx.skillName?.(id)||SKILL_ZH[id]||id;
  const wide=raidFocusIds(job.id).filter(id=>base.skillIds.includes(id)||ctx.flowSkills(c).get(id)?.deity&&job.id!=="assassin_cross");
  if(job.id==="champion")wide.push("finger_offensive");
  if(["clown","gypsy"].includes(job.id))wide.push("arrow_vulcan");
  const other=wide[1]||wide[0];
  const [out,sub]=raidReserves[job.id]||[];
  const second=job.id==="champion"?job.modes.clear.skillIds.slice():base.skillIds.slice();
  if(sub&&!second.includes(sub)){const i=second.indexOf(out)>=0?second.indexOf(out):second.indexOf("cloaking");if(i>=0)second[i]=sub;}
  else if(other===wide[0]){
    // Keep all five legal skills when there is no other unlocked support.
    const support=job.id==="professor"?"advanced_memorize":"kaizel";
    second.splice(1,0,second.splice(second.indexOf(support),1)[0]);
  }
  // A raid must not inherit the separate two-handed clear selection.
  const clearCtx=job.id==="lord_knight"&&ctx.skillChoices?.["lord_knight/clear"]==="spear"
    ?{...ctx,skillChoices:{...ctx.skillChoices,"lord_knight/clear":""}}
    :{...ctx,skillChoices:ctx.skillChoices||{}};
  const copied=pick==="clear-kit"&&ctx.gearRules&&ctx.storage?learnFlow(clearCtx,c,job,"clear",selectedHistory(clearCtx,c,job.id,"clear")):job.modes.clear;
  const clear=rankedFlow(clearCtx,c,job,"clear",copied,actual&&pick==="clear-kit");
  const available=ctx.flowSkills(c);
  const pool=[...new Set([...base.skillIds,...second,...(job.id==="champion"?job.modes.clear.skillIds:[]),...firstSupport].filter(id=>base.skillIds.includes(id)||second.includes(id)||available.has(id)))];
  const custom=ctx.raidCustom?.[key]||{};
  let skills=base.skillIds.slice(),id=wide[0],detail="大範圍清群";
  if(pick==="clear-kit"){
    skills=clear.skillIds.slice();id=clear.skill;detail="沿用通關五招、專注、神祈與天賦";
  }else if(pick==="second"){
    skills=second.slice();id=other;
    detail=sub?"支援 · "+name(sub):other!==wide[0]?"範圍替代":"支援優先 · "+name(skills[1])+"、冷卻優先";
  }else if(pick==="custom"){
    skills=(custom.skills||skills).slice();id=custom.focus||wide[0];detail="手動自訂";
    if(id==="finger_offensive"&&!skills.includes(id))skills[0]=id;
    if(actual&&(!skills.includes(id)||!wide.includes(id)||skills.some(x=>!available.has(x))))throw Error("請重新確認自訂範圍主攻與副技能。");
  }
  if(!skills.includes(id)&&pick!=="custom"){if(skills.length>=5)skills.pop();skills.unshift(id);}
  if(actual&&(!waveSkillLimit(skills)||skills.some(k=>!choices.has(k))||!choices.get(id)?.deity))
    throw Error("所選五招或神祈尚未解鎖，請確認職業等級、武器與天賦。");
  if(pick!=="clear-kit"&&skills.includes(id))skills.unshift(skills.splice(skills.indexOf(id),1)[0]);
  const gems={...base.testedJewels};
  for(const slot of ["weapon","shield","acc1","acc2"]){
    const pair=gems[slot];
    if(!pair?.every(k=>/^[ry]\./.test(k)))continue;
    const area=ctx.skillJewels?.lookup(id)?.utils?.includes("area")&&!(pick==="second"&&other===wide[0]&&!sub);
    gems[slot]=pair.map(k=>k.replace("."+base.skill+".","."+id+".").replace(".area.",area?".area.":".haste."));
  }
  return {skill:id,deity:id,skillIds:skills,slots5:skills.map(name),testedJewels:gems,extras:[],alternatives:wide,
    manualPick:!!pick,cooldownOnly:pick==="second"&&other===wide[0]&&!sub,raidMenu:{pick,clear:clear.skill,pool,other,sub},calibration:{samples:0,tuned:{},top:id,skillReason:detail+" · "+name(id)}};
}
function raidMenuHtml(ctx,key,m,name){
  const {pick,clear,pool,other,sub}=m.raidMenu;
  const option=(value,label,current)=>'<option value="'+esc(value)+'" '+(value===current?'selected':'')+'>'+label+'</option>';
  const select=(attr,html)=>'<select '+attr+' style="width:100%;min-height:44px;font-size:16px;background:white;color:#132643">'+html+'</select>';
  const label=(m.bossKit?"極限打王 MVP":key.endsWith("/clear")?"通關推圖":"特殊副本")+"技能組 · 專注與 Lv20 神祈連動";
  const choices=measuredChoices(key,ctx.raidStage||ctx.flowStage);
  const title=row=>row.focusName?esc(skillNameWithAttribute(row.focus,row.focusName)):name(row.focus);
  const items=m.bossKit&&choices.length?[["",title(VERIFIED_LOADOUTS[key])+"（預設）"],...choices.map(x=>[x.value,title(x.row)+"（可選方案）"]),["custom","自訂五招"]]:m.bossKit?[...["","ai2","ai3"].map((v,i)=>[v,"AI "+["①","②","③"][i]+" · "+(m.alternatives[i]?name(m.alternatives[i]):"無其他單王傷害紀錄")]),["custom","自訂五招"]]:key.endsWith("/clear")?[...["","ai2","ai3"].map((v,i)=>[v,"AI "+["①","②","③"][i]+" · "+name(m.alternatives[i]||clear)+(m.alternatives[i]?"":key.startsWith("assassin_cross")?(i===1?" · 暗影步＋偽裝":" · 暗影步＋隱匿"):" · 支援優先")]),["custom","自訂五招"]]:[["","AI ① · "+name(m.alternatives[0])],...(choices.some(x=>x.value==="tiger")?[]:[["second","AI ② · "+name(other)+(sub?" ＋ "+name(sub):other===m.alternatives[0]?" · 支援與冷卻":"")]]),...(key==="assassin_cross/raid"?[]:choices.length?choices.map(x=>[x.value,(x.value==="clear-kit"?"沿用通關推圖 · ":"備選 · ")+title(x.row)+"（本關完整方案）"]):[["clear-kit","沿用通關五招 · "+name(clear)]]),["custom","自訂五招"]];
  if(key.startsWith("lord_knight/")){
    const alt=choices.find(x=>x.row.weaponPlan);
    if(alt&&!items.some(([value])=>value===alt.value))items.splice(1,0,[alt.value,title(alt.row)]);
    for(const item of items){
      const row=choices.find(x=>x.value===item[0])?.row;
      if(!item[0]||row){
        const sword=row?!!row.gear.shield:!m.bossKit;
        const main=VERIFIED_LOADOUTS[key+(key.endsWith("/raid")?"/"+(ctx.raidStage||ctx.flowStage||"abyss_03"):"")];
        item[1]=(!item[0]?"⭐ 主要方案 · ":"備選 · ")+(sword?"劍盾 · 妖劍 弒光":"雙手槍 · 妖怪的槍")+" · "+(row?title(row):main?title(main):item[1])+(item[0]==="clear-kit"?"（沿用通關）":"");
      }
    }
  }
  return '<div class="lm-meta"><label>'+label+select('data-skill-choice="'+esc(key)+'"',items.map(([v,t],i)=>m.bossKit&&!choices.length&&v!=="custom"&&i<3&&!m.alternatives[i]?'<option disabled>'+t+'</option>':option(v,t,pick)).join(""))+'</label>'+
    (pick==="custom"?m.skillIds.map((id,i)=>'<label>'+(i?"副技能 "+i:m.bossKit?"單王主攻":"範圍主攻")+select('data-raid-slot="'+i+'" data-kit="'+esc(key)+'"',(i?pool.filter(x=>x!==m.skill):m.alternatives).map(x=>option(x,name(x),id)).join(""))+'</label>').join(""):"")+
    esc(m.calibration.skillReason)+' · 一鍵套用後生效</div>';
}

// Measured Lv20 single-boss DPS, regardless of skill geometry.
const bossDamage={"lord_knight":[["advanced_spiral",384005],["pierce",349377]],"paladin":[["holy_cross",481589],["advanced_martyr",103144],["advanced_pressure",2128]],"high_wizard":[["advanced_napalm_vulcan",332840],["advanced_gravity",39811],["meteor_storm",22919],["advanced_ganbantein",5683]],"professor":[["advanced_soul_burn",466843],["earth_spike",106578],["advanced_mind_breaker",48257]],"sniper":[["beast_strafing",2830841],["advanced_falcon_assault",249604],["advanced_sharpshot",178702]],"clown":[["arrow_vulcan",1525484],["advanced_tarot",4057],["advanced_marionette",1432]],"gypsy":[["arrow_vulcan",1452641],["advanced_tarot",5349],["advanced_marionette",1432]],"high_priest":[["magnus_exorcismus",369359],["advanced_lex_aeterna",18237],["benedictio",4022]],"champion":[["advanced_investigate",181273],["asura_strike",113409],["advanced_palm_strike",63974]],"assassin_cross":[["sonic_blow",669173],["advanced_create_poison",78461],["advanced_soul_rend",78147]],"stalker":[["back_stab",744416],["advanced_strip_armor",104273],["advanced_close_confine",26988]],"whitesmith":[["advanced_cart_termination",302521],["axe_tornado",29858]],"creator":[["advanced_acid_bomb",244972],["advanced_cultivation",116072],["acid_terror",67694]],"star_gladiator":[["warmth_sun",343647],["falling_star",342653],["solar_burst",101169]],"soul_linker":[["esma",265537],["estun",187303],["estin",102988]],"ninja":[["kunai",202546],["huuma",67557],["shuriken",48380],["lightning_strike",859],["flaming_petals",328]],"gunslinger":[["rapid_shower",42081],["tracking",30076],["triple_action",21623],["spread_attack",6285],["ground_drift",4310],["desperado",3674]]};
export function bossFocusIds(job){
  return [...new Set([...(bossDamage[job]||[]).map(([id])=>id),...(VERIFIED_LOADOUTS[job+"/boss"]?[VERIFIED_LOADOUTS[job+"/boss"].focus]:[])])];
}
function bossKit(ctx,c,job,spec,actual){
  const key=job.id+"/boss",pick=ctx.skillChoices?.[key]||"";
  const options=ctx.flowSkills(c),rank=bossDamage[job.id];
  const main=bossFocusIds(job.id);
  const custom=pick==="custom"?ctx.raidCustom?.[key]:null;
  const id=custom?.focus||main[pick==="ai2"?1:pick==="ai3"?2:0];
  if(!id||!main.includes(id))throw Error("沒有這個技能的單王傷害紀錄，請重新選擇。");
  const base=job.modes.boss;
  const support=[...firstSupport].filter(x=>options.has(x));
  const pool=[...new Set([...main,...classSkills[key],...support,...(job.id==="ninja"?["mirror_image"]:[]),...(VERIFIED_LOADOUTS[key]?.skills||[]),...options.keys()])];
  const defaults=base.skillIds.filter(x=>pool.includes(x));
  const skills=custom?.skills?.slice()||[...new Set([...defaults,...main,...pool])].slice(0,5);
  if(!skills.includes(id)&&!custom){
    // Retain at least one skill that can roll on the equipped weapon.
    const legal=ctx.gearRules?.pool(spec.gear.weapon[0],c.job,4)||[];
    let i=skills.findLastIndex(x=>!legal.includes(x)&&ctx.skillRegistry[x]?.type!=="buff");
    if(i<0)i=skills.findLastIndex(x=>!legal.includes(x));
    skills[i<0?4:i]=id;
  }
  if(!skills.includes(id)||!waveSkillLimit(skills)||skills.some(x=>!pool.includes(x)))throw Error("請確認 MVP 技能組的五招。");
  if(actual&&(!options.get(id)?.deity||skills.some(x=>!options.has(x))))throw Error("MVP 技能或神祈尚未解鎖，請檢查武器、天賦與 Job 等級。");
  skills.unshift(skills.splice(skills.indexOf(id),1)[0]);
  const name=x=>ctx.skillName?.(x)||SKILL_ZH[x]||x;
  return {...spec,skill:id,deity:id,skillIds:skills,slots5:skills.map(name),manualPick:!!pick,
    bossKit:true,cooldownOnly:true,alternatives:main,extras:[],raidMenu:{pick,pool:pool.filter(x=>main.includes(x)||options.has(x)),rank},
    calibration:{...spec.calibration,samples:spec.calibration?.samples||0,tuned:{},top:id,
      skillReason:name(id)+" · Lv20 神祈單王木樁 DPS "+(rank.find(x=>x[0]===id)?.[1]??0).toLocaleString("zh-TW")}};
}

function rawRankedFlow(ctx,c,job,mode,spec,actual=false){
  if(!c||!ctx.flowSkills||!ctx.skillRegistry||!spec)return spec;
  if(mode==="boss"&&bossDamage[job.id])return bossKit(ctx,c,job,spec,actual);
  if(mode==="clear"&&!ctx.kitProbe&&ctx.gearRules&&ctx.skillChoices)return clearForm(ctx,c,job,spec,actual);
  const dual=!!venomSpec(spec),key=job.id+"/"+mode;
  const poolKey=dual&&mode==="raid"?job.id+"/dual":key;
  if(mode==="raid"){
    const base=dual?job.raidDual.spec:job.modes.raid;
    const key=job.id+"/raid";
    if(ctx.skillChoices?.[key]&&job.modes.clear){
      const kit=raidKit(ctx,c,job,base,actual);
      return {...spec,...kit,calibration:{...spec.calibration,...kit.calibration}};
    }
    const allowed=actual?ctx.flowSkills(c):null;
    const ids=raidFocusIds(job.id).filter(id=>base.skillIds.includes(id)&&(!allowed||allowed.get(id)?.deity));
    const choice=ctx.skillChoices?.[key];
    const id=choice&&ids.includes(choice)?choice:ids.includes(spec.skill)?spec.skill:ids[0];
    if(!id)throw Error("特殊副本的範圍主攻尚未解鎖，請先確認天賦與等級。");
    const next=areaReview({...job,modes:{raid:base}},spec);
    const ordered=next.skillIds.map((_,i)=>i).sort((a,b)=>Number(next.skillIds[b]===id)-Number(next.skillIds[a]===id));
    const gems={...next.testedJewels};
    if(id!==next.skill)for(const slot of ["weapon","shield","acc1","acc2"]){
      if(gems[slot]?.every(x=>x.split(".")[1]===next.skill))gems[slot]=gems[slot].map(x=>x.replace("."+next.skill+".","."+id+"."));
    }
    const menu=!actual&&job.modes.clear?raidKit(ctx,c,job,base,false).raidMenu:undefined;
    return {...next,raidMenu:menu,skill:id,deity:id,skillIds:ordered.map(i=>next.skillIds[i]),slots5:ordered.map(i=>next.slots5[i]),
      testedJewels:gems,alternatives:ids,extras:[],manualPick:!!choice&&choice===id,
      calibration:{samples:0,tuned:{},...next.calibration,top:id,skillReason:"特殊副本 · 範圍清群，專注與 Lv20 神祈同步"}};
  }
  const rows=dummyRanks[poolKey];
  spec=classAffixes(job.id,mode,spec);
  const allowed=classSkills[poolKey]||[];
  if(job.id==="assassin_cross"&&(mode==="clear"||poolKey==="assassin_cross/dual")){
    return {...spec,skillIds:venomFive.slice(),slots5:["塗毒","進階・致命塗毒","隱匿","偽裝","毒刃"],skill:"venom_knife",deity:"venom_knife",lockedVenom:true,manualPick:false,
      calibration:{samples:0,tuned:{},...spec.calibration,top:"venom_knife",skillReason:"雙刀毒刃 · 五招固定"}};
  }
  if(!rows)return spec;
  const choices=actual?ctx.flowSkills(c):null;
  const old=!trainingLearningEnabled()?[]:readSkillMemory(ctx.weaponStore??ctx.storage??globalThis.localStorage,skillMemoryKey(c,job.id,mode,dual));
  const weight=id=>old.reduce((n,v,i)=>n+(v.focus===id||v.deity===id?2:v.skills.includes(id)?1:0)/(i+1),0);
  const score=([id,dps])=>dps*(1+Math.min(.25,weight(id)*.06)+Math.min(.15,Math.max(0,Number(spec.calibration?.shares?.[id])||0)*.15));
  const pool=rows.filter(([id])=>!choices||choices.get(id)?.deity).sort((a,b)=>score(b)-score(a)).map(([id])=>id);
  // Creator's published clear preset focuses Acid Demonstration. The old dummy
  // ranking preferred Acid Terror and silently changed the stat family to STR.
  // Keep both alternatives available, but align the automatic default with the guide.
  if(job.id==="creator"&&mode==="clear"&&pool.includes("advanced_acid_bomb"))
    pool.unshift(pool.splice(pool.indexOf("advanced_acid_bomb"),1)[0]);
  const choice=ctx.skillChoices?.[key];
  if(choice&&actual&&!pool.includes(choice))throw Error("所選技能與目前天賦或武器不符，請改選其他技能。");
  if(!pool.length)throw Error("目前沒有符合流派的已解鎖輸出技能，請先確認職業等級和武器。");
  const focus=pool.includes(choice)?choice:pool[0],slots=spec.skillIds.filter(id=>(allowed.includes(id)||firstSupport.has(id))&&(!choices||choices.has(id)));
  const replace=id=>{
    if(slots.includes(id))return;
    if(slots.length<5){slots.push(id);return}
    let index=slots.findIndex(x=>choices&&!choices.has(x));
    if(index<0)index=slots.findIndex(x=>x===spec.skill&&x!==spec.gearSkill);
    if(index<0)index=slots.findLastIndex(x=>x!==spec.gearSkill&&ctx.skillRegistry[x]?.type!=="buff");
    slots[index<0?slots.length-1:index]=id;
  };
  replace(focus);
  for(const id of [spec.gearSkill,...pool,...allowed,...(["star_gladiator","soul_linker"].includes(job.id)?["sprint"]:[])])if(slots.length<5&&(allowed.includes(id)||firstSupport.has(id))&&!slots.includes(id)&&(!choices||choices.has(id)))slots.push(id);
  const extras=(benchExtras[dual&&mode==="raid"?job.id+"/dual":key]||[]).filter(id=>!slots.includes(id)&&(!choices||choices.has(id)));
  const bonus=ctx.extraChoices?.[key];
  if(actual&&bonus&&!slots.includes(bonus)&&!extras.includes(bonus))throw Error("副技能尚未解鎖，請重新選擇。");
  const learned=extras.find(id=>old.filter(v=>v.skills.includes(id)).length>=2);
  const second=extras.includes(bonus)?bonus:learned;
  const slot=slots.findLastIndex(id=>id!==focus&&id!==spec.gearSkill&&ctx.skillRegistry[id]?.type!=="buff");
  if(second&&slot>=0&&!slots.includes(second))slots[slot]=second;
  const name=id=>ctx.skillName?.(id)||SKILL_ZH[id]||id;
  const reason=(slots.length<5?"可用 "+slots.length+" 招 · ":"")+(choice?"手選":old.length?"木樁與雷基手選紀錄":"木樁推薦")+" · "+name(focus)+(second&&slot>=0?" · "+(bonus?"手選":"依偏好")+"副技能 "+name(second):"");
  return {...spec,skill:focus,deity:focus,skillIds:slots,slots5:slots.map((x,i)=>x===spec.skillIds[i]?spec.slots5[i]:name(x)),
    alternatives:pool.slice(0,4),extras:slot>=0?[...new Set([...(extras.includes(bonus)?[bonus]:[]),...extras])].slice(0,3):[],manualPick:!!(choice||bonus),calibration:{samples:0,tuned:{},...spec.calibration,top:focus,skillReason:reason}};
}

// Fully equipped verified presets replace bare-skill rankings only for the
// automatic choice. Explicit legacy options, locked weapons and manual skills
// still take their original paths. The reference is shared with builds.html.
function petReferenceKey(ctx,job,mode,spec){
  if(!job?.id)return null;
  const key=job.id+"/"+mode, stage=mode==="raid"?"/"+(ctx.raidStage||ctx.flowStage||"abyss_03"):"";
  const selected=measuredSelection(ctx,key)?.row;if(selected){const pair=Object.entries(VERIFIED_ALTERNATIVES).find(([,r])=>r===selected)??Object.entries(VERIFIED_LOADOUTS).find(([,r])=>r===selected);if(pair)return pair[0];}
  return key+stage+(mode==="raid"&&job.id==="assassin_cross"&&venomSpec(spec)?"/dual":"");
}
function verifiedReference(ctx,job,mode,spec){
  const key=job.id+"/"+mode;
  const choice=!ctx.legacyRanking&&measuredSelection(ctx,key);
  if(choice)return choice.row;
  if(ctx.legacyRanking||ctx.skillChoices?.[key]||ctx.extraChoices?.[key])return null;
  const stage=mode==="raid"?"/"+(ctx.raidStage||ctx.flowStage||"abyss_03"):"";
  const dual=mode==="raid"&&job.id==="assassin_cross"&&venomSpec(spec)?"/dual":"";
  return VERIFIED_LOADOUTS[key+stage+dual]||null;
}
function verifiedRow(ctx,job,mode,spec){
  const row=verifiedReference(ctx,job,mode,spec);
  if(!row)return null;
  // Only a validated flowWeapons choice from this very reference can
  // substitute a same-family weapon; arbitrary persisted plans cannot.
  const fixed=spec.verifiedGear===row.gear?spec.fixedWeapon:null;
  return (fixed?.weapon??row.gear.weapon.id)===spec.gear.weapon[0]&&
    (fixed?.shield??row.gear.shield?.id??null)===(spec.twoHand?null:spec.gear.shield?.[0]||null)?row:null;
}
// Only the full-roll evidence enables a replacement of the default kit's
// weapon family and talent tree. Older evidence retains its original behavior.
function exactVerifiedEquipment(hero,spec){
  const gear=spec.verifiedGear;
  if(!gear||Object.keys(hero.equipped||{}).filter(k=>hero.equipped[k]).length!==Object.keys(gear).length)return false;
  return Object.entries(gear).every(([slot,g])=>{
    const item=hero.inventory?.find(i=>i.uid===hero.equipped[slot]);
    return item?.itemId===g.id&&item.tier===4&&item.quality===5&&item.refine===10&&
      item.affixes?.length===g.roll.length+1&&item.affixes.some(a=>affixId(a)===g.affix&&a.value===.2)&&g.roll.every(r=>item.affixes.some(a=>a.stat===r.stat&&a.value===r.value))&&
      JSON.stringify(item.cards)===JSON.stringify(g.cards)&&JSON.stringify(item.jewels)===JSON.stringify(g.jewels);
  });
}
function exactVerifiedBuild(hero,spec,plan){
  if(!spec.verifiedGear||!spec.verifiedAttributes||!spec.verifiedTalents)return false;
  return exactVerifiedEquipment(hero,spec)&&
    ATTRS.every(k=>hero.stats?.[k]===spec.verifiedAttributes[k])&&
    talentSignature(hero.talents||{})===talentSignature(spec.verifiedTalents)&&
    (!plan||plan.focus===spec.skill&&plan.deity===spec.deity&&
      plan.skills?.length===spec.skillIds.length&&spec.skillIds.every(id=>plan.skills.includes(id)));
}
function describeVerifiedResult(hero,spec,plan){
  if(!spec.verifiedGear)return "";
  const exact=exactVerifiedBuild(hero,spec,plan);
  if(spec.verifiedBalanceRevision){spec.verifiedExact=false;return "v2.18 技能平衡已變更；舊數據僅為歷史參考。"+(spec.verifiedBalanceRevision.observation||"需雷基重新實戰驗證。")}
  if(spec.verifiedRollRevision){spec.verifiedExact=false;return "主屬與冷卻詞條修訂後尚未實戰；以下僅為修訂前歷史成績。"}
  if(exact&&spec.talentRevision)return "天賦修訂版已套用，尚未實戰";
  spec.verifiedExact=exact;
  if(exact&&spec.verifiedSummary?.startsWith("配石調整前"))return "已套用新版寶石，調整前戰績僅供參考";
  if(exact&&Object.values(spec.verifiedGear).some(g=>g.cards.some(id=>id===4175||id===4160)))return "已套用天津跨年祭換卡配置，原戰績為換卡前資料";
  if(exact&&spec.verifiedSpear)return "已套用雙手妖怪的槍，原步兵長矛與鏡盾戰績僅供參考";
  if(exact&&spec.verifiedSword)return "已套用妖劍 弒光，原水靈之刀戰績僅供參考";
  if(exact&&spec.verifiedHammerShield)return "已套用聖錘 十字星與聖耀之盾，原雙手斧戰績僅供參考";
  if(exact&&spec.verifiedGladius)return "已套用雙長柄短劍，原雙大馬士革短劍戰績僅供參考";
  if(exact&&spec.verifiedAccessoryChange)return "目前套裝與新版參考一致，戰績為飾品換卡前測試";
  if(exact&&spec.verifiedPreOsiris)return "目前完整套裝與新版參考一致；戰績為俄塞里斯綁定前測試";
  return exact?"目前完整套裝與實測參考一致":"目前為合法庫存替代或手動限制配置；參考實測數據不代表目前套裝";
}
function fullVerifiedEntry(ctx,job,mode,hero){
  if(!job?.modes?.[mode]||!hero||!ctx.talentsRegistry||!ctx.flowSkills)return job;
  const spec=job.modes[mode],row=verifiedReference(ctx,job,mode,spec);
  if(!row?.gear?.weapon?.roll)return job;
  // Weapon compatibility must be checked against a stable skill/affix kit.
  // A saved fixed choice must not silently revert the whole reference to
  // the obsolete LOADOUT_JOBS gear, talents or primary attributes.
  if(measuredSelection(ctx,job.id+"/"+mode)&&
     (ctx.pendingWeapons?.[weaponKey(hero,job.id,mode)]??savedWeapon(ctx,weaponKey(hero,job.id,mode)))!=="auto")return job;
  if(job.id==="sniper"&&(!sniperBow(ctx,row.gear.weapon.id)||row.gear.shield))throw Error("神射手弓配置尚未完成驗證");
  const gear=Object.fromEntries(Object.entries(row.gear).map(([slot,it])=>[slot,[it.id]]));
  const cards=Object.fromEntries(Object.entries(row.gear).map(([slot,it])=>[slot,it.cards.slice()]));
  const jewels=Object.fromEntries(Object.entries(row.gear).map(([slot,it])=>[slot,it.jewels.slice()]));
  const affixes=Object.fromEntries(Object.entries(row.gear).map(([slot,it])=>[slot,[it.affix]]));
  const treeNodes=Object.entries(row.talents).map(([id,rank])=>({node:ctx.talentsRegistry[id],rank}));
  if(treeNodes.some(x=>!x.node))return job;
  const first=ctx.lineage(hero.job)[0];
  const byJob=id=>treeNodes.filter(x=>x.node.job===id);
  const tree=id=>({specs:[...new Set(byJob(id).map(x=>x.node.branch))],
    nodes:byJob(id).map(({node,rank})=>[node.branch,node.row+1,node.col+1,rank])});
  const main=tree(hero.job),initial=tree(first);
  const next={...spec,gear,cards,testedJewels:jewels,skill:row.focus,deity:row.deity,
    skillIds:row.skills.slice(),slots5:row.skills.map(id=>row.skillNames?.[id]||ctx.skillName?.(id)||id),
    gearSkill:affixes.weapon[0],gearSkills:affixes.armor,weaponSkills:affixes.weapon,
    slotAffixes:affixes,inactiveAffixes:Object.entries(row.gear).filter(([,it])=>it.inactive).map(([slot])=>slot),
    twoHand:!row.gear.shield,primaryStats:row.primary.slice(),secondaryStats:row.secondary.slice(),
    requiredAffixes:[],verifiedDefault:true,talentRevision:row.talentRevision,verifiedRollRevision:row.rollRevision,verifiedBalanceRevision:row.balanceRevision,verifiedFocus:row.focus,verifiedSummary:row.summary,verifiedGear:row.gear,verifiedTalents:row.talents,
    verifiedAttributes:row.attributes,verifiedAttributes70:row.attributes70,verifiedSkillNames:row.skillNames,verifiedSpear:!!row.metrics?.beforeSpear,verifiedSword:!!row.metrics?.beforeSword,verifiedHammerShield:!!row.metrics?.beforeHammerShield,verifiedGladius:!!row.metrics?.beforeGladius,verifiedAccessoryChange:!!row.metrics?.beforeAccessoryChange,verifiedPreOsiris:!!row.metrics?.preOsirisBinding};
  return {...job,trees:{...job.trees,[mode]:main,[mode+"_first"]:initial},
    modes:{...job.modes,[mode]:next}};
}
// Generic gems of the same grade have the same effect regardless of
// which eligible socket holds them. Keep a tested reference's per-slot
// layout when the exact gems are already installed or in owned stock: no craft,
// no material consumption, and never disturb a player-locked item.
function restoreVerifiedGemPlacement(ctx,hero,job,mode,spec,history,stock){
  // An explicit review decision (including retaining an unknown/manual gem)
  // must not be undone by the no-history reference placement fallback.
  if(spec.gemTrial)return 0;
  const proof=spec.verifiedDefault&&!history?.n&&verifiedRow(ctx,job,mode,spec);
  if(!proof||proof.focus!==spec.skill||!ATTRS.every(k=>hero.stats?.[k]===proof.attributes[k]))return 0;
  const slots=Object.entries(proof.gear).map(([slot,it])=>[hero.inventory.find(x=>x.uid===hero.equipped[slot]),it]);
  if(Object.keys(hero.equipped).filter(k=>hero.equipped[k]).length!==slots.length||
     slots.some(([item,it])=>!item||item.locked||item.itemId!==it.id||JSON.stringify(item.cards)!==JSON.stringify(it.cards)))return 0;
  // Exchange the verified gems with already-owned stock, not crafted replacements.
  const delta=new Map();
  for(const [item,it] of slots){
    for(const key of item.jewels||[])if(key)delta.set(key,(delta.get(key)||0)+1);
    for(const key of it.jewels)if(key)delta.set(key,(delta.get(key)||0)-1);
  }
  if([...delta].some(([key,n])=>n&&(!stock||(stock[key]||0)+n<0)))return 0;
  for(const [key,n] of delta)if(n)stock[key]=(stock[key]||0)+n;
  let changed=0;
  for(const [item,it] of slots){
    if(JSON.stringify(item.jewels)===JSON.stringify(it.jewels))continue;
    item.jewels=it.jewels.slice();changed++;
  }
  return changed;
}
function verifiedRankedFlow(ctx,c,job,mode,spec,actual){
  const row=spec&&verifiedRow(ctx,job,mode,spec);
  if(!row)return null;
  const available=c&&ctx.flowSkills?.(c);
  if(actual&&(!available?.get(row.focus)?.deity||!row.skills.every(id=>available.has(id))))
    throw Error("經實戰驗證的技能尚未解鎖，請確認職業等級、天賦或另選合法技能組；已保留原配置。");
  let old=spec;
  if(!spec.verifiedGear&&c&&ctx.flowSkills&&ctx.skillRegistry){
    try{old=rawRankedFlow({...ctx,legacyRanking:true},c,job,mode,spec,false)}catch{}
  }
  const names=id=>row.skillNames?.[id]||ctx.skillName?.(id)||SKILL_ZH[id]||id;
  const gear={...spec.gear},cards={...spec.cards},testedJewels={...spec.testedJewels};
  const slotAffixes={},inactiveAffixes=[];
  for(const [slot,item] of Object.entries(row.gear)){
    const id=spec.fixedWeapon?.[slot]??item.id;
    gear[slot]=[id,...(gear[slot]||[]).filter(other=>other!==id)];
    slotAffixes[slot]=[item.affix];if(item.inactive)inactiveAffixes.push(slot);
    cards[slot]=item.cards.slice();
    testedJewels[slot]=item.jewels.slice();
  }
  const optionKey=job.id+"/"+mode,options=bossOptions.get(optionKey),choice=measuredSelection(ctx,optionKey);
  const selectedOption=!!choice;
  const alternatives=options?[VERIFIED_LOADOUTS[optionKey].focus,...options.map(x=>x.row.focus)]:[row.focus,...(old.alternatives||[]).slice(1)];
  const pool=[...new Set([...(old.raidMenu?.pool||[]),...row.skills,...(available?[...available.keys()]:[])])];
  const raidMenu={...old.raidMenu,pick:choice?.value||"",pool,clear:old.raidMenu?.clear||job.modes.clear.skill,other:old.raidMenu?.other||alternatives[1]||row.focus};
  return {...old,talentRevision:row.talentRevision,verifiedRollRevision:row.rollRevision,verifiedBalanceRevision:row.balanceRevision,gear,cards,testedJewels,skill:row.focus,deity:row.deity,skillIds:row.skills.slice(),
    gearSkill:slotAffixes.weapon[0],weaponSkills:slotAffixes.weapon,gearSkills:slotAffixes.armor,slotAffixes,inactiveAffixes,
    slots5:row.skills.map(names),primaryStats:row.primary.slice(),secondaryStats:row.secondary.slice(),
    alternatives,raidMenu,verifiedDefault:true,verifiedSummary:row.summary,verifiedSkillNames:row.skillNames,verifiedVitFloor:row.vitFloor||0,manualPick:selectedOption,
    ...(mode==="boss"?{bossKit:true,cooldownOnly:true}:{}),
    calibration:{...spec.calibration,samples:0,tuned:{},top:row.focus,
      skillReason:(row.balanceRevision?"v2.18 技能平衡改版前歷史參考 · ":row.rollRevision?"主屬詞條修訂版（尚未實戰） · ":row.talentRevision?"天賦修訂版 · ":"完整配裝實戰參考（非目前裝備成績） · ")+names(row.focus)+" · "+row.summary+(row.balanceRevision?.observation?" · 新版局部觀察："+row.balanceRevision.observation:"")}};
}
export function rankedFlow(ctx,c,job,mode,spec,actual=false){
  const verified=verifiedRankedFlow(ctx,c,job,mode,spec,actual);
  const key=job?.id+"/"+mode;
  if(!verified&&!ctx.legacyRanking&&measuredSelection(ctx,key))throw Error("完整實測備選需要相容武器，請恢復自動武器或確認配裝。");
  const result=verified||rawRankedFlow(ctx,c,job,mode,spec,actual);
  let selected=c&&result?compatibleWaveKit(ctx,c,job.id,mode,result,actual):result;
  if(selected?.cards&&!accessoryTiming(ctx,selected).cast)selected={...selected,cards:attackAccessories(selected.cards)};
  if(selected&&requireOsiris(ctx))selected={...selected,cards:fixedOsirisCards(selected.cards)};
  if(selected?.cards&&mode==="raid")selected={...selected,cards:copyClearRaidAccessories(job,mode,selected.cards)};
  return selected&&ctx.skillJewels?.lookup?alignFocusJewels(ctx,actual?c:null,selected,mode):selected;
}

function skillChoiceMenu(ctx,key,m){
  const current=ctx.skillChoices?.[key],name=id=>esc(skillNameWithAttribute(id,ctx.skillName?.(id)||SKILL_ZH[id]||id));
  if(m.raidMenu)return raidMenuHtml(ctx,key,m,name);
  const extra=m.extras.length?'<label class="lm-meta">替換副技能 · 保留主攻<select data-extra-choice="'+esc(key)+'" style="width:100%;font-size:16px;min-height:44px;color:#132643;background:white"><option value="">沿用推薦</option>'+m.extras.map(id=>'<option value="'+esc(id)+'" '+(ctx.extraChoices?.[key]===id?'selected':'')+'>'+name(id)+'</option>').join("")+'</select></label>':"";
  return '<label class="lm-meta">主攻技能 · 連動專注、Lv20 神祈與天賦<select data-skill-choice="'+esc(key)+'" style="width:100%;font-size:16px;min-height:44px;color:#132643;background:white"><option value="">AI 推薦 · '+name(m.alternatives[0])+'</option>'+(key.endsWith("/clear")?'<option value="custom">自訂五招</option>':"")+m.alternatives.map(id=>'<option value="'+esc(id)+'" '+(id===current?'selected':'')+'>固定 · '+name(id)+'</option>').join("")+'</select></label><div class="lm-meta">'+esc(m.calibration.skillReason)+' · 一鍵套用後生效</div>'+extra;
}

// Native current-kit autonomous flow candidates. This analysis intentionally
// distinguishes a legal skill focus from an immediately executable complete
// owned build. No NPC preset is a mandatory candidate, no inventory is minted,
// and an unavailable talent/weapon/socket must be rebuilt before execution.
// Prepare another native specialization/skill on an isolated draft. Never
// rely on the static NPC list to decide what may be learned.
export function unlockLeijiFocus(ctx,hero,focus,mode,locked=false){
  if(ctx.flowSkills(hero).get(focus)?.deity)return hero;
  if(locked||!ctx.talentsRegistry||!ctx.specializationLimit||!ctx.canRankTalent)return null;
  const reg=ctx.talentsRegistry,nodes=Object.values(reg),lineage=ctx.lineage(hero.job),current=[hero.spec,hero.secondarySpec].filter(Number.isInteger);
  const targets=nodes.filter(t=>lineage.includes(t.job)&&(t.learn===focus||t.start?.skill===focus||t.advanced&&t.mod?.skill===focus));
  for(const target of targets){
    const draft={...hero,talents:{...hero.talents}};
    const specs=target.job===hero.job&&!current.includes(target.branch)?[target.branch,...current].slice(0,ctx.specializationLimit(hero)):current;
    if(target.job===hero.job&&!specs.includes(target.branch))continue;
    delete draft.spec;delete draft.secondarySpec;if(specs.length)draft.spec=specs[0];if(specs.length>1)draft.secondarySpec=specs[1];
    const desired=attackPathMode(mode)?rightAttackPathRanks(reg,hero.talents):{...hero.talents};
    // Strip the target job only; reconstruct it with native prerequisites.
    // Other job trees, progression and all gear remain untouched.
    const filtered=Object.entries(desired).filter(([id])=>reg[id]?.job!==target.job);
    const sel=ctx.talentSelection(draft,specs),advanced=ctx.activeAdvancedTalents(draft,specs);
    if(target.advanced&&!advanced.has(target))continue;
    let ranks=ctx.validateTalents(filtered,draft.job,draft.jobLevel,sel);
    const allowed=t=>t.job===target.job&&(!t.advanced||advanced.has(t))&&
      (!attackPathMode(mode)||!leftAttackPath(reg,t))&&(!t.learn||t.learn===focus||compatibleWaveSkill(ctx,focus,t.learn))&&(!t.start?.skill||compatibleWaveSkill(ctx,focus,t.start.skill));
    const options=nodes.filter(t=>allowed(t)&&t.branch===target.branch&&t.row<=target.row);
    const required=new Set();const add=t=>{if(!t||required.has(t.id))return;required.add(t.id);add(reg[t.req]);add(reg[t.req2]);};add(target);
    for(let n=0;n<150;n++){
      draft.talents=ranks;
      if(ctx.flowSkills(draft).get(focus)?.deity)break;
      const legal=t=>(ranks[t.id]??0)<t.maxRank&&ctx.canRankTalent(t,draft.job,draft.jobLevel,ranks,sel);
      const take=[target,...options.filter(t=>required.has(t.id)).sort((a,b)=>a.row-b.row),...options.filter(t=>!required.has(t.id)).sort((a,b)=>a.row-b.row||Number(!!desired[b.id])-Number(!!desired[a.id])||a.col-b.col)].find(legal);
      if(!take)break;ranks={...ranks,[take.id]:(ranks[take.id]??0)+1};
    }
    draft.talents=ranks;
    if(!ctx.flowSkills(draft).get(focus)?.deity)continue;
    // Refill remaining legal points, preferring selected skill modifiers and
    // the original allocation; never invent points or lower the native cap.
    const preferred=nodes.filter(allowed).sort((a,b)=>Number(b.mod?.skill===focus)-Number(a.mod?.skill===focus)||Number(!!desired[b.id])-Number(!!desired[a.id])||a.row-b.row||a.col-b.col);
    for(let n=0;n<150;n++){
      const eligible=t=>(ranks[t.id]??0)<t.maxRank&&ctx.canRankTalent(t,draft.job,draft.jobLevel,ranks,sel);
      const take=preferred.find(t=>(ranks[t.id]??0)<(desired[t.id]??0)&&eligible(t))??preferred.find(eligible);
      if(!take)break;ranks={...ranks,[take.id]:(ranks[take.id]??0)+1};
    }
    const checked=ctx.validateTalents(Object.entries(ranks),draft.job,draft.jobLevel,sel);
    draft.talents=checked;
    if(talentSignature(checked)===talentSignature(ranks)&&ctx.flowSkills(draft).get(focus)?.deity)return draft;
  }
  return null;
}
function leijiItemMatches(ctx,hero,item,selected){
  for(const x of item.affixes??[])if(x.stat==="skill"&&(!selected.includes(affixId(x))||!nativeAffixPool(ctx,item.itemId,hero.job,item.tier).includes(affixId(x))))return false;
  for(const key of item.jewels??[]){if(!key)continue;const gem=ctx.parseJewel?.(key),skill=gem&&["r","y"].includes(gem.color)?ctx.skillJewels?.lookup(gem.what)?.skill??gem.what:null;if(skill&&!selected.includes(skill))return false;}
  return true;
}
// Complete owned kit, with the same slot and hand layout. Prefer an already
// socketed/refined compatible alternative; never issue, craft, consume or
// move a locked item just to make a candidate eligible.
export function leijiOwnedFlowKit(ctx,hero,draft,selected,focus,allowRebuild=true,reference=null,flowSpec=null){
  const items=new Map((hero.inventory??[]).map(i=>[i.uid,i])),equipped={...draft.equipped},used=new Set(Object.values(equipped));
  const locked=i=>!i||i.locked||i.cardLocked||i.jewelLocked||i.gemLocked||i.socketLocked||i.unid||i.owner&&i.owner!==hero.id||ctx.gearProtected?.(hero,i);
  const actual=flowSpec??waveAttributes(ctx,resolveLoadoutJobId(hero),"clear",{skill:focus,skillIds:selected,primaryStats:reference?.primary??[],secondaryStats:reference?.secondary??[]});
  const chosen=[];
  for(const [slot,uid] of Object.entries(equipped)){
    const old=items.get(uid),def=ctx.itemsRegistry?.[old?.itemId];if(!old||!def)return null;
    const matches=leijiItemMatches(ctx,draft,old,selected),expected=reference?.gear?.[slot];
    const exact=i=>!!expected&&i.itemId===expected.id&&i.tier===4&&i.quality===5&&i.refine===10&&JSON.stringify(i.cards??[])===JSON.stringify(expected.cards??[])&&JSON.stringify(i.jewels??[])===JSON.stringify(expected.jewels??[])&&(i.affixes??[]).some(x=>affixId(x)===expected.affix&&x.value>=.2)&&(expected.roll??[]).every(x=>(i.affixes??[]).some(y=>x.stat===y.stat&&x.value===y.value));
    const score=i=>Number(exact(i))*10000+(i.affixes??[]).filter(x=>x.stat==="skill"&&affixId(x)===focus).reduce((n,x)=>n+x.value*100,0)+(i.refine??0);
    const legalRoll=i=>i.tier===4&&i.quality===5&&(i.affixes??[]).some(x=>x.stat==="cd"&&x.value>=.04)?(i.affixes??[]).filter(x=>x.stat==="skill"&&x.value>=.2&&selected.includes(affixId(x))&&nativeAffixPool(ctx,i.itemId,draft.job,4).includes(affixId(x))).map(affixId):[];
    const compare=(a,b)=>a.itemId===b.itemId&&legalRoll(a).some(k=>legalRoll(b).includes(k))?compareFlowMainStats(a,b,actual)||compareFlowSecondaryStats(a,b,actual)||(b.refine??0)-(a.refine??0)||score(b)-score(a):score(b)-score(a);
    if(!allowRebuild||!ctx.equipItem||locked(old)){if(!matches)return null;chosen.push(old);continue}
    const alternatives=(hero.inventory??[]).filter(i=>{
      const d=ctx.itemsRegistry?.[i.itemId];
      return !used.has(i.uid)&&!locked(i)&&d?.slot===def.slot&&d.wtype===def.wtype&&(exact(i)||i.tier>=old.tier&&i.quality>=old.quality&&(i.refine??0)>=(old.refine??0)&&
        (i.cards??[]).filter(Boolean).length>=(old.cards??[]).filter(Boolean).length&&(i.jewels??[]).filter(Boolean).length>=(old.jewels??[]).filter(Boolean).length)&&leijiItemMatches(ctx,draft,i,selected)&&(!matches||compare(i,old)<0);
    }).sort((a,b)=>compare(a,b)||a.uid.localeCompare(b.uid));
    let next;
    for(const item of alternatives){
      const probe={...draft,inventory:[...Object.values(equipped).map(k=>items.get(k)).filter(Boolean),item],equipped:{...equipped}};delete probe.equipped[slot];
      if(ctx.equipItem(probe,item.uid,slot)===false||probe.equipped[slot]!==item.uid||Object.keys(equipped).some(k=>k!==slot&&probe.equipped[k]!==equipped[k]))continue;
      next=item;break;
    }
    if(!next){if(!matches)return null;chosen.push(old);continue}used.delete(uid);used.add(next.uid);equipped[slot]=next.uid;chosen.push(next);
  }
  return {equipped,inventory:chosen.map(i=>structuredClone(i))};
}
// Owned same-ID primary repair is preparation, not an equipment trial. Discover
// legal +0..+9 spares independently of readiness; only native preflight may
// safely refine these exact UIDs. Keep every card/socket/worn piece intact.
export function leijiPrimaryRefinementDemand(ctx,hero,plan,mode){
  if(ctx.ownerPreparation!==true||!hero?.id||!plan?.skills?.includes(plan.focus))return null;
  const spec=waveAttributes(ctx,resolveLoadoutJobId(hero),mode,{skill:plan.focus,skillIds:plan.skills,primaryStats:[],secondaryStats:[]});
  if(!spec.primaryStats?.length)return null;
  const worn=new Set(Object.values(hero.equipped??{})), used=new Set(), slots=[];
  const items=new Map((hero.inventory??[]).map(i=>[i.uid,i]));
  const locked=i=>!i||i.locked||i.cardLocked||i.jewelLocked||i.gemLocked||i.socketLocked||i.unid||i.owner&&i.owner!==hero.id||ctx.gearProtected?.(hero,i);
  const exact=(i,affix)=>i?.tier===4&&i.quality===5&&(i.affixes??[]).some(a=>a.stat==="cd"&&a.value>=.04)&&(i.affixes??[]).some(a=>affixId(a)===affix&&a.value>=.2);
  for(const [slot,uid] of Object.entries(hero.equipped??{})){
    const old=items.get(uid),affix=old?.affixes?.find(a=>a.stat==="skill"&&a.value>=.2&&plan.skills.includes(affixId(a))),skill=affix&&affixId(affix);
    if(locked(old)||!skill||old.refine!==10||!exact(old,skill)||ctx.preparationRefinable?.(old.itemId)!==true)continue;
    const pool=nativeAffixPool(ctx,old.itemId,hero.job,4);
    if(!pool.includes(skill)||(pool.includes(plan.focus)?skill!==plan.focus:!plan.focus.startsWith("advanced_")||skill.startsWith("advanced_")))continue;
    const next=(hero.inventory??[]).filter(i=>i.itemId===old.itemId&&!worn.has(i.uid)&&!used.has(i.uid)&&!locked(i)&&!i.safe&&!ctx.socketProtected?.(hero,i)&&Number.isInteger(i.refine)&&i.refine>=0&&i.refine<=10&&exact(i,skill)&&(compareFlowMainStats(i,old,spec)||compareFlowSecondaryStats(i,old,spec))<0).sort((a,b)=>compareFlowMainStats(a,b,spec)||compareFlowSecondaryStats(a,b,spec)||(b.refine??0)-(a.refine??0)||a.uid.localeCompare(b.uid))[0];
    if(!next||next.refine===10)continue;
    used.add(next.uid);
    slots.push({slot,id:old.itemId,uid:next.uid,prior:uid,affix:skill,refine:next.refine,affixes:structuredClone(next.affixes)});
  }
  return slots.length?{primaryRepair:true,focus:plan.focus,skills:plan.skills.slice(),mode,talents:{...hero.talents},specs:[hero.spec,hero.secondarySpec].filter(Number.isInteger),primary:spec.primaryStats.slice(),slots}:null;
}
// Owner-only candidate preparation is a demand, not a mutation. Native
// preflight independently validates and fulfills it on an atomic save boundary.
export function leijiPreparationDemand(ctx,hero,draft,selected,focus,spec,mode,reference=null){
  const equipped=hero.equipped??{},items=new Map((hero.inventory??[]).map(i=>[i.uid,i]));
  const slots=[],used=new Set(),worn=new Set(Object.values(equipped)),unique=new Set(),socketChanges=[],needs={cards:{},jewels:{}};
  const eq=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const available=i=>i&&!i.locked&&!i.cardLocked&&!i.jewelLocked&&!i.gemLocked&&!i.socketLocked&&!i.unid&&(!i.owner||i.owner===hero.id)&&!ctx.gearProtected?.(hero,i);
  const mutable=i=>available(i)&&!i.safe&&!ctx.socketProtected?.(hero,i);
  const sameRoll=(i,skill)=>i?.tier===4&&i.quality===5&&(i.affixes??[]).some(x=>x.stat==="cd"&&x.value>=.04)&&(i.affixes??[]).some(x=>x.stat==="skill"&&affixId(x)===skill&&x.value>=.2)&&(i.affixes??[]).every(x=>x.stat!=="skill"||selected.includes(affixId(x))&&nativeAffixPool(ctx,i.itemId,draft.job,4).includes(affixId(x)));
  for(const [slot,uid] of Object.entries(equipped)){
    const old=items.get(uid),def=ctx.itemsRegistry?.[old?.itemId],expected=reference?.gear?.[slot];
    if(!old||!def)return {reason:"candidate-missing-native-slot"};
    const target=expected?.id??old.itemId,d=ctx.itemsRegistry?.[target];
    if(!d||d.slot!==def.slot||d.wtype!==def.wtype||ctx.canUseWeapon?.(draft,d)===false||ctx.preparationItemLegal?.(draft,target,slot)===false)return {reason:"candidate-native-weapon-layout"};
    const pool=nativeAffixPool(ctx,target,draft.job,4);
    // An unaffixed advanced focus MUST use an ordinary actual module skill.
    // Never use a fake advanced roll or an unrelated class skill.
    const ordinary=selected.filter(id=>!id.startsWith("advanced_")&&pool.includes(id)&&!!skillPower(ctx,id)&&compatibleWaveSkill(ctx,focus,id));
    const affix=pool.includes(focus)?focus:focus.startsWith("advanced_")?(expected&&ordinary.includes(expected.affix)?expected.affix:ordinary[0]):null;
    if(!affix)return {reason:"candidate-no-legal-20-percent-affix"};
    const cardHoles=ctx.preparationCardHoles?.(target)??old.cards?.length??0;
    const cards=Array.from({length:cardHoles},(_,i)=>(expected?.cards??old.cards??[])[i]??null);
    for(let i=0;i<cards.length;i++){const id=cards[i];if(!id)continue;
      if(ctx.preparationCardLegal?.(target,id)===false)return {reason:"candidate-illegal-card"};
      if(ctx.cardsRegistry?.[id]?.uniquePerCharacter&&unique.has(id))cards[i]=null;
      else unique.add(id);
    }
    const gems=expected?.jewels?.length===2&&expected.jewels.every(k=>ctx.preparationGemLegal?.(draft,target,k)!==false&&(!/^[ry]\\./.test(k)||k.split(".")[1]===focus))?expected.jewels.slice():recommendedJewelsForSlot(spec,mode,slot,ctx.skillJewels,affix);
    if(gems.length!==2||gems.some(k=>!k||!k.endsWith(".4")||ctx.preparationGemLegal?.(draft,target,k)===false))return {reason:"candidate-no-legal-legendary-gems"};
    const full=i=>sameRoll(i,affix)&&leijiItemMatches(ctx,draft,i,selected)&&(!ctx.preparationRefinable?.(target)||i.refine===10)&&eq(i.cards??[],cards)&&eq(i.jewels??[],gems);
    // Match distinct UIDs, including two weapons and two accessories. Only
    // use current equipment in its actual slot, never another hero's stock.
    const choices=(hero.inventory??[]).filter(i=>i.itemId===target&&!used.has(i.uid)&&(i.uid===uid?available(i):!worn.has(i.uid)&&available(i))&&sameRoll(i,affix)&&(full(i)||mutable(i))).sort((x,y)=>compareFlowMainStats(x,y,spec)||compareFlowSecondaryStats(x,y,spec)||(y.refine??0)-(x.refine??0)||Number(full(y))-Number(full(x))||Number(y.uid===uid)-Number(x.uid===uid)||x.uid.localeCompare(y.uid));
    const best=choices[0],existing=best&&full(best)?best:null;
    // A matching worn +10 item is not a shortage: reuse it, and stage only
    // the socket difference with a reversible flow receipt. Never dispatch
    // a second copy merely because the advanced skill needs another jewel.
    const reuse=!existing&&ctx.preparationStocks&&best?.uid===uid&&old.itemId===target&&mutable(old)&&sameRoll(old,affix)&&(!ctx.preparationRefinable?.(target)||old.refine===10)&&!used.has(uid);
    const spare=existing??(reuse?old:choices.find(i=>!worn.has(i.uid)&&mutable(i)));
    if(spare)used.add(spare.uid);
    if(reuse){
      for(const [field,want,kind] of [["cards",cards,"card"],["jewels",gems,"gem"]])for(let index=0;index<want.length;index++){
        const prior=old[field]?.[index]??null,next=want[index]??null;if(prior===next)continue;
        socketChanges.push({kind,uid,index,prior,next});
        if(next)needs[field][next]=(needs[field][next]??0)+1;
      }
    }
    slots.push({slot,id:target,affix,cards,gems,uid:spare?.uid??null,expectedAffixes:spare?structuredClone(spare.affixes):null,ready:!!existing,reuseWorn:!!reuse});
  }
  if(!slots.length||!slots.some(s=>s.slot==="weapon"))return {reason:"candidate-incomplete-slots"};
  const result={focus,skills:selected.slice(),mode,talents:{...draft.talents},specs:[draft.spec,draft.secondarySpec].filter(Number.isInteger),primary:spec.primaryStats,secondary:spec.secondaryStats,slots};
  const stock=ctx.preparationStocks;
  const supplied=stock&&Object.entries(needs).every(([field,counts])=>Object.entries(counts).every(([key,n])=>(stock[field]?.[key]??0)-(stock.reserved?.[field]?.[key]??0)>=n));
  if(slots.every(s=>s.ready||s.reuseWorn&&supplied)){
    const inventory=slots.map(s=>{const i=structuredClone(items.get(s.uid));if(s.reuseWorn){i.cards=s.cards.slice();i.jewels=s.gems.slice()}return i});
    return {kit:{equipped:Object.fromEntries(slots.map(s=>[s.slot,s.uid])),inventory,socketChanges}};
  }
  if(slots.some(s=>!s.ready&&(!available(items.get(equipped[s.slot])))))return {reason:"candidate-player-equipment-locked"};
  return {preparation:result};
}

function leijiSkillModuleId(p){return JSON.stringify([p?.skills,p?.focus,p?.deity]);}
export function leijiNamedSkillModules(ctx,hero,mode,plan){
  const jobId=resolveLoadoutJobId(hero),stage=plan.stage||ctx.raidStage||ctx.flowStage||"abyss_03",key=jobId+"/"+mode;
  const row=VERIFIED_LOADOUTS[key+(mode==="raid"?"/"+stage+(jobId==="assassin_cross"&&raidHands(hero)===1?"/dual":""):"")];
  const rows=[{source:"npc",row}, {source:"npc-learned",row:ctx.learnedModule},...measuredChoices(key,stage).map(x=>({source:"npc-alternative",row:x.row})),{source:"player",row:plan.playerRecommendations?.[stage]}];
  if(ctx.recordedModule?.manualPick===true)rows.push({source:"player",row:ctx.recordedModule});
  const seen=new Set(),out=[];
  for(const {source,row} of rows){
    const v=row&&{source,skills:row.skills?.slice(),focus:row.focus??row.skill,deity:row.deity,talents:row.talents,specs:row.specs??(row.spec==null?undefined:[row.spec,row.secondarySpec].filter(Number.isInteger)),...(source==="npc"?{reference:row}:{})};
    if(!waveSkillLimit(v?.skills)||!v.skills.includes(v.focus)||!v.skills.includes(v.deity))continue;
    const id=JSON.stringify([source,leijiSkillModuleId(v),v.talents?Object.entries(v.talents).sort():null,v.specs??null]);if(seen.has(id))continue;seen.add(id);out.push(v);
  }
  return out;
}
// Mark public-reference evidence conservatively. A similar skill group with
// a different level, socket build or tree is useful locally but not proof
// that the published level-99 full preset was actually beaten.
function matchesPublishedNpcKit(hero,plan,reference){
  if(!reference||hero.level!==99||hero.jobLevel!==100||leijiSkillModuleId(plan)!==leijiSkillModuleId(reference)||talentSignature(hero.talents)!==talentSignature(reference.talents)||JSON.stringify(Object.entries(hero.stats??{}).sort())!==JSON.stringify(Object.entries(reference.attributes??{}).sort()))return false;
  const gear=reference.gear??{},items=new Map((hero.inventory??[]).map(i=>[i.uid,i]));
  if(Object.keys(gear).length!==Object.values(hero.equipped??{}).filter(Boolean).length)return false;
  return Object.entries(gear).every(([slot,g])=>{const i=items.get(hero.equipped?.[slot]);return i?.itemId===g.id&&i.tier===4&&i.quality===5&&i.refine===10&&
    JSON.stringify(i.cards??[])===JSON.stringify(g.cards??[])&&JSON.stringify(i.jewels??[])===JSON.stringify(g.jewels??[])&&
    (i.affixes??[]).some(x=>affixId(x)===g.affix&&x.value>=.2)&&
    (g.roll??[]).every(x=>(i.affixes??[]).some(y=>x.stat===y.stat&&x.value===y.value));});
}
function seedLeijiSkillTree(ctx,hero,seed,mode,locked){
  if(!seed.talents||locked)return unlockLeijiFocus(ctx,hero,seed.focus,mode,locked);
  const reg=ctx.talentsRegistry;
  try{
    const ranks=attackPathMode(mode)?rightAttackPathRanks(reg,seed.talents):{...seed.talents};
    const branches=new Map();
    for(const [id,n] of Object.entries(ranks)){const t=reg[id];if(t?.job===hero.job&&!t.advanced)branches.set(t.branch,(branches.get(t.branch)??0)+n)}
    const specs=Array.isArray(seed.specs)?seed.specs.slice():[...branches].sort((a,b)=>b[1]-a[1]).map(r=>r[0]).slice(0,ctx.specializationLimit(hero));
    const draft={...hero,talents:ranks};delete draft.spec;delete draft.secondarySpec;if(specs.length)draft.spec=specs[0];if(specs.length>1)draft.secondarySpec=specs[1];
    const checked=ctx.validateTalents(Object.entries(ranks),draft.job,draft.jobLevel,ctx.talentSelection(draft,specs));
    if(talentSignature(checked)===talentSignature(ranks)&&seed.skills.every(id=>ctx.flowSkills(draft).has(id)))return draft;
  }catch{}
  return unlockLeijiFocus(ctx,hero,seed.focus,mode,locked);
}
export function* autonomousFlowCandidates(ctx,hero,mode,plan={},locks={}){
  const jobId=resolveLoadoutJobId(hero),job=LOADOUT_JOBS.find(j=>j.id===jobId);
  if(!job||!["clear","raid","boss"].includes(mode)||!ctx.flowSkills||!ctx.skillRegistry)return;
  const initial=ctx.flowSkills(hero),known=new Set([...initial.keys(),...(ctx.inventorySkillsFor?.(hero)??[]),...(ctx.possibleSkills?.(hero)??[])]);
  const focusIds=[...known].filter(id=>ctx.skillRegistry[id]?.kind==="weapon"||initial.get(id)?.deity);
  const slotDefs=Object.entries(hero.equipped??{}).map(([slot,uid])=>({slot,item:hero.inventory?.find(i=>i.uid===uid)})).filter(x=>x.item);
  const isAttack=id=>!!skillPower(ctx,id);
  const named=leijiNamedSkillModules(ctx,hero,mode,plan),npcReference=named.find(s=>s.source==="npc")?.reference,
    referenceId=npcReference?localLeijiHash([jobId,mode,plan.stage,npcReference.focus,npcReference.deity,npcReference.skills,Object.entries(npcReference.talents??{}).sort(),Object.entries(npcReference.attributes??{}).sort(),Object.entries(npcReference.gear??{}).sort()]):null,
    baselineNpcExact=matchesPublishedNpcKit(hero,plan,npcReference);
  const sameNamed=s=>leijiSkillModuleId(s)===leijiSkillModuleId(plan)&&(!s.talents||talentSignature(s.talents)===talentSignature(hero.talents))&&(!s.specs||JSON.stringify(s.specs)===JSON.stringify([hero.spec,hero.secondarySpec].filter(Number.isInteger)));
  const baselineSource=baselineNpcExact?"npc":named.find(s=>s.source==="player"&&sameNamed(s))?.source??named.find(sameNamed)?.source??"generated";
  const requests=[...named,...focusIds.map(focus=>({source:"generated",focus}))],seen=new Set();
  for(const request of requests){
    const focus=request.focus,report=(id,reason,extra={})=>({focus:id,mode,ready:false,reason,source:request.source,...extra});
    if(locks.flow&&focus!==plan.focus){yield report(focus,"player-flow-locked");continue}
    if(jobId==="sniper"&&slotDefs.some(({slot,item})=>slot==="weapon"&&!sniperBow(ctx,item.itemId))){
      yield report(focus,"player-bow-only");continue;
    }
    if(!isAttack(focus)){yield report(focus,"native-attack-family-unresolved");continue}
    let source;try{source=request.skills?seedLeijiSkillTree(ctx,hero,request,mode,locks.talents===true||locks.flow===true):unlockLeijiFocus(ctx,hero,focus,mode,locks.talents===true||locks.flow===true)}catch{}
    if(!source){yield report(focus,"native-unlock-or-weapon-required");continue}
    const active=ctx.flowSkills(source),mandatory=[...active].filter(([,v])=>v.starting).map(([id])=>id);
    const compatible=id=>active.has(id)&&compatibleWaveSkill(ctx,focus,id);
    if(mandatory.some(id=>!compatible(id))){yield report(focus,"mandatory-skill-family-conflict");continue}
    const selected=[...new Set([focus,...mandatory])];
    for(const id of (plan.skills??[]).filter(compatible)){if(selected.length>=5)break;if(!selected.includes(id))selected.push(id)}
    const rank=id=>{
      const s=ctx.skillRegistry[id]??{},tags=s.tags??[];
      // Only a deterministic candidate ordering, not a combat superiority claim.
      return (!isAttack(id)?4:0)+(mode!=="boss"&&tags.some(t=>t==="area"||t==="aoe"||t==="multiTarget")?2:0)+(mode==="boss"&&tags.includes("singleTarget")?2:0);
    };
    for(const id of [...active.keys()].filter(compatible).sort((a,b)=>rank(b)-rank(a)||a.localeCompare(b))){
      if(selected.length>=5)break;if(!selected.includes(id))selected.push(id);
    }
    if(request.skills){
      if(request.skills.some(id=>!compatible(id))||mandatory.some(id=>!request.skills.includes(id))||!active.get(request.deity)?.deity){yield report(focus,"named-module-not-native-legal",{source:request.source});continue}
      selected.splice(0,selected.length,...request.skills);
    }
    if(!waveSkillLimit(selected)){yield report(focus,"native-five-slot-limit");continue}
    // A manually selected kit is an immutable skill treatment, not a ban on
    // repairing its talent tree or optimizing its attributes.
    if(locks.flow){
      if(!waveSkillLimit(plan.skills??[])||!plan.skills.includes(plan.focus)||!plan.skills.includes(plan.deity)||!active.get(plan.deity)?.deity||plan.skills.some(id=>!compatible(id))||mandatory.some(id=>!plan.skills.includes(id))){yield report(focus,"manual-plan-unverified");continue}
      selected.splice(0,selected.length,...plan.skills);
    }
    const deity=locks.flow?plan.deity:request.deity??focus;
    const next={...plan,skills:selected,focus,deity,mode};
    const {inventory,cards,...character}=source;
    const draft={...structuredClone(character),inventory:slotDefs.map(x=>structuredClone(x.item)),cards:{...cards},talents:{...source.talents}};
    const base={...job.modes[mode],skill:focus,deity,skillIds:selected.slice(),verifiedAttributes:null,verifiedAttributes70:null,verifiedTalents:null,verifiedGear:null,verifiedDefault:false,verifiedVitFloor:null};
    const spec=waveAttributes(ctx,jobId,mode,base);
    try{
      if(locks.talents===true){
        // Explicitly locked trees may be used only if the native plan is
        // already legal; do not repair them behind the player's back.
        const valid=ctx.validateTalents(Object.entries(draft.talents),draft.job,draft.jobLevel,ctx.talentSelection(draft,[draft.spec,draft.secondarySpec].filter(Number.isInteger)));
        if(talentSignature(valid)!==talentSignature(draft.talents)||attackPathMode(mode)&&Object.keys(draft.talents).some(id=>leftAttackPath(ctx.talentsRegistry,ctx.talentsRegistry[id])))throw Error("locked-tree");
      }else {
        const key=jobId+"/"+mode;
        const stage=plan.stage||ctx.raidStage||ctx.flowStage||"abyss_03";
        const main=VERIFIED_LOADOUTS[key+(mode==="raid"?"/"+stage:"")];
        const preserve=[main,...measuredChoices(key,stage).map(x=>x.row)].some(row=>
          (row?.talentRevision||row===request.reference)&&sameSkills(next,row)&&talentSignature(draft.talents)===talentSignature(row.talents));
        if(!preserve)fitSkillTree(ctx,draft,next);
      }
      const native=ctx.flowSkills(draft),valid=ctx.validateTalents(Object.entries(draft.talents),draft.job,draft.jobLevel,ctx.talentSelection(draft,[draft.spec,draft.secondarySpec].filter(Number.isInteger)));
      if(talentSignature(valid)!==talentSignature(draft.talents)||selected.some(id=>!native.has(id))||!native.get(focus)?.deity)throw Error("native-tree-or-skills");
      if(attackPathMode(mode)&&Object.keys(draft.talents).some(id=>leftAttackPath(ctx.talentsRegistry,ctx.talentsRegistry[id])))throw Error("right-attack-path");
      let kit;
      const owned=leijiOwnedFlowKit(ctx,hero,draft,selected,focus,!locks.flow,request.reference,spec);
      const mainUpgrade=ctx.ownerPreparation===true&&!locks.flow&&owned&&Object.entries(owned.equipped).some(([slot,uid])=>{
        const old=owned.inventory.find(i=>i.uid===uid),affix=old?.affixes?.find(a=>a.stat==="skill"&&a.value>=.2&&selected.includes(affixId(a)));
        if(!old||!affix||old.locked||old.cardLocked||old.jewelLocked||old.gemLocked||old.socketLocked||ctx.gearProtected?.(hero,old))return false;
        return (hero.inventory??[]).some(i=>i.itemId===old.itemId&&i.uid!==uid&&!Object.values(hero.equipped??{}).includes(i.uid)&&!i.safe&&!ctx.socketProtected?.(hero,i)&&!i.locked&&!i.cardLocked&&!i.jewelLocked&&!i.gemLocked&&!i.socketLocked&&!i.unid&&(!i.owner||i.owner===hero.id)&&!ctx.gearProtected?.(hero,i)&&i.tier===4&&i.quality===5&&(i.refine??0)>=(old.refine??0)&&(i.affixes??[]).some(a=>a.stat==="cd"&&a.value>=.04)&&(i.affixes??[]).some(a=>affixId(a)===affixId(affix)&&a.value>=.2)&&(compareFlowMainStats(i,old,spec)||compareFlowSecondaryStats(i,old,spec))<0);
      });
      if(ctx.ownerPreparation===true&&!locks.flow&&(focus!==plan.focus||!owned||mainUpgrade)){
        const demand=leijiPreparationDemand(ctx,hero,draft,selected,focus,spec,mode,request.reference);
        if(demand.preparation){yield report(focus,"candidate-kit-needs-preparation",{skills:selected,preparation:demand.preparation});continue}
        if(!demand.kit){yield report(focus,demand.reason??"candidate-native-kit-unverified",{skills:selected});continue}
        kit=demand.kit;
      }else kit=owned;
      if(!kit){yield report(focus,"owned-kit-rebuild-required",{skills:selected});continue}
      draft.equipped=kit.equipped;draft.inventory=kit.inventory;
      if(locks.flow){draft.stats={...hero.stats};}
      else if(request.reference&&hero.level===99&&validStats(ctx.statRules,hero.level,request.reference.attributes)&&!Object.keys(locks.stats??{}).length){draft.stats={...request.reference.attributes}}
      else if(ctx.statRules&&ctx.stats){
        const stats=planDynamicStats(ctx,draft,{...job,modes:{...job.modes,[mode]:spec}},mode,locks.stats??{});
        draft.stats=stats.result.stats;
      }else {yield report(focus,"native-attribute-model-unavailable",{skills:selected,talents:draft.talents});continue}
      const model=equipmentFocusValue(ctx,ctx.stats(draft),spec,mode,scoringProfile(mode,activeParty(draft,mode,ctx),ctx.waveHistory),jobId);
      const specs=[draft.spec,draft.secondarySpec].filter(Number.isInteger);
      // Independently explore every legal deity in a generated native kit.
      // Keep named NPC/player modules exact and honour an explicit skill lock.
      // The panel is unchanged for deity-only variants; only real battle proof
      // can establish that the different deity is better.
      const deities=locks.flow||request.skills?[deity]:[...new Set([deity,...selected.filter(id=>native.get(id)?.deity===true)])];
      for(const trialDeity of deities){
        if(!selected.includes(trialDeity)||native.get(trialDeity)?.deity!==true)continue;
        const variant={...next,deity:trialDeity};
        const treatment=JSON.stringify([leijiSkillModuleId(variant),Object.entries(draft.talents).sort(),specs,Object.entries(draft.equipped).sort(),Object.entries(draft.stats).sort(),kit.socketChanges??[]]);
        if(seen.has(treatment)){yield report(focus,"identical-complete-treatment",{deity:trialDeity});continue}seen.add(treatment);
        const unchanged=focus===plan.focus&&trialDeity===plan.deity&&JSON.stringify(selected)===JSON.stringify(plan.skills)&&talentSignature(draft.talents)===talentSignature(hero.talents)&&JSON.stringify(draft.stats)===JSON.stringify(hero.stats)&&JSON.stringify(specs)===JSON.stringify([hero.spec,hero.secondarySpec].filter(Number.isInteger))&&JSON.stringify(draft.equipped)===JSON.stringify(hero.equipped);
        yield {focus,mode,skills:selected,deity:trialDeity,stats:draft.stats,talents:draft.talents,specs,equipped:draft.equipped,completeOwnedKit:true,source:request.source,baselineSource,baselineNpcExact,candidateNpcExact:request.source==="npc"&&matchesPublishedNpcKit(draft,variant,npcReference),referenceId,primary:spec.primaryStats,secondary:spec.secondaryStats,
          ready:!!model,reason:model?null:"native-model-unavailable",unmatched:[],unchanged:unchanged&&!kit.socketChanges?.length,model,socketChanges:kit.socketChanges??[],
          proof:"native-current-kit-preview-not-combat",requiresAtomicFlowReceipt:true};
      }
    }catch(error){yield report(focus,"native-complete-flow-unverified",{skills:selected});}
  }
}
