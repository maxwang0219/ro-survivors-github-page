// Shared inventory + settlement rule. Use the audited native skill formulas, not
// a profession's current recommended build. Unknown item/skill pairs fail closed.
import {SKILL_ATTRIBUTES} from "./standalone-skill-attributes-data.js";
import {canonicalStockSkill,exactVerifiedStock,verifiedStockRows} from "./verified-stock.js";
const CORE=new Set(["str","agi","vit","int","dex","luk"]),OFFENSE=new Set(["str","int","dex"]);
const UTILITY=["agi","vit","luk"];
const NON_DIRECT=new Set(["輔助","控制","HP治療","HP輔助","反傷","輔助·毒INT","INT觸發","HP／INT治療"]);
const references=new Map();
for(const [key,row] of verifiedStockRows()){
  for(const part of Object.values(row.gear??{})){
    if(!Number.isSafeInteger(part?.id)||!part.affix)continue;
    const tag=canonicalStockSkill(part.affix),keyId=part.id+":"+tag;
    if(!references.has(keyId))references.set(keyId,[]);
    references.get(keyId).push({key,focus:canonicalStockSkill(row.focus),skills:(row.skills??[]).map(canonicalStockSkill),inactive:part.inactive===true});
  }
}
export function stockSkillFormula(rawId){
  const id=canonicalStockSkill(rawId),row=SKILL_ATTRIBUTES[id];
  if(!row)return {kind:"unknown",primary:[],secondary:[]};
  if(id==="hindsight"||NON_DIRECT.has(row.label)||row.power==="none"||row.label==="依複製技能")
    return {kind:"non-direct",primary:[],secondary:[]};
  const secondary=new Set(UTILITY);
  const make=(kind,primary)=>({kind,primary,secondary:[...secondary].filter(x=>!primary.includes(x))});
  if(row.detail?.includes("DEX 亦縮短變動詠唱時間"))secondary.add("dex");
  if(id==="venom_dust"){secondary.add("str");return make("hybrid",["dex","int"])}
  if(row.label==="DEX·毒INT"){secondary.add("str");secondary.add("int")}
  if(row.label==="INT·毒STR")secondary.add("str");
  if(row.label==="STR·毒INT")secondary.add("int");
  if(row.label==="STR＋HP")return make("hp-conditional",["str"]);
  if(row.power==="powerMelee,powerMagic")return make("either",["str","int"]);
  if(row.power==="powerMelee")return make("single",["str"]);
  if(row.power==="powerMagic")return make("single",["int"]);
  if(row.power==="powerRanged"){secondary.add("str");return make("single",["dex"])}
  if(row.power==="powerHybrid"){secondary.add("str");return make("hybrid",["int","dex"])}
  return {kind:"unknown",primary:[],secondary:[]};
}
function assessSkill(skill,attrs){
  const {kind,primary,secondary}=stockSkillFormula(skill),statSet=new Set(attrs.map(a=>a.stat));
  const allowed=new Set([...primary,...secondary]),matched=primary.filter(x=>statSet.has(x)),bad=attrs.filter(a=>OFFENSE.has(a.stat)&&!allowed.has(a.stat)).length;
  const weight=attrs.reduce((n,a)=>n+a.value*(primary.includes(a.stat)?4:secondary.includes(a.stat)?2:0),0);
  const base={skill,kind,primary,secondary,itemStats:[...statSet],weight,bad:0};
  if(!primary.length)return {...base,status:kind==="unknown"?"unknown":"ambiguous"};
  if(kind==="hp-conditional"&&!matched.length&&statSet.has("vit")&&!bad)return {...base,status:"conditional_hp"};
  if(kind==="hybrid"&&matched.length&&matched.length<primary.length)return {...base,status:"hybrid_partial"};
  if(matched.length)return {...base,status:bad?"mixed_primary":"valid"};
  return {...base,status:bad?"wrong_main":"missing_primary",bad};
}
const unknown=()=>({known:false,bad:0,weight:0,verified:false,status:"unknown",skill:null,primary:[],secondary:[],itemStats:[]});
export function classifyStockAttributes(item,legalSkill=null){
  if(!item||item.unid||!Array.isArray(item.affixes))return unknown();
  const verified=exactVerifiedStock(item);
  const attrs=item.affixes.filter(a=>a&&CORE.has(a.stat)&&Number.isFinite(a.value)&&a.value>0);
  const tags=[...new Set(item.affixes.filter(a=>a?.stat==="skill"&&a.skill&&Number.isFinite(a.value)&&a.value>0).map(a=>canonicalStockSkill(a.skill)))];
  if(!tags.length)return verified?{...unknown(),known:true,verified:true,status:"verified"}:{...unknown(),status:"no_skill_affix"};
  const profiles=[];
  for(const id of tags){
    let legal=false;
    const ref=references.get(item.itemId+":"+id)??[];
    // A known verified pair is enough for the isolated unit tests; in the
    // game the native gear pool validates *every* item/skill pair, including
    // upstream drops not yet present in any NPC recommendation.
    try{legal=typeof legalSkill==="function"?legalSkill(item,id)===true:ref.length>0}catch{}
    if(!legal)return {...unknown(),status:"unknown_pair"};
    let p=assessSkill(id,attrs);
    if(["wrong_main","mixed_primary","missing_primary"].includes(p.status)){
      // Untagged advanced tests may use an ordinary second-job affix on an
      // appropriate complete kit. Non-exact plausible alternatives are review
      // only, not grounds for sale even when a legacy profile disagrees.
      if(ref.some(r=>r.focus!==id&&r.focus?.startsWith("advanced_")&&(r.skills.includes(id)||r.inactive)&&["valid","conditional_hp"].includes(assessSkill(r.focus,attrs).status))){
        p={...p,status:"review_advanced_alternative",bad:0};
      }
    }
    profiles.push(p);
  }
  // Multiple tags: only classify definite incompatibility if every known tag
  // is wrong. A valid, ambiguous or missing alternative must not be sold.
  const order={valid:0,ambiguous:1,unknown:2,conditional_hp:3,review_advanced_alternative:4,hybrid_partial:5,mixed_primary:6,missing_primary:7,wrong_main:8};
  profiles.sort((a,b)=>(order[a.status]??99)-(order[b.status]??99)||b.weight-a.weight);
  const best=profiles[0];
  const missing=best.status==="wrong_main"||best.status==="missing_primary";
  if(verified&&!missing)return {...best,status:"verified",known:true,verified:true,bad:0,missing:false};
  return {...best,known:best.kind!=="unknown"&&best.kind!=="non-direct",verified:false,bad:best.status==="wrong_main"?best.bad:0,missing};
}
export const isDefiniteWrongPrimary=(item,legalSkill)=>classifyStockAttributes(item,legalSkill).missing===true;
