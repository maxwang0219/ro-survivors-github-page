import test from "node:test";
import assert from "node:assert/strict";
import {soloRoster,startSquad,squadReadiness} from "../ro-survivors-frontend-2026-12-02/play-tools.js";

const tank={job:"knight",role:"tank"},heal={job:"priest",role:"heal"},strike={job:"assassin",role:"strike"},cover={job:"wizard",role:"cover"};
test("companions require an explicit choice and occupy at most four slots",()=>{
  const jobs=[{id:"knight"},{id:"priest"}];
  assert.deepEqual(soloRoster({members:[tank]},jobs),[]);
  assert.deepEqual(soloRoster({enabled:true,members:[tank,heal,tank,heal,tank]},jobs),[tank,heal,tank,heal]);
  assert.deepEqual(soloRoster({enabled:true,members:[strike,{job:"knight",role:"bad"}]},jobs),[]);
});
test("pre-run squad summary reflects party size, level, role coverage and tank stance",()=>{
  const ready=squadReadiness({count:3,members:[tank,heal]},50);
  assert.equal(ready.ready,true);assert.match(ready.summary,/Lv\.50/);assert.deepEqual(ready.warnings,[]);
  const warn=squadReadiness({count:3,members:[strike,heal]},70);
  assert.equal(warn.ready,false);assert.match(warn.warnings[0],/\u5766\u8077/);
  assert.equal(squadReadiness({count:5,members:[tank,heal]},33).ready,false);
  assert.deepEqual(squadReadiness({count:2,stance:true,members:[strike]},30).warnings,[]);

});function setup(rows,run={},growth){
  const hits=[];
  const game={state:"playing",player:{x:0,y:0},hp:45,stats:{maxHp:100,atk:45},time:1,
    enemies:[{x:10,y:4,def:{}},{x:43,y:8,def:{boss:"mvp"}}],
    entityLayer:{addChild(){}},damageEnemy:(e,d,source)=>hits.push({e,d,source}),healPlayer(n){this.hp+=n}};
  const actors=rows.map(({job})=>({jobName:job,p:{x:0,y:0,attack(){}},get x(){return this.p.x},get y(){return this.p.y},face(){},update(){}}));
  Object.assign(game,run);
  return {game,hits,squad:startSquad(game,{level:68},rows,actors,false,growth)};
}
test("tank draws non-boss aggro and takes part of the hit, healer prioritizes player",()=>{
  const {game,squad}=setup([tank,heal]);
  squad.step(.1);
  const front=squad.members[0];
  assert.equal(front.level,68);
  assert.equal(squad.attract(game.enemies[0]),front);
  assert.equal(squad.attract(game.enemies[1]),undefined);
  assert.equal(squad.guard(20),15);
  assert.ok(front.hp<front.max);
  assert.ok(game.hp>45);
  front.hit(1e5);
  assert.equal(squad.guard(20),20);
  const restored=setup(squad.snapshot()).squad;
  assert.equal(restored.members[0].hp,0);
  for(let i=0;i<122;i++)restored.step(.1);
  assert.ok(restored.members[0].hp>0);
});
test("DPS prioritizes bosses, cover slows nearby normal enemies, pausing freezes both",()=>{
  const {game,hits,squad}=setup([strike,cover]);
  game.state="paused";squad.step(.1);
  assert.equal(hits.length,0);
  game.state="playing";squad.step(.1);
  assert.equal(hits[0].e,game.enemies[1]);
  assert.ok(hits[0].d>0);
  assert.ok(game.enemies[0].slowUntil>game.time);
  assert.equal(game.enemies[1].slowUntil,undefined);
});

test("companion kit determines damage, durability and healing without serializing gear",()=>{
  const build={attack:200,haste:.75,stats:{maxHp:600,armor:20,def:80,damageReduction:.25,int:120,damageMult:1.2,critChance:.2,critMult:1.6,ext:{},bossEliteMult:1.25}};
  const a=setup([{...strike,build}]),b=setup([{...strike,build}]);
  b.game.stats.atk=9999;
  a.squad.step(.3);b.squad.step(.3);
  assert.ok(a.hits[0].d>0&&a.hits[0].source.final);
  assert.equal(a.hits[0].d,b.hits[0].d);
  assert.ok(a.squad.members[0].max>=600);
  assert.equal("build" in a.squad.snapshot()[0],false);
  const t=setup([{...tank,build}]).squad.members[0];
  t.hit(100);
  assert.ok(t.max-t.hp<38&&t.max>t.hp);
  const h=setup([{...heal,build}]),base=setup([heal]);
  h.squad.step(.3);base.squad.step(.3);
  assert.ok(h.game.hp>base.game.hp);
});

test("one to five includes the hero, remembers the bench and never inflates levels",()=>{
  const roles=["tank","heal","aid","cover","reserve"];
  const members=roles.map((role,i)=>({job:"knight",role,stance:i===0}));
  for(let count=1;count<=5;count++){
    const rows=soloRoster({enabled:true,count,members},[{id:"knight"}]);
    assert.equal(rows.length,count-1);
    const {squad}=setup(rows);
    squad.step(.2);
    assert.ok(squad.members.every(m=>m.level===68&&m.max===100));
    if(count>1)assert.equal(squad.snapshot()[0].stance,true);
  }
  assert.equal(soloRoster({enabled:true,members:[members[4]]},[{id:"knight"}])[0].role,"reserve");
});
test("companion stance lowers incoming damage and attracts nearby bosses",()=>{
  const {game,squad}=setup([{...tank,stance:true}]);
  squad.step(.2);
  const member=squad.members[0];
  member.hit(20);
  assert.equal(member.hp,83);
  assert.equal(squad.attract(game.enemies[1]),member);
});

