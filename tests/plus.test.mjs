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
test("presence sends tab visibility without account identifiers and drops stale callbacks",async()=>{
  globalThis.document={getElementById:()=>null,hidden:false,addEventListener(){},removeEventListener(){}};
  let sync,tracked,removed=false;
  const c={on(_,__,cb){sync=cb;return c},subscribe(cb){cb("SUBSCRIBED")},async track(v){tracked=v},presenceState:()=>({a:[tracked]})};
  const p=monitor({channel:name=>{assert.match(name,/^save-[0-9a-f]{64}$/);return c},async removeChannel(){removed=true}});
  await p.start("mock");
  assert.match(tracked.tab,/^\d+(-\d+){3}$/);assert.deepEqual(tracked,{online:true,tab:tracked.tab,hidden:false});
  sync();assert.match(p.text,/未偵測/);
  p.reset();sync();assert.ok(removed);assert.equal(p.text,"未連線");
});

import {smartScore,lootReview,wishHit} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {inspectProgress,compareProgress} from "../ro-survivors-frontend-2026-12-02/local-archive.js";
import {withProfile} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
test("compare unsocketed job scores and keep high rolls and wishes",()=>{
  const i={uid:"worn",itemId:2,cards:[123],affixes:[{stat:"skill",skill:"a",value:.19}]};
  const hero={inventory:[i],equipped:{body:"worn"},id:"hero"};
  const skills=new Set(["a"]);
  const api={skills:()=>skills,gear:{2:{}},slots:()=>["body"],usable:()=>true,score:x=>x.cards[0]?100:0};
  const review=lootReview(hero,api);
  const drop={...i,uid:"new",cards:[null],affixes:[{stat:"skill",skill:"a",value:.18},{stat:"cd",value:.05}]};
  assert.ok(smartScore(drop,0,skills)>smartScore(i,0,skills));
  assert.equal(review(drop,true),"upgrade");
  assert.equal(review({...drop,affixes:drop.affixes.slice(0,1)},true),"");
  assert.ok(wishHit(drop,{id:2,attr:"cd",skill:"a",min:18}));
  assert.ok(!wishHit(drop,{id:2,attr:"cd",skill:"b",min:18}));
  assert.deepEqual(i.cards,[123]);
});
test("queued card goals advance and stop on the last drop",()=>{
  const plan={stage:"first",rounds:10,remaining:[{key:"c1",id:"first"},{key:"c2",id:"second"}],byStage:{second:{strategy:"safe"}}};
  const session={round:1,button:{remove(){}},plan};
  const game={_m7Q:session,runCards:[1],runLoot:[]};
  finish(game,()=>assert.fail());
  clearInterval(session.timer);delete session.timer;
  assert.equal(session.plan.stage,"second");assert.equal(session.plan.strategy,"safe");
  game.runCards=[2];session.round++;
  finish(game,()=>assert.fail());assert.equal(game._m7Q,undefined);
});
test("device comparison reports differences and duplicate IDs",()=>{
  const save=n=>({data:{"ro-survivors.characters.v1":[{id:"test",level:n}],"ro-survivors.account.v1":{cards:{5:n},inventory:Array(n).fill({uid:"i"})}}});
  const a=inspectProgress(save(1)),b=inspectProgress(save(2));
  assert.equal(a.errors.length,0);assert.equal(b.errors.length,1);
  assert.match(compareProgress(a,b),/#5　1 → 2/);
  const profile=withProfile(save(1),{getItem:k=>k.endsWith("compare.test")?"false":k.endsWith("wishes.test")?'[{"id":1,"attr":"","skill":"a","min":15}]':null});
  assert.equal(profile.customV1.length,2)
});

import {todayTotals} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
test("daily desk totals count kept gear only once per metric and roll over locally",()=>{
  const i={tier:4,quality:5,affixes:[{stat:"skill",skill:"hit",value:.2}]};
  const x=todayTotals(null,"2026-12-18",{kept:[i],win:true,sales:22,seconds:35,mini:1,mvp:2,cards:3,idleMs:5500});
  const y=todayTotals(x,x.day,{kept:[],seconds:15,win:false});
  assert.deepEqual([y.rounds,y.wins,y.seconds,y.mini,y.mvp,y.perfect,y.relics,y.idleMs,y.sales],[2,1,50,1,2,1,1,5500,22]);
  assert.equal(todayTotals(y,"2026-12-19").rounds,0);
  const save={data:{"ro-survivors.characters.v1":[{id:"hero"}]}};
  assert.deepEqual(withProfile(save,{getItem:k=>k.endsWith("today.hero")?JSON.stringify(y):null}).customV1,[["today","hero",y]]);
});

import {trialSockets,trialTalents} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
test("trial uses compatible worn cards and limited jewels without changing inventory",()=>{
  const old={uid:"a",itemId:1,cards:[8,9],jewels:["str","other"]};
  const next={uid:"b",itemId:2,cards:[null],jewels:[]};
  const c={equipped:{armor:"a"},inventory:[old,next]};
  const original=JSON.stringify(c);
  const api={holes:()=>3,fitsCard:()=>true,fitsGem:()=>true,gems:()=>({hit:1}),card:String,gemLabel:String,
    trial:{gemSkill:k=>k==="str"?null:k,grade:()=>1}};
  const pick=extra=>trialSockets(c,{...c,equipped:{armor:"b"}},"hit",api,extra);
  assert.deepEqual(pick(true).hero.inventory[0].cards,[8]);
  assert.deepEqual(pick(true).hero.inventory[0].jewels,["str","hit",null]);
  assert.deepEqual(pick(false).hero.inventory[0].jewels,["str",null,null]);
  assert.deepEqual(pick(true).missing,["9","other"]);
  assert.equal(JSON.stringify(c),original)
});
test("trial respects branch count, prerequisites and available points",()=>{
  const c={job:"assassin",talents:{},jobLevel:2};
  const nodes=[{id:"base",job:c.job,branch:2,maxRank:1},{id:"skill",learn:"x",req:"base",job:c.job,branch:2,maxRank:1}];
  const r={nodes:()=>nodes,limit:()=>2,selection:h=>[h.spec,h.secondarySpec],
    can:(h,t)=>Object.keys(h.talents).length<h.jobLevel&&(!t.req||h.talents[t.req]>0)};
  const plans=trialTalents(c,"x",r);
  assert.equal(plans.length,2);
  assert.ok(plans.every(p=>p.secondarySpec===2&&p.talents.skill===1&&p.talents.base===1));
  assert.deepEqual(trialTalents({...c,jobLevel:1},"x",r),[]);
  assert.deepEqual(c.talents,{})
});
