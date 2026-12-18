import {test} from "node:test";
import assert from "node:assert/strict";
import {apply,capture,find,write,clear,armed} from "../ro-survivors-frontend-2026-12-02/device-frames.js";

function battle(){
  const mob={x:4,y:5,hp:18,maxHp:50,def:{id:"a"},elite:true,damage:9};
  const boss={...mob,def:{id:"b",boss:"mvp"}};
  const coin={x:1,y:2,kind:"zeny",value:50};
  return {enemies:[mob,boss,{...mob,dead:true}],bosses:[boss],
    pickups:[coin,{...coin,dead:true},{...coin,kind:"loot"},{...coin,kind:"card"},
      {...coin,kind:"drop",value:2,jewel:{}},{...coin,kind:"chest"},{...coin,kind:"gem_red"}],
    weapons:[{id:"a",timer:2.4,cdTotal:3,waiting:false}],gcd:0.6};
}
test("extra frames exclude normal save entries, collected drops and dead enemies",()=>{
  const f=capture(battle());
  assert.equal(capture(battle(),(_,p)=>p.kind==="zeny").items.length,1);
  assert.equal(f.mobs.length,1);
  assert.deepEqual(f.items.map(x=>x.kind),["zeny","gem_red"]);
  const dest={pickups:[],weapons:[{id:"a"}],dropPickup(kind,x,y,n){this.pickups.push({kind,value:n*2})}};
  const mob={};
  apply(dest,f,()=>mob);
  assert.equal(mob.hp,18);assert.equal(mob.maxHp,50);
  assert.equal(dest.pickups[0].value,50);
  assert.equal(dest.weapons[0].timer,2.4);assert.equal(dest.gcd,0.6);
  dest.weapons=[{id:"other"}];apply(dest,f,()=>null);
  assert.equal(dest.weapons[0].timer,undefined);
});
test("pending frame survives an interrupted database write only for the exact local save",async t=>{
  for(const k of ["localStorage","sessionStorage","document","indexedDB"]){
    const old=Object.getOwnPropertyDescriptor(globalThis,k);
    t.after(()=>{if(old)Object.defineProperty(globalThis,k,old);else delete globalThis[k]});
    const m=new Map();
    Object.defineProperty(globalThis,k,{configurable:true,value:{getItem:x=>m.get(x),removeItem:x=>m.delete(x),setItem:(x,y)=>m.set(x,y)}});
  }
  const s={savedAt:100,time:5,revivesUsed:1,runCards:[1]};
  await write("hero",s,battle(),JSON.stringify(s),true);
  assert.ok(armed("hero",s));
  assert.equal((await find("hero",s)).mobs.length,1);
  assert.equal(await find("other",s),null);
  assert.equal(await find("hero",{...s,revivesUsed:2}),null);
  assert.equal(await find("hero",{...s,runCards:[1,2]}),null);
  clear("hero");
  assert.equal(armed("hero",s),false);
  assert.equal(await find("hero",s),null);
});
