import test from "node:test";
import assert from "node:assert/strict";
import {z7 as pick,z8 as chest,z9 as move,z11 as stop,z12 as finish,leijiReadiness,saveChestPreset,applyChestPreset,clearChestTargets,chestPresetState} from "../ro-survivors-frontend-2026-12-02/ui-session.js";

test("Leiji pre-run checks summarize the configured run and flag missing setup",()=>{
  assert.equal(leijiReadiness({stage:"abyss",rounds:200,skills:["heal"],targets:[{id:"p_hp"}]}).ready,true);
  const check=leijiReadiness({rounds:0,autoRevive:true,reviveBalance:5,reviveCost:10});
  assert.equal(check.ready,false);
  assert.equal(check.issues.length,3);
});
test("Leiji chest favorites save, restore, cap at four, and clear only active targets",()=>{
  const plan={targets:[{id:"p_hp",slot:"potion"}]};
  saveChestPreset(plan,"heal");plan.targets=[{id:"b_atk",slot:"blessing"}];
  assert.equal(applyChestPreset(plan,0),true);assert.equal(plan.targets[0].id,"p_hp");
  for(let i=0;i<5;i++){plan.targets=[{id:`x${i}`,slot:"dish"}];saveChestPreset(plan,`set${i}`)}
  assert.equal(chestPresetState(plan).length,4);assert.equal(applyChestPreset(plan,99),false);
  const reloaded=JSON.parse(JSON.stringify(plan));assert.equal(applyChestPreset(reloaded,3),true);

  clearChestTargets(plan);assert.deepEqual(plan.targets,[]);assert.equal(chestPresetState(plan).length,4);
});function battle(draws=[]) {
  return {
    _m7Q:{plan:{skills:["a","b"],focus:"b",deity:"a",chest:"quality"}},
    level:5,slots:[],maxSkills:2,perksLeft:{reroll:draws.length,focus:1},focused:new Set(),
    freshChoices(){return ["a","b"].filter(id=>!this.slots.includes(id)).map(id=>({id,isNew:true}))},
    rerollDeck(){this.perksLeft.reroll--;return draws.shift()},
    focusCard(card){this.focused.add(card.id);this.perksLeft.focus--}
  };
}
const a={id:"a",isNew:true},b={id:"b",isNew:true},other={id:"other",isNew:true};
test("reroll only until a requested skill appears",()=>{
  const g=battle([[other],[b],[a]]);
  assert.equal(pick(g,[other]),b);
  assert.equal(g.perksLeft.reroll,1);
  assert.equal(pick(g,[a,b]),a);
  assert.equal(g.perksLeft.reroll,1);
});
test("no rerolls left: prefer a learned upgrade to filling a reserved slot",()=>{
  const g=battle([[other,{id:"a"}]]);
  g.slots=["a"];
  assert.equal(pick(g,[other]).id,"a");
  assert.equal(g.perksLeft.reroll,0);
  assert.equal(pick(g,[other]),other);
});
test("full build spends remaining rerolls on focus, then uses the focus perk only once",()=>{
  const g=battle([[{id:"b"}]]);
  g.slots=["a","b"];
  assert.equal(pick(g,[{id:"a"}]).id,"b");
  assert.equal(g.perksLeft.focus,0);
  assert.equal(pick(g,[{id:"b"}]).id,"b");
  assert.equal(g.perksLeft.focus,0);
});
test("unlearned focus does not burn rerolls after slots fill",()=>{
  const g=battle([[b]]);
  g.slots=["a","other"];
  assert.equal(pick(g,[{id:"a"}]).id,"a");
  assert.equal(g.perksLeft.reroll,1);
});
test("chest priorities and refusing conflicting replacements",()=>{
  const g=battle();
  g.runItems={slots:new Map([["hat",{item:"cap"}]])};
  const x={slot:"hat",item:"cap",quality:2,refine:1},y={slot:"shoes",item:"boots",quality:4};
  assert.equal(chest(g,[x,y]),y);
  g._m7Q.plan.chest="refine";
  assert.equal(chest(g,[x,y]),x);
  g._m7Q.plan.chest="slot";
  assert.equal(chest(g,[x,y]),y);
  assert.equal(chest(g,[{slot:"hat",item:"other"}]),null);
});
test("auto movement walks toward uncollected experience",()=>{
  assert.deepEqual(move({player:{x:0,y:0},pickups:[{x:90,y:0,kind:"gem_blue"}],enemies:[]}),[1,0]);
});
test("final round ends training, manual stop cancels pending replay",()=>{
  for (const round of [3,2]){
    const g=battle();
    g._m7Q.round=round;
    g._m7Q.plan.rounds=3;
    g._m7Q.button={remove(){}};
    finish(g,()=>assert.fail("unexpected replay"));
    if (round===2) {assert.ok(g._m7Q.timer);stop(g)}
    assert.equal(g._m7Q,undefined);
  }
});

test("release screen when hidden, reacquire on return, release on stop",async t=>{
  const {z10:attach}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const doc=new EventTarget();
  doc.createElement=()=>({dataset:{},remove(){}});
  doc.body={append(){}};
  let requests=0,releases=0;
  globalThis.document=doc; t.after(()=>{delete globalThis.document;delete navigator.wakeLock});
  navigator.wakeLock={async request(){
    requests++;
    return Object.assign(new EventTarget(),{async release(){releases++}});
  }};
  const g={};
  attach(g,{round:1,plan:{awake:true,rounds:2}});
  await Promise.resolve();
  assert.equal(g._m7Q.button.dataset.awake,"on");
  doc.hidden=true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(releases,1);
  doc.hidden=false;
  doc.dispatchEvent(new Event("visibilitychange"));
  await Promise.resolve();
  stop(g);
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(requests,2);
  assert.equal(releases,2);
});

function chestGame() {
  const g=battle();
  g._m7Q.plan.targets=[{id:"p_cd",slot:"potion"},{id:"e_hp",slot:"elixir"}];
  g.perksLeft={reroll_card:1,reroll:1};
  g.runItems={slots:new Map(),slotItems(slot){return slot==="potion"?["p_cd","p_hp"]:["e_hp"]}};
  g.deityLearned=()=>[];
  g.chestOpts=()=>({});
  g.canRerollChestCard=()=>true;
  g.rerollChestCard=()=>{g.perksLeft.reroll_card--;return {slot:"potion",item:"p_hp"}};
  g.rerollChest=()=>{g.perksLeft.reroll--;return [{slot:"elixir",item:"e_hp"}]};
  return g;
}
const potion={slot:"potion",item:"p_cd"},miss={slot:"potion",item:"p_regen"};
test("ordered chest priorities include refinements and do not waste rerolls",()=>{
  const g=chestGame();
  g.runItems.slots.set("potion",potion);
  assert.equal(chest(g,[{slot:"elixir",item:"e_hp"},potion]),potion);
  assert.deepEqual(g.perksLeft,{reroll:1,reroll_card:1});
});
test("single reroll before full reroll; stop at first hit",()=>{
  const g=chestGame();
  assert.equal(chest(g,[miss]).item,"e_hp");
  assert.deepEqual(g.perksLeft,{reroll:0,reroll_card:0});
  const h=chestGame();
  h.rerollChestCard=()=>{h.perksLeft.reroll_card--;return potion};
  assert.equal(chest(h,[miss]),potion);
  assert.equal(h.perksLeft.reroll,1);
});
test("full reroll can reveal a slot for a single reroll",()=>{
  const g=chestGame();
  g.rerollChest=()=>{g.perksLeft.reroll--;return [miss]};
  assert.equal(chest(g,[{slot:"dish",item:"food"}]).item,"p_hp");
  assert.deepEqual(g.perksLeft,{reroll:0,reroll_card:0});
});
test("no eligible reroll uses a random current option without replacing gear",t=>{
  const g=chestGame();
  g.perksLeft={reroll:0,reroll_card:0};
  const dish={slot:"dish",item:"food"};
  t.mock.method(Math,"random",()=>0.99);
  assert.equal(chest(g,[miss,dish]),dish);
  g.runItems.slots.set("dish",{item:"other"});
  assert.equal(chest(g,[miss,dish]),miss);
});
test("unavailable targets and failed rerolls cannot loop",()=>{
  const g=chestGame();
  g.runItems.slotItems=()=>[];
  assert.equal(chest(g,[miss]),miss);
  assert.equal(g.perksLeft.reroll,1);
  const h=chestGame();
  h.rerollChestCard=()=>null;
  h.rerollChest=()=>[];
  assert.equal(chest(h,[miss]),miss);
});

test("training counts through 99 to 200 and stops at each chosen limit",t=>{
  t.mock.timers.enable({apis:["setInterval"]});
  globalThis.document={hidden:false};
  t.after(()=>{delete globalThis.document});
  for(const rounds of [1,5,10,25,50,75,100,150,200]){
    let session={round:1,plan:{rounds}};
    for(let round=1;round<=rounds;round++){
      assert.equal(session.round,round);
      const g={_m7Q:{...session,button:{remove(){}}}};
      session=null;
      finish(g,next=>{session=next});
      t.mock.timers.tick(5000);
      assert.equal(g._m7Q,undefined);
    }
    assert.equal(session,null);
  }
});