test("advanced party upgrades old choices without moving slots or changing roles",()=>{
  const jobs=[{id:"lord_knight",base:"knight"},{id:"sniper",base:"hunter"},
    {id:"clown",base:"bard",gender:"m"},{id:"gypsy",base:"bard",gender:"f"}];
  const members=[{...tank,stance:true},{job:"archer",role:"strike"},{job:"bard",role:"aid"},{job:"clown",role:"cover"}];
  const upgraded=soloRoster({enabled:true,count:5,members},jobs);
  assert.deepEqual(upgraded.map(m=>m.job),["lord_knight","sniper","gypsy","clown"]);
  assert.deepEqual(upgraded.map(m=>m.role),members.map(m=>m.role));
  assert.equal(upgraded[0].stance,true);
  assert.deepEqual(soloRoster({enabled:true,members:upgraded},jobs),upgraded);
  assert.equal(members[0].job,"knight");
});

test("plaza raid launch reads the visible stance or the squad setting without menu scope",async()=>{
  const {readFile}=await import("node:fs/promises");
  const {runInNewContext}=await import("node:vm");
  const src=await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  const launch=src.slice(src.indexOf("function K1(a,e,flow)"),src.indexOf("// Both festival hosts"));
  for(const checked of [false,true,undefined]){
    let result;
    runInNewContext(launch+"} K1({id:'test'},'abyss_03')",{
      document:{getElementById:()=>({querySelector:()=>checked===undefined?null:{checked}})},
      isRaidStage:()=>true,abyssPick:{},raidTrip:()=>({diff:{pace:2}}),readPref:()=>({stance:true}),
      Ws(){},Zi(hero,_,diff,stage){result=[hero.id,diff.raidTank,diff.pace,stage]}
    });
    assert.deepEqual(result,["test",checked??true,2,"abyss_03"]);
  }
});

test("rescue requires uninterrupted proximity and returns 50 percent HP by the player",()=>{
  const {squad,game,hits}=setup([tank]);
  const m=squad.members[0];
  m.hit(9999);
  const step=n=>{for(let i=0;i<n;i++)squad.step(.1)};
  step(20);game.player.x=130;step(90);
  assert.equal(m.hp,0);assert.equal(m.down,3);assert.equal(hits.length,0);
  game.player.x=50;step(29);assert.equal(m.hp,0);
  game.state="paused";step(40);assert.equal(m.hp,0);
  game.state="playing";step(1);assert.equal(m.hp,50);assert.equal(m.x,50);assert.equal(m.actor.hold,null);
});

test("one teammate moves to rescue while others engage, floor changes regroup the team",()=>{
  const {squad,game}=setup([tank,{job:"hunter",role:"reserve"},strike]);
  const [down,reserve,dps]=squad.members;
  down.actor.p.x=250;down.hit(9999);
  squad.step(.1);
  assert.equal(reserve.rescue,down);assert.ok(reserve.x>0);assert.equal(dps.rescue,null);
  for(let i=0;i<42;i++)squad.step(.1);
  assert.ok(down.hp>0);
  game.player.x=1500;squad.regroup();
  assert.ok(squad.members.every(v=>v.x===1500));
});

test("ranged allies move away from nearby enemies and melee allies advance",()=>{
  const {squad,game}=setup([tank,{job:"hunter",role:"strike"}]);
  game.enemies=[{x:100,y:0,def:{}}];
  squad.step(.1);
  assert.ok(squad.members[0].x>0);
  assert.ok(squad.members[1].x<0);
  assert.equal(squad.members[1].action,"拉開");
});

test("shield draws all four roles past nearby trash and releases them immediately",()=>{
  const {game,squad,hits}=setup([tank,heal,strike,cover]);
  game.hp=100;
  const [mob,boss]=game.enemies;
  boss.x=620;
  game.raid={boss,state:{shield:1000}};
  for(let i=0;i<30;i++)squad.step(.1);
  assert.deepEqual(new Set(hits.map(h=>h.source.squadMid)),new Set([1,2,3,4]));
  assert.ok(hits.every(h=>h.e===boss));
  hits.length=0;
  game.raid.state.shield=0;
  squad.step(.1);
  assert.ok(squad.members.every(m=>m.focus===mob&&m.x<600));
  for(let i=0;i<30;i++)squad.step(.1);
  assert.ok(hits.length&&hits.every(h=>h.e===mob));
});

test("the next companion resumes cover on the very hit that breaks the shield",()=>{
  const {game,squad,hits}=setup([tank,cover]);
  game.hp=100;
  const [mob,boss]=game.enemies;
  boss.x=100;
  game.raid={boss,state:{shield:1}};
  game.damageEnemy=e=>{hits.push(e);game.raid.state.shield=0};
  squad.members[1].cd=0;
  squad.step(.1);
  assert.deepEqual(hits,[boss,mob]);
});

