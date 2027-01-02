// Stage only an owner-authorized candidate kit on a private draft. The
// native adapter supplies legality, native item/card/gem operations and CAS.
// This module never changes worn equipment, talents, plan or the real save.
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function prepareLeijiCandidate(state,request,adapter){
  const fail=reason=>({ok:false,reason});
  if(adapter.valid()!==true||!request?.slots?.length||request.slots.length>10||new Set(request.slots.map(s=>s.slot)).size!==request.slots.length)return fail("candidate-preparation-invalid");
  const draft=structuredClone(state),h=draft.hero,a=draft.account;
  a.cards??={};a.jewels??={};
  const worn=new Set(Object.values(h.equipped??{})),used=new Set(),unique=new Set(),looseNeed={cards:{},jewels:{}},work=[],report={gear:0,cards:0,refined:0,crafts:0,legendary:0},changed=new Set();
  const all=()=>a.inventory,counts=(obj,k)=>obj[k]??0;
  try{
    for(const s of request.slots){
      if(adapter.valid()!==true||!adapter.slotLegal(draft,s,request)||!Array.isArray(s.cards)||!Array.isArray(s.gems)||s.gems.length!==2)return fail("candidate-slot-not-legal");
      const matches=i=>i?.itemId===s.id&&i.tier===4&&i.quality===5&&i.affixes?.some(x=>x.stat==="cd"&&x.value>=.04)&&i.affixes?.some(x=>x.stat==="skill"&&x.skill===s.affix&&x.value>=.20)&&adapter.itemLegal(draft,i,s,request);
      const full=i=>matches(i)&&(!adapter.refinable(s.id)||i.refine===10)&&eq(i.cards??[],s.cards)&&eq(i.jewels??[],s.gems);
      let item=s.uid&&all().find(i=>i.uid===s.uid);
      if(s.uid&&(!item||s.expectedAffixes&&!eq(s.expectedAffixes,item.affixes)))return fail("candidate-context-changed");
      if(s.reuseWorn){
        if(!item||h.equipped[s.slot]!==item.uid||!matches(item)||used.has(item.uid)||adapter.canReuseWorn?.(state,item)!==true||adapter.refinable(s.id)&&item.refine!==10||item.cards?.length!==s.cards.length||item.jewels?.length!==2)return fail("candidate-worn-reuse-invalid");
        used.add(item.uid);
        for(const id of s.cards){if(!id)continue;if(!adapter.cardLegal(s.id,id)||adapter.cardUnique(id)&&unique.has(id))return fail("candidate-card-illegal");unique.add(id);}
        if(s.gems.some(k=>!adapter.gemLegal(draft,s.id,k,request)))return fail("candidate-gem-illegal");
        for(const [field,want] of [["cards",s.cards],["jewels",s.gems]])for(let i=0;i<want.length;i++)if(want[i]&&want[i]!==item[field][i])looseNeed[field][want[i]]=(looseNeed[field][want[i]]??0)+1;
        continue;
      }
      if(item&&(!matches(item)||used.has(item.uid)||adapter.protected(state,item)&&!(worn.has(item.uid)&&h.equipped[s.slot]===item.uid&&full(item)&&adapter.canReuseWorn?.(state,item)===true)||worn.has(item.uid)&&(!full(item)||h.equipped[s.slot]!==item.uid)))return fail("candidate-context-changed");
      // Inventory may have changed between planning and preparation. Recheck
      // shortages before dispatch, picking an existing legal unmounted UID.
      if(!item)item=all().filter(i=>matches(i)&&!used.has(i.uid)&&!worn.has(i.uid)&&!adapter.protected(state,i)).sort((x,y)=>(adapter.compareGear?.(x,y)??((y.refine??0)-(x.refine??0)))||Number(full(y))-Number(full(x))||x.uid.localeCompare(y.uid))[0];
      if(!item){if((adapter.storageCount?.(draft)??all().length)>=6000)return fail("candidate-storage-capacity");item=adapter.issue(draft,s,request);if(!item||!matches(item)||all().some(i=>i.uid===item.uid))return fail("candidate-dispatch-illegal");all().push(item);report.gear++;changed.add(item.uid);}
      used.add(item.uid);
      if(s.cards.length!==item.cards?.length)return fail("candidate-card-slots");
      for(const id of s.cards){if(!id)continue;if(!adapter.cardLegal(s.id,id)||adapter.cardUnique(id)&&unique.has(id))return fail("candidate-card-illegal");unique.add(id);}
      if(s.gems.some(k=>!adapter.gemLegal(draft,s.id,k,request)))return fail("candidate-gem-illegal");
      if(full(item))continue;
      if(worn.has(item.uid))return fail("candidate-worn-protected");
      item.jewels??=Array(2).fill(null);
      if(item.jewels.length!==2)return fail("candidate-jewel-slots");
      work.push({s,item,full});
    }
    // Select and validate the complete editable kit first. Return every
    // replaceable socket before testing shortages: two spare pieces may
    // already contain one another's desired cards/gems. Never touch worn,
    // explicitly protected, foreign or rollback gear in this pass.
    for(const {s,item} of work){
      for(let i=0;i<s.cards.length;i++)if(item.cards[i]&&item.cards[i]!==s.cards[i]&&!adapter.cardSet(draft,item,i,null))return fail("candidate-card-return-failed");
      for(let i=0;i<2;i++)if(item.jewels[i]!==s.gems[i]&&item.jewels[i]){const k=item.jewels[i];a.jewels[k]=counts(a.jewels,k)+1;item.jewels[i]=null;}
    }
    for(const {s,item,full} of work){
      if(adapter.valid()!==true)return fail("candidate-authority-revoked");
      if(adapter.refinable(s.id)){
        if((item.refine??0)>10)return fail("candidate-refine-over-cap");
        while((item.refine??0)<10){if(!adapter.valid()||!adapter.refine(draft,item,(item.refine??0)+1))return fail("candidate-refine-material-shortage");report.refined++;}
      }
      for(let i=0;i<s.cards.length;i++){
        const id=s.cards[i];if(item.cards[i]===id)continue;
        if(id){const reserve=state.rollback?.cards?.[id]??0;if(counts(a.cards,id)<reserve)return fail("candidate-card-reserve-corrupt");if(counts(a.cards,id)===reserve){a.cards[id]=reserve+1;report.cards++;}}
        if(!adapter.cardSet(draft,item,i,id))return fail("candidate-card-set-failed");
      }
      // All safely returnable gems were credited above; only actual net
      // shortages trigger the native legendary crafting operation.
      for(let i=0;i<2;i++){
        const key=s.gems[i];if(item.jewels[i]===key)continue;
        const reserve=state.rollback?.jewels?.[key]??0;
        while(counts(a.jewels,key)<=reserve){
          if(!adapter.valid()||report.crafts>=256)return fail("candidate-craft-retry-later");
          if(!adapter.craft(draft,key,request))return fail("candidate-gem-material-shortage");
          report.crafts++;if(counts(a.jewels,key)>reserve)report.legendary++;
        }
        if(--a.jewels[key]===0)delete a.jewels[key];item.jewels[i]=key;
      }
      if(!full(item))return fail("candidate-not-complete");
      changed.add(item.uid);
    }
    // Supply only loose deficits needed to swap matching worn kit later.
    for(const [id,n] of Object.entries(looseNeed.cards)){const reserve=state.rollback?.cards?.[id]??0;if(counts(a.cards,id)<reserve)return fail("candidate-card-reserve-corrupt");const shortage=Math.max(0,n+reserve-counts(a.cards,id));if(shortage){a.cards[id]=counts(a.cards,id)+shortage;report.cards+=shortage;}}
    for(const [key,n] of Object.entries(looseNeed.jewels)){const reserve=state.rollback?.jewels?.[key]??0;while(counts(a.jewels,key)<n+reserve){if(!adapter.valid()||report.crafts>=256)return fail("candidate-craft-retry-later");const before=counts(a.jewels,key);if(!adapter.craft(draft,key,request))return fail("candidate-gem-material-shortage");report.crafts++;report.legendary+=counts(a.jewels,key)-before;}}
    if(!eq(state.hero,draft.hero)||state.account.inventory.some(i=>!all().some(j=>j.uid===i.uid))||new Set(all().map(i=>i.uid)).size!==all().length)return fail("candidate-conservation");
    const original=new Map(state.account.inventory.map(i=>[i.uid,i]));
    if(all().some(i=>original.has(i.uid)&&!changed.has(i.uid)&&!eq(i,original.get(i.uid))))return fail("candidate-unrelated-gear-changed");
    const costs={kafra:(state.account.kafra??0)-(a.kafra??0),dust:(state.account.dust??0)-(a.dust??0)};
    for(const [id,n] of Object.entries(state.account.materials??{})){const cost=n-(a.materials?.[id]??0);if(cost)costs["material:"+id]=cost;}
    if(Object.values(costs).some(n=>!Number.isSafeInteger(n)||n<0)||Object.entries(a.materials??{}).some(([id,n])=>n>(state.account.materials?.[id]??0)))return fail("candidate-resource-conservation");
    return {ok:true,draft,report,costs,changed:[...changed],chosen:[...used]};
  }catch{return fail("candidate-preparation-native-error")}
}