function travel({enemy=false,wall=false,rate=3}={}) {
  const p={x:0,y:0};
  const gem={x:240,y:0,kind:'gem_blue'};
  const clear=(x,y)=>!wall || x<64 || x>110 || y>98;
  const game={player:p,pickups:[gem],enemies:enemy?[{x:135,y:0}]:[],walk:{
    lineClear(a,b,c,d){
      for(let i=1;i<=25;i++) if(!clear(a+(c-a)*i/25,b+(d-b)*i/25))return false;
      return true;
    },
    nearestWalkable:(x,y)=>[x,y],
    pathTo:()=>[{x:55,y:112},{x:125,y:112},gem]
  }};
  let last=[1,0],turns=0;
  for(let frame=0;frame<180;frame++){
    for(let tick=0;tick<rate;tick++){
      game.time=(frame*rate+tick)/60;
      const [x,y]=move(game);
      assert.ok(Math.abs(Math.hypot(x,y)-1)<1e-6);
      if(x*last[0]+y*last[1]<0)turns++;
      last=[x,y];
      if(clear(p.x+x*4,p.y+y*4)){p.x+=x*4;p.y+=y*4}
      if(enemy)assert.ok(Math.hypot(p.x-135,p.y)>45);
      if(Math.hypot(p.x-gem.x,p.y)<34)return {turns,time:game.time};
    }
  }
  assert.fail("never reached pickup");
}
test("3x goes around a wall on the same simulation clock as 1x",()=>{
  assert.deepEqual(travel({wall:true}),travel({wall:true,rate:1}));
});
test("enemy between hero and gem does not cause back-and-forth steering",()=>{
  assert.equal(travel({enemy:true}).turns,0);
});
test("stalled movement changes course and ignores the stuck target",()=>{
  const g={player:{x:0,y:0},enemies:[],pickups:[{kind:"gem_blue",x:240,y:0}]};
  for(let i=0;i<60;i++){g.time=i/60;move(g)}
  assert.ok(Math.abs(move(g)[1])>.7);
});
test("an unreachable pickup is not continually repathed",()=>{
  let attempts=0;
  const g={player:{x:0,y:0},enemies:[],pickups:[{kind:"gem_blue",x:240,y:0}],
    walk:{lineClear:(a,b,x)=>x<120,nearestWalkable:(x,y)=>[x,y],pathTo(){attempts++;return null}}};
  for(let i=0;i<120;i++){g.time=i/60;move(g)}
  assert.equal(attempts,1);
});

test("paused training round-trips without controls or timers and stays character-specific",async()=>{
  const {z3:checkpoint,z4:readTraining}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const plan={stage:"prontera",skills:["a"],focus:"a",deity:"a",targets:[{slot:"potion",id:"p_cd"}],rounds:100,autoRevive:true,awake:true};
  const session={id:"hero",plan,round:35,difficulty:{pace:3}};
  const button={};
  button.self=button;
  const save=JSON.parse(JSON.stringify({stage:plan.stage,\u006c\u0065\u0069\u006a\u0069:checkpoint({...session,button,timer:button})}));
  assert.deepEqual(readTraining("hero",save),{...session,version:1});
  assert.equal(readTraining("other",save),null);
  assert.equal(readTraining("hero",{...save,stage:"geffen"}),null);
  assert.equal(readTraining("hero",{stage:"prontera"}),null);
  save.\u006c\u0065\u0069\u006a\u0069.round=101;
  assert.equal(readTraining("hero",save),null);
  assert.equal(checkpoint(null),undefined);
});
test("countdown saves the next round and manual stop cancels it",()=>{
  const g=battle();
  let queued=false;
  Object.assign(g._m7Q,{round:3,button:{remove(){}},queueNext(){queued=true},cancelQueue(){queued=false}});
  g._m7Q.plan.rounds=10;
  finish(g,()=>assert.fail("unwanted restart"));
  assert.equal(queued,true);
  stop(g);
  assert.equal(queued,false);
});

test("training clock averages settled rounds only, survives resume, and supports long sessions",async()=>{
  const {z0:duration,z1:timeText,z4:readTraining,z3:checkpoint}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  assert.equal(duration(100*3600000+61000),"100:01:01");
  assert.equal(timeText({total:0,current:15000,count:0}),"平均每場 --:--:-- · 總\u639b\u6a5f 00:00:15");
  const session={id:"x",round:3,difficulty:{pace:3},plan:{stage:"field",rounds:10,skills:[],targets:[]},
    timing:{total:360000,current:30000,count:2}};
  const data=JSON.parse(JSON.stringify(checkpoint(session)));
  const resumed=readTraining("x",{stage:"field",\u006c\u0065\u0069\u006a\u0069:data});
  assert.equal(timeText(resumed.timing),"平均每場 00:03:00 · 總\u639b\u6a5f 00:06:30");
  data.timing.total=-1;
  assert.equal(readTraining("x",{stage:"field",\u006c\u0065\u0069\u006a\u0069:data}).timing.total,0);
});

test("training counts only equipment received, across a resumed session and final report",async t=>{
  const {z2:countKept,z3:checkpoint,z4:readTraining}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const session={id:"hero",round:1,plan:{stage:"field",rounds:2,targets:[],skills:[]},difficulty:{},timing:{total:1000,current:0,count:1}};
  const loot=["weapon","armor","head_top","head_low","material","acc"].map(id=>({id}));
  const receipt=indices=>new Map(indices.map(i=>[i,"uid"+i]));
  countKept(session,loot,receipt([0,2,3,4,5]),id=>id);
  const saved=JSON.parse(JSON.stringify({...checkpoint(session),round:2}));
  const resumed=readTraining("hero",{stage:"field",\u006c\u0065\u0069\u006a\u0069:saved});
  assert.deepEqual(resumed.kept,{weapon:1,head:2,armor:0,shield:0,garment:0,shoes:0,acc:1});
  let stored,displayed;
  const oldDoc=globalThis.document,oldStore=Object.getOwnPropertyDescriptor(globalThis,"localStorage");
  try{
    globalThis.document={getElementById:()=>({prepend(node){displayed=node.textContent}}),createElement:()=>({})};
    Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{setItem(k,v){stored=v}}});
    const g={runLoot:loot,_m7Q:{...resumed,button:{remove(){}},clock:{sample(){},dispose(){}}}};
    finish(g,()=>assert.fail(),receipt([5]),id=>id);
    assert.equal(stored,displayed);
    assert.match(stored,/保留裝備共 5 件/);
    assert.match(stored.replace(/\s/g,' '),/頭部 2.*護甲 0.*飾品 2/);
    assert.match(stored,/平均每場.*總\u639b\u6a5f/);
  }finally{
    globalThis.document=oldDoc;
    if(oldStore)Object.defineProperty(globalThis,"localStorage",oldStore);
    else delete globalThis.localStorage;
  }
});

test("route prefers gear, affordable chest, then magnet regardless of distance",async()=>{
  const {z14:pending}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const gear={kind:"loot",x:780,y:0}, box={kind:"chest",x:0,y:120}, magnet={kind:"magnet",x:-50,y:0};
  const g={player:{x:0,y:0},time:0,enemies:[],pickups:[magnet,box,gear,{kind:"gem_blue",x:25,y:0}],zeny:10,chestCost:()=>10};
  assert.equal(pending(g,true),0);
  assert.ok(move(g)[0]>.95);
  gear.magnet=true;
  assert.equal(pending(g,true),0);
  gear.dead=true;
  assert.equal(pending(g,true),1);
  assert.ok(move({...g})[1]>.95);
  assert.equal(pending(g,false),2);
  assert.ok(move({...g,zeny:0})[0]<-.95);
  box.dead=true;
  assert.ok(move({...g})[0]<-.95);
  const moving={...g};
  assert.ok(move(moving)[0]<-.95);
  gear.dead=false;gear.magnet=false;
  for(let tick=1;tick<=10;tick++){moving.time=tick*.06;move(moving)}
  assert.ok(move(moving)[0]>.95);
});