for(const auto of [false,true])test("follow dungeon levels through 50, resume and reset: "+(auto?"auto":"manual"),()=>{
  const run={level:1,hp:100,...(auto?{_m7Q:{plan:{viewMode:2}}}:{})};
  const growth={damage:.02,hp:.01},rows=[tank,heal,strike,cover];
  const {game,squad,hits}=setup(rows,run,growth);
  assert.ok(squad.members.every(m=>m.level===1));
  squad.step(.1);
  const damage=hits[0].d;
  squad.members[1].aid=3; // Isolate HP growth from priest healing.
  squad.members[0].hit(10);
  squad.members[3].hit(999);
  game.level=49;
  squad.syncLevel();
  game.level=50;
  squad.members[0].cd=0;hits.length=0;
  squad.step(.1);
  assert.ok(squad.members.every(m=>m.level===50&&m.max===149));
  assert.equal(squad.members[0].hp,139);
  assert.equal(squad.members[3].hp,0);
  assert.equal(hits[0].d,damage*1.98);
  const saved=squad.snapshot();
  const restored=setup(saved,{...run,level:50},growth).squad;
  assert.deepEqual(restored.snapshot(),saved);
  assert.ok(restored.members.every(m=>m.level===50&&m.max===149));
  game.level=51;
  assert.equal(squad.snapshot()[0].hp,140);
  assert.ok(setup(rows,run,growth).squad.members.every(m=>m.level===1&&m.max===100));
});

for(const auto of [false,true])test("15s fallback and 3s protection for all downed allies: "+(auto?"auto":"manual"),()=>{
  const run={level:70,hp:100,...(auto?{_m7Q:{plan:{viewMode:2}}}:{})};
  const {game,squad}=setup([tank,strike,cover,tank],run);
  for(const m of squad.members)m.hit(9999);
  game.player.x=600;
  const tick=n=>{for(let i=0;i<n;i++)squad.step(.05)};
  game.player.dead=true;tick(310);game.player.dead=false;
  tick(298);assert.ok(squad.members.every(m=>!m.hp));
  const saved=squad.snapshot();
  tick(2);
  for(const m of squad.members){
    assert.equal(m.level,70);assert.equal(m.hp,30);assert.equal(m.x,600);
    assert.equal(m.actor.hold,null);
  }
  const restored=setup(saved,run).squad;
  restored.step(.1);
  assert.equal(restored.members[0].hp,30);
  tick(59);
  const m=squad.members[0];m.hit(999);assert.equal(m.hp,30);
  const protectedMate=setup(squad.snapshot(),run).squad.members[0];
  protectedMate.hit(999);assert.equal(protectedMate.hp,30);
  tick(1);m.hit(999);assert.equal(m.hp,0);assert.equal(m.returnIn,15);
});

test("a boss target holds position while another companion goes to rescue",()=>{
  const {game,squad}=setup([tank,cover,strike]);
  const [front,down,helper]=squad.members;
  game.raid={boss:game.enemies[1],state:{target:front.mid}};
  down.actor.p.x=360;down.hit(1000);
  helper.actor.p.x=-300;
  squad.step(.1);
  assert.equal(front.rescue,null);
  assert.equal(helper.rescue,down);
});
test("stance leaves the raw hit for the engine to reduce exactly once",()=>{
  const a=setup([tank]),b=setup([{...tank,stance:true}]);
  a.squad.step(.1);b.squad.step(.1);
  assert.equal(a.hits[0].d,b.hits[0].d);
  assert.equal(b.hits[0].source.squadMid,1);
});
import {DarkLordRaid,threatBattle} from "../ro-survivors-frontend-2026-12-02/standalone-dark-lord-raid.js";

test("virtual threat rings follow live members and healing is credited once",()=>{
  const {game,squad}=setup([tank,heal,cover,strike]);
  const Battle=threatBattle(class {healPlayer(n){this.hp=Math.min(100,this.hp+n)}});
  delete game.healPlayer;
  Object.setPrototypeOf(game,Battle.prototype);
  game.soloSquad=squad;
  game.bosses=[{def:{id:"dark_lord"}}];
  const raid=game.raid=new DarkLordRaid(game,{});
  for(const m of squad.members)m.threatRow={id:m.mid};
  raid.add(1,100);raid.select();
  squad.step(.1);
  assert.equal(raid.threat.get(2),(game.hp-45)/2);
  assert.equal(raid.threat.get(0)??0,0);
  assert.equal(raid.standings().length,5);
  assert.equal(raid.standings()[1].row,squad.members[0].threatRow);
  squad.members[0].hit(999);
  raid.select();
  assert.equal(raid.standings().length,4);
  assert.equal(raid.state.target,2);
  game.bosses=[];
  assert.deepEqual(raid.standings(),[]);
});

import {readFileSync} from "node:fs";
import {z9 as leijiMove} from "../ro-survivors-frontend-2026-12-02/ui-session.js";

// Before changing Leiji, compare this table with the latest deployed tips.html#squad.
const guide=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/tips.html",import.meta.url),"utf8")
  .split("const JOB_SQUAD_ROWS = ")[1].split("];")[0];
const roles={聖:{job:"crusader",role:"tank",stance:true},補:heal,巫:{job:"wizard",role:"strike"},
  獵:{job:"hunter",role:"strike"},舞:{job:"bard",role:"aid"},刺:strike,援:{job:"priest",role:"reserve"}};