// Primary repair has no provisioning fallback: if the exact owned spare or
// current worn item changed, replan. Refine only, without touching sockets,
// worn equipment, card/gem stock, or issuing another item.
export function prepareLeijiPrimaryRefinement(state,request,adapter){
  const fail=reason=>({ok:false,reason});
  if(adapter.valid()!==true||request?.primaryRepair!==true||!request.slots?.length||request.slots.length>10||new Set(request.slots.map(s=>s.slot)).size!==request.slots.length||new Set(request.slots.map(s=>s.uid)).size!==request.slots.length)return fail("primary-repair-invalid");
  const draft=structuredClone(state),h=draft.hero,a=draft.account,inventory=a.inventory;
  const changed=[],worn=new Set(Object.values(h.equipped??{})),report={gear:0,cards:0,refined:0,crafts:0,legendary:0};
  try{
    for(const s of request.slots){
      const old=inventory.find(i=>i.uid===s.prior),item=inventory.find(i=>i.uid===s.uid);
      if(adapter.valid()!==true||h.equipped[s.slot]!==s.prior||!old||!item||worn.has(item.uid)||item.itemId!==old.itemId||item.itemId!==s.id||old.refine!==10||item.refine!==s.refine||!Number.isInteger(item.refine)||item.refine<0||item.refine>=10||!eq(item.affixes,s.affixes)||adapter.protected(state,item)||adapter.repairLegal?.(state,old,item,s,request)!==true||adapter.refinable(s.id)!==true)return fail("primary-repair-context-changed");
      const original=structuredClone(item);
      while(item.refine<10){if(adapter.valid()!==true||!adapter.refine(draft,item,item.refine+1))return fail("primary-repair-material-shortage");report.refined++;}
      // Native refine may only change refinement. Do not tolerate changes
      // to skill rolls, sockets or sale protection.
      if(!eq({...item,refine:original.refine},original))return fail("primary-repair-item-changed");
      changed.push(item.uid);
    }
    if(!eq(state.hero,h)||!eq(state.account.cards,a.cards)||!eq(state.account.jewels,a.jewels)||inventory.length!==state.account.inventory.length||inventory.some((i,n)=>i.uid!==state.account.inventory[n].uid||!changed.includes(i.uid)&&!eq(i,state.account.inventory[n])))return fail("primary-repair-conservation");
    const costs={kafra:(state.account.kafra??0)-(a.kafra??0),dust:(state.account.dust??0)-(a.dust??0)};
    for(const [id,n] of Object.entries(state.account.materials??{})){const cost=n-(a.materials?.[id]??0);if(cost)costs["material:"+id]=cost;}
    if(Object.values(costs).some(n=>!Number.isSafeInteger(n)||n<0)||Object.entries(a.materials??{}).some(([id,n])=>n>(state.account.materials?.[id]??0)))return fail("primary-repair-resource-conservation");
    return {ok:true,draft,report,costs,changed,chosen:changed};
  }catch{return fail("primary-repair-native-error")}
}