test("urgent food, MVP and clustered enemies guide movement",()=>{
  const g={player:{x:0,y:0},hp:25,stats:{maxHp:100},pickups:[{kind:"meat",x:-180,y:0},{kind:"loot",x:100,y:0}],enemies:[]};
  assert.ok(move(g)[0]<-.9);
  const crowd=Array.from({length:10},()=>({x:0,y:400}));
  const lone={x:-260,y:0};
  assert.ok(move({...g,pickups:[],enemies:[lone,...crowd]})[1]>.9);
  assert.ok(move({...g,pickups:[],enemies:[...crowd,{x:990,y:0,def:{boss:"mvp"}}]})[0]>.9);
});
test("stage queue, goal and history survive a resume without double counting",async t=>{
  const {z3:checkpoint}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const oldDoc=globalThis.document,oldStore=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),store=new Map();
  globalThis.document={getElementById:()=>null};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}});
  t.after(()=>{globalThis.document=oldDoc;if(oldStore)Object.defineProperty(globalThis,"localStorage",oldStore);else delete globalThis.localStorage});
  const plan={route:[{id:"A",n:1},{id:"B",n:2}],stage:"A",rounds:3,goal:"c4001",skills:[],targets:[]};
  const base={id:"abc",round:1,plan,difficulty:{},timing:{current:2000,total:0,count:0},paid:1,spend:25};
  const run=(data,cards)=>{
    const g={_m7Q:{...data,button:{remove(){}},clock:{sample(){},dispose(){}}},runCards:cards,kills:5,bossKills:1};
    finish(g,()=>{},new Map(),()=>null,{label:data.plan.stage,card:id=>({name:String(id),rank:2}),sale:{sold:new Set([1]),points:100}});
    if(g._m7Q?.timer)clearInterval(g._m7Q.timer);
    return g._m7Q
  };
  const snap=JSON.parse(JSON.stringify(checkpoint(run(base,[]))));
  assert.equal(snap.plan.stage,"B");assert.equal(snap.report.cost,25);
  assert.equal(run({...snap,round:2},[4001,4001]),undefined);
  const b=JSON.parse(store.get("ro.results.v2.abc"));
  assert.equal(b.recent.length,1);assert.equal(b.stages.length,2);
  assert.equal(b.recent[0].sales,200);assert.equal(b.recent[0].cost,25);
  assert.equal(b.recent[0].cards[4001].hits,1);assert.equal(b.recent[0].cards[4001].qty,2);
});

test("display limits redraws without slowing simulation, then restores input and rendering",async t=>{
  const {z10:attach}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  const doc=new EventTarget(),win=new EventTarget(),nodes=[];
  doc.createElement=()=>{const n=Object.assign(new EventTarget(),{
    classList:{toggle(){},remove(){}},style:{},dataset:{},append(){},setAttribute(){},remove(){this.removed=true}
  });nodes.push(n);return n};
  doc.body={append(){}};doc.getElementById=()=>null;
  globalThis.window=win;globalThis.document=doc;
  t.after(()=>{globalThis.window=oldWindow;globalThis.document=oldDocument});
  for(const [viewMode,expected,pace] of [[0,120,5],[1,20,3],[1,15,4],[1,12,5],[2,2,5],[4,2,5],[3,30,3],[3,20,4],[3,15,5]]){
    let drawn=0;
    const render=()=>drawn++,app={stage:{},renderer:{render}};
    const g={app,difficulty:{pace},state:"playing",keys:new Set(),stats:{maxHp:10},hp:8};
    attach(g,{round:1,plan:{rounds:2,viewMode,guard:true}});
    try{
      assert.equal(g._m7Q.button.disabled,true);
      const picker=nodes.findLast(n=>n.className==="ec-priority"),plan=g._m7Q.plan;
      assert.equal(picker.value,"boss");
      picker.value="safe";picker.onchange();
      assert.equal(picker.value,"boss");
      plan.guard=false;
      plan.stage="A";plan.byStage={A:{distance:"auto"},B:{strategy:"crowd"}};
      for(const value of ["crowd","safe","boss"]){
        let released=false;
        g._m7Q.releaseFocus=()=>{released=true};
        picker.value=value;picker.onchange();
        assert.equal(plan.strategy,value);
        assert.ok(released);
        assert.deepEqual(plan.byStage,{A:{distance:"auto",strategy:value},B:{strategy:"crowd"}});
      }
      delete g._m7Q.releaseFocus;
      Object.assign(g,{time:1,player:{x:0,y:0},pickups:[],enemies:[
        ...Array.from({length:10},()=>({x:0,y:400})),{x:990,y:0,def:{boss:"mvp"}}
      ]});
      assert.ok(move(g)[0]>.9);
      picker.value="crowd";picker.onchange();
      assert.ok(move(g)[1]>.9,"change direction immediately without advancing time");
      g.hp=5;g.pickups=[{kind:"meat",x:-180,y:0}];
      picker.value="safe";picker.onchange();
      assert.ok(move(g)[0]<-.9,"prioritize healing");
      g.hp=8;
      plan.guard=true;
      if(viewMode===2||viewMode===4){
        const session=g._m7Q, button=nodes.findLast(n=>n.className==="term-pause");
        button.onclick();
        assert.equal(g.state,"playing","locked screen ignores pause");
        session.plan.guard=false;
        button.onclick();
        assert.equal(g.state,"paused");
        assert.equal(button.textContent,"繼續");
        button.onclick();
        assert.equal(g.state,"playing");
        assert.equal(button.textContent,"暫停");
        assert.equal(g._m7Q,session);
        assert.equal(session.round,1);
        session.plan.guard=true;
      }
      let frames=0;
      for(let i=0;i<120;i++){
        if(g._m7Q.frame(1000+i*1000/120))frames++;
        app.renderer.render({container:app.stage});
      }
      assert.equal(frames,expected);assert.equal(drawn,expected);
      app.renderer.render({container:{}});
      assert.equal(drawn,expected+1);
      g.state="paused";assert.equal(g._m7Q.frame(1999),true);
      g.state="over";finish(g,()=>{});
      assert.equal(g._m7Q.button.disabled,true);
      assert.equal(app.renderer.render,render);
    }finally{stop(g)}
    assert.equal(g._m7Q,undefined);
    assert.ok(nodes.filter(n=>n.className==="ec-panel").every(n=>n.removed));
  }
});

test("weapon focus follows the live basic attack outside occupied slots", () => {
  for (const basicAttack of ["dagger", "infused"]) {
    const game = battle([]);
    game.basicAttack = basicAttack;
    game._m7Q.plan.focus = "@basic";
    game.slots = ["a"];
    game.maxSkills = 1;
    game.perksLeft.focus = 0;
    const basic = { id: basicAttack, isNew: false };
    assert.equal(pick(game, [{ id: "a", isNew: false }, basic]), basic);
    game.maxSkills = 2;
    game._m7Q.plan.skills = ["b"];
    const fresh = { id: "b", isNew: true };
    assert.equal(pick(game, [basic, fresh]), fresh);
  }
});

test("training events follow the festival hosts' score limits and stay separate from expeditions", async () => {
  const { z16: events } = await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const stages = ["prontera","louyang","xmas","newyear","other"].map(id => ({
    id, map:id, season:id!=="prontera", gsMin:id==="louyang"?300:0
  }));
  assert.deepEqual(events(stages,299,"xmas").map(x=>x.id),["xmas","newyear"]);
  assert.deepEqual(events(stages,300,"xmas").map(x=>x.id),["louyang","xmas","newyear"]);
  assert.deepEqual(events(stages,300,"xmas").map(x=>[x.host,x.name]),[
    ["節慶主持人","燈籠節"],["節慶主持人","薑餅城雪夜祭"],["神社巫女","天津跨年祭"]
  ]);
  assert.ok(events(stages,300,"xmas").every(x=>x.event));
  assert.equal(events([],500,"xmas").length,0);
  assert.equal(stages[1].event,undefined);
});

test("offline training: opt in, single use across reloads, pause, cap, carry and cancellation",async t=>{
  const {offlineTraining}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const old=globalThis.document,doc=new EventTarget(),env=new EventTarget(),nodes=[];
  globalThis.document=env.document=doc;
  doc.body={append(){}};
  doc.createElement=()=>{const el={append(){},remove(){}};nodes.push(el);return el};
  t.after(()=>{globalThis.document=old});
  const store=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
  let clock=10000,elapsed=0;
  Object.assign(env,{Date:{now:()=>clock},performance:{now:()=>0},localStorage:store(),sessionStorage:store(),crypto:{randomUUID:()=>"ticket"},setInterval(){},clearInterval(){}});
  const controls={allowed:()=>true,get:()=>5,values:[1,2,3,4,5]};
  const game={state:"playing",player:{},advance:(dt,s)=>elapsed+=dt*s};
  const session={plan:{},round:1,id:"hero",timing:{current:0,total:0}};
  const hide=()=>{doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));env.dispatchEvent(new Event("pagehide"))};
  const show=()=>{doc.hidden=false;doc.dispatchEvent(new Event("visibilitychange"));env.dispatchEvent(new Event("pageshow"))};
  const attach=()=>offlineTraining(game,session,controls,env);
  assert.equal(attach(),undefined);session.plan.catchUp=true;
  assert.equal(offlineTraining({...game,coop:{}},session,controls,env),undefined);
  let a=attach();game.state="paused";hide();clock+=5000;show();assert.deepEqual(a.carry(),[]);
  game.state="playing";hide();clock+=900;show();show();assert.equal(a.carry()[0].ms,900);
  a.step();assert.equal(elapsed,2);assert.equal(a.carry()[0].ms,500);
  hide();a.dispose();clock+=1000;doc.hidden=false;
  a=attach();assert.equal(a.carry()[0].ms,1500);a.dispose();
  a=attach();assert.deepEqual(a.carry(),[]);hide();clock+=86400000;show();
  assert.equal(a.carry()[0].ms,8*3600000);nodes.at(-1).onclick();assert.deepEqual(a.carry(),[]);a.dispose();
});

