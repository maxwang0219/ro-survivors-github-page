// Isolated native six-stat search. No save write, no class-default allocations,
// no invented combat results. The caller supplies native skill/stat probes and
// native level/point rules; this module only ranks legal complete allocations.
export const LEIJI_STATS=Object.freeze(["str","agi","vit","int","dex","luk"]);
const finite=x=>typeof x==="number"&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const eps=1e-9;
const clone=s=>Object.fromEntries(LEIJI_STATS.map(k=>[k,s[k]]));
const equal=(a,b)=>LEIJI_STATS.every(k=>a[k]===b[k]);
const key=s=>LEIJI_STATS.map(k=>s[k]).join(",");
const goodRule=r=>r&&Number.isSafeInteger(r.min)&&Number.isSafeInteger(r.max)&&r.min>=1&&r.max>=r.min&&typeof r.left==="function";
export function legalLeijiStats(rules,level,s){
  return goodRule(rules)&&Number.isSafeInteger(level)&&level>0&&LEIJI_STATS.every(k=>Number.isSafeInteger(s?.[k])&&s[k]>=rules.min&&s[k]<=rules.max)&&finite(rules.left(level,s))&&rules.left(level,s)>=0;
}
export function leijiStatLimits(rules,level,basis,locks={}){
  if(!legalLeijiStats(rules,level,basis)||!locks||typeof locks!=="object"||Array.isArray(locks)||Object.keys(locks).some(k=>!LEIJI_STATS.includes(k)))return null;
  const low={},high={};
  for(const k of LEIJI_STATS){
    const l=locks[k];low[k]=rules.min;high[k]=rules.max;
    if(l!==undefined&&l!==null){
      if(!["fixed","min"].includes(l.kind)||!Number.isSafeInteger(l.value)||l.value<rules.min||l.value>rules.max||basis[k]<l.value||l.kind==="fixed"&&basis[k]!==l.value)return null;
      low[k]=l.value;if(l.kind==="fixed")high[k]=l.value;
    }
  }
  return {low,high,allows:s=>legalLeijiStats(rules,level,s)&&LEIJI_STATS.every(k=>s[k]>=low[k]&&s[k]<=high[k])};
}
const infoOk=p=>p&&[p.hp,p.ehp,p.dr,p.flee,p.rawFlee,p.rawDr,p.regen].every(finite)&&p.hp>0&&p.ehp>0&&p.dr>=0&&p.dr<=.6+eps&&p.flee>=0&&p.flee<=.5+eps&&p.rawFlee>=p.flee-eps&&p.rawDr>=p.dr-eps&&p.regen>=0&&Array.isArray(p.skills);
const skillOk=s=>s&&typeof s.id==="string"&&positive(s.hit)&&positive(s.cooldown)&&finite(s.cast)&&s.cast>=0&&typeof s.critEligible==="boolean"&&(!s.critEligible||finite(s.crit)&&s.crit>=0&&s.crit<=1+eps&&positive(s.critMult));
const skillAt=(p,id)=>p.skills.find(s=>s.id===id&&skillOk(s));
const cadence=s=>s.hit*(s.critEligible?1+Math.min(1,s.crit)*Math.max(0,s.critMult-1):1)/(s.cooldown+s.cast);
const pct=(a,b)=>positive(a)&&finite(b)?b/a-1:null;
const minKnown=(a,b)=>finite(a)&&finite(b)?b+eps>=a:false;
const safety=(a,b)=>({hp:pct(a.hp,b.hp),ehp:pct(a.ehp,b.ehp),dr:b.dr-a.dr,flee:b.flee-a.flee,regen:a.regen===0?b.regen===0?0:1:pct(a.regen,b.regen),crit:Math.min(0,...a.skills.filter(s=>s.critEligible).map(s=>(skillAt(b,s.id)?.crit??-1)-s.crit))});
function nonWorse(a,b,ids){
  if(!infoOk(a)||!infoOk(b)||!["hp","ehp","dr","flee","regen"].every(k=>minKnown(a[k],b[k])))return false;
  for(const id of ids){
    const x=skillAt(a,id),y=skillAt(b,id);if(!x||!y||x.critEligible!==y.critEligible)return false;
    if(x.critEligible&&y.crit+eps<x.crit)return false;
    // Poison scaling is a distinct native multiplier, never counted as
    // guaranteed direct-hit DPS. Do not sacrifice a known poison component.
    if(x.poisonRelevant&&(!finite(y.poison)||y.poison+eps<x.poison))return false;
  }
  return true;
}
function observedWeights(ids,focus,baseline){
  const rs=baseline?.provenance==="native-exact"&&baseline.invalid===false&&Array.isArray(baseline.samples)?baseline.samples.slice(-5):[];
  if(rs.length===5&&rs.every(r=>Array.isArray(r.top))){
    const shares=Object.fromEntries(ids.map(id=>[id,rs.reduce((n,r)=>n+(r.top.find(x=>x[0]===id)?.[1]??0),0)/5]));
    const sum=Object.values(shares).reduce((a,b)=>a+b,0);
    // Exact observed share is informative only if focus is actually a
    // meaningful part of output; never invent weights for unknown damage.
    if(sum>0&&shares[focus]>=35)return {weights:Object.fromEntries(ids.map(id=>[id,shares[id]/sum])),exact:true,focusShare:shares[focus]};
  }
  return {weights:{[focus]:1},exact:false,focusShare:null};
}
function modelValue(origin,p,weights){
  let total=0;
  for(const [id,w] of Object.entries(weights)){
    if(!w)continue;const a=skillAt(origin,id),b=skillAt(p,id),x=a&&cadence(a),y=b&&cadence(b);if(!positive(x)||!positive(y))return null;
    total+=w*Math.log(y/x);
  }
  return Math.exp(total);
}
const cleanGroup=g=>g?.provenance==="native-exact"&&g.invalid===false&&g.samples?.slice(-5).length===5&&g.samples.slice(-5).every(r=>(r.win===1||r.win===true)&&r.deaths===0&&r.revives===0&&[r.shield,r.allyDown].every(n=>Number.isSafeInteger(n)&&n>=0));
/** Derive actual attack stat sensitivities at a common low allocation.
 * This probes runtime hit power rather than class labels; hypothetical
 * probe allocations are not persisted or candidates.
 */
