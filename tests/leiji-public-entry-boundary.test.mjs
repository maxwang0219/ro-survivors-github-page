import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const source=name=>readFileSync(new URL("../ro-survivors-frontend-2026-12-02/"+name,import.meta.url),"utf8");
const main=source("build/main-B5fPZH1M.js");
const entry=source("standalone-battle-entry.js");
function section(s,begin,end){
  const a=s.indexOf(begin),b=s.indexOf(end,a+begin.length);
  assert.ok(a>=0&&b>a,`missing native boundary: ${begin}`);
  return s.slice(a,b);
}

test("public boss entry retains the native interactive confirmation and cancellation boundary",()=>{
  const dialog=section(entry,"function answerQuiz(","export async function enterBattle");
  assert.match(dialog,/dialog\.showModal\(\)/);
  assert.match(dialog,/send\.disabled=true/);
  assert.match(dialog,/cancel\.onclick=give/);
  assert.match(dialog,/dialog\.oncancel=event=>\{event\.preventDefault\(\);give\(\);\}/);
  const request=section(entry,"export async function enterBattle","export async function leaveBattle");
  assert.match(request,/action:"enter",quiz:true/);
  assert.match(request,/answer=await answerQuiz\(result\.quiz\)/);
  assert.match(request,/throw Error\(result\.error\)/);
});

test("public solo and party boss launch await the server's entry result; rejected or cancelled entry never arms a hunt",()=>{
  const party=section(main,"async function startStandalonePartyHunt(","async function offerStandalonePartyRejoin(");
  assert.match(party,/access=await enterBattle\(endpoint,"world",view\.battleEntry,view\.event\?\.id\)/);
  assert.ok(party.indexOf("access=await enterBattle(")<party.indexOf("armWorldBossRun(run)"));
  assert.match(party,/catch\(error\)[\s\S]*?battleMessage\(error\.message\)[\s\S]*?return;/);
  assert.match(party,/if\(ce!==gate\)\{leaveBattle\(endpoint,access\?\.entry\);return\}/);
  const solo=section(main,"if(depart&&open&&!crowded()){","const boundary=Math.min");
  assert.match(solo,/access=await enterBattle\(nestEndpoint,mode,view\.battleEntry,view\.event\.id\)/);
  assert.match(solo,/catch\(error\)\{goButton\.disabled=false;return say\(battleMessage\(error\.message\)\)\}/);
  assert.ok(solo.indexOf("access=await enterBattle(")<solo.indexOf("armWorldBossRun(hunt)"));
});

test("LeiJi's native autonomous launch and battle control accept only explicitly local custom MVP, not official boss encounters",()=>{
  const launch=section(main,"const localMvpHunt=!!localMvpLayout","ve(\"loading\"),Gt.hide()");
  assert.match(launch,/const onlineHunt=!localMvpHunt/);
  assert.match(launch,/fixedMvp\|\|mayResolveTrainingGem\(s\)&&!onlineHunt/);
  assert.match(launch,/trainingLaunch\.run\?\.localMvp/);
  const prep=section(main,"async function $uP9Q(","function OV(");
  assert.doesNotMatch(prep,/enterBattle\(|answerQuiz\(/);
  assert.match(prep,/if\(!mvpKey&&\(huntLayouts\[physicalStage\]\?\.worldRun\|\|worldBossRunArmed\(\)\|\|\(currentWorldBossRun\(\)&&!currentWorldBossRun\(\)\?\.localMvp\)\)\)return os\(e\.id\);/);
  assert.match(prep,/launch\.kind="localMvpAuto";launch\.run=createLocalMvpRun\(/);
  const attach=section(main,"function $uP5Q(","function $uP6Q(");
  assert.match(attach,/\(e\.wbRun\|\|e\.script\?\.worldRun\)&&!bossTraining/);
});