test("weapon defaults, including short ranged whip, respect manual overrides",async()=>{
  const {combatStyle}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  for(const kind of ["bow","rod","gun","shuriken","instrument","whip"]){
    assert.equal(combatStyle(undefined,"atk_"+kind),"ranged");
    assert.equal(combatStyle("melee","atk_"+kind),"melee");
  }
  for(const kind of ["sword","dagger","katar","lance","knuckle","book","blunt","fist"]){
    assert.equal(combatStyle("auto","atk_"+kind),"melee");
    assert.equal(combatStyle("ranged","atk_"+kind),"ranged");
  }
});
function approach(weaponBasic,boss,distance="auto",loot=false,pace=1){
  const enemy={x:0,y:0,def:{boss}},player={x:500,y:0};
  const game={player,weaponBasic,basicAttack:"atk_infused",enemies:[enemy],
    pickups:loot?[{kind:"loot",x:0,y:0}]:[],_m7Q:{plan:{distance}}};
  const samples=[];
  for(let frame=0;frame<300/pace;frame++)for(let tick=0;tick<pace;tick++){
    game.time=(frame*pace+tick)/60;
    const [x,y]=move(game);
    player.x+=x*3;player.y+=y*3;
    samples.push(Math.hypot(player.x,player.y));
  }
  return samples.slice(-120);
}
test("ranged stays inside reach, gives bosses more room, and ignores bait under a boss",()=>{
  const normal=approach("atk_bow",null),mini=approach("atk_bow","mini"),mvp=approach("atk_bow","mvp");
  assert.ok(Math.min(...normal)>185);
  assert.ok(Math.min(...mini)>Math.max(...normal));
  assert.ok(Math.min(...mvp)>Math.max(...mini)&&Math.max(...mvp)<600);
  assert.deepEqual(mvp,approach("atk_bow","mvp","auto",false,5));
  assert.ok(Math.min(...approach("atk_rod","mvp","auto",true))>335);
  assert.ok(Math.min(...approach("atk_dagger","mini","ranged"))>265);
  assert.ok(approach("atk_whip","mvp").every(d=>d>105&&d<=150));
  assert.ok(approach("atk_dagger","mvp").every(d=>d<75));
  assert.ok(approach("atk_bow",null,"melee").every(d=>d<75));
});
test("a ranged fighter retreats from a flanking boss, escapes along walls, then resumes looting",()=>{
  const boss={x:90,y:0,def:{boss:"mvp"}};
  const g={weaponBasic:"atk_bow",player:{x:0,y:0},time:0,enemies:[boss],
    pickups:[{kind:"chest",x:85,y:0}],_m7Q:{plan:{strategy:"crowd"}}};
  assert.ok(move(g)[0]<-.8);
  g.walk={lineClear:(x,y,X)=>X>=0};
  g.time=.2;
  const [x,y]=move(g);
  assert.ok(x>=0&&Math.abs(y)>.8);
  boss.dead=true;
  g.time=.4;
  assert.ok(move(g)[0]>.4);
});
test("training distance survives custom cloud backup and validation",async()=>{
  const {withProfile,checkProfile}=await import("../ro-survivors-frontend-2026-12-02/cloud-profile.js");
  const save={data:{"ro-survivors.characters.v1":[{id:"example"}]}};
  const plan={distance:"auto",skipGreedyLoot:false,stage:"field",rounds:10,skills:[],targets:[],profiles:{field:{distance:"ranged",skipGreedyLoot:true,skills:[],targets:[]}}};
  const result=withProfile(save,{getItem:key=>key.endsWith(".plan.v1.example")?JSON.stringify(plan):null});
  assert.deepEqual(checkProfile(result)[0][2],plan);
  result.customV1[0][2].profiles.field.distance="invalid";
  assert.throws(()=>checkProfile(result));
});

function walkFrames(game, start, end) {
  for(let frame=start;frame<end;frame++){
    game.time=frame/60;
    const [x,y]=move(game);
    game.player.x+=x*3;
    game.player.y+=y*3;
    if(game.bounds){
      assert.ok(game.player.x>=0 && game.player.x<=2000);
      assert.ok(game.player.y>=0 && game.player.y<=2000);
    }
  }
}

test("idle navigation leaves all four corners",()=>{
  for(const x of [16,1984])for(const y of [16,1984]){
    const player={x,y};
    walkFrames({player,bounds:{x0:0,x1:2000,y0:0,y1:2000},pickups:[],enemies:[]},0,120);
    assert.ok(Math.min(player.x,player.y,2000-player.x,2000-player.y)>140);
  }
});

test("cornered bow user slips past a diagonal MVP and restores range",()=>{
  const player={x:25,y:25};
  const game={player,bounds:{x0:0,x1:2000,y0:0,y1:2000},weaponBasic:"atk_bow",
    enemies:[{x:195,y:195,def:{boss:"mvp"}}],pickups:[]};
  for(let i=0;i<240;i++){
    walkFrames(game,i,i+1);
    assert.ok(Math.hypot(player.x-195,player.y-195)>155);
  }
  assert.ok(Math.hypot(player.x-195,player.y-195)>330);
});

test("a repeating track around blocked loot triggers a temporary detour",()=>{
  const player={x:0,y:0};
  const game={player,pickups:[{kind:"loot",x:300,y:0}],enemies:[],
    walk:{lineClear:(a,b,x,y)=>x<65,nearestWalkable:(x,y)=>[x,y],
      pathTo:()=>[{x:45,y:0},{x:300,y:0}]}};
  for(let i=0;i<=120;i++){
    game.time=i/60;
    player.x=-55+55*Math.cos(Math.PI*game.time);
    player.y=55*Math.sin(Math.PI*game.time);
    move(game);
  }
  walkFrames(game,121,181);
  assert.ok(player.x < -100 || Math.abs(player.y)>130);
  game.pickups=[{kind:"loot",x:player.x,y:player.y+500}];
  walkFrames(game,181,300);
  assert.ok(move(game)[1]>0);
});

test("chest slot priority supersedes saved order and balances last two slots",()=>{
  const g=chestGame();
  const options=["dish","elixir","deity","blessing","potion"].map(slot=>({slot,item:slot+"1"}));
  g._m7Q.plan.targets=options.map(({slot,item})=>({slot,id:item}));
  g.runItems.slotItems=slot=>[slot+"1"];
  for(const slot of ["potion","blessing","deity"]){
    g.runItems.slots.set(slot,{item:slot+"1",vals:Array(14)});
    assert.equal(chest(g,options).slot,slot);
    g.runItems.slots.get(slot).vals.push(1);
  }
  g.runItems.slots.set("dish",{item:"dish1",vals:Array(3)});
  assert.equal(chest(g,options).slot,"elixir");
  g.runItems.slots.set("elixir",{item:"elixir1",vals:Array(15)});
  assert.equal(chest(g,options).slot,"dish");
  g.runItems.slots.get("dish").vals=Array(15);
  assert.equal(chest(g,options),null);
  assert.deepEqual(g.perksLeft,{reroll:1,reroll_card:1});
  g.runItems.slots.clear();
  assert.equal(chest(g,options).slot,"potion");
});
test("full stacks excluded from rerolled, random and untargeted picks",()=>{
  const g=chestGame(),dish={slot:"dish",item:"food"};
  g.runItems.slots.set("potion",{item:potion.item,vals:Array(15)});
  g.rerollChest=()=>{g.perksLeft.reroll--;return [potion,dish]};
  assert.equal(chest(g,[potion]),dish);
  assert.equal(g.perksLeft.reroll_card,1);
  assert.equal(chest(g,[potion]),null);
  g._m7Q.plan.targets=[];
  assert.equal(chest(g,[{...potion,quality:5},dish]),dish);
  assert.equal(chest(g,[potion]),null);
});

test("safe and crowd pursue distant casters then totems ahead of loot and bosses",()=>{
  for(const strategy of ["safe","crowd"])for(const weaponBasic of ["atk_bow","atk_sword"]){
    const caster={x:1450,y:0,def:{id:"t3_caster"}},totem={x:-950,y:0,def:{id:"t3_totem"}};
    const game={player:{x:0,y:0},weaponBasic,time:0,_m7Q:{plan:{strategy}},
      enemies:[{x:0,y:600,def:{boss:"mvp"}},totem,caster],pickups:[{kind:"loot",x:-45,y:0}]};
    assert.ok(move(game)[0]>.9);
    assert.equal(game._m7Q.focusEnemy,caster);
    caster.dead=true;game.time=.2;move(game);
    assert.equal(game._m7Q.focusEnemy,totem);
    totem.removed=true;game.time=.4;move(game);
    assert.equal(game._m7Q.focusEnemy,undefined);
  }
});

test("revive displays count free and paid recoveries once per run",async()=>{
  const {runRevives}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const game={perksMax:{revive:1},perksLeft:{revive:1},revivesUsed:0};
  assert.equal(runRevives(game),0);
  game.revivesUsed++;
  assert.equal(runRevives(game),1);
  game.perksLeft.revive--;
  assert.equal(runRevives(game),2);
  assert.equal(runRevives({...game,trapAt:-2},1),1);
  assert.equal(runRevives({}),0);
});

