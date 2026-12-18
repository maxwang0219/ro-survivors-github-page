import test from "node:test";
import assert from "node:assert/strict";
import {matchesKeep,saleRule,transfers} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {monitor} from "../ro-survivors-frontend-2026-12-02/local-archive.js";
import {z12 as finish} from "../ro-survivors-frontend-2026-12-02/ui-session.js";
test("card and jewel slots never overwrite or consume an incompatible item",()=>{
  const from={cards:[1,2,3],jewels:["a","b"]};
  const to={cards:[5,null],jewels:["c"]};
  assert.deepEqual(transfers(from,to,2,(_,v)=>v!==1),{cards:[{v:2,i:1,j:1}],jewels:[{v:"a",i:0,j:1}]});
  assert.deepEqual(transfers(from,to,1,k=>k==="jewels"),{cards:[],jewels:[]});
  assert.deepEqual(from.jewels,["a","b"]);
});
test("retention takes priority over slot and foreign sales",()=>{
  const i={affixes:[{stat:"skill",skill:"bash",value:.19},{stat:"str",value:2}]};
  const rule=r=>saleRule(i,"body",true,new Set(["bash"]),19,r);
  assert.equal(rule({slots:{body:17}}),17);
  assert.equal(rule({foreign:true}),-1);
  assert.equal(rule({foreign:true,pair:["str"],minRoll:19}),0);
  assert.equal(matchesKeep(i,{pair:["str"],minRoll:20}),false);
  assert.equal(matchesKeep(i,{pair:["str","cd"]}),false);
  assert.equal(rule({foreign:true,skills:["bash"]}),0);
});
test("completion limits stop the queue before replay",()=>{
  for(const plan of [{losses:2,fails:1},{deadline:1},{goal:"c42",found:1,quantity:2}]){
    const session={round:1,button:{remove(){}},plan:{rounds:10,...plan}};
    const g={_m7Q:session,runCards:[42],runLoot:[]};
    finish(g,()=>assert.fail(),new Map(),()=>null,{won:false});
    if(session.timer)clearInterval(session.timer);
    assert.equal(g._m7Q,undefined);
    assert.ok(session.reason);
  }
});
test("presence sends only online status and drops stale callbacks",async()=>{
  globalThis.document={getElementById:()=>null};
  let sync,tracked,removed=false;
  const c={on(_,__,cb){sync=cb;return c},subscribe(cb){cb("SUBSCRIBED")},async track(v){tracked=v},presenceState:()=>({a:[{}]})};
  const p=monitor({channel:name=>{assert.match(name,/^save-[0-9a-f]{64}$/);return c},async removeChannel(){removed=true}});
  await p.start("mock");
  assert.deepEqual(tracked,{online:true});
  sync();assert.match(p.text,/未偵測/);
  p.reset();sync();assert.ok(removed);assert.equal(p.text,"未連線");
});