export function deriveLeijiSkillStats({rules,evaluate,focus,skills=[]}={}){
  if(!goodRule(rules)||typeof evaluate!=="function"||typeof focus!=="string")return null;
  const ref=Math.min(rules.max-1,Math.max(rules.min,20)),base=Object.fromEntries(LEIJI_STATS.map(k=>[k,ref]));
  try{
    const origin=evaluate(base);if(!infoOk(origin)||!skillAt(origin,focus))return null;
    const ids=[...new Set([focus,...skills])].filter(id=>skillAt(origin,id));
    const response={};
    for(const id of ids)response[id]={};
    for(const k of LEIJI_STATS){
      const next=evaluate({...base,[k]:ref+1});if(!infoOk(next))return null;
      for(const id of ids){
        const a=skillAt(origin,id),b=skillAt(next,id);if(!b)return null;
        response[id][k]={hit:pct(a.hit,b.hit),cast:a.cast-b.cast,cd:a.cooldown-b.cooldown,
          poison:a.poisonRelevant&&finite(a.poison)&&finite(b.poison)?b.poison-a.poison:null};
      }
    }
    const hits=response[focus],max=Math.max(0,...LEIJI_STATS.map(k=>hits[k].hit??0));
    const primary=LEIJI_STATS.filter(k=>max>eps&&(hits[k].hit??0)>=max*.6);
    const secondary=LEIJI_STATS.filter(k=>!primary.includes(k)&&ids.some(id=>{
      const x=response[id][k];return (x.hit??0)>eps||x.cast>eps||(x.poison??0)>eps;
    }));
    return primary.length?{primary,secondary,ids,response}:null;
  }catch{return null}
}
/** Bounded deterministic search using exact native nonlinear point costs.
 * Preserve non-worse HP, EHP, regen, DR, dodge, effective crit and relevant
 * poison. Report lower-safety alternatives separately, never auto-start them.
 */
