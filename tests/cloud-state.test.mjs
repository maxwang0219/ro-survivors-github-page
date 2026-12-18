import {test} from "node:test";
import assert from "node:assert/strict";
import {direction,fingerprint,backupInterval,progress,regression,checkedCloud,encodeCloud} from "../ro-survivors-frontend-2026-12-02/cloud-state.js";
const base = {revision: 6,hash:"A"};
test("first login and missing or reset server never push silently", () => {
  for (const rev of [0,4,6,7]) assert.equal(direction(null,"B",rev,true),"choose");
  for (const rev of [0,4]) assert.equal(direction(base,"B",rev,true),"choose");
  assert.equal(direction(base,"B",6,false),"choose");
});
test("a single changed side wins and two changed sides require a decision", () => {
  assert.equal(direction(base,"A",6,true),"same");
  assert.equal(direction(base,"B",6,true),"upload");
  assert.equal(direction(base,"A",7,true),"download");
  assert.equal(direction(base,"B",7,true),"conflict");
});
test("compare actual progress, ignoring timestamps and localStorage enumeration order", async () => {
  const a = await fingerprint({data:{a:1,b:2},exportedAt:"old"});
  assert.equal(a,await fingerprint({data:{b:2,a:1},exportedAt:"new"}));
  assert.notEqual(a,await fingerprint({data:{a:1,b:3}}));
});

const roster="ro-survivors.characters.v1",stash="ro-survivors.account.v1";
function sample(){
  return {format:"ro-survivors-save",version:1,data:{
    [roster]:[{id:"A",level:12,record:{runs:50,totalKills:100},equipped:{armor:"f"}}],
    [stash]:{inventory:[{uid:"f"}],kafra:50,cards:{4001:1},jewels:{"g.str.4":2}}
  }};
}
test("the default is ten rounds and zero only disables stage uploads",()=>{
  for(const n of [0,1,3,5,10,20,50])assert.equal(backupInterval(n),n);
  for(const n of [undefined,null,55,-1,"1"])assert.equal(backupInterval(n),10);
});
test("an older roster, kill or stage counter cannot silently overwrite progress",()=>{
  const last=progress(sample());
  for(const edit of [c=>c.id="B",c=>c.level--,c=>c.record.runs--,c=>c.record.totalKills--]){
    const s=sample();edit(s.data[roster][0]);assert.ok(regression(last,s));
  }
  const s=sample();s.data[stash].kafra=0;
  assert.equal(regression(last,s),"");
});
test("cloud data round trips with a digest and accepts legacy valid saves",async()=>{
  const s=sample(),{payload,size,hash}=await encodeCloud(s,JSON.parse,"iPhone");
  assert.equal(size,Buffer.byteLength(payload));assert.equal(hash,await fingerprint(s));
  assert.deepEqual((await checkedCloud(payload,JSON.parse)).data,s.data);
  assert.deepEqual(await checkedCloud(JSON.stringify(s),JSON.parse),s);
  const damaged=JSON.parse(payload);damaged.data[stash].kafra++;
  await assert.rejects(checkedCloud(JSON.stringify(damaged),JSON.parse));
});
test("empty, partial, dangling or malformed inventories cannot enter rotation",async()=>{
  for(const edit of [s=>s[roster]=[],s=>delete s[stash],s=>s[stash].inventory=[],
      s=>s[stash].inventory.push({uid:"f"}),s=>s[stash].cards[4001]=-1,s=>s[stash].kafra=-1]){
    const save=sample();edit(save.data);
    await assert.rejects(encodeCloud(save,JSON.parse,"iPad"));
    await assert.rejects(checkedCloud(JSON.stringify(save),JSON.parse));
  }
});
test("large JSON is measured as UTF-8 bytes including cloud metadata",async()=>{
  const save=sample();save.data.note="遊".repeat(2800000);
  const {payload,size}=await encodeCloud(save,JSON.parse,"iPad");
  assert.ok(size>8000000);assert.equal((await checkedCloud(payload,JSON.parse)).data.note.length,2800000);
  save.data.note+=save.data.note;
  await assert.rejects(encodeCloud(save,JSON.parse,"iPad"),/16 MiB/);
});
