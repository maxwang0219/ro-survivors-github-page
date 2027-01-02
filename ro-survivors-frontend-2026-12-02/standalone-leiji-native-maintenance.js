// Native maintenance bridge. Only returns isolated drafts, never writes storage.
// Caller supplies real current-account/safe-phase authority and durable CAS.
import {createLeijiMaintenance} from './standalone-leiji-maintenance.js';
import {executeLeijiMaintenance} from './standalone-leiji-maintenance-runtime.js';
import {leijiGemDemand,draftLeijiGemFill} from './standalone-leiji-gem-demand.js';
const safe=n=>Number.isSafeInteger(n)&&n>=0;
const failed=reason=>({ok:false,reason});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function flatLeijiCosts(cost={}){
  const out={};for(const k of ['dust','kafra'])if(safe(cost[k])&&cost[k]>0)out[k]=cost[k];
  for(const [id,n] of Object.entries(cost.materials??{}))if(/^\d+$/.test(id)&&safe(n)&&n>0)out[`material:${id}`]=n;
  return out;
}
export function flatLeijiBalances(account,costs){const balances={};for(const k of Object.keys(costs)){const n=k.startsWith('material:')?account.materials?.[k.slice(9)]??0:account[k]??0;if(!safe(n))return null;balances[k]=n}return balances}
export function makeNativeLeijiMaintenance(native){
  const base=createLeijiMaintenance(native);
  const policy={enabled:false,refine:false,craft:false,gem:false,warehouseSell:false,warehouse:false,...native.policy};
  const mergedHero=s=>({...s.hero,inventory:s.account.inventory});
  const own=s=>native.valid?.()===true&&native.isOwner?.(s)===true;
  const protectedItem=(state,item,kind)=>!item||(!item.owner||item.owner===state.hero.id)===false||!!(item.locked||item.reserved||item.protected||item.equippedOther||item.transferProtected||item.cardLocked||item.jewelLocked||item.gemLocked||item.socketLocked)||native.protected?.(state,item,kind)!==false||(state.characters??[]).some(h=>h.id!==state.hero.id&&Object.values(h.equipped??{}).includes(item.uid));
  function demand(state){
    const plan=native.planFor?.(state);
    if(!Array.isArray(plan?.skills)||!state.account?.inventory)return {holes:[],craft:[]};
    return leijiGemDemand({hero:mergedHero(state),plan,desired:(slot,item)=>native.desired?.(state,slot,item),parse:key=>native.parse?.(key),legal:(hero,item,key)=>native.legalGem?.(state,hero,item,key)===true,holes:item=>native.holes?.(item)??0,protectedItem:item=>protectedItem(state,item,'gem')||native.legalItem?.(state,item)!==true});
  }
  function requests(state){
    if(!own(state))return [];
    const out=[],ids=new Set(Object.values(state.hero.equipped??{}));
    if(policy.refine===true)for(const uid of ids){const item=state.account.inventory.find(x=>x.uid===uid);if(item&&(item.refine??0)<10&&!protectedItem(state,item,'refine'))out.push({kind:'refine',uid,target:10})}
    if(policy.gem===true){const wants=demand(state);if(policy.craft===true)out.push(...wants.craft.map(r=>({...r,quantity:r.quantity+(native.reservedGem?.(state,r.key)??0)})));out.push(...wants.holes.map(h=>({kind:'gem',...h})))}
    if(policy.warehouseSell===true)out.push({kind:'warehouseSell'});
    if(policy.warehouse===true)out.push({kind:'warehouse'});
    return out;
  }
  function plan(state,request,p=policy){
    if(!own(state)||p.enabled!==true)return failed('authority-unavailable');
    // Refine cannot be requested for anything except the selected current gear.
    if(request?.kind==='refine'&&!Object.values(state.hero.equipped??{}).includes(request.uid))return failed('gear-not-selected');
    if(request?.kind==='craft'&&!demand(state).craft.some(x=>same({...x,quantity:x.quantity+(native.reservedGem?.(state,x.key)??0)},request)))return failed('gem-demand-changed');
    if(request?.kind!=='gem')return base.plan(state,request,p);
    if(p.gem!==true)return failed('gem-fill-disabled');
    const needed=demand(state).holes.some(x=>same({kind:'gem',...x},request));
    const amount=state.account.jewels?.[request.key];if(!needed||!safe(amount)||!safe(native.reservedGem?.(state,request.key)??0)||amount<=(native.reservedGem?.(state,request.key)??0))return failed('gem-demand-or-stock-changed');
    return {ok:true,kind:'gem',request:structuredClone(request),policy:structuredClone(p),uid:request.uid,key:request.key,cost:{},ownedCount:amount};
  }
  function materialize(state,original){
    if(!original?.ok||!own(state))return failed('authority-unavailable');
    const fresh=plan(state,original.request,original.policy);
    if(!fresh.ok||!same(fresh,original))return failed('stale-plan');
    if(original.kind!=='gem')return base.materialize(state,original);
    const next=draftLeijiGemFill(mergedHero(state),state.account,original.request,{legal:(h,i,k)=>native.legalGem?.(state,h,i,k)===true,protectedItem:i=>protectedItem(state,i,'gem'),parse:native.parse});
    if(!next)return failed('native-gem-fill-rejected');
    return {ok:true,draft:{...structuredClone(state),...next},receipt:{kind:'gem',uid:original.uid,key:original.key}};
  }
  const planner={plan,materialize};
  function actionFor(p){switch(p.kind){
    case 'refine':return {kind:'refine',operation:'refine',uid:p.uid,to:p.to,quantity:p.steps.length};
    case 'craft':return {kind:'craft',operation:'gem',key:p.key,quantity:1};
    case 'warehouseSell':return {kind:'warehouse',operation:'sell',uid:p.uid,quantity:1};
    case 'warehouse':return {kind:'warehouse',operation:'move',uid:p.uid,quantity:1};
    case 'gem':return {kind:'gem',uid:p.uid,slot:p.request.slot,index:p.request.index,key:p.key,prior:p.request.prior};
    default:return null;
  }}
  function proofFor(original){return ()=>{
    if(native.valid?.()!==true)return null;
    const state=native.read?.();if(!state||!own(state))return null;
    const fresh=plan(state,original.request,original.policy);if(!fresh.ok||!same(fresh,original))return null;
    const costs=flatLeijiCosts(fresh.cost),balances=flatLeijiBalances(state.account,costs);if(!balances)return null;
    if(fresh.kind==='gem')return {nativeLegal:true,safeBoundary:true,settled:native.settled?.()===true,unlocked:true,owned:true,stockAvailable:true,reversible:true,irreversible:false,spend:0};
    return {nativeLegal:true,units:actionFor(fresh).quantity,safeBoundary:true,settled:native.settled?.()===true,unlocked:true,owned:true,stockAvailable:true,protected:false,cash:false,budgetVerified:true,irreversible:fresh.kind!=='warehouse',costs,balances};
  }}
  async function run(){
    let currentKind=null,filled=0;
    const result=await executeLeijiMaintenance({read:native.read,planner,requests,policy,valid:native.valid,yieldTask:native.yieldTask,warehousePerBoundary:native.warehousePerBoundary??25,maxActions:native.maxActions??1000,
      authorize(p){currentKind=p.kind;return native.authorize?.(actionFor(p),proofFor(p))},
      async commit(s,d,active){const ok=await native.commit?.(s,d,active);if(ok===true&&currentKind==='gem')filled++;return ok===true}});
    return {...result,summary:{...result.summary,gemsFilled:filled}};
  }
  return Object.freeze({run,requests,plan,materialize,actionFor,proofFor});
}
