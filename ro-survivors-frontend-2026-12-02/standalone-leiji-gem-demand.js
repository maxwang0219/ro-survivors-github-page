// Determine only actual missing/low-grade/incompatible equipped jewel holes.
// Higher-quality compatible existing choices remain intact. The native
// candidate brain may later trial a different legendary jewel deliberately.
export function leijiGemDemand({hero,plan,desired,parse,legal,holes,protectedItem}){
  const need=[],counts=new Map();
  for(const [slot,uid] of Object.entries(hero.equipped??{})){
    const item=hero.inventory?.find(x=>x.uid===uid);
    if(!item||protectedItem(item))continue;
    const targets=desired(slot,item)??[],n=holes(item);
    for(let i=0;i<n;i++){
      const current=item.jewels?.[i],g=parse(current),selected=g&&(["r","y"].includes(g.color)?g.skill??g.what:null);
      // Existing non-skill legendary jewels may be the player's better model.
      if(g?.quality===4&&legal(hero,item,current)&&(selected==null||plan.skills.includes(selected)))continue;
      const key=targets[i],next=parse(key);
      if(!next||next.quality!==4||!legal(hero,item,key))continue;
      need.push({slot,uid,index:i,prior:current??null,key});
      counts.set(key,(counts.get(key)??0)+1);
    }
  }
  return {holes:need,craft:[...counts].map(([key,quantity])=>({kind:"craft",key,quantity}))};
}
export function draftLeijiGemFill(hero,account,request,{legal,protectedItem,parse}){
  const item=hero.inventory?.find(x=>x.uid===request.uid);if(!item||hero.equipped?.[request.slot]!==request.uid||protectedItem(item)||
    (item.jewels?.[request.index]??null)!==request.prior||parse(request.key)?.quality!==4||
    !legal(hero,item,request.key)||!Number.isSafeInteger(account.jewels?.[request.key])||account.jewels[request.key]<1)return null;
  const draft=structuredClone(hero),stash=structuredClone(account),i=draft.inventory.find(x=>x.uid===request.uid),a=stash.inventory.find(x=>x.uid===request.uid);
  if(!i||!a||JSON.stringify(i)!==JSON.stringify(a))return null;
  i.jewels=[...(i.jewels??[])];i.jewels[request.index]=request.key;a.jewels=i.jewels.slice();
  if(--stash.jewels[request.key]===0)delete stash.jewels[request.key];
  if(request.prior){const old=stash.jewels[request.prior]??0;if(!Number.isSafeInteger(old)||old<0||old>=Number.MAX_SAFE_INTEGER)return null;stash.jewels[request.prior]=old+1;}
  return {hero:draft,account:stash};
}