for(const size of [2,3,4,5])test("Leiji guide parties of "+size+" clear, rescue and return to combat",()=>{
  const codes=[...guide.matchAll(/(?:clear|hybrid|boss|raid): "([^"]+)"/g)];
  assert.ok(codes.length>=51);
  for(const [,code] of codes){
    const rows=[...code.slice(0,size-1)].map(x=>roles[x]);
    const {game,squad,hits}=setup(rows,{hp:100,enemies:[],pickups:[],_m7Q:{plan:{strategy:"crowd"}}});
    game.soloSquad=squad;
    const [down]=squad.members;
    down.actor.p.x=165;down.hit(9999);
    for(let n=0;n<45&&!down.hp;n++){
      if(size===2&&!down.hp){
        const [x,y]=leijiMove(game);
        game.player.x+=x*15;game.player.y+=y*15;
      }
      game.time+=.1;squad.step(.1);
    }
    assert.ok(down.hp>=50,code);
    assert.ok(down.immune>0);
    game.enemies=[{x:game.player.x+70,y:0,def:{}}];
    for(let n=0;n<20;n++){game.time+=.1;squad.step(.1)}
    assert.ok(hits.length,code);
  }
});
test("Leiji spreads equal trash targets but converges on the shield",()=>{
  const {game,squad}=setup([strike,strike],{_m7Q:{plan:{}},enemies:[{x:100,y:20,def:{}},{x:100,y:-20,def:{}}]});
  squad.step(.1);
  assert.notEqual(squad.members[0].focus,squad.members[1].focus);
  const boss={x:-200,y:0,def:{boss:true}};
  game.raid={boss,state:{shield:50}};
  squad.step(.1);
  assert.ok(squad.members.every(m=>m.destination===boss&&m.x<29));
  game.raid.state.shield=0;squad.step(.1);
  assert.ok(squad.members.every(m=>m.destination===m.focus));
});
test("danger keeps the existing 15 second fallback, paused time excluded",()=>{
  const {game,squad}=setup([strike],{hp:100,_m7Q:{plan:{}},pickups:[]});
  game.soloSquad=squad;
  const [m]=squad.members;
  m.actor.p.x=160;m.hit(9999);
  assert.notDeepEqual(leijiMove(game),[1,0]);
  game.state="paused";squad.step(30);assert.equal(m.returnIn,15);
  game.state="playing";
  for(let n=0;n<149;n++)squad.step(.1);
  assert.equal(m.hp,0);squad.step(.1);assert.equal(m.hp,30);assert.equal(m.immune,3);
});

test("shield keeps one attacker and rescue switches away from a blocked route",()=>{
  const {game,squad}=setup([strike,strike,heal],{hp:100,_m7Q:{plan:{}}});
  const [left,right,down]=squad.members;
  left.actor.p.x=-5;right.actor.p.x=5;down.actor.p.x=175;down.hit(9999);
  game.walk={lineClear:(x,y,tx)=>x>=0||tx<150,resolveSwept:(x,y,a,b)=>[a,b],nearestWalkable:()=>null};
  squad.step(.1);
  assert.equal(right.rescue,down);
  left.hit(9999);
  game.raid={state:{shield:100},boss:game.enemies[1]};
  squad.step(.1);
  assert.equal(right.rescue,null);assert.equal(right.destination,game.raid.boss);
  game.raid.state.shield=0;squad.step(.1);
  assert.equal(right.rescue,down);
});

// Run the shipped bell attack with inert rendering and audio.
const moonSource=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
const moonAttack=Function(`
const ee=Math.cos,Q=Math.sin,ye=Math.hypot,H={play(){}},d=x=>x,sF=d,ze=()=>null;
class qN{toll(){}finish(){}}
class pw{anchor={set(){}};style={}}
class be{addChild(){}}
${moonSource.slice(moonSource.indexOf("const Sp=150,aF=999;function hv"),moonSource.indexOf("function sF(a)"))}
return hv`)();
for(const size of [1,2,3,4,5])test("Moonlight bell: party "+size+" fights, shelters and releases",()=>{
  for(const scenario of ["sealed","open","late"]){
    const {game,squad,hits}=setup([tank,heal,strike,cover].slice(0,size-1),{hp:100,_m7Q:{plan:{strategy:"crowd"}},pickups:[]});
    if(size>1)game.soloSquad=squad;
    let fx,cat,damage=0;
    const owner={x:0,y:0,sprite:{},def:{}};
    Object.assign(game,{events:{onAnnounce(){}},fx3d(){},shake(){},addFx(v){if(v?.update)fx=v},
      schedule(delay,fn){if(delay===.6)fn()},spawnBoss(id,x,y){cat={x,y,def:{hp:100,id,boss:true}};game.enemies.push(cat);return cat},
      hurtPlayer(n){damage+=n}});
    const sealed=scenario!=="open";
    moonAttack(sealed?23:9,sealed?{id:"cat_o_nine_tail",secs:20,hp:175000}:null)(game,owner,{aim:()=>({x:0,y:0}),rnd:()=>0});
    const bell=game.moonBell;
    function step(){
      game.time+=.05;fx.update(50);
      if(!game.moonBell)return;
      const [x,y]=leijiMove(game);
      game.player.x+=x*9;game.player.y+=y*9;
      if(size>1)squad.step(.05);
    }
    if(sealed){
      for(let i=0;i<(scenario==="late"?420:409);i++)step();
      assert.equal(bell.open,false);
      assert.ok(game.player.x>bell.x+150);
      if(size>1)assert.ok(hits.some(h=>h.e===cat));
      cat.dead=true;step();
    }
    const inside=()=>[game.player,...(game.soloSquad?.members||[])].every(p=>Math.hypot(p.x-bell.x,p.y-bell.y)<146);
    let held=0;
    for(let i=0;i<200&&game.moonBell;i++){
      step();
      if(game.moonBell&&bell.open&&(held||inside())){assert.ok(inside());held++}
    }
    assert.ok(!game.moonBell);
    if(scenario==="late"){assert.equal(damage,999);continue}
    assert.ok(held>5);assert.equal(damage,0);
    if(size>1){squad.step(.1);assert.ok(squad.members.every(m=>m.action!=="避難"))}
    assert.ok(leijiMove(game).every(Number.isFinite));
  }
});

