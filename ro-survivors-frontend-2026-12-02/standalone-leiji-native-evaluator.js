// Pure normalization and isolated native-stat evaluation for LeiJi. This module
// never mutates the real hero/account, never crafts/withdraws/sells, and never
// asserts a static score is proven combat.
import {createLeijiCatalog} from "./standalone-leiji-catalog.js";
const SLOTS=["weapon","shield","head_top","head_mid","head_low","armor","garment","shoes","acc1","acc2"];
const verrou=i=>!!(i?.locked||i?.cardLocked||i?.jewelLocked||i?.gemLocked||i?.socketLocked);
const itemId=i=>i?.itemId;
const fail=reason=>({legal:false,reason}),unknown=reason=>({legal:null,reason});
const ok=()=>({legal:true});
const n=id=>Number(id);
// Per immutable scan/draft inventory index, not a 10,000-row linear scan per
// socket candidate. The bridge snapshots the native inventory first.
const indexes=new WeakMap();
function itemIndex(hero){const list=hero.inventory??[];let idx=indexes.get(list);if(!idx){idx=new Map(list.map(i=>[i.uid,i]));indexes.set(list,idx)}return idx;}
const find=(hero,uid)=>itemIndex(hero).get(uid);
const current=(hero,slot)=>find(hero,hero.equipped?.[slot]);
const socketFields=["cards","jewels"],equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const socketImage=i=>i&&Array.isArray(i.cards)&&(i.jewels==null||Array.isArray(i.jewels))?{uid:i.uid,cards:i.cards.slice(),jewels:Array.isArray(i.jewels)?i.jewels.slice():null,jewelsOwn:Object.hasOwn(i,"jewels")}:null;
const validImage=i=>!!i&&typeof i.uid==="string"&&Array.isArray(i.cards)&&i.cards.length<=8&&(i.jewels===null||Array.isArray(i.jewels)&&i.jewels.length<=2)&&typeof i.jewelsOwn==="boolean";
const emptyImage=i=>!!i&&i.cards.every(v=>v===null)&&(!i.jewels||i.jewels.every(v=>v===null));
// Non-refinable native items legally remain +0; unknown metadata must not
// authorize a low-refine swap. Keep +10 for all refinable equipment.
export const verifiedRefinementPair=(a,b,refinable)=>!!a&&!!b&&a.itemId===b.itemId&&(a.refine===10&&b.refine===10||a.refine===0&&b.refine===0&&refinable?.(a.itemId)===false);
const sameSocketLayout=(a,b,refinable)=>!!a&&!!b&&a.itemId===b.itemId&&a.tier===4&&b.tier===4&&a.quality===5&&b.quality===5&&verifiedRefinementPair(a,b,refinable)&&validImage(socketImage(a))&&validImage(socketImage(b))&&a.cards.length===b.cards.length;
const explicitSocketLock=i=>!i||i.locked||i.cardLocked||i.jewelLocked||i.gemLocked||i.socketLocked||i.unid;
const imageFor=(i,source)=>({...source,uid:i.uid});
function setImage(i,image){i.cards=image.cards.slice();if(image.jewelsOwn)i.jewels=image.jewels?.slice()??null;else delete i.jewels}
const swapImages=(a,b)=>{const x=socketImage(a),y=socketImage(b);setImage(a,y);setImage(b,x)};
// Atomic native guard: only exact same-item socket swaps between two UIDs
// in a changed equipped slot can bypass sale-only socket restrictions.
export function exactSocketTransferUIDs(original,draft,refinable){
  const before=new Map(original.inventory.map(i=>[i.uid,i])),after=new Map(draft.inventory.map(i=>[i.uid,i])),out=new Set();
  for(const [slot,uid] of Object.entries(original.equipped??{})){
    const next=draft.equipped?.[slot];if(!next||next===uid)continue;
    const a=before.get(uid),b=before.get(next),aa=after.get(uid),bb=after.get(next);
    if(!sameSocketLayout(a,b,refinable)||!aa||!bb||explicitSocketLock(a)||explicitSocketLock(b)||!(emptyImage(socketImage(a))!==emptyImage(socketImage(b))))continue;
    if(Object.values(original.equipped).includes(next)||Object.values(draft.equipped).includes(uid))continue;
    if(equal(socketImage(aa),imageFor(aa,socketImage(b)))&&equal(socketImage(bb),imageFor(bb,socketImage(a)))){out.add(uid);out.add(next)}
  }
  return out;
}
function strictCopy(hero,changes=[]){
  const uids=new Set(Object.values(hero.equipped??{}));
  for(const c of changes)if(c.kind==="gear"&&c.uid)uids.add(c.uid);
  const {inventory,...rest}=hero;
  return {...structuredClone(rest),inventory:[...uids].map(uid=>find(hero,uid)).filter(Boolean).map(i=>structuredClone(i))};
}
export function createLeijiNativeEvaluator(native){
  const {definitions,items,cards,account,version,allowedSlots,usable,equip,compound,parseGem,canUseGem,colorFits,jewelHoles,twoHand,stats,flowSkills,selectedSkills=[],focus,deity,job,blockedUids=new Set(),socketBlockedUids=new Set(),reservedUids=new Set(),wornOther=new Set(),reservedStock={},sniperBow,transferEligible=()=>false,refinable}=native;
  const protectedItem=i=>verrou(i)||!!i?.owner&&i.owner!==native.heroId||blockedUids.has(i?.uid)||reservedUids.has(i?.uid)||wornOther.has(i?.uid);
    const available=(stock,kind,key)=>{const n=stock?.[key],r=reservedStock[kind]?.[key]??0;return Number.isSafeInteger(n)&&n>=0&&Number.isSafeInteger(r)&&r>=0?Math.max(0,n-r):0};
  const afterReserve=(stock,kind)=>Object.fromEntries(Object.entries(stock??{}).map(([k])=>[k,available(stock,kind,k)]));
  const candidates=()=>(account?.inventory??[]), cardStock=afterReserve(account?.cards,'cards'), gemStock=afterReserve(account?.jewels,'jewels');
  const slots=hero=>SLOTS.map(slot=>{
    const item=current(hero,slot);
    return {slot,itemId:item?.itemId??null,uid:item?.uid??null,item,locked:!!item&&protectedItem(item),
      cards:(item?.cards??[]).map((id,index)=>({id,index,locked:!!(item.cardLocked||item.socketLocked||item.locked||item.safe||socketBlockedUids.has(item.uid))})),
      gems:Array.from({length:item?jewelHoles(item.tier,item.quality):0},(_,index)=>({id:item.jewels?.[index]??null,index,locked:!!(item.jewelLocked||item.gemLocked||item.socketLocked||item.locked||item.safe||socketBlockedUids.has(item.uid))}))};
  });
  const shape=(hero,slot,def,item)=>{
    const d=items[n(def.id)];if(!d)return unknown("native-item-missing");
    if(!def.sources?.length)return unknown("no-current-native-source");
    if(!usable(hero,d)||!allowedSlots(d,hero.job).includes(slot.slot))return fail("class-or-slot");
    if(job==="sniper"&&slot.slot==="weapon"&&sniperBow&&!sniperBow(d))return fail("user-bow-only");
    if(item?.item?.owner&&item.item.owner!==hero.id)return fail("foreign-owner");
    if(item?.item?.unid)return fail("unidentified");
    if(item?.item&&item.item.tier!==undefined&&!def.sources.some(s=>s.tier===item.item.tier||s.tier==null))return unknown("tier-source-not-proven");
    return ok();
  };
  function gearLegal(hero,slot,def,item){
    const v=shape(hero,slot,def,item);if(v.legal!==true)return v;
    const d=items[n(def.id)],partner=slot.slot==="shield"?current(hero,"weapon"):slot.slot==="weapon"?current(hero,"shield"):null;
    if(partner&&(slot.slot==="weapon"&&twoHand(d)||slot.slot==="shield"&&twoHand(items[partner.itemId])))return fail("requires-atomic-hand-pair");
    if(item?.uid&&Object.entries(hero.equipped??{}).some(([key,uid])=>key!==slot.slot&&uid===item.uid))return fail("requires-pair");
    return ok();
  }
  function cardLegal(hero,slot,def,hole){
    const d=cards[n(def.id)],gear=items[slot.itemId];
    if(!Number.isInteger(hole.index)||hole.index<0||hole.index>=(slot.item?.cards?.length??0))return fail("no-native-card-hole");if(!d||!gear)return unknown("native-compound-missing");
    if(!def.sources?.length||!def.permanent)return unknown("no-current-permanent-source");
    if(d.compound!==compound(gear.slot))return fail("wrong-compound");
    if(d.uniquePerCharacter&&Object.entries(hero.equipped??{}).some(([key,uid])=>
      (find(hero,uid)?.cards??[]).some((c,index)=>c===n(def.id)&&(key!==slot.slot||index!==hole.index))))return fail("unique-card");
    // Non-stacking cap and triggered conditions are model limitations, not
    // illegal cards; native stats may still expose the legal base effects.
    return ok();
  }
  function gemLegal(hero,slot,def,hole){
    const g=parseGem(def.id),gear=items[slot.itemId];if(!g||!gear)return unknown("native-recipe-missing");
    if(!canUseGem(hero,g)||!colorFits(g.color,gear.slot))return fail("skill-or-color");
    if(hole.index<0||hole.index>=jewelHoles(slot.item.tier,slot.item.quality))return fail("no-native-hole");
    return ok();
  }
  function materialize(hero,changes,{hypothetical=false,reverseTransfers=null}={}){
    if(hypothetical&&changes.some(c=>!c.owned))return {ok:false,reason:"no-fabricated-item-or-stock"};
    const transfers=[];const originals={...hero.equipped},removed=new Set(changes.filter(c=>c.kind==="gear").map(c=>c.slot));
    hero.equipped={...hero.equipped};
    for(const slot of removed)delete hero.equipped[slot];
    const ordered=changes.slice().sort((a,b)=>Number(b.slot==="weapon")-Number(a.slot==="weapon"));
    for(const c of ordered){
      if(c.kind==="gear"){
        if(c.empty===true){if(c.slot!=="shield")return {ok:false,reason:"invalid-empty-slot"};continue}
        const i=find(hero,c.uid),slot={slot:c.slot};if(!i||protectedItem(i)||shape(hero,slot,c.definition,{item:i}).legal!==true)return {ok:false,reason:"gear-not-eligible"};
        const donor=find(hero,originals[c.slot]);
        const explicit=reverseTransfers?.find(r=>r.slot===c.slot);
        if(explicit){
          const {from,to}=explicit;
          if(!validImage(from)||!validImage(to)||donor?.uid!==to.uid||i.uid!==from.uid||protectedItem(donor)||protectedItem(i)||!sameSocketLayout(donor,i,refinable)||!equal(socketImage(donor),imageFor(donor,from))||!equal(socketImage(i),imageFor(i,to)))return {ok:false,reason:"transfer-restore-anchor-changed"};
          swapImages(donor,i);transfers.push(explicit);
        }else if(reverseTransfers===null&&donor&&donor.uid!==i.uid&&!protectedItem(donor)&&sameSocketLayout(donor,i,refinable)&&!emptyImage(socketImage(donor))&&emptyImage(socketImage(i))&&transferEligible(hero,donor,i)===true){
          const from=socketImage(donor),to=socketImage(i);swapImages(donor,i);transfers.push({slot:c.slot,from,to});
        }
        if(!equip(hero,c.uid,c.slot)||hero.equipped[c.slot]!==c.uid)return {ok:false,reason:"native-equip-rejected"};
        if(transfers.some(r=>r.slot===c.slot)){
          for(let hole=0;hole<i.cards.length;hole++){const id=i.cards[hole];if(id==null)continue;const d=definitions.cardDefinitions().find(d=>String(d.id)===String(id));if(!d||cardLegal(hero,{slot:c.slot,itemId:i.itemId,item:i},d,{index:hole}).legal!==true)return {ok:false,reason:"transfer-card-illegal"}}
          for(let hole=0;hole<(i.jewels?.length??0);hole++){const id=i.jewels[hole];if(id==null)continue;const d=definitions.gemDefinitions(hero,[id]).find(d=>String(d.id)===String(id));if(!d||gemLegal(hero,{slot:c.slot,itemId:i.itemId,item:i},d,{index:hole}).legal!==true)return {ok:false,reason:"transfer-gem-illegal"}}
        }
      }else{
        const i=current(hero,c.slot);if(!i||i.safe||socketBlockedUids.has(i.uid)||protectedItem(i))return {ok:false,reason:"socket-locked"};
        const slot={slot:c.slot,itemId:i.itemId,item:i},hole={index:c.hole};
        if(c.kind==="card"){
          if(cardLegal(hero,slot,c.definition,hole).legal!==true)return {ok:false,reason:"native-card-rejected"};
          i.cards=i.cards.slice();i.cards[c.hole]=n(c.id);
        }else if(c.kind==="gem"){
          if(gemLegal(hero,slot,c.definition,hole).legal!==true)return {ok:false,reason:"native-gem-rejected"};
          i.jewels=[...(i.jewels??[])];i.jewels[c.hole]=c.id;
        }else return {ok:false,reason:"unknown-change"};
      }
    }
    // Native equip may remove another hand. Never silently drop a slot that
    // was not in the candidate pair; mark it as a full-flow/hand rebuild.
    if(Object.entries(originals).some(([k,v])=>v&&!removed.has(k)&&hero.equipped[k]!==v))
      return {ok:false,reason:"requires-atomic-hand-pair"};
    if(changes.some(c=>c.kind==="gear"&&(c.empty===true?!!hero.equipped[c.slot]:hero.equipped[c.slot]!==c.uid)))
      return {ok:false,reason:"native-pair-rejected"};
    const skills=flowSkills?.(hero);
    if(skills&&selectedSkills.some(id=>!skills.has(id))||skills&&focus&&!skills.has(focus)||skills&&deity&&!skills.get(deity)?.deity)
      return {ok:false,reason:"requires-full-flow-rebuild"};
    const reasons=[];
    if(changes.some(c=>c.kind==="card"||c.kind==="gear"))reasons.push("conditional-card-or-item-effects-require-native-battle-proof");
    if(changes.some(c=>c.kind==="gem"))reasons.push("skill-coverage-and-timing-require-native-battle-proof");
    if(reverseTransfers&&transfers.length!==reverseTransfers.length)return {ok:false,reason:"transfer-restore-incomplete"};return {ok:true,unknown:reasons,transfers};
  }
  const adapter={
    version:()=>version,gearDefinitions:definitions.gearDefinitions,cardDefinitions:definitions.cardDefinitions,
    gemDefinitions:hero=>definitions.gemDefinitions(hero,Object.keys(gemStock)),
    inventory:hero=>({gear:(hero.inventory??candidates()).map(i=>({id:itemId(i),uid:i.uid,item:i,locked:verrou(i),reserved:reservedUids.has(i.uid),equippedOther:wornOther.has(i.uid),transferProtected:blockedUids.has(i.uid),unavailable:!!i.owner&&i.owner!==hero.id})),
      cards:cardStock,gems:gemStock}),
    slots,gearLegal,cardLegal,gemLegal,
    pairCandidate:r=>r.legal===true||["requires-atomic-hand-pair","requires-pair"].includes(r.reason),
    pairExtras:(hero,slot,kinds)=>slot.slot==="shield"&&kinds.includes("gear")?[{kind:"gear",slot:"shield",id:"empty-offhand",name:"Empty offhand",empty:true,uid:null,owned:true,locked:slot.locked,legal:true,unchanged:!slot.uid,sources:[],definition:{id:"empty-offhand",sources:[]}}]:[],
    pairLegal:(hero,changes)=>{
      if(changes.some(c=>c.kind==="gear"&&!c.empty&&shape(hero,{slot:c.slot},c.definition,c.item).legal!==true))return fail("pair-slot-or-class");
      if(changes.some(c=>!c.owned))return unknown("unowned-pair-needs-native-materialization");
      const candidate=strictCopy(hero,changes),r=materialize(candidate,changes);
      return r.ok?ok():fail(r.reason);
    },
    cloneForModel:strictCopy,materialize,stats:hero=>stats(strictCopy(hero)),...(native.fingerprint?{fingerprint:native.fingerprint}:{})
  };
  function draftTrial(hero,stash,row){
    const changes=row?.kind==='pair'?row.changes:[row];
    if(!Array.isArray(changes)||!changes.length||changes.length>2||row?.legal!==true||row.locked||row.owned!==true||row.unchanged)return {ok:false,reason:'candidate-unavailable'};
    if(changes.length===2&&(!changes.every(x=>x.kind==='gear')||new Set(changes.map(c=>c.slot)).size!==2))return {ok:false,reason:'unsupported-multi-treatment'};
    const before={...hero,inventory:stash.inventory},draft=structuredClone(before),account=structuredClone(stash);
    const choices=[],restore=[];
    for(const c of changes){
      const slot=slots(before).find(s=>s.slot===c.slot),prior=slot?.item;
      if(!slot||slot.locked||prior&&(protectedItem(prior)||c.kind!=="gear"&&(prior.safe||socketBlockedUids.has(prior.uid))))return {ok:false,reason:'target-protected'};
      if(c.kind==='gear'){
        if(c.empty){if(c.slot!=='shield'||changes.length!==2)return {ok:false,reason:'invalid-empty-pair'};choices.push(c);restore.push({kind:'gear',slot:c.slot,prior:prior?.uid??null,next:null});continue}
        const i=find(before,c.uid),def=definitions.gearDefinitions().find(d=>String(d.id)===String(c.id));
        if(!i||!def||protectedItem(i)||i.itemId!==Number(c.id)||shape(before,slot,def,{item:i}).legal!==true||c.item?.item&&JSON.stringify(c.item.item)!==JSON.stringify(i))return {ok:false,reason:'gear-stock-or-proof-changed'};
        choices.push({...c,definition:def});restore.push({kind:'gear',slot:c.slot,prior:prior?.uid??null,next:i.uid});
      }else if(c.kind==='card'||c.kind==='gem'){
        if(!prior||!Number.isInteger(c.hole))return {ok:false,reason:'socket-missing'};
        const card=c.kind==='card',bag=card?'cards':'jewels',current=prior[bag]?.[c.hole]??null,next=card?Number(c.id):String(c.id),def=(card?definitions.cardDefinitions():definitions.gemDefinitions(before,Object.keys(stash.jewels??{}))).find(d=>String(d.id)===String(c.id));
        if(current!==c.prior||current===next||!def||available(stash[bag],bag,next)<1)return {ok:false,reason:'socket-stock-or-proof-changed'};
        account[bag]??={};if(--account[bag][next]===0)delete account[bag][next];
        if(current!=null){const count=account[bag][current]??0;if(!Number.isSafeInteger(count)||count<0||count>=Number.MAX_SAFE_INTEGER)return {ok:false,reason:'stock-overflow'};account[bag][current]=count+1;}
        choices.push({...c,definition:def});restore.push({kind:c.kind,slot:c.slot,uid:prior.uid,hole:c.hole,prior:current,next});
      }else return {ok:false,reason:'invalid-treatment'};
    }
    const result=materialize(draft,choices);if(!result.ok)return result;
    // Complete account inventory remains in the same order and contains the
    // exact same UID set; only selected socket arrays/equipped references change.
    account.inventory=draft.inventory;draft.cards=account.cards;
    return {ok:true,draft:{hero:draft,account},restoreRef:restore.map(r=>{const t=result.transfers?.find(t=>t.slot===r.slot);return t?{...r,transfer:t}:r}),unknown:result.unknown??[]};
  }
  function restoreTrial(hero,stash,restoreRef){
    const refs=restoreRef?.changes??restoreRef;
    if(!Array.isArray(refs)||!refs.length||refs.length>2)return {ok:false,reason:'unsupported-restore-treatment'};
    const before={...hero,inventory:stash.inventory},draft=structuredClone(before),account=structuredClone(stash);
    if(refs.length===2){
      if(!refs.every(x=>x.kind==='gear')||new Set(refs.map(x=>x.slot)).size!==2||!refs.every(x=>['weapon','shield'].includes(x.slot)))return {ok:false,reason:'unsupported-restore-pair'};
      const choices=[];for(const r of refs){const slot=slots(before).find(x=>x.slot===r.slot);if(!slot||slot.locked||(slot.uid??null)!==r.next)return {ok:false,reason:'pair-anchor-changed'};
        if(r.prior===null&&r.slot==='shield'){choices.push({kind:'gear',slot:r.slot,empty:true,uid:null});continue}
        const item=find(before,r.prior),def=item&&definitions.gearDefinitions().find(d=>Number(d.id)===item.itemId);
        if(!item||!def||protectedItem(item)||shape(before,slot,def,{item}).legal!==true)return {ok:false,reason:'restore-pair-gear-unavailable'};
        choices.push({kind:'gear',slot:r.slot,uid:item.uid,id:String(item.itemId),definition:def});}
      const result=materialize(draft,choices,{reverseTransfers:refs.filter(r=>r.transfer).map(r=>r.transfer)});if(!result.ok)return result;
      account.inventory=draft.inventory;draft.cards=account.cards;return {ok:true,draft:{hero:draft,account},restoreRef:{changes:structuredClone(refs)}};
    }
    const r=refs[0],currentSlot=slots(before).find(x=>x.slot===r.slot);
    if(!currentSlot||currentSlot.locked||r.kind!=="gear"&&(currentSlot.item?.safe||socketBlockedUids.has(currentSlot.uid)))return {ok:false,reason:'restore-target-protected'};
    if(r.kind==='gear'){
      if((currentSlot.uid??null)!==r.next||!r.prior)return {ok:false,reason:'mounted-anchor-changed'};
      const item=find(before,r.prior),def=item&&definitions.gearDefinitions().find(d=>Number(d.id)===item.itemId);
      if(!item||!def||protectedItem(item)||gearLegal(before,currentSlot,def,{uid:item.uid,item}).legal!==true)return {ok:false,reason:'restore-gear-unavailable'};
      const m=materialize(draft,[{kind:'gear',slot:r.slot,id:String(item.itemId),uid:item.uid,definition:def}],{reverseTransfers:r.transfer?[r.transfer]:[]});if(!m.ok)return m;
    }else if(r.kind==='card'||r.kind==='gem'){
      const item=currentSlot.item,bag=r.kind==='card'?'cards':'jewels';
      if(!item||item.uid!==r.uid||item[bag]?.[r.hole]!==r.next||!Number.isInteger(r.hole)||r.hole<0)return {ok:false,reason:'mounted-anchor-changed'};
      const stock=account[bag]??={},nextStock=stock[r.next]??0;
      if(!Number.isSafeInteger(nextStock)||nextStock<0||nextStock>=Number.MAX_SAFE_INTEGER)return {ok:false,reason:'stock-overflow'};
      if(r.prior!=null){const count=stock[r.prior];if(!Number.isSafeInteger(count)||available(stash[bag],bag,r.prior)<1)return {ok:false,reason:'restore-stock-unavailable'};
        const def=(r.kind==='card'?definitions.cardDefinitions():definitions.gemDefinitions(before,Object.keys(stash.jewels??{}))).find(d=>String(d.id)===String(r.prior));
        if(!def||(r.kind==='card'?cardLegal(before,currentSlot,def,{index:r.hole}):gemLegal(before,currentSlot,def,{index:r.hole})).legal!==true)return {ok:false,reason:'restore-socket-illegal'};
        if(--stock[r.prior]===0)delete stock[r.prior];
      }
      stock[r.next]=nextStock+1;const i=current(draft,r.slot);i[bag]=i[bag].slice();i[bag][r.hole]=r.prior??null;
    }else return {ok:false,reason:'unsupported-restore-treatment'};
    account.inventory=draft.inventory;draft.cards=account.cards;
    return {ok:true,draft:{hero:draft,account},restoreRef:{changes:structuredClone(refs)}};
  }
  return Object.freeze({...createLeijiCatalog(adapter),baseline:hero=>stats(strictCopy(hero)),draftTrial,restoreTrial});
}
