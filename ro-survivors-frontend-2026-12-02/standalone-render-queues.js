// Pixi's shared application stage outlives each Game. A removed child can
// remain in its render group's pending transform/view arrays until a render.
// AFK minimal/hidden/offline simulation can run thousands of updates without
// rendering, so release *only* nodes which the native render group no longer
// owns; never reset the group or discard pending live transforms.
function compact(queue,group,depth){
  if(!queue||!Array.isArray(queue.list)||!Number.isInteger(queue.index)||queue.index<0||queue.index>queue.list.length)return 0;
  const {list}=queue,oldLength=list.length;
  let write=0;
  for(let read=0;read<queue.index;read++){
    const child=list[read];
    if(!child||child.destroyed||child.parentRenderGroup!==group)continue;
    // An object reparented within the same group is queued at its new depth by
    // Pixi addChild. Its stale entry at the old depth cannot update correctly.
    if(depth!==undefined&&String(child.relativeRenderGroupDepth)!==depth)continue;
    list[write++]=child;
  }
  queue.index=write;
  // Entries past `index` are no longer pending; trimming also releases any
  // non-null capacity slots left behind by a previous render.
  list.length=write;
  return oldLength-write;
}

export function pruneDetachedRenderUpdates(rootGroup){
  if(!rootGroup)return 0;
  let removed=0;
  const visited=new Set(),pending=[rootGroup];
  while(pending.length){
    const group=pending.pop();
    if(!group||visited.has(group))continue;
    visited.add(group);
    for(const [depth,queue] of Object.entries(group.childrenToUpdate??{}))removed+=compact(queue,group,depth);
    removed+=compact(group.childrenRenderablesToUpdate,group);
    if(Array.isArray(group.renderGroupChildren))for(const nested of group.renderGroupChildren)pending.push(nested);
  }
  return removed;
}

// Called only when a completed battle actually leaves, not while the player
// is reading its receipt. DC() rebuilds go-stats and its restart handler for
// every completed battle; summary and the revive offer recreate their own
// dynamic buttons. Do not touch these controls in active/paused battles.
export function releaseFinishedBattleResult(doc,game){
  if(game?.state!=="over")return false;
  const restart=doc.getElementById("btn-restart");
  if(restart)restart.onclick=null;
  doc.getElementById("go-stats")?.replaceChildren();
  doc.getElementById("pt-replay")?.remove();
  doc.getElementById("btn-revive")?.remove();
  return true;
}