test("Moonlight steers around a wall and overrides a rescue until the toll",()=>{
  const game={time:1,player:{x:0,y:0},hp:100,stats:{maxHp:100},enemies:[],pickups:[],_m7Q:{plan:{}},
    soloSquad:{members:[{x:-100,y:0,hp:0,down:10,returnIn:10}]},
    walk:{lineClear:(x,y,a,b)=>y>60||a<100,nearestWalkable:(x,y)=>[x,y],pathTo:()=>[{x:0,y:90},{x:320,y:0}]},
    moonBell:{open:true,owner:{},x:320,y:0}};
  assert.deepEqual(leijiMove(game),[0,1]);
  game.player.y=90;
  assert.ok(leijiMove(game)[0]>.9);
  game.player={x:320,y:0};game.walk=null;
  assert.deepEqual(leijiMove(game),[0,0]);
  delete game.moonBell;game.player.x=0;
  assert.equal(leijiMove(game)[0],-1);
});

import {hintText,trainingSummary} from "../ro-survivors-frontend-2026-12-02/ui-session.js";
test("battle messages use current bell, shield and recovery state",()=>{
  const g={moonBell:{open:true,x:0,y:0,left:2.2},player:{x:146,y:0},raid:{shieldHp:120,state:{shield:30,time:1,expires:5}}};
  assert.match(hintText(g),/快進入.*3 秒/);
  g.player.x=145;assert.match(hintText(g),/已在鐘下/);
  delete g.moonBell;assert.match(hintText(g),/25%.*4 秒/);
  delete g.raid;g.soloSquad={members:[{hp:0,returnIn:8,down:1.5}]};
  assert.match(hintText(g),/施救中.*2 秒/);
  g.soloSquad.members[0].hp=100;assert.equal(hintText(g),"");
});
test("running ledger preserves older reports and counts only known outcomes",()=>{
  const e={round:156,plan:{rounds:200},timing:{current:0,total:3600000,count:155},report:{rounds:155,time:3600000,sales:10000,cost:2000}};
  const old=structuredClone(e);
  assert.match(trainingSummary(e),/156／200.*待結算/);
  assert.match(trainingSummary(e),/每小時 8,000/);
  assert.deepEqual(e,old);
  Object.assign(e.report,{decided:2,victories:1});assert.match(trainingSummary(e),/50%/);
});

test("Abyss tank takes aggro only in reach and retries after the cooldown",()=>{
  const {game,squad}=setup([{...tank,stance:true}],{hp:100});
  const state={floor:2,target:0,time:1,until:0};
  const calls=[];
  const boss=game.enemies[1];boss.hp=500;boss.x=300;
  game.raid={boss,state,provoke:id=>calls.push(id)};
  squad.step(.1);assert.deepEqual(calls,[]);
  boss.x=50;squad.step(.1);assert.deepEqual(calls,[1]);
  game.time=6;squad.step(.1);assert.deepEqual(calls,[1]);
  game.time=7;state.target=1;squad.step(.1);assert.deepEqual(calls,[1]);
  state.target=0;squad.step(.1);assert.deepEqual(calls,[1,1]);
  boss.dead=true;game.time=15;squad.step(.1);assert.equal(calls.length,2);
});
test("Abyss healer saves the leader before a more wounded ally",()=>{
  const {game,squad}=setup([heal,strike]);
  const boss=game.enemies[1];boss.hp=500;
  game.raid={boss,state:{floor:2}};
  squad.members[1].hp=10;
  squad.step(.1);assert.ok(game.hp>45);assert.equal(squad.members[1].hp,10);
});
test("Abyss gunner closes on shield and retreats on expiry or aggro without changing settings",()=>{
  const plan=Object.freeze({strategy:"boss",focus:"tracking",distance:"auto"});
  const {game,squad}=setup([strike],{hp:100,_m7Q:{plan}});
  game.soloSquad=squad;
  const boss=game.enemies[1];boss.x=240;boss.y=0;boss.hp=500;
  const state={floor:2,time:25,target:0,shield:0,stun:0,expires:35};
  game.raid={boss,state,me:0,shieldHp:100};
  assert.ok(leijiMove(game)[0]<0);
  state.shield=100;assert.ok(leijiMove(game)[0]>0);
  state.time=34;assert.ok(leijiMove(game)[0]<0);
  state.shield=0;assert.ok(leijiMove(game)[0]<0);
  assert.equal(game._m7Q.plan,plan);
});

test("Tracking party archers use their own range outside the leader's scan radius",()=>{
  const {game,squad,hits}=setup([{job:"hunter",role:"strike"}],{hp:100,_m7Q:{plan:{strategy:"boss",focus:"tracking"}}});
  const boss=game.enemies[1];
  Object.assign(boss,{x:610,y:0,hp:500,def:{id:"detale",boss:"mvp"}});
  game.raid={boss,state:{floor:2,time:1}};
  squad.step(.1);
  assert.equal(hits.length,0);
  squad.members[0].actor.p.x=310;
  squad.step(.1);
  assert.equal(hits.at(-1).e,boss);
  game._m7Q.plan.focus="kunai";
  squad.members[0].cd=0;
  squad.step(.1);
  assert.equal(hits.at(-1).e,game.enemies[0]);
});

