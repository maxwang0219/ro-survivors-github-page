import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {pruneDetachedRenderUpdates,releaseFinishedBattleResult} from "../ro-survivors-frontend-2026-12-02/standalone-render-queues.js";
const group=()=>({childrenToUpdate:Object.create(null),childrenRenderablesToUpdate:{index:0,list:[]},renderGroupChildren:[]});
const child=(parentRenderGroup,relativeRenderGroupDepth=1,destroyed=false)=>({parentRenderGroup,relativeRenderGroupDepth,destroyed});
const queue=(pending,stale=[])=>({index:pending.length,list:[...pending,...stale]});
test("native render-group ownership, depth and update order survive pruning",()=>{
  const root=group(),nested=group(),other=group();
  root.renderGroupChildren.push(nested);
  const a=child(root),b=child(root),dead=child(root,1,true),detached=child(null),moved=child(nested),deeper=child(root,2),c=child(nested),neverPending=child(root),second=child(nested,2);
  root.childrenToUpdate[1]=queue([a,dead,detached,b,moved,deeper,a],[neverPending]);
  root.childrenToUpdate[2]=queue([deeper,b]);
  root.childrenRenderablesToUpdate=queue([b,dead,detached,a],[neverPending]);
  nested.childrenToUpdate[1]=queue([c,moved,child(other)]);
  nested.childrenToUpdate[2]=queue([second]);
  const before=root.childrenToUpdate[1];assert.equal(pruneDetachedRenderUpdates(root),10);
  assert.equal(root.childrenToUpdate[1],before,"retain native queue object");
  assert.deepEqual(root.childrenToUpdate[1],queue([a,b,a]));
  assert.deepEqual(root.childrenToUpdate[2],queue([deeper]));
  assert.deepEqual(root.childrenRenderablesToUpdate,queue([b,a]));
  assert.deepEqual(nested.childrenToUpdate[1],queue([c,moved]));
  assert.deepEqual(nested.childrenToUpdate[2],queue([second]));
  assert.equal(pruneDetachedRenderUpdates(root),0);
});
test("400 no-render scene lifecycles retain only live stage entries",()=>{
  const root=group(),persistent=child(root);
  root.childrenToUpdate[1]=queue([persistent]);
  let dead;
  for(let round=0;round<400;round++){
    const q=root.childrenToUpdate[1],live=Array.from({length:800},()=>child(root));
    for(const item of live)q.list[q.index++]=item;
    // Simulate native X3.removeChild and destroyed sprites from the old world.
    for(const item of live){item.parentRenderGroup=null;item.destroyed=true;dead=item}
    assert.equal(pruneDetachedRenderUpdates(root),800);
    assert.equal(q.index,1);assert.deepEqual(q.list,[persistent]);
    assert.ok(!q.list.includes(dead));
  }
});
test("normal renderer's already-drained queues remain empty; malformed shapes untouched",()=>{
  const root=group(),live=child(root);
  root.childrenToUpdate[1]=queue([], [live,null,child(null)]);
  root.childrenToUpdate[2]={index:99,list:[live]};
  assert.equal(pruneDetachedRenderUpdates(root),3);
  assert.deepEqual(root.childrenToUpdate[1],queue([]));
  assert.deepEqual(root.childrenToUpdate[2],{index:99,list:[live]});
  assert.equal(pruneDetachedRenderUpdates(null),0);
});
test("only departing completed battle results release their dynamic world closures",()=>{
  let touched=0;
  const restart={onclick:()=>{}},stats={replaceChildren(){touched++}},replay={remove(){touched++}},revive={remove(){touched++}};
  const doc={getElementById:key=>({"btn-restart":restart,"go-stats":stats,"pt-replay":replay,"btn-revive":revive})[key]};
  assert.equal(releaseFinishedBattleResult(doc,{state:"playing"}),false);
  assert.equal(releaseFinishedBattleResult(doc,{state:"paused"}),false);
  assert.equal(touched,0);assert.equal(typeof restart.onclick,"function");
  assert.equal(releaseFinishedBattleResult(doc,{state:"over"}),true);
  assert.equal(restart.onclick,null);assert.equal(touched,3);
});
test("the native Game compacts during fixed ticks and after scene teardown",()=>{
  const source=fs.readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  assert.ok(source.includes("this.time>=this._renderQueuePrunedAt+5"));
  assert.ok(source.includes("()=>this.entityLayer.destroy({children:!0}),()=>pruneDetachedRenderUpdates(this.app?.stage?.renderGroup),()=>this.world3d.dispose()"));
  assert.ok(source.includes("a(()=>releaseFinishedBattleResult(document,e))"));
  assert.ok(source.includes('Te("go-stats").innerHTML='));
  assert.ok(source.includes('Te("btn-restart").onclick=()=>'));
});