test("terminal XP aligns Base and Job bars and reserves MAX for capped levels",async()=>{
  const {terminalExp}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const mid=terminalExp("Base",60,50,100),full=terminalExp("Job",100,0,null);
  assert.equal(mid,"Base Lv. 60 [#######-------]  50.0%");
  assert.equal(full,"Job  Lv.100 [##############]    MAX");
  assert.equal(mid.length,full.length);
  assert.ok(terminalExp("Job",49,99999,100000).endsWith("99.9%"));
  assert.ok(terminalExp("Base",61,0,2500).endsWith("0.0%"));
});

test("manual stop distinguishes round 156 in flight from 156 settled without changing totals",async()=>{
  const {stoppedTrainingText}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const s={round:156,plan:{rounds:200},timing:{count:155,total:155000,current:300},kept:{weapon:4},report:{rounds:155}};
  const copy=structuredClone(s);
  assert.match(stoppedTrainingText(s,"saved"),/暫停返回 · 已結算 155／200 場.*第 156 場進度已儲存/s);
  assert.match(stoppedTrainingText(s,"manual"),/155／200 場.*第 156 場改為手動/s);
  assert.doesNotMatch(stoppedTrainingText(s,"manual"),/undefined/);
  assert.match(stoppedTrainingText(s,"between"),/156／200 場/);
  assert.match(stoppedTrainingText({...s,round:157},"queued"),/156／200 場/);
  assert.match(stoppedTrainingText(s,"retreat"),/撤退收益另計/);
  assert.match(stoppedTrainingText({...s,round:1},"manual"),/尚無已結算/);
  assert.deepEqual(s,copy);
});

test("boss strategy keeps priority over loot even if greedy looting is allowed",()=>{
  const boss={x:100,y:0,def:{boss:"mvp"}};
  const nearLoot={kind:"loot",x:-50,y:0};
  const urgentMeat={kind:"meat",x:-50,y:0};
  const base={player:{x:0,y:0},hp:100,stats:{maxHp:100},weaponBasic:"atk_dagger",time:0,enemies:[boss],pickups:[nearLoot],_m7Q:{plan:{strategy:"boss"}}};
  assert.ok(move(base)[0]>0,"ignores nearby loot under boss by default");
  assert.ok(move({...base,hp:20,pickups:[nearLoot,urgentMeat]})[0]<0,"still grabs urgent meat even near boss");
  const optOut={...base,pickups:[nearLoot],_m7Q:{plan:{strategy:"boss",skipGreedyLoot:false}}};
  assert.ok(move(optOut)[0]>0,"explicit boss priority wins");
});

test("Pause quit shows saved training totals before town and never on save failure",async()=>{
  const {readFileSync}=await import("node:fs");
  const {runInNewContext}=await import("node:vm");
  const src=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  const handler=src.split('document.getElementById("btn-quit").onclick=')[1].split(',window.addEventListener("pagehide"')[0];
  for(const mode of ["saved","failed","solo","gate","raid"]){
    const session={round:156}, W={raid:mode==="raid"}, calls=[];
    if(mode!=="solo")W._m7Q=session;
    if(mode==="gate")W.southGateReturn=()=>calls.push("gate");
    let close;
    runInNewContext("("+handler+")()",{
      W,Ht:{id:"test"},ve(){},gt(){},Ts:()=>mode!=="failed",
      cl(){delete W._m7Q},os:()=>calls.push("town"),trainingLootView:()=>({}),
      $uP7Q:()=>calls.push("error"),quitTrainingRaid:()=>calls.push("raid"),
      $pX:{showStoppedTraining(s,m){
        calls.push(s,m);
        return {addEventListener(type,fn){if(type==="close")close=fn}};
      }}
    });
    if(mode==="saved"||mode==="gate"){
      assert.deepEqual(calls,[session,"saved"]);
      close();
      assert.equal(calls[2],mode==="gate"?"gate":"town");
    }else assert.deepEqual(calls,[{failed:"error",solo:"town",raid:"raid"}[mode]]);
  }
});

test("Tracking first-floor focus works before filling all slots",()=>{
  const shot={id:"tracking"};
  const g=battle();
  g.raid={state:{floor:0}};
  Object.assign(g._m7Q.plan,{strategy:"boss",skills:["tracking","a"],focus:"tracking"});
  g.slots=["tracking"];
  assert.equal(pick(g,[a,shot]),shot);
  assert.equal(g.perksLeft.focus,0);
  g.raid.state.floor=1;
  assert.equal(pick(g,[a,shot]),a);
});
test("Tracking weighs DEX and recovery while keeping explicit targets and co-op unchanged",()=>{
  const g=battle();
  Object.assign(g,{raid:{state:{floor:1}},hp:100,stats:{maxHp:100},runItems:{slots:new Map(),slotItems:()=>["d_str","d_dex"]},
    deityLearned:()=>false,chestOpts:()=>({})});
  Object.assign(g._m7Q.plan,{strategy:"boss",focus:"tracking"});
  const str={slot:"dish",item:"d_str",quality:4},dex={slot:"dish",item:"d_dex",quality:2},hp={slot:"potion",item:"p_hp",quality:2};
  assert.equal(chest(g,[str,dex,hp]),dex);
  g.hp=50;
  assert.equal(chest(g,[str,dex,hp]),hp);
  g.coop={};
  assert.equal(chest(g,[str,dex,hp]),str);
  delete g.coop;
  g._m7Q.plan.targets=[{slot:"dish",id:"d_str"}];
  assert.equal(chest(g,[str,dex,hp]),str);
});

test("Tracking approaches Acidus before the barrier, stays on target during a rescue and retreats at low HP",()=>{
  const boss={x:340,y:0,hp:500,def:{boss:"mvp",id:"acidus"}};
  const state={floor:0,time:22,barrier:25,shield:0,stun:0};
  const game={player:{x:0,y:0},time:22,hp:100,stats:{maxHp:100},enemies:[boss],soloSquad:{members:[{hp:0},{hp:10}]},
    raid:{boss,state,shieldHp:100},_m7Q:{plan:{strategy:"boss",distance:"auto",focus:"tracking"}}};
  assert.ok(move(game)[0]<0);
  state.time=24;
  assert.ok(move(game)[0]>0);
  state.time=25;state.shield=100;state.expires=35;
  game.enemies.unshift({x:155,y:0,def:{}});
  assert.ok(move(game)[0]>0);
  assert.equal(game._m7Q.focusEnemy,boss);
  game.enemies.shift();
  game.hp=25;
  assert.ok(move(game)[0]<0);
  game.hp=100;state.time=34;
  assert.ok(move(game)[0]<0);
});
test("Tracking widens the third-floor mob buffer only on automatic distance, outside co-op",()=>{
  const heading=(floor,distance,coop)=>move({time:5,weaponBasic:"atk_gun",player:{x:0,y:0},pickups:[],
    enemies:[{x:290,y:0,def:{}}],raid:{state:{floor}},coop,_m7Q:{plan:{strategy:"boss",focus:"tracking",distance}}})[0];
  assert.ok(heading(2,"auto",false)<0);
  assert.ok(heading(1,"auto",false)>0);
  assert.ok(heading(2,"ranged",false)>0);
  assert.ok(heading(2,"auto",true)>0);
});
test("Acidus behind a wall uses the accessible path, then returns to direct shield pursuit",()=>{
  const boss={x:400,y:0,hp:500,def:{boss:"mvp",id:"acidus"}};
  let calls=0;
  const game={time:1,stats:{maxHp:100},hp:90,player:{x:0,y:0},soloSquad:{members:[]},enemies:[boss],
    raid:{boss,state:{floor:0,time:25,shield:100,expires:35},shieldHp:100},
    _m7Q:{plan:{strategy:"boss",distance:"auto",focus:"tracking"}},
    walk:{lineClear:(x,y,X)=>X<100,nearestWalkable:(x,y)=>[x,y],
      pathTo(){calls++;return [{x:0,y:120},{x:400,y:120}]}}};
  assert.ok(move(game)[1]>.99);
  game.time+=.1;
  assert.ok(move(game)[1]>.99);
  assert.equal(calls,1);
  game.walk.lineClear=()=>true;
  assert.ok(move(game)[0]>.99);
});
test("third-floor evasion turns before a dead end and rechecks blocked lanes",()=>{
  const game={time:12,weaponBasic:"atk_gun",player:{x:0,y:0},pickups:[],
    enemies:[{x:125,y:0,def:{}}],raid:{state:{floor:2}},
    walk:{lineClear:(x,y,X)=>X>=-85},_m7Q:{plan:{strategy:"boss",focus:"tracking",distance:"auto"}}};
  const [x,y]=move(game);
  assert.ok(Math.abs(y)>.85&&x*260>=-85);
  game.time+=.1;
  game.walk.lineClear=(a,b,X,Y)=>X>=-85&&Y*y<=0;
  assert.ok(move(game)[1]*y<=0);
});