export function optimizeLeijiStats({hero,plan,rules,evaluate,locks={},baseline,maxEvaluations=320,allowReportOnly=true}={}){
  const unavailable=reason=>({status:"hold",reason,eligible:false});
  if(!hero||!plan?.focus||!Array.isArray(plan.skills)||!plan.skills.includes(plan.focus)||typeof evaluate!=="function")return unavailable("native-plan-unavailable");
  const limits=leijiStatLimits(rules,hero.level,hero.stats,locks);if(!limits)return unavailable("native-budget-or-lock");
  const original=clone(hero.stats),cache=new Map(),max=Math.max(40,Math.min(1200,maxEvaluations|0));
  const get=s=>{
    const k=key(s);if(cache.has(k))return cache.get(k);
    if(cache.size>=max)return null;
    let x=null;try{const p=evaluate(s);if(infoOk(p))x=p}catch{}
    cache.set(k,x);return x;
  };
  const origin=get(original);if(!origin||!skillAt(origin,plan.focus))return unavailable("native-skill-formula-unresolved");
  const family=deriveLeijiSkillStats({rules,evaluate:get,focus:plan.focus,skills:plan.skills});
  if(!family)return unavailable("native-stat-sensitivity-unresolved");
  const ids=family.ids,obs=observedWeights(ids,plan.focus,baseline),clean=cleanGroup(baseline);
  const risk=baseline?.provenance==="native-exact"&&baseline.invalid===false&&baseline.samples?.slice(-5).length===5&&baseline.samples.slice(-5).every(r=>[0,1,true,false].includes(r.win)&&[r.deaths,r.revives,r.shield,r.allyDown].every(n=>Number.isSafeInteger(n)&&n>=0))&&!clean;
  const focus=skillAt(origin,plan.focus);
  const pri=family.primary,sec=family.secondary,attack=[...new Set([...pri,...sec])];
  const critSkills=ids.filter(id=>skillAt(origin,id)?.critEligible);
  const critCap=(p)=>critSkills.length?Math.min(...critSkills.map(id=>skillAt(p,id)?.crit??NaN)):null;
  const focusDirect=k=>(family.response[plan.focus][k]?.hit??0)>eps||((family.response[plan.focus][k]?.poison??0)>eps);
  const directAny=k=>ids.some(id=>(family.response[id][k]?.hit??0)>eps||((family.response[id][k]?.poison??0)>eps));
  const capOvershoot=(s,p,k)=>{
    if(!p||s[k]<=limits.low[k]||directAny(k))return false;
    const lower=get({...s,[k]:s[k]-1});if(!lower)return false;
    if(k==="agi")return p.flee>=.5-eps&&lower.flee>=.5-eps;
    if(k==="luk")return critSkills.length?critCap(p)>=1-eps&&critCap(lower)>=1-eps:!focus.critEligible&&lower.flee+eps>=p.flee;
    return false;
  };
  const receive=(s,k)=>{
    if(s[k]>=limits.high[k])return false;
    if(k==="agi"&&!directAny(k)){const p=get(s);if(!p||p.flee>=.5-eps)return false;}
    if(k==="luk"&&!directAny(k)){if(!critSkills.length)return false;const p=get(s);if(!p||critCap(p)>=1-eps)return false;}
    if(k==="vit")return pri.includes(k)||sec.includes(k)||risk;
    return attack.includes(k)||k==="agi"||k==="luk";
  };
  const score=(p)=>risk?p.ehp/origin.ehp:modelValue(origin,p,obs.weights);
  // Unobserved selected skills cannot inflate the observed primary score;
  // if that score ties, genuinely improved native secondary cadence/poison
  // can use spare points without treating it as measured combat DPS.
  const support=p=>ids.reduce((n,id)=>{const a=skillAt(origin,id),b=skillAt(p,id);if(!a||!b)return n;return n+Math.log(cadence(b)/cadence(a))+(a.poisonRelevant&&positive(a.poison)&&positive(b.poison)?Math.log(b.poison/a.poison):0)},0);
  const candidate=(s,strict=true)=>{
    if(!limits.allows(s))return null;const p=get(s);if(!p)return null;
    if(strict&&!nonWorse(origin,p,ids))return null;
    const gain=score(p);if(!positive(gain))return null;
    return {stats:clone(s),p,gain,support:support(p),remaining:rules.left(hero.level,s)};
  };
  let best=candidate(original),reportOnly=null;
  const better=(a,b)=>!!a&&(!b||a.gain>b.gain+1e-8||Math.abs(a.gain-b.gain)<=1e-8&&(a.support>b.support+1e-8||Math.abs(a.support-b.support)<=1e-8&&a.remaining>b.remaining));
  const spendGreedy=(start,strict=true,steps=70)=>{
    let s=clone(start),cur=candidate(s,strict);if(!cur)return null;
    for(let n=0;n<steps&&cache.size<max;n++){
      let next=null;
      for(const k of [...attack,...["agi","luk","vit"]].filter((v,i,a)=>a.indexOf(v)===i)){
        if(!receive(s,k))continue;
        const t={...s,[k]:s[k]+1},c=candidate(t,strict);
        if(c&&better(c,next))next=c;
      }
      if(!better(next,cur))break;
      cur=next;s=cur.stats;
    }
    // One final bounded jump per beneficial direct/cast stat; exact nonlinear
    // budget and native evaluation remain authoritative. This prevents the
    // incremental step limit from needlessly leaving useful secondary points
    // idle, while never adding an irrelevant or lower-primary allocation.
    for(const k of attack.filter(k=>["str","int","dex","vit"].includes(k))){
      if(cache.size>=max||!receive(cur.stats,k))continue;
      const t=clone(cur.stats);while(t[k]<limits.high[k]&&limits.allows({...t,[k]:t[k]+1}))t[k]++;
      if(t[k]!==cur.stats[k]){const q=candidate(t,strict);if(better(q,cur))cur=q}
    }
    return cur;
  };
  // Reclaim points beyond *effective* combined caps first. A reduction is
  // never treated as a gain to HP or DPS; native activation and crit are
  // evaluated again before spending the refunded nonlinear points.
  let reclaimed=clone(original);
  for(const k of ["luk","agi"]){
    while(cache.size<max&&capOvershoot(reclaimed,get(reclaimed),k)){
      const t={...reclaimed,[k]:reclaimed[k]-1};
      if(!candidate(t,true))break;reclaimed=t;
    }
  }
  const first=spendGreedy(reclaimed);if(better(first,best))best=first;
  const baseSpent=spendGreedy(original);if(better(baseSpent,best))best=baseSpent;
  // Pair/block transfers recover nonlinear costs and avoid a one-point
  // local optimum. Donors are chosen from six stats; recipients obey caps
  // and actual skill-derived relevance.
  for(const block of [20,10,5,1]){
    if(cache.size>=max)break;
    const start=best.stats;
    for(const donor of LEIJI_STATS){
      if(start[donor]-block<limits.low[donor])continue;
      const lower={...start,[donor]:start[donor]-block};if(!limits.allows(lower))continue;
      for(const dest of [...new Set([...attack,"agi","luk","vit"])]){
        if(dest===donor||!receive(lower,dest)||cache.size>=max)continue;
        let t={...lower};while(t[dest]<limits.high[dest]){
          const next={...t,[dest]:t[dest]+1};
          if(!limits.allows(next)||!receive(t,dest))break;t=next;
          // Only sample a few affordable points and final allocation to keep
          // the native evaluator bounded on mobile.
        }
        const c=candidate(t);if(better(c,best))best=c;
        if(allowReportOnly&&donor==="vit"&&!risk){const r=candidate(t,false);if(r&&!nonWorse(origin,r.p,ids)&&better(r,reportOnly))reportOnly=r}
      }
    }
  }
  const gain=best?best.gain-1:0,changed=!!best&&!equal(best.stats,original);
  const model=best?.p??origin;
  return {status:changed?"candidate":"hold",reason:changed?null:"no-safe-native-improvement",
    eligible:changed&&gain>=.03&&!!(clean||risk)&&(!risk?obs.exact:best.p.ehp>origin.ehp*1.03),
    stats:best?.stats??original,original,remaining:best?.remaining??rules.left(hero.level,original),
    primary:pri,secondary:sec,skillResponse:family.response,focus:plan.focus,selected:ids,focusShare:obs.focusShare,exactShare:obs.exact,
    gain,axis:risk?"panelEhp":"statSkillProxy",safety:safety(origin,model),
    caps:{flee:.5,dr:.6,crit:critSkills.length?1:null,critSkills,baseFlee:origin.flee,rawFlee:origin.rawFlee,baseDR:origin.dr,rawDR:origin.rawDr,baseCrit:critCap(origin),
      nextFlee:model.flee,nextDR:model.dr,nextCrit:critCap(model)},
    before:{hp:origin.hp,ehp:origin.ehp,regen:origin.regen,skills:origin.skills},after:{hp:model.hp,ehp:model.ehp,regen:model.regen,skills:model.skills},
    reclaimed:{agi:original.agi-reclaimed.agi,luk:original.luk-reclaimed.luk},evaluations:cache.size,
    reportOnly:reportOnly?{stats:reportOnly.stats,gain:reportOnly.gain-1,safety:safety(origin,reportOnly.p),reason:"lower-native-safety-not-authorized"}:null,
    unknown:["model-not-combat-dps","stage-undodgeable-hit-mix-not-observed","runtime-buffs-deity-levels-and-enemy-mechanics-not-modelled"]};
}
