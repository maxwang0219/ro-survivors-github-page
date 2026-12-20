import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync,writeFileSync,mkdirSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {mergeTree,candidate,atomicPush} from "../scripts/custom-sync.mjs";
test("sync preserves both branches, stops on conflicts and rejects stale snapshots",()=>{
  const root=mkdtempSync(join(tmpdir(),"sync-test-")),previous=process.cwd();
  const run=(...a)=>execFileSync("git",a,{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();
  const game="ro-survivors-frontend-2026-12-02";
  function save(file,value){
    writeFileSync(game+"/"+file,value);
    run("add",".");run("commit","-qm",file);
    return run("rev-parse","HEAD");
  }
  try{
    process.chdir(root);
    run("init","-q","-b","base");run("config","user.name","Test");run("config","user.email","test@localhost");
    mkdirSync(game);
    const base=save("game.js","initial");
    run("checkout","-qb","main");const main=save("game.js","my changes");
    run("checkout","-qb","published",main);const pub=save("custom.js","custom settings");
    run("checkout","-qb","upstream",base);const upstream=save("new.js","new");
    const origin=root+"-remote.git";
    run("init","-q","--bare",origin);run("remote","add","origin",origin);run("push","-q","origin","main","published");
    const tips=[main,pub],commits=tips.map((tip,i)=>{
      const b=i?"published":"main",tree=mergeTree(b,tip,upstream);
      const c=candidate(b,tip,upstream,tree);
      assert.equal(run("show",c+":"+game+"/game.js"),"my changes");
      assert.equal(run("show",c+":"+game+"/new.js"),"new");
      if(i)assert.equal(run("show",c+":"+game+"/custom.js"),"custom settings");
      assert.equal(candidate(b,c,upstream,mergeTree(b,c,upstream)),c);
      return c;
    });
    const conflict=save("game.js","incompatible");
    assert.throws(()=>mergeTree("main",main,conflict),/game.js/);
    atomicPush(tips,commits);
    assert.throws(()=>atomicPush(tips,commits),/分支已有/);
    for(const [i,b] of ["main","published"].entries())assert.equal(run("ls-remote","origin","refs/heads/"+b).split("\t")[0],commits[i]);
  }finally{process.chdir(previous)}
});