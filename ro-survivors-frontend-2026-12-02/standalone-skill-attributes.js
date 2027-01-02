// Shared presentation only. Skill IDs, plans, gear, and native formulas stay unchanged.
import {SKILL_ATTRIBUTES} from "./standalone-skill-attributes-data.js";
const BASIC=Object.freeze({label:"依武器",detail:"普通攻擊依目前武器的原生威力公式。"});
export function skillAttributeInfo(id){
  if(id==="basic"||id==="@basic")return BASIC;
  if(id==="beast_strafe")id="beast_strafing";
  return Object.hasOwn(SKILL_ATTRIBUTES,id)?SKILL_ATTRIBUTES[id]:null;
}
export function skillNameWithAttribute(id,name){
  const info=skillAttributeInfo(id);
  return info?String(name??info.name??id)+"〔"+info.label+"〕":String(name??id??"");
}
export function skillAttributeDetail(id){
  const info=skillAttributeInfo(id);
  return info?"主要成長："+info.label+"。"+info.detail:"";
}
export {SKILL_ATTRIBUTES};