test("Tracking guard saves Provoke through stun and healer covers a wounded leader",()=>{
  const {game,squad}=setup([{...tank,stance:true},heal],{hp:75,_m7Q:{plan:{strategy:"boss",focus:"tracking"}}});
  const boss=game.enemies[1],calls=[];
  Object.assign(boss,{hp:500,def:{id:"detale",boss:"mvp"}});
  const state={floor:2,time:1,until:0,target:0,shield:100,stun:0};
  game.raid={boss,state,provoke:id=>calls.push(id)};
  squad.members[0].hp=20;
  squad.step(.1);
  assert.ok(game.hp>75);
  state.shield=0;state.stun=6;
  squad.step(.1);assert.deepEqual(calls,[]);
  state.time=6;game.time=6;
  squad.step(.1);assert.deepEqual(calls,[1]);
});

test("Tracking escapes visible breath even when the direct path to the dragon is blocked",async()=>{
  const {trackAbyssWarning}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const {game,squad}=setup([strike],{hp:100,_m7Q:{plan:{strategy:"boss",focus:"tracking",distance:"auto"}}});
  const boss=game.enemies[1];
  Object.assign(boss,{x:610,y:0,hp:500,def:{id:"detale",boss:"mvp"}});
  game.raid={boss,state:{floor:2,time:1}};
  game.soloSquad=squad;
  game.walk={lineClear:(x,y,tx)=>tx<500};
  trackAbyssWarning(game,boss,{width:100},1,(shape,x,y)=>Math.abs(y)<shape.width);
  assert.ok(Math.abs(leijiMove(game)[1])>.9);
});

test("Tracking exits Hydrolancer lanes and avoids approaching while the party regroups",async()=>{
  const {trackAbyssWarning}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  const {game,squad}=setup([strike],{hp:100,_m7Q:{plan:{strategy:"boss",focus:"tracking",distance:"auto"}}});
  const boss=game.enemies[1];
  game.enemies=[boss];
  Object.assign(boss,{x:340,y:0,hp:500,def:{id:"hydrolancer",boss:"mvp"}});
  game.raid={boss,state:{floor:1,time:1,shield:100,expires:11},shieldHp:100};
  game.soloSquad=squad;
  assert.ok(leijiMove(game)[0]>0);
  squad.members[0].hp=0;
  assert.ok(leijiMove(game)[0]<0);
  trackAbyssWarning(game,boss,60,1.5,(width,x,y)=>Math.abs(y)<width);
  assert.ok(Math.abs(leijiMove(game)[1])>.9);
  game.time+=2;
  assert.ok(leijiMove(game)[0]<0);
});
test("Tracking healer covers leader between bosses and critical tank during combat",()=>{
  const {game,squad}=setup([{...tank,stance:true},heal],{hp:65,_m7Q:{plan:{strategy:"boss",focus:"tracking"}}});
  game.raid={state:{floor:1,time:1}};
  const [guard,priest]=squad.members;
  guard.hp=10;
  squad.step(.1);
  assert.ok(game.hp>65);
  game.hp=90;priest.aid=0;
  game.raid.boss=Object.assign(game.enemies[1],{hp:100});
  squad.step(.1);
  assert.ok(guard.hp>10);
});


import {planTeam} from "../ro-survivors-frontend-2026-12-02/play-tools.js";
import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
const teamCreator=LOADOUT_JOBS.find(j=>j.id==="creator");
const riskyTeam=[{job:"high_priest",role:"heal",kit:"raid"},{job:"paladin",role:"tank",stance:true,kit:"raid"},{job:"sniper",role:"strike",kit:"boss"},{job:"gunslinger",role:"strike",kit:"boss"}];
const shelteredTeam=[{job:"high_priest",role:"heal",kit:"safe"},{job:"paladin",role:"tank",stance:true,kit:"safe"},{job:"lord_knight",role:"cover",kit:"safe"},{job:"sniper",role:"strike",kit:"safe"}];
const teamConfig=()=>({enabled:true,count:5,strategy:"raid",members:structuredClone(riskyTeam),locks:[false,false,false,false],adapt:true});
const telemetry=(members,at,{win=true,deaths=0,revives=deaths,shieldMiss=0,allyDown=0,teamMode="raid",stage="abbey_03",difficulty="副本等級 3",skills=["acid_terror","mammonite"]}={})=>({
  auto:true,job:"creator",mode:"raid",stage,squad:5,cardDifficulty:difficulty,seconds:600,at,teamMode,win,deaths,revives,shieldMiss,allyDown,activeSkills:skills,distance:"auto",
  party:members.map(m=>[m.job,m.role,m.stance?1:0].join("/")).sort().join(","),
  kitLog:members.map((m,i)=>[m.job,m.role,m.kit,i===0?allyDown:0,0,0,0,0,0])
});
const teamOptions=rows=>({stage:"abbey_03",difficulty:"副本等級 3",raid:true,rows,safetyOnly:true});
const badBatch=Array.from({length:5},(_,i)=>telemetry(riskyTeam,20-i,{win:i!==0,deaths:1,allyDown:20}));
const goodBatch=Array.from({length:5},(_,i)=>telemetry(shelteredTeam,10-i,{allyDown:1,teamMode:"auto"}));

