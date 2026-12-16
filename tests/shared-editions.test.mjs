import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,cpSync,mkdtempSync,rmSync,appendFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {GAME_DIRECTORY} from "../scripts/game-content.mjs";
import {stageEditions} from "../scripts/shared-editions.mjs";

test("Pages pairs distinct gameplay and merchant modules with one shared save and tab lock",()=>{
  const folder=mkdtempSync(join(tmpdir(),"ro-editions-"));
  try {
    const config=JSON.parse(readFileSync(join(GAME_DIRECTORY,"editions.json")));
    for(const file of ["editions.json",...Object.keys(config.hashes)])
      cpSync(join(GAME_DIRECTORY,file),join(folder,file));
    stageEditions(folder);
    const read=name=>readFileSync(join(folder,name),"utf8");
    assert.match(read("index.html"),/id="official-entry"[^>]*href="\.\/official\.html" lang=/);
    const viewer=readFileSync(join(GAME_DIRECTORY,"official.html"),"utf8");
    assert.match(viewer,/<iframe [^>]*src="https:\/\/ro\.philforge\.com\/"/);
    assert.doesNotMatch(viewer,/<(?:input|form|script)\b/);
    assert.match(viewer,/href="\.\/"/);
    assert.doesNotMatch(read("upstream.html"),/official-entry/);
    for(const [page,game,merchant] of [["index.html",config.main,"standalone-content"],["upstream.html","build/upstream-game.js","upstream-content"]]){
      assert.ok(read(page).includes('data-game="./'+game+'" src="./shared-entry.js"'));
      assert.ok(!read(page).includes('src="./'+game+'"'));
      assert.ok(read(page).includes('./'+merchant+'.css'));
      assert.ok(read(game).includes('../'+merchant+'.js'));
      assert.ok(read(game).includes('../save-transfer.js'));
    }
    cpSync(join(GAME_DIRECTORY,"index.html"),join(folder,"index.html"));
    appendFileSync(join(folder,"save-transfer.js"),"// another schema");
    assert.throws(()=>stageEditions(folder),/compatibility.*save-transfer/);
  } finally {rmSync(folder,{recursive:true,force:true})}
});
