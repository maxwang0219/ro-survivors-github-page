import assert from "node:assert/strict";
import {test} from "node:test";
import {officialExport} from "../ro-survivors-frontend-2026-12-02/official-export.js";

test("official export only omits finished, non-resumable tower inventory copies", () => {
  const key = "ro-survivors.characters.v1";
  const inventory = [{uid:"shared"}];
  const heroes = ["finished","suspended","active","finished"].map((status,i) => ({
    id:i, standaloneTower:{bestScore:100, session:{
      status, char:{inventory, level:15}, checkpoint:i===3 ? {wave:3} : null
    }}
  }));
  const save = {data:{[key]:heroes, "ro-survivors.account.v1":{inventory}, other:42}};
  const original = structuredClone(save);
  const result = officialExport(save);
  assert.deepEqual(save, original);
  original.data[key][0].standaloneTower.session.char.inventory = [];
  assert.deepEqual(result, original);
});

test("portable export preserves inventory, sockets, rewards and heroes and strips only custom session state",()=>{
  const key="ro-survivors.run.v1.abc",account="ro-survivors.account.v1";
  const gear={uid:"x",itemId:100,refine:10,cards:[4147,null],jewels:["g.int.4"],affixes:[{stat:"skill",value:.2}]};
  const data={"ro-survivors.characters.v1":[{id:"abc",equipped:{weapon:"x"}}],
    [account]:{inventory:[gear],cards:{4147:2},jewels:{"g.int.4":2},materials:{123:1},kafra:10},
    [key]:{leiji:{plan:{}},soloSquad:[{}],difficulty:{pace:5,bank:2},runLoot:[gear],runCards:[4146]}};
  const save={data,customV1:[{}],cloudHash:"x",sourceDevice:"ipad",version:1};
  const before=structuredClone(save);
  const result=officialExport(save);
  assert.deepEqual(result,{version:1,data:{...data,[key]:{difficulty:{pace:3,bank:2},runLoot:[gear],runCards:[4146]}}});
  assert.deepEqual(officialExport(result),result);
  assert.deepEqual(save,before);
});

test("native export exempts starter items without creating inferred owners",async()=>{
 const {splitOfficialInventory}=await import("../ro-survivors-frontend-2026-12-02/official-export.js");
 const key="ro-survivors.account.v1",roster="ro-survivors.characters.v1";
 const gear=Array.from({length:1001},(_,i)=>({uid:"normal"+i,itemId:1219}));
 const starters=[{uid:"starter-owned",itemId:1101,owner:"h"},{uid:"starter-old",itemId:2301}];
 const data={[key]:{inventory:[...gear,...starters]},[roster]:[{id:"h",presets:[]}]};
 const original=structuredClone(data),out=splitOfficialInventory(data);
 assert.equal(out[key].inventory.length,1002);
 assert.deepEqual(out[key].inventory.filter(i=>i.uid.startsWith("starter")),starters);
 assert.equal(out["ro-survivors.warehouse.v1"].length,1);
 assert.deepEqual(out[roster],data[roster]);assert.deepEqual(data,original);
});
