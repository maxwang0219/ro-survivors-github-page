// Local reference is a guide, not a fixed restriction. Native callers provide
// actual owned pet entries and a full-kit read-only panel probe.
import "./standalone-pet-reference.js";
export const PET_REFERENCE=globalThis.RO_PET_REFERENCE;
export const PET_NAMES=globalThis.RO_PET_NAMES;
const finite=Number.isFinite,ratio=(a,b)=>b>0?a/b-1:0;
export function rankNativePets({hero,plan,mode,catalog,owned,probe}={}){
  if(!hero||!plan?.focus||!Array.isArray(catalog)||!owned||typeof probe!=="function")return null;
  let base;try{base=probe({...hero,pet:undefined},plan)}catch{return null}
  if(!base||!(base.output>0)||!(base.ehp>0))return null;
  const rows=[];
  for(const p of catalog){
    if(!p?.id||!Object.hasOwn(owned,p.id))continue;
    const entry=owned[p.id];
    if(!entry||!finite(entry.intimacy)||entry.intimacy<0||entry.intimacy>1000||entry.acc===true&&!p.acc)continue;
    try{const v=probe({...hero,pet:p.id},plan);if(!v||![v.output,v.ehp,v.hp,v.dr,v.flee,v.regen,v.move].every(finite)||v.output<=0||v.ehp<=0)continue;
      rows.push({id:p.id,...v,out:ratio(v.output,base.output),effective:ratio(v.ehp,base.ehp),regenGain:v.regen-base.regen});
    }catch{/* A single unsupported pet shall not hold the run. */}
  }
  if(!rows.length)return {rows:[],chosen:null,base};
  const byOutput=rows.slice().sort((a,b)=>b.out-a.out||a.id.localeCompare(b.id)),top=byOutput[0];
  const close=byOutput.filter(c=>top.out-c.out<=.01+1e-12);
  const chosen=mode==="raid"?close.sort((a,b)=>b.effective-a.effective||b.regenGain-a.regenGain||b.out-a.out)[0]:mode==="clear"?close.sort((a,b)=>b.move-a.move||b.out-a.out)[0]:top;
  return {rows:byOutput,chosen,base};
}
export function petTrialChoices(report,current,metrics,mode){
  if(!report?.rows?.length||!metrics)return [];
  const before=current?report.rows.find(x=>x.id===current):report.base;
  if(!before||!finite(before.output)||!(before.output>0)||!(before.ehp>0))return [];
  const survival=metrics.deaths>0||metrics.revives>0||metrics.allyDown>0||metrics.failures>0;
  // No provable decrease to HP/DR/EHP; actual tests decide whether a candidate
  // is kept. Never force a swap solely because a pet is new or rarer.
  const eligible=report.rows.filter(c=>c.id!==current&&c.ehp>=before.ehp*.995&&c.flee>=before.flee-.005&&c.regen>=before.regen-.005&&(survival?c.hp>=before.hp*.90&&c.dr>=before.dr-.05:c.hp>=before.hp*.995&&c.dr>=before.dr-.005));
  const candidates=eligible.map(c=>({row:c,axis:survival?"panelEhp":"statSkillProxy",gain:survival?ratio(c.ehp,before.ehp):ratio(c.output,before.output),safety:{hp:ratio(c.hp,before.hp),ehp:ratio(c.ehp,before.ehp),dr:c.dr-before.dr}})).filter(c=>c.gain>=.01).sort((a,b)=>b.gain-a.gain||a.row.id.localeCompare(b.row.id));
  return candidates;
}