test("retro training console preserves lastExp across rounds and displays distinct Base/Job EXP rows", async () => {
  const { readFileSync } = await import("node:fs");
  const { z3: serialize } = await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const snap = serialize({
    id: "hero1",
    round: 2,
    plan: { stage: "ice_dungeon", rounds: 10, skills: [], targets: [] },
    difficulty: { pace: 5 },
    lastExp: { basePct: 11.1, jobPct: null },
    prevProg: { base: 87.092, job: null },
  });
  assert.deepEqual(snap.lastExp, { basePct: 11.1, jobPct: null });
  assert.deepEqual(snap.prevProg, { base: 87.092, job: null });

  const uiJs = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/ui-session.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/play-tools.css", import.meta.url), "utf8");
  assert.match(uiJs, /term-last-exp-head/);
  assert.match(uiJs, /單場EXP/);
  assert.match(uiJs, /term-last-base/);
  assert.match(uiJs, /term-last-job/);
  assert.match(css, /\.ec-bot \.term-last-base\{color:#5eead4\}/);
  assert.match(css, /\.ec-bot \.term-last-job\{color:#fb923c\}/);
});

test("autoPickSkillSeals selects up to 3 non-chosen skills, prioritizes unwanted talent starts, and UI locks sealed chips in distinct color", async () => {
  const { readFileSync } = await import("node:fs");
  const { autoPickSkillSeals } = await import("../ro-survivors-frontend-2026-12-02/ui-session.js");

  const available = ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9"];
  const chosen5 = ["s1", "s2", "s3", "s4", "s5"];

  // Zero capacity seals nothing
  assert.deepEqual(autoPickSkillSeals(available, chosen5, 0), []);

  // Picks 3 skills strictly outside the 5 chosen skills
  const picked = autoPickSkillSeals(available, chosen5, 3);
  assert.deepEqual(picked, ["s6", "s7", "s8"]);
  assert.ok(picked.every(id => !chosen5.includes(id)));

  // Prioritizes unwanted talent-start skill (s9) and preserves valid existing non-conflicting seal (s8)
  const withPref = autoPickSkillSeals(available, chosen5, 3, {
    protectedIds: ["s7"],
    preferred: ["s1", "s9"],
    existing: ["s2", "s8"],
  });
  assert.deepEqual(withPref, ["s9", "s8", "s6"]);
  assert.ok(!withPref.includes("s7"));
  assert.ok(!withPref.includes("s1"));
  assert.ok(!withPref.includes("s2"));

  // Verify Leiji UI renders locked purple sealed chips and main bundle syncs per-character seals
  const uiJs = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/ui-session.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/play-tools.css", import.meta.url), "utf8");
  const mainJs = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  assert.match(uiJs, /lj-sealed/);
  assert.match(uiJs, /data-seal-bar/);
  assert.match(css, /\.pt-modal \.inv-chip\.lj-sealed/);
  assert.match(mainJs, /function syncCharacterSkillSeals/);
  assert.match(mainJs, /stageSeals:/);
  assert.match(mainJs, /beginLoadout/);
});
test("dynamic seal ranking respects pinned skills, protects chosen cards and adapts to deaths",async()=>{
 const {autoPickSkillSeals,rankSealOptions}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
 const pool=["main","bash","magnum","sword_dance","shield_bash","heal","hiding","kaizel"];
 const pick=(style,pins=[])=>autoPickSkillSeals(pool,["main"],3,{preferred:rankSealOptions(pool,{style,mode:"boss",pins})});
 assert.notDeepEqual(pick("防禦"),pick("攻擊"));
 for(const style of ["防禦","均衡","攻擊"]){
   assert.ok(pick(style).every(id=>!["main","heal","hiding","kaizel"].includes(id)));
   assert.ok(pick(style,["heal","main"]).includes("heal"));
   assert.ok(!pick(style,["heal","main"]).includes("main"));
 }
});


test("extended jobs keep five skills and grow seal targets as the eligible pool grows",async()=>{
 const {sealTarget,autoPickSkillSeals}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
 for(const job of ["ninja","gunslinger"]){
  const chosen=["a","b","c","d","e"],pool=[...chosen,"potion","@basic","a"];
  for(let i=0;i<=4;i++){
    const goal=sealTarget(job,pool,3);
    assert.equal(goal,Math.min(i,3));
    assert.equal(sealTarget(job,pool,1),Math.min(i,1));
    const picks=autoPickSkillSeals(pool.filter(k=>k!=="@basic"),chosen,goal);
    assert.equal(picks.length,goal);
    assert.ok(picks.every(id=>!chosen.includes(id)));
    pool.push("new"+i);
  }
 }
 assert.equal(sealTarget("priest",[],3),3);
});

test("boss priority interrupts loot and casters, focuses attacks and releases after death",()=>{
 for(const weaponBasic of ["atk_bow","atk_sword"]){
  const caster={x:-480,y:0,def:{id:"t3_caster"}},mini={x:1100,y:0,def:{boss:"mini"}},mvp={x:0,y:740,def:{boss:"mvp"}};
  const g={time:0,weaponBasic,player:{x:0,y:0},hp:100,stats:{maxHp:100},pickups:[{kind:"loot",x:-80,y:0}],enemies:[caster],_m7Q:{plan:{strategy:"boss"}},
   nearestEnemies(n,r){return this.enemies.filter(x=>!x.dead&&Math.hypot(x.x,x.y)<r).slice(0,n)}};
  const orig=g.nearestEnemies;
  assert.ok(move(g)[0]<0);
  g.time=.01;g.enemies.push(mini);
  assert.ok(move(g)[0]>.9);assert.equal(g.nearestEnemies(1,1200)[0],mini);
  assert.equal(g.nearestEnemies(1,550)[0],caster);
  g.time=.02;g.enemies.push(mvp);
  assert.ok(move(g)[1]>.9);assert.equal(g._m7Q.focusEnemy,mvp);
  mvp.dead=true;g.time=.03;assert.ok(move(g)[0]>.9);
  mini.removed=true;g.time=.04;move(g);assert.equal(g._m7Q.focusEnemy,caster);
  caster.dead=true;g.time=.4;move(g);assert.equal(g.nearestEnemies,orig);
 }
});
test("boss pursuit follows raid boss even outside enemy list, and does not stick to hidden targets",()=>{
 const b={x:1000,y:0,def:{boss:"mini"}};
 const g={time:1,player:{x:0,y:0},raid:{boss:b,state:{}},hp:80,stats:{maxHp:100},enemies:[],pickups:[{kind:"loot",x:-50,y:0}],_m7Q:{plan:{strategy:"boss"}}};
 assert.ok(move(g)[0]>.9);b.hiddenUntil=2;g.time=1.01;assert.ok(move(g)[0]<0);
 g.time=2;assert.ok(move(g)[0]>.9);b.hp=0;g.time=2.01;assert.ok(move(g)[0]<0);
});

test("current training skills follow actual battle slots, focus and rank without listing the basic weapon",async()=>{
  const {currentTrainingSkills}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const game={basicAttack:"atk_mace",weaponBasic:"atk_mace",slots:["atk_mace","acid_terror","fallback"],skillLevel:id=>({acid_terror:24,fallback:3,call_homunculus:7})[id]??0};
  const plan={skills:["acid_terror","call_homunculus","other","fourth","fifth"],focus:"acid_terror"};
  const rows=currentTrainingSkills(game,plan,id=>"Name "+id);
  assert.deepEqual(rows.map(r=>r.id),["acid_terror","fallback","call_homunculus","other","fourth"]);
  assert.equal(rows[0].focus,true);assert.equal(rows[0].rank,24);assert.equal(rows[2].learned,false);
  game.slots=["atk_mace","call_homunculus"];plan.focus="call_homunculus";plan.skills=["call_homunculus","other","fourth","fifth"];
  const next=currentTrainingSkills(game,plan,id=>"Name "+id);
  assert.deepEqual(next.map(r=>r.id),["call_homunculus","other","fourth","fifth",""]);
  assert.equal(next[0].focus,true);assert.equal(next[0].rank,7);assert.equal(next[4].name,"未配置");
  plan.focus="@basic";assert.equal(currentTrainingSkills(game,plan).some(r=>r.focus),false);
});
test("training toolbar follows the five speed columns, preserves paused exit and keeps priority before mode",async t=>{
  const {z10:attach}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const {readFileSync}=await import("node:fs");
  const oldWindow=globalThis.window,oldDocument=globalThis.document;
  const doc=new EventTarget(),win=new EventTarget(),nodes=[];
  function makeNode(tagName){
    const n=Object.assign(new EventTarget(),{
      tagName,children:[],classList:{toggle(){},remove(){}},style:{},dataset:{},setAttribute(){},
      append(...children){for(const child of children){
        if(child.parentNode)child.parentNode.children=child.parentNode.children.filter(x=>x!==child);
        child.parentNode=this;this.children.push(child);
      }},
      remove(){this.removed=true;if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this)}
    });
    nodes.push(n);return n;
  }
  doc.createElement=tag=>makeNode(tag);doc.body=makeNode("body");doc.getElementById=()=>null;
  globalThis.window=win;globalThis.document=doc;
  t.after(()=>{globalThis.window=oldWindow;globalThis.document=oldDocument});
  let pace=5;
  const g={state:"playing",keys:new Set(),stats:{maxHp:100},hp:100,difficulty:{pace:5}};
  const speed={get:()=>pace,set:n=>pace=n,values:[1,2,3,4,5],quitRaid(){}};
  attach(g,{round:1,plan:{rounds:2,viewMode:4,guard:false}},speed);
  try{
    const toolbar=nodes.find(n=>n.className==="ec-toolbar"),speeds=nodes.find(n=>n.className==="ec-speeds");
    const select=nodes.find(n=>n.className==="ec-mode-select"),pause=nodes.find(n=>n.className==="term-pause"),strip=nodes.find(n=>n.className==="ec-current-skills");
    const verifyOrder=()=>assert.deepEqual(speeds.parentNode.children.slice(-3),[strip,speeds,toolbar]);
    verifyOrder();
    const visible=()=>toolbar.children.filter(n=>n.style.display!=="none").map(n=>n.className||n.textContent);
    assert.deepEqual(speeds.children.map(n=>n.textContent),["×1","×2","×3","×4","×5"]);
    assert.deepEqual(visible(),["term-pause","ec-priority","ec-mode-select","run-loot-trigger","鎖定"]);
    pause.onclick();assert.equal(g.state,"paused");
    assert.deepEqual(visible(),["term-pause","ec-priority","term-exit","run-loot-trigger","鎖定"]);
    pause.onclick();assert.equal(g.state,"playing");
    assert.deepEqual(visible(),["term-pause","ec-priority","ec-mode-select","run-loot-trigger","鎖定"]);
    select.value="2";select.onchange();
    assert.deepEqual(visible(),["term-pause","ec-priority","ec-mode-picker","run-loot-trigger","鎖定"]);
    const picker=nodes.find(n=>n.className==="ec-mode-picker"),label=nodes.find(n=>n.className==="ec-mode-label");
    assert.equal(label.textContent,"極簡");assert.ok(picker.children.includes(select));
    select.value="4";select.onchange();
    verifyOrder();
    assert.deepEqual(visible(),["term-pause","ec-priority","ec-mode-select","run-loot-trigger","鎖定"]);
    const css=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/play-tools.css",import.meta.url),"utf8");
    assert.match(css,/\.ec-bot \.ec-card \.ec-speeds,\.ec-bot \.ec-card \.ec-toolbar\{[^}]*display:grid;grid-template-columns:repeat\(5,minmax\(0,1fr\)\);gap:5px/);
    assert.match(css,/\.ec-bot \.ec-card \.ec-speeds,\.ec-bot \.ec-card \.ec-toolbar\{padding-inline:4px\}/);
    assert.match(css,/\.ec-bot \.ec-card \.ec-toolbar>select\{[^}]*width:100%!important;min-width:0!important;max-width:none!important/);
  }finally{stop(g)}
});

test("settled retained equipment records only received drops, groups exact rolls and survives resume",async t=>{
  const {z3:checkpoint,z4:readTraining,retainedGearDetails}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const oldDoc=globalThis.document,oldStore=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),store=new Map();
  globalThis.document={getElementById:()=>null};
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}});
  t.after(()=>{globalThis.document=oldDoc;if(oldStore)Object.defineProperty(globalThis,"localStorage",oldStore);else delete globalThis.localStorage});
  const plan={stage:"field",rounds:5,skills:[],targets:[]},receipt=indices=>new Map(indices.map(i=>[i,"uid"+i]));
  const weapon={id:1262,tier:4,quality:5,affixes:[{stat:"str",value:4},{stat:"skill",skill:"sonic_blow",value:.2}]};
  const otherRoll={...weapon,affixes:[{stat:"dex",value:4},{stat:"skill",skill:"sonic_blow",value:.19}]};
  const head={id:5013,tier:4,quality:5,affixes:[{stat:"skill",skill:"storm_gust",value:.19}]};
  const unid={id:2353,tier:4,quality:5,unid:true,affixes:[{stat:"skill",skill:"secret",value:.2}]};
  const slot=id=>({1262:"weapon",5013:"head_top",2353:"armor",1370:"weapon"})[id];
  const start={id:"hero",round:1,plan,difficulty:{},timing:{current:1000,total:0,count:0},button:{remove(){}},clock:{sample(){},dispose(){}}};
  const settle=(session,drops,received)=>{
    const g={_m7Q:session,runLoot:drops,runCards:[]};
    finish(g,()=>{},receipt(received),slot,{won:true,label:"field",sale:{sold:new Set([4]),points:50},legend:()=>false,card:()=>({})});
    clearInterval(g._m7Q.timer);delete g._m7Q.timer;
    return g._m7Q;
  };
  const a=settle(start,[weapon,structuredClone(weapon),otherRoll,head,{...weapon,id:1370},unid],[0,1,2,3,5]);
  assert.equal(a.report.kept,5);assert.deepEqual(a.report.gear.weapon,{19:1,20:2});
  let list=retainedGearDetails(a.report,"weapon");
  assert.equal(list.recorded,3);assert.equal(list.missing,0);assert.equal(list.items.length,2);
  assert.equal(list.items.find(x=>x.pct===20).qty,2);assert.ok(list.items.every(x=>x.item.id===1262));
  assert.equal(retainedGearDetails(a.report,"head").items[0].part,"head_top");
  assert.deepEqual(retainedGearDetails(a.report,"armor").items[0].item.affixes,[],"unidentified rolls stay hidden");
  const snap=JSON.parse(JSON.stringify(checkpoint(a)));snap.round=2;
  const resumed=readTraining("hero",{stage:"field",leiji:snap});
  assert.deepEqual(resumed.report.keptDetails,a.report.keptDetails);
  const b=settle({...resumed,button:{remove(){}},clock:{sample(){},dispose(){}}},[weapon],[0]);
  list=retainedGearDetails(b.report,"weapon");
  assert.equal(list.total,4);assert.equal(list.items.find(x=>x.pct===20).qty,3);
  const book=JSON.parse(store.get("ro.results.v2.hero"));
  assert.equal(book.recent[0].kept,6);
  assert.deepEqual(book.recent[0].keptDetails,b.report.keptDetails,"exact session details persist after stop");
  assert.ok(!book.stages[0].keptDetails,"lifetime stage aggregate does not duplicate session roll lists");
  assert.equal(book.recent[0].soldDetails.weapon[Object.keys(book.recent[0].soldDetails.weapon)[0]],1);
});

