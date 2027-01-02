// Read-only planner + isolated draft materializer. Caller owns authority,
// durable transaction, freshness guard, and repetition between committed plans.
const clone=x=>structuredClone(x);
const safe=n=>Number.isSafeInteger(n)&&n>=0;
const canon=x=>x===undefined?'undefined':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?`[${x.map(canon).join(',')}]`:`{${Object.keys(x).sort().map(k=>`${JSON.stringify(k)}:${canon(x[k])}`).join(',')}}`;
const identical=(x,y)=>canon(x)===canon(y);
const refuse=reason=>({ok:false,reason});
const qty=(obj,key)=>obj?.[key]??0;
const validQty=(obj,key)=>safe(qty(obj,key));
const itemFor=(state,uid)=>state.account?.inventory?.find(i=>i.uid===uid);
const costKeys=['dust','kafra','materials'];
function validCost(c){return c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).every(k=>costKeys.includes(k))&&['dust','kafra'].every(k=>safe(c[k]??0))&&(c.materials===undefined||c.materials&&typeof c.materials==='object'&&!Array.isArray(c.materials)&&Object.entries(c.materials).every(([k,v])=>/^\d+$/.test(k)&&safe(v)));}
function costSum(a,b){const out={dust:(a.dust??0)+(b.dust??0),kafra:(a.kafra??0)+(b.kafra??0),materials:{...a.materials}};for(const [k,v] of Object.entries(b.materials??{}))out.materials[k]=(out.materials[k]??0)+v;return out;}
function affordable(account,cost,reserve,budget){
  if(!validCost(cost)||!validCost(reserve)||!validCost(budget))return false;
  for(const k of ['dust','kafra'])if(!safe(account[k]??0)||!safe(cost[k]??0)||(cost[k]??0)>0&&((account[k]??0)-(cost[k]??0)<(reserve[k]??0)||(cost[k]??0)>(budget[k]??0)))return false;
  for(const [k,v] of Object.entries(cost.materials??{}))if(!validQty(account.materials,k)||qty(account.materials,k)-v<qty(reserve.materials,k)||v>qty(budget.materials,k))return false;
  return true;
}
function deduct(account,cost){for(const k of ['dust','kafra'])if(cost[k])account[k]-=cost[k];for(const [k,v] of Object.entries(cost.materials??{})){if(!v)continue;account.materials[k]-=v;if(account.materials[k]===0)delete account.materials[k]}}
const worn=(s,uid)=>[...(s.characters??[]),s.hero].some(h=>Object.values(h?.equipped??{}).includes(uid));
function unlocked(state,item,kind,adapter){return !!item&&typeof item.uid==='string'&&!!item.uid&&(!item.owner||item.owner===state.hero?.id)&&!item.locked&&!item.reserved&&!item.protected&&!item.equippedOther&&!item.transferProtected&&!item.cardLocked&&!item.jewelLocked&&!item.gemLocked&&!item.socketLocked&&adapter.protected?.(state,item,kind)===false;}
function exactGearKey(item){const x={...item};delete x.uid;return canon(x);}
function noSocket(item){return (item.refine??0)===0&&!(item.cards??[]).some(x=>x!=null)&&!(item.jewels??[]).some(x=>x!=null);}
function stableInventory(state){const ids=new Set();if(!Array.isArray(state.account?.inventory))return false;for(const i of state.account.inventory){if(!i||typeof i.uid!=='string'||!i.uid||ids.has(i.uid))return false;ids.add(i.uid)}return true;}
export function createLeijiMaintenance(adapter){
  function plan(state,request,policy){
    try{
      if(policy?.enabled!==true||adapter.isOwner?.(state)!==true||!state.hero?.id||!stableInventory(state))return refuse('authority-or-inventory-unavailable');
      if(!request||!['refine','craft','warehouse','warehouseSell'].includes(request.kind)||policy[request.kind]!==true)return refuse('maintenance-disabled');
      const reserve=policy.reserve??{},budget=policy.budget??{dust:state.account.dust??0,kafra:state.account.kafra??0,materials:state.account.materials??{}};
      if(!validCost(reserve)||!validCost(budget))return refuse('resource-policy-invalid');
      if(request.kind==='refine'){
        const item=itemFor(state,request.uid),current=item?.refine??0,target=request.target??10;
        if(!unlocked(state,item,'refine',adapter)||adapter.legalItem?.(state,item)!==true||(state.characters??[]).some(h=>h.id!==state.hero.id&&Object.values(h.equipped??{}).includes(item.uid))||!safe(current)||!safe(target)||target>10||target<=current)return refuse('refine-target-ineligible');
        let total={dust:0,kafra:0,materials:{}},steps=[];
        const max=policy.maxRefineSteps??10;if(!safe(max)||max<1||max>10)return refuse('invalid-refine-limit');
        for(let level=current+1;level<=target&&steps.length<max;level++){
          const r=adapter.refineRule?.(state,{...item,refine:level-1},level);
          if(r?.chance!==100||!validCost(r.cost)||r.cost.dust||r.cost.kafra||Object.values(r.cost.materials??{}).reduce((a,b)=>a+b,0)!==1)break;
          const cost=costSum(total,r.cost);if(!affordable(state.account,cost,reserve,budget))break;total=cost;steps.push({level,cost:clone(r.cost)});
        }
        if(!steps.length)return refuse('no-safe-refine-step');
        return {ok:true,kind:'refine',request:clone(request),policy:clone(policy),uid:item.uid,itemProof:exactGearKey(item),from:current,to:steps.at(-1).level,steps,cost:total};
      }
      if(request.kind==='craft'){
        const key=request.key,desired=request.quantity??1;
        if(typeof key!=='string'||!key.endsWith('.4')||!safe(desired)||desired<1||!validQty(state.account.jewels,key)||qty(state.account.jewels,key)>=desired)return refuse('craft-target-satisfied-or-invalid');
        const r=adapter.craftRule?.(state,key);
        // Each plan authorizes exactly one real native attempt. The caller may
        // replan after commit while still missing target and budget/authority remain.
        if(r?.legal!==true||!Number.isFinite(r.rate)||r.rate<=0||r.rate>1||r.spec!==key.slice(0,-2)||!validCost(r.cost)||Object.values(r.cost.materials??{}).some(Boolean)||!(r.cost.dust>0||r.cost.kafra>0)||!affordable(state.account,r.cost,reserve,budget))return refuse('craft-recipe-or-budget-unavailable');
        return {ok:true,kind:'craft',request:clone(request),policy:clone(policy),key,existing:qty(state.account.jewels,key),spec:r.spec,rate:r.rate,cost:clone(r.cost),attempts:1};
      }
      // Default automatic warehouse is intentionally conservative: only an
      // unrefined, unsocketed, known legal carried exact duplicate, keeping at
      // least one identical copy in this hero's carried bag. Never discard.
      const keep=policy.keepExactCopies??1;if(!safe(keep)||keep<1)return refuse('invalid-warehouse-retention');
      if(state.account.kafraBag?.gear!==undefined)return refuse('legacy-warehouse-layout');
      const selling=request.kind==='warehouseSell';
      const eligible=item=>unlocked(state,item,request.kind,adapter)&&!worn(state,item.uid)&&!item.safe&&!item.unid&&!item.owner&&noSocket(item)&&adapter.legalItem?.(state,item)===true&&adapter.warehouseEligible?.(state,item)===true&&(selling||adapter.isCarried?.(state,item)===true);
      const group=new Map();for(const item of state.account.inventory)if(eligible(item)){const key=exactGearKey(item),g=group.get(key)??[];g.push(item);group.set(key,g)}
      const excess=selling?adapter.stockPreview?.(state)?.excess:null;
      if(selling&&!Array.isArray(excess))return refuse('native-stock-preview-unavailable');
      const excessIds=new Set((excess??[]).filter(row=>row.exact===true&&row.safe===true).map(row=>row.item?.uid));
      for(const g of group.values()){
        g.sort((a,b)=>a.uid.localeCompare(b.uid));if(g.length<=keep)continue;
        const surplus=selling?g.filter(x=>excessIds.has(x.uid)):g.slice(keep);
        for(const item of surplus){
          if(request.uid&&request.uid!==item.uid)continue;
          const keeperUids=g.filter(x=>x.uid!==item.uid).slice(0,keep).map(x=>x.uid);
          if(selling){const price=adapter.salePrice?.(state,item);if(!safe(price)||price<1||!safe(state.account.kafra??0)||!safe((state.account.kafra??0)+price))continue;return {ok:true,kind:'warehouseSell',request:clone(request),policy:clone(policy),uid:item.uid,itemProof:exactGearKey(item),keeperUids,price,cost:{}};}
          return {ok:true,kind:'warehouse',request:clone(request),policy:clone(policy),uid:item.uid,itemProof:exactGearKey(item),keeperUids,cost:{}};
        }
      }
      return refuse('no-known-exact-surplus');
    }catch{return refuse('native-rule-unavailable')}
  }
  function materialize(state,original){
    try{
      if(!original?.ok)return refuse('invalid-plan');
      const fresh=plan(state,original.request,original.policy);if(!fresh.ok||!identical(fresh,original))return refuse('stale-plan');
      const draft=clone(state),expected=clone(state);
      if(fresh.kind==='refine'){
        for(const step of fresh.steps){const item=itemFor(draft,fresh.uid);if(adapter.isOwner?.(draft)!==true||!unlocked(draft,item,'refine',adapter)||adapter.refineRule?.(draft,item,step.level)?.chance!==100)return refuse('refine-authority-or-rule-changed');
          if(adapter.refineStep?.(draft,fresh.uid,step.level)!==true)return refuse('native-refine-failed');
          deduct(expected.account,step.cost);itemFor(expected,fresh.uid).refine=step.level;
          if(!identical(draft,expected))return refuse('unexpected-refine-mutation');}
        return {ok:true,draft,receipt:{kind:'refine',uid:fresh.uid,from:fresh.from,to:fresh.to,cost:fresh.cost}};
      }
      if(fresh.kind==='craft'){
        const key=adapter.craftOne?.(draft,fresh.spec);
        if(typeof key!=='string'||!key.startsWith(fresh.spec+'.')||!/^\d$/.test(key.slice(fresh.spec.length+1))||Number(key.at(-1))>4)return refuse('native-craft-result-invalid');
        deduct(expected.account,fresh.cost);expected.account.jewels??={};const n=qty(expected.account.jewels,key)+1;if(!safe(n))return refuse('craft-stock-overflow');expected.account.jewels[key]=n;
        if(!identical(draft,expected))return refuse('unexpected-craft-mutation');
        return {ok:true,draft,receipt:{kind:'craft',requested:fresh.key,obtained:key,legendary:key===fresh.key,cost:fresh.cost,attempts:1}};
      }
      if(fresh.kind==='warehouseSell'){
        if(adapter.warehouseSell?.(draft,fresh.uid,fresh.price)!==true)return refuse('native-sale-failed');
        expected.account.inventory=expected.account.inventory.filter(x=>x.uid!==fresh.uid);
        expected.account.kafra=(expected.account.kafra??0)+fresh.price;
        if(expected.account.kafraBag?.byHero)for(const [id,list] of Object.entries(expected.account.kafraBag.byHero)){if(!Array.isArray(list))return refuse('warehouse-location-unavailable');expected.account.kafraBag.byHero[id]=list.filter(uid=>uid!==fresh.uid);}
        const trimmed=clone(expected),bag=trimmed.account.kafraBag;
        if(bag?.byHero){for(const [id,list] of Object.entries(bag.byHero))if(!list.length)delete bag.byHero[id];if(!Object.keys(bag.byHero).length)delete bag.byHero;}
        if(bag&&!Object.keys(bag).length)delete trimmed.account.kafraBag;
        if(!identical(draft,expected)&&!identical(draft,trimmed))return refuse('unexpected-sale-mutation');
        return {ok:true,draft,receipt:{kind:'warehouseSell',uid:fresh.uid,keeperUids:fresh.keeperUids,price:fresh.price,cost:{}}};
      }
      if(adapter.warehouseMove?.(draft,fresh.uid)!==true)return refuse('native-warehouse-failed');
      const bag=expected.account.kafraBag??={},list=bag.byHero?.[expected.hero.id];if(!Array.isArray(list)||!list.includes(fresh.uid))return refuse('warehouse-location-unavailable');
      bag.byHero={...bag.byHero,[expected.hero.id]:list.filter(uid=>uid!==fresh.uid)};
      // Native trimKafraBag may remove empty lists; compare only exact valid forms.
      const trimmed=clone(expected);if(!trimmed.account.kafraBag.byHero[expected.hero.id].length)delete trimmed.account.kafraBag.byHero[expected.hero.id];if(!Object.keys(trimmed.account.kafraBag.byHero).length)delete trimmed.account.kafraBag.byHero;
      if(!identical(draft,expected)&&!identical(draft,trimmed))return refuse('unexpected-warehouse-mutation');
      if(adapter.isCarried?.(draft,itemFor(draft,fresh.uid))!==false)return refuse('warehouse-placement-unconfirmed');
      return {ok:true,draft,receipt:{kind:'warehouse',uid:fresh.uid,keeperUids:fresh.keeperUids,cost:{}}};
    }catch{return refuse('native-materialization-failed')}
  }
  return Object.freeze({plan,materialize});
}
