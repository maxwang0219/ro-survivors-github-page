import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL("../ro-survivors-frontend-2026-12-02/" + file, import.meta.url), "utf8");
const main = read("build/main-B5fPZH1M.js");
const arena = read("standalone-world-boss-arena.js");

test("hide remote casts only in dungeon hunts, before resolving targets", () => {
  const body = main.split('else if(t.k==="acts"&&Array.isArray(t.a)){')[1].split('}else t.k==="over"')[0];
  const acts = new Function("hideHuntPeerFx","n","t","s",body);
  for (const [hide, game, count] of [[true,{wbRun:{}},0],[true,{script:{worldRun:true}},0],[false,{wbRun:{}},1],[true,{},1]]) {
    let targets=0, draws=0;
    acts.call({byNid(){ targets++; }},hide,game,{a:[["skill",1,1]]},{ghost:{play(){ draws++; }}});
    assert.deepEqual([targets,draws],[count,count]);
  }
});

test("world boss casts remain visible when hiding other players' skills", () => {
  const room = main.match(/room:(.*game\.fxRoom\(!0\)),/)[1];
  const body = arena.slice(arena.indexOf("function cast({ i, seed"),arena.indexOf("const onSkillCast ="));
  const run = new Function("hideHuntPeerFx","game","native", `
    const ARENA_ALIVE=1, ARENA_SKILLS=[{}], active=()=>true, watching=active, spot=()=>null, boss={}, byNid={};
    native.room=${room};
    ${body}
    show({avatar:native.avatar,state:1},["skill",2,1]);
    cast({i:0,seed:1,x:0,y:0,to:[1]});
  `);
  for (const hide of [true,false]) {
    const calls=[];
    run(hide,{fxRoom:()=>true},{avatar:{player:{attack(){}},cast(){calls.push("peer")}},cast(){calls.push("boss")}});
    assert.deepEqual(calls,hide?["boss"]:["peer","boss"]);
  }
});