test("retained equipment preserves legacy totals, accurately labels unrecorded items and ignores malformed details",async()=>{
  const {recordRetainedGear,retainedGearDetails}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const report={gear:{weapon:{19:63,20:32}}};
  assert.deepEqual(retainedGearDetails(report,"weapon"),{total:95,recorded:0,missing:95,items:[]});
  const weapon={id:1262,tier:4,quality:5,affixes:[{stat:"skill",skill:"sonic_blow",value:.2}]};
  recordRetainedGear(report,"weapon","weapon",weapon);
  report.gear.weapon[20]++;
  report.keptDetails.weapon.invalid=1;
  const list=retainedGearDetails(JSON.parse(JSON.stringify(report)),"weapon");
  assert.equal(list.total,96);assert.equal(list.recorded,1);assert.equal(list.missing,95);
  assert.deepEqual(list.items[0].item.affixes,weapon.affixes);
  assert.equal(retainedGearDetails(report,"shoes").total,0);
});

test("manual retreat detaches auto-next before normal rewards, keeps completed rounds and does not replay between rounds",async()=>{
  const {readFileSync}=await import("node:fs");
  const {runInNewContext}=await import("node:vm");
  const src=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  const fn=src.slice(src.indexOf("function stopTrainingAndRetreat("),src.indexOf("\nfunction $uP5Q",src.indexOf("function stopTrainingAndRetreat(")));
  for(const between of [false,true]){
    const calls=[],session={plan:{guard:false},round:5,report:{rounds:between?5:4},clock:{sample(){calls.push("sample")}},...(between?{timer:1}:{})};
    const W={_m7Q:session};
    runInNewContext(fn+"\nstopTrainingAndRetreat(W)",{
      W,Js:false,Ot:null,Ko:null,Ht:{id:"hero"},$fr9:{clear(){calls.push("clear")}},ve(){},
      trainingLootView:()=>({}),Pc(){assert.equal(W._m7Q,undefined);calls.push("retreat rewards")},
      $pX:{persistTrainingReport(s){assert.equal(s,session);calls.push("archive")},
        z11(game){calls.push("detach");delete game._m7Q},
        showStoppedTraining(s,mode){assert.equal(s,session);assert.equal(s.report.rounds,between?5:4);calls.push(mode)}}
    });
    assert.deepEqual(calls,["sample","archive","clear","detach",...(between?[]:["retreat rewards"]),between?"between":"retreat"]);
  }
});
test("history re-opening a stop is idempotent, ignores stale checkpoints, and keeps legacy reports",async t=>{
  const {persistTrainingReport,readTrainingHistory}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const old=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),store=new Map();
  Object.defineProperty(globalThis,"localStorage",{configurable:true,value:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)}});
  t.after(()=>{if(old)Object.defineProperty(globalThis,"localStorage",old);else delete globalThis.localStorage});
  const key="ro.results.v2.abc";
  const legacy={token:"old",date:1,rounds:10,kept:9,gear:{weapon:{20:9}}};
  const report={token:"current",date:5,rounds:2,stage:"map",kept:2,gear:{weapon:{20:2}},keptDetails:{weapon:{"signature":2}},sold:1,soldGear:{armor:{18:1}},soldDetails:{armor:{signature:1}},cards:{4145:{qty:3,hits:2}},cardCount:3};
  store.set(key,JSON.stringify({recent:[legacy],stages:[{rounds:12}]}));
  persistTrainingReport({id:"abc",report});persistTrainingReport({id:"abc",report});
  persistTrainingReport({id:"abc",report:{...report,date:4,rounds:1,kept:1}});
  const b=await readTrainingHistory("abc");
  assert.equal(b.recent.length,2);assert.deepEqual(b.recent[0],report);assert.deepEqual(b.recent[1],legacy);
  assert.deepEqual(b.stages,[{rounds:12}]);
});