test("LeiJi recovers a materially safer prior team and its exact kits across automatic strategies",()=>{
  const cfg=teamConfig(),before=structuredClone(cfg);
  const result=planTeam(cfg,teamCreator,"raid",teamOptions([...badBatch,...goodBatch]));
  assert.match(result.reason,/較安全的歷史隊伍/);
  assert.deepEqual(result.config.members.map(({job,role,kit})=>({job,role,kit})),shelteredTeam.map(({job,role,kit})=>({job,role,kit})));
  assert.equal(result.config.strategy,"raid"); assert.equal(result.config.reviewed,20); assert.deepEqual(cfg,before);
  // After switching, old rows cannot count as new observations, so the safe team remains.
  const next=planTeam(result.config,teamCreator,"raid",teamOptions([...badBatch,...goodBatch]));
  assert.deepEqual(next.config.members,result.config.members);
});
test("between-round team review keeps a stable team and excludes other difficulties or kit variants",()=>{
  const rows=Array.from({length:5},(_,i)=>telemetry(riskyTeam,20-i));
  const cfg=teamConfig(),stable=planTeam(cfg,teamCreator,"raid",teamOptions(rows));
  assert.deepEqual(stable.config.members,cfg.members);
  const sameRosterOtherKits=riskyTeam.map(m=>({...m,kit:"safe"}));
  const mismatched=Array.from({length:5},(_,i)=>telemetry(sameRosterOtherKits,20-i,{deaths:2,allyDown:30}));
  assert.deepEqual(planTeam(cfg,teamCreator,"raid",teamOptions(mismatched)).config.members,cfg.members);
  const otherDifficulty=goodBatch.map(r=>({...r,cardDifficulty:"副本等級 2"}));
  assert.doesNotMatch(planTeam(cfg,teamCreator,"raid",teamOptions([...badBatch,...otherDifficulty])).reason,/較安全的歷史隊伍/);
});
test("team recovery respects manually selected kit, locked slots, manual strategy and disabled adaptation",()=>{
  for(const override of [{autoJob:false},{autoRole:false},{autoTank:false},{locks:[true,false,false,false]},{adapt:false},{strategy:"manual"}]){
    const cfg={...teamConfig(),...override};
    const result=planTeam(cfg,teamCreator,"raid",teamOptions([...badBatch,...goodBatch]));
    assert.doesNotMatch(result.reason,/較安全的歷史隊伍/);
    if(override.locks||override.adapt===false||override.strategy==="manual")assert.deepEqual(result.config.members[0],cfg.members[0]);
  }
  const cfg=teamConfig();cfg.members[0].manualKit=true;
  const result=planTeam(cfg,teamCreator,"raid",teamOptions([...badBatch,...goodBatch]));
  assert.doesNotMatch(result.reason,/較安全的歷史隊伍/);
  assert.equal(result.config.members[0].kit,"raid");
});
test("missing telemetry does not authorize safety changes, and a known risky team can still be tuned without old candidates",()=>{
  const cfg=teamConfig(),unknown=badBatch.map(({allyDown,...r})=>r);
  assert.deepEqual(planTeam(cfg,teamCreator,"raid",teamOptions(unknown)).config.members,cfg.members);
  const result=planTeam(cfg,teamCreator,"raid",teamOptions(badBatch.map(r=>({...r,mvpSeconds:40}))));
  assert.ok(result.config.members.filter(m=>m.role!=="strike").every(m=>m.kit==="safe"));
  assert.ok(result.config.members.some(m=>m.role==="strike"&&m.kit==="boss"));
});
test("the real LeiJi between-round entry invokes team safety review but preserves active exact trials",()=>{
  const code=moonSource.slice(moonSource.indexOf("const trialTask=trainingAuthorityFor(e,\"preflight\",n)"),moonSource.indexOf("const flowTrace=trainingTrace("));
  assert.match(code,/const teamTrialHold=genericHold\|\|.*hasLocalPending\(t.id,localStorage\)/);
  assert.match(code,/if\(!teamTrialHold&&isStandaloneGame\(\)&&!en\(\)&&!ce\)/);
  assert.match(code,/prepareTrainingTeam\(t,n,diff,.*between&&!trialTask\?\.stageChanged,\{plan:e.plan,environment:resolvedGemEnvironment/);
  assert.doesNotMatch(code,/!between\|\|trialTask\?\.stageChanged/);
});

test("a merely less fragile but much slower historical team cannot replace an otherwise surviving team",()=>{
  const cfg=teamConfig();
  const survived=badBatch.map(r=>({...r,win:true,deaths:0,revives:0,mvpSeconds:30}));
  const slow=goodBatch.map(r=>({...r,seconds:900,mvpSeconds:60}));
  assert.doesNotMatch(planTeam(cfg,teamCreator,"raid",teamOptions([...survived,...slow])).reason,/較安全的歷史隊伍/);
  const fast=goodBatch.map(r=>({...r,seconds:590,mvpSeconds:25}));
  assert.match(planTeam(cfg,teamCreator,"raid",teamOptions([...survived,...fast])).reason,/較安全的歷史隊伍/);
});

test("historical team efficiency is not attributed to a different player build",()=>{
 const cfg=teamConfig(),now=badBatch.map(r=>({...r,build:"player-build-a"})),old=goodBatch.map(r=>({...r,build:"player-build-b"}));
 assert.doesNotMatch(planTeam(cfg,teamCreator,"raid",teamOptions([...now,...old])).reason,/較安全的歷史隊伍/);
 assert.match(planTeam(cfg,teamCreator,"raid",teamOptions([...now,...old.map(r=>({...r,build:"player-build-a"}))])).reason,/較安全的歷史隊伍/);
});

test("after changing an unsafe team, one native player trial opportunity occurs before another team change",()=>{
 const cfg=teamConfig(),first=planTeam(cfg,teamCreator,"raid",teamOptions([...badBatch,...goodBatch]));
 assert.equal(first.config.playerCheckBeforeNextTeam,true);
 const fresh=Array.from({length:5},(_,i)=>telemetry(shelteredTeam,40-i,{deaths:1,allyDown:20}));
 const second=planTeam(first.config,teamCreator,"raid",teamOptions([...fresh,...badBatch,...goodBatch]));
 assert.match(second.reason,/先讓雷基試配角色/);assert.deepEqual(second.config.members,first.config.members);assert.equal(second.config.playerCheckBeforeNextTeam,undefined);assert.equal(second.config.reviewed,first.config.reviewed);
});

test("fewer ally falls cannot justify a team that has more failed clears and player deaths",()=>{
 const allSafe=riskyTeam.map(m=>({...m,kit:"safe"})),cfg={...teamConfig(),members:allSafe};
 const now=Array.from({length:5},(_,i)=>telemetry(allSafe,30-i,{win:i>=2,deaths:i<2?2:0,shieldMiss:i===0?6:0,allyDown:2}));
 const previous=Array.from({length:5},(_,i)=>telemetry(riskyTeam,20-i,{allyDown:19,teamMode:"raid"}));
 const picked=planTeam(cfg,teamCreator,"raid",teamOptions([...now,...previous]));
 assert.match(picked.reason,/較安全的歷史隊伍/);assert.deepEqual(picked.config.members.map(m=>m.kit),riskyTeam.map(m=>m.kit));
});
test("raid adaptation does not downgrade every strike to a tank when all teammates have fallen",()=>{
 const rows=Array.from({length:5},(_,i)=>({...telemetry(riskyTeam,20-i,{allyDown:20,shieldMiss:1}),mvpSeconds:45,kitLog:riskyTeam.map((m,j)=>[m.job,m.role,m.kit,5,(j+1)*100,0,0,0,0])}));
 const r=planTeam(teamConfig(),teamCreator,"raid",teamOptions(rows));
 assert.ok(r.config.members.some(m=>m.role==="strike"&&m.kit==="boss"));assert.ok(r.config.members.some(m=>m.role!=="strike"&&m.kit==="safe"));
});

test("round elapsed omits hours, while total training time retains them",async()=>{
  const {roundElapsed,trainingSummary}=await import("../ro-survivors-frontend-2026-12-02/ui-session.js");
  assert.equal(roundElapsed(20_000),"00:20");
  assert.equal(roundElapsed(15*60_000),"15:00");
  assert.equal(roundElapsed(30*60_000),"30:00");
  assert.equal(roundElapsed(2*60_000+3_999),"02:03");
  const report={round:2,plan:{rounds:20},report:{rounds:1,time:123000},timing:{total:123000,count:1,current:0}};
  assert.match(trainingSummary(report),/平均 02:03/);
});

import {withProfile,profileChanges,checkProfile} from "../ro-survivors-frontend-2026-12-02/cloud-profile.js";
// A native adaptive team change adds a device-local scheduling marker. The
// portable team must still sync in the existing strict cloud schema.
test("native adaptive squad syncs without recovery and preserves local marker only for matching team",()=>{
  const key="ro.custom.tools.v1.squad.A",save={data:{"ro-survivors.characters.v1":[{id:"A"}]}};
  const storage=v=>({getItem:k=>k===key?JSON.stringify(v):null});
  const cfg=planTeam(teamConfig(),teamCreator,"raid",teamOptions([...badBatch,...goodBatch])).config;
  assert.equal(cfg.playerCheckBeforeNextTeam,true);
  const raw=JSON.stringify(cfg),recovery=[];
  const packed=withProfile(save,storage(cfg),recovery);
  assert.deepEqual(recovery,[]);
  const wire=packed.customV1[0][2];
  const {playerCheckBeforeNextTeam,...portable}=cfg;
  assert.deepEqual(wire,portable);assert.equal(JSON.stringify(cfg),raw);
  assert.deepEqual(JSON.parse(profileChanges(packed,storage(cfg))[0][1]),cfg);
  assert.deepEqual(JSON.parse(profileChanges(packed,{getItem:()=>null})[0][1]),portable);
  const changed={...portable,reviewed:(portable.reviewed||0)+1};
  assert.deepEqual(JSON.parse(profileChanges(withProfile(save,storage(changed)),storage(cfg))[0][1]),changed);
  for(const invalid of [{...cfg,playerCheckBeforeNextTeam:"true"},{...cfg,unknown:1},{...cfg,members:[]}]){
    const rejected=[];assert.equal(withProfile(save,storage(invalid),rejected).customV1,undefined);assert.equal(rejected.length,1);
  }
  assert.throws(()=>checkProfile({...save,customV1:[["squad","A",cfg]]}));
});

test("all 17 jobs and three flows keep 1–5 person configurations portable after local learning",()=>{
 const key="ro.custom.tools.v1.squad.A",save={data:{"ro-survivors.characters.v1":[{id:"A"}]}},empty={getItem:()=>null};
 let cases=0;
 for(const job of LOADOUT_JOBS)for(const mode of Object.keys(job.modes))for(let count=1;count<=5;count++)for(const strategy of ["auto","speed","safe","balance","raid"]){
   const result=planTeam({enabled:count>1,count,strategy,members:[]},job,mode,{stage:mode==="boss"?"local-mvp:maya":mode==="raid"?"abbey_03":"ice",difficulty:"普通",raid:mode==="raid"}).config;
   const local={...result,playerCheckBeforeNextTeam:true};
   const storage={getItem:k=>k===key?JSON.stringify(local):null},recovery=[];
   const packed=withProfile(save,storage,recovery);
   assert.deepEqual(recovery,[],`${job.id}/${mode}/${count}/${strategy}`);
   assert.deepEqual(JSON.parse(profileChanges(packed,empty)[0][1]),result);
   assert.deepEqual(JSON.parse(profileChanges(packed,storage)[0][1]),local);
   cases++;
 }
 assert.equal(cases,1275);
});
