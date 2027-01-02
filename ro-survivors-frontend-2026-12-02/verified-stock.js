// Shared read-only inventory protection reference. Use the actual kit rows,
// not the website's older generic skill/attribute candidates.
import "./standalone-verified-loadouts.js";
export const canonicalStockSkill=id=>id==="beast_strafe"?"beast_strafing":id;
export function verifiedStockRows(){
  return Object.entries({...globalThis.RO_VERIFIED_LOADOUTS,...globalThis.RO_VERIFIED_ALTERNATIVES,...globalThis.RO_KNIGHT_VARIANTS});
}
const references=new Map(),itemSkills=new Map();
function rollKey(rolls){
  if(!Array.isArray(rolls)||rolls.some(a=>!a||typeof a.stat!=="string"||
      !Number.isFinite(a.value)||a.value<0||(a.stat==="skill"&&typeof a.skill!=="string")||
      Object.keys(a).some(k=>!["stat","skill","value"].includes(k))||
      (a.stat!=="skill"&&a.skill!=null)))return null;
  return JSON.stringify(rolls.map(a=>[a.stat,a.stat==="skill"?canonicalStockSkill(a.skill):"",Number(a.value.toFixed(8))])
    .sort((a,b)=>a[0].localeCompare(b[0])||a[1].localeCompare(b[1])||a[2]-b[2]));
}
for(const [,row] of verifiedStockRows()){
  const needed=new Map();
  for(const piece of Object.values(row.gear??{})){
    if(!Number.isSafeInteger(piece?.id)||!piece.affix||!Array.isArray(piece.roll))continue;
    const skill=canonicalStockSkill(piece.affix),rolls=[...piece.roll,
      skill==="basic"?{stat:"basic",value:.2}:{stat:"skill",skill,value:.2}];
    const key=rollKey(rolls);
    if(!key)continue;
    if(!needed.has(piece.id))needed.set(piece.id,new Map());
    const pieceCounts=needed.get(piece.id);
    pieceCounts.set(key,(pieceCounts.get(key)??0)+1);
    if(!itemSkills.has(piece.id))itemSkills.set(piece.id,new Set());
    itemSkills.get(piece.id).add(skill);
  }
  for(const [id,pieces] of needed){
    if(!references.has(id))references.set(id,new Map());
    const counts=references.get(id);
    for(const [key,n] of pieces)counts.set(key,Math.max(counts.get(key)??0,n));
  }
}
// Some verified complete kits actually use two identical bare items in
// separate accessory/dual wield slots. That second piece is not redundant.
export function requiredVerifiedCopies(item){
  if(!item||item.unid||item.tier!==4||item.quality!==5)return 0;
  return references.get(item.itemId)?.get(rollKey(item.affixes))??0;
}
export const exactVerifiedStock=item=>requiredVerifiedCopies(item)>0;
export function verifiedItemSkills(id){return new Set(itemSkills.get(id)??[])}
