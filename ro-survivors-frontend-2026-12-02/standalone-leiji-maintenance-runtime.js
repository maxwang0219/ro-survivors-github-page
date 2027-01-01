// Sequential maintenance loop used only at an authorized native safe boundary.
// Every native draft must receive a fresh single-use grant and durable commit.
// A 70% craft is retried until stock satisfies the real demand, not forced.
export async function executeLeijiMaintenance({read,planner,requests,policy,authorize,commit,valid=()=>false,yieldTask=()=>new Promise(r=>setTimeout(r,0)),warehousePerBoundary=25,maxActions=1000}={}){
  if(!planner||typeof requests!=="function"||typeof read!=="function"||!Number.isSafeInteger(maxActions)||maxActions<1)return {ok:false,reason:"invalid-native-maintenance"};
  const summary={refined:0,craftAttempts:0,legendary:0,warehouseMoved:0,warehouseSold:0,earned:0,actions:0};
  let warehouse=0;
  for(let i=0;i<maxActions;i++){
    if(valid()!==true)return {ok:false,reason:"player-control-revoked",summary};
    const state=read();if(!state)return {ok:false,reason:"state-unavailable",summary};
    let plan=null,grant=null,denied=false;
    for(const request of requests(state)){
      if(warehouse>=warehousePerBoundary&&["warehouse","warehouseSell"].includes(request.kind))continue;
      const next=planner.plan(state,request,policy);
      if(!next.ok)continue;
      let issued;
      try{issued=authorize(next,state)}catch{return {ok:false,reason:"native-maintenance-commit-error",summary}}
      if(issued&&issued.active()===true){plan=next;grant=issued;break}
      issued?.retire();
      if(valid()!==true)return {ok:false,reason:"player-control-revoked",summary};
      // A spent craft/refine budget must not prevent a separately authorized
      // owned-gem fill or exact-sale action. Never retry this denied plan here.
      denied=true;
    }
    if(!plan)return {ok:true,reason:denied?"remaining-actions-not-authorized":"satisfied-or-insufficient-stock",summary};
    let receipt;
    try{
      const result=planner.materialize(state,plan);
      if(!result.ok||valid()!==true||grant.active()!==true)return {ok:false,reason:result.reason??"revoked-before-commit",summary};
      if(await commit(state,result.draft,grant.active)!==true)return {ok:false,reason:"durable-commit-failed",summary};
      receipt=result.receipt;
    }catch{return {ok:false,reason:"native-maintenance-commit-error",summary}}
    finally{grant.retire()}
    summary.actions++;
    if(receipt.kind==="refine")summary.refined+=receipt.to-receipt.from;
    else if(receipt.kind==="craft"){summary.craftAttempts++;summary.legendary+=Number(receipt.legendary===true)}
    else if(receipt.kind==="warehouse"){warehouse++;summary.warehouseMoved++}
    else if(receipt.kind==="warehouseSell"){warehouse++;summary.warehouseSold++;summary.earned+=receipt.price}
    await yieldTask();
  }
  return {ok:true,reason:"safe-boundary-action-limit",summary};
}