test("configured Leiji focus stop rank redirects upgrades without altering the upstream cap",()=>{
  const g=battle();
  const levels={a:2,b:10,c:1};
  g.slots=["a","b","c"];g.maxSkills=3;g.skillLevel=id=>levels[id]||0;
  g._m7Q.plan.skills=["a","b","c"];g._m7Q.plan.focusCap=11;
  const hand=[{id:"a",rank:3},{id:"b",rank:11},{id:"c",rank:2}];
  assert.equal(pick(g,hand).id,"b");
  levels.b=11;
  assert.equal(pick(g,hand).id,"c");
  levels.c=3;
  assert.equal(pick(g,hand).id,"a");
  g._m7Q.plan.focusCap=0;levels.b=999;
  assert.equal(pick(g,hand).id,"b","unlimited keeps the existing focus behavior");
});
test("after focus cap, seek legal secondary choices; never spend rerolls seeking an unavailable focus",()=>{
  const g=battle([[{id:"b"}],[{id:"a"}]]);
  g.slots=["a","b"];g.skillLevel=id=>id==="b"?11:2;g._m7Q.plan.focusCap=11;
  g.leijiUpgradeIds=new Set(["a","b"]);
  assert.equal(pick(g,[{id:"b"}]).id,"a");assert.equal(g.perksLeft.reroll,0);
  assert.equal(pick(g,[{id:"b"},{id:"potion"}]).id,"potion");
  assert.equal(pick(g,[{id:"b"}]).id,"b","a native hand only containing focus has no alternative");
  const h=battle([[{id:"b"}]]);
  h.slots=["a","b"];h.skillLevel=id=>id==="b"?100:3;
  h.leijiUpgradeIds=new Set(["a"]);
  assert.equal(pick(h,[{id:"a"}]).id,"a");
  assert.equal(h.perksLeft.reroll,1);
});
test("focus cap preserves skill acquisition, follows weapon basic and never uses focus perk for another skill",()=>{
  const g=battle();
  g.basicAttack="atk_dagger";g.slots=["a"];g.maxSkills=2;g.skillLevel=id=>id==="atk_dagger"?3:1;
  g._m7Q.plan.focus="@basic";g._m7Q.plan.focusCap=3;
  assert.equal(pick(g,[{id:"atk_dagger"},b]),b);
  g.slots.push("b");
  assert.equal(pick(g,[{id:"atk_dagger"},{id:"a"},{id:"b"}]).id,"a");
  assert.equal(g.perksLeft.focus,1);
});
test("focus stop rank persists through resumed training, stage profiles and NPC sync",async()=>{
  const {resumeSkills,normalizeFocusCap}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const {syncLeijiPlan}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  for(const [raw,want] of [[undefined,0],["",0],[-1,0],[1.5,0],[11,11],["100",100],[Infinity,0]])assert.equal(normalizeFocusCap(raw),want);
  const prev={focus:"a",focusCap:30,profiles:{ice:{focus:"a",focusCap:11},abyss:{focus:"b",focusCap:100}}};
  const sync=syncLeijiPlan(prev,{skills:["b","c"],focus:"b",deity:"b"});
  assert.equal(sync.focusCap,30);assert.equal(sync.profiles.ice.focusCap,11);assert.equal(sync.profiles.abyss.focusCap,100);
  const session={plan:{...prev,loadoutAt:1,byStage:prev.profiles}};
  const next=resumeSkills(session,{at:2,synced:{skills:["b","c"],focus:"b",deity:"b",strategy:"boss"}});
  assert.equal(next.plan.focusCap,30);assert.equal(next.plan.byStage.ice.focusCap,11);assert.equal(next.plan.byStage.abyss.focusCap,100);
});

test("settled card rows are always flat; MVP stays gold-classed and receipt effects remain visible",async t=>{
  const {renderSettledCards}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const old=globalThis.document;
  const make=tag=>({tagName:tag,children:[],dataset:{},append(n){this.children.push(n)}});
  globalThis.document={createElement:make};t.after(()=>{globalThis.document=old});
  const report={rounds:9,cards:{
    4010:{name:"普通卡",rank:0,qty:19,hits:5},
    4440:{name:"小王卡",rank:1,qty:1,hits:1},
    4145:{name:"MVP卡",rank:2,qty:1,hits:1}
  }};
  const drawer=make("div"),receipt=make("div"),api={cardDetails:()=>"+5% 冷卻縮減"};
  renderSettledCards(drawer,report,api,false);
  assert.deepEqual(drawer.children.map(n=>n.dataset.cardId),["4145","4440","4010"]);
  assert.ok(drawer.children.every(n=>n.tagName==="div"&&n.children.length===2));
  assert.match(drawer.children[0].className,/\brl-mvp\b/);
  assert.doesNotMatch(drawer.children[1].className,/\brl-mvp\b/);
  assert.doesNotMatch(drawer.children[2].className,/\brl-mvp\b/);
  assert.equal(drawer.children[2].children[1].textContent,"× 19");
  renderSettledCards(receipt,report,api);
  assert.ok(receipt.children.every(n=>n.tagName==="div"&&n.children.length===4));
  assert.match(receipt.children[0].children[3].textContent,/冷卻縮減/);
  assert.match(receipt.children[0].children[2].textContent,/11.1%/);
});

test("a newer single-raid NPC sync does not overwrite another raid on resume", async()=>{
  const {resumeSkills}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const {syncTraining}=await import("../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js");
  const abyss={skills:["old_abyss"],focus:"old_abyss",deity:"old_abyss",focusCap:21};
  const abbey={skills:["old_abbey"],focus:"old_abbey",deity:"old_abbey",focusCap:32};
  const plan={...abbey,stage:"abbey_03",loadoutAt:1,byStage:{abyss_03:abyss,abbey_03:abbey}};
  const record={jobId:"champion",mode:"raid",raidStage:"abyss_03",manualPick:true,at:2};
  const values=new Map([["leiji.loadout.v1.test",JSON.stringify(record)],["leiji.plan.v1.test",JSON.stringify({stage:"abbey_03",profiles:{abyss_03:abyss,abbey_03:abbey}})]]);
  const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
  const update={skills:["advanced_palm_strike"],focus:"advanced_palm_strike",deity:"advanced_palm_strike",strategy:"boss",raidStage:"abyss_03"};
  syncTraining(storage,"test",update);
  const rec=JSON.parse(storage.getItem("leiji.loadout.v1.test"));
  assert.equal(rec.synced.raidStage,"abyss_03");
  const next=resumeSkills({plan},rec).plan;
  assert.equal(next.focus,"old_abbey");
  assert.equal(next.deity,"old_abbey");
  assert.deepEqual(next.byStage.abbey_03,abbey);
  assert.equal(next.byStage.abyss_03.focus,update.focus);
  assert.equal(next.byStage.abyss_03.focusCap,21);
  assert.equal(next.loadoutAt,2);
  const current=resumeSkills({plan:{...plan,...abyss,stage:"abyss_03"}},rec).plan;
  assert.equal(current.focus,update.focus);
  assert.equal(current.focusCap,21);
  assert.deepEqual(current.byStage.abbey_03,abbey);
  const {raidStage:scope,...legacySync}=rec.synced;
  const legacy=resumeSkills({plan},{...record,synced:legacySync}).plan;
  assert.equal(legacy.focus,"old_abbey");
  assert.equal(legacy.byStage.abyss_03.focus,update.focus);
  const legacyAuto=resumeSkills({plan},{...record,manualPick:false,synced:legacySync}).plan;
  assert.equal(legacyAuto.focus,update.focus);
  assert.equal(legacyAuto.byStage.abbey_03.focus,update.focus);
  // A new global auto raid sync must not inherit its outer inferred stage.
  storage.setItem("leiji.loadout.v1.test",JSON.stringify({...record,manualPick:false}));
  syncTraining(storage,"test",{...update,raidStage:undefined});
  const globalRec=JSON.parse(storage.getItem("leiji.loadout.v1.test"));
  assert.equal(globalRec.synced.raidStage,null);
  assert.equal(resumeSkills({plan},globalRec).plan.focus,update.focus);
});
