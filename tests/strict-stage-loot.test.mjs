import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {hasHighSkillRoll,STRICT_SKILL_ROLL,keepStrictGear} from "../ro-survivors-frontend-2026-12-02/reward-order.js";

const source=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
const loop=source.slice(source.indexOf("  const strict=!!saleExclusions"),source.indexOf("  for(const c of e.cards)a.cards"));
const relic=source.match(/function isT4Relic\(item\)\{[^}]+\}/)[0];
const settle=new Function("a","e","saleExclusions","hasHighSkillRoll","STRICT_SKILL_ROLL","keepStrictGear",`
  const policies=()=>({items:[1],perfect:true,slots:{armor:15}}),saleThreshold=()=>15,readPref=()=>false;
  const SELL_BELOW_RELIC=-2,Ae={1:{slot:"armor"}},Du=()=>false,Kd=()=>100,ig=()=>0,Lh=id=>({itemId:id,uid:Math.random(),cards:[]}),en=()=>false;
  ${relic}
  ${loop}
  return {points,sold,received};
`);
test("strict settlement only sells new nonqualifying gear, even with legacy rules",()=>{
  const gear=(tier,quality,v)=>({id:1,tier,quality,affixes:v?[{stat:"skill",skill:"bash",value:v}]:[]});
  const old=Object.freeze(gear(1,0)),quest=gear(2,1),hero={inventory:[old]};
  const loot=[gear(3,5,.2),gear(4,4,.2),gear(4,5,.18),gear(4,5),{...gear(4,5,.19),autoSold:true},gear(4,5,.2),quest,{...gear(4,5,.19999)},{...gear(4,5,.2),unid:true}, {...gear(4,5,.18),affixes:[{stat:"skill",skill:"bash",value:.18},{stat:"skill",skill:"pierce",value:.2}]}];
  const {points,sold,received}=settle(hero,{loot},new Set([quest]),hasHighSkillRoll,STRICT_SKILL_ROLL,keepStrictGear);
  assert.equal(hero.inventory[0],old);
  assert.equal(hero.inventory.length,4);
  assert.deepEqual([...sold],[0,1,2,3,4,7,8]);
  assert.deepEqual([...received.keys()],[5,6,9]);
  assert.equal(points,700);
});
