import test from "node:test";
import assert from "node:assert/strict";
import {createLeijiNativeEvaluator} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-evaluator.js";
const items={1:{slot:"weapon",wtype:"sword"},2:{slot:"weapon",wtype:"bow",two:true},3:{slot:"shield"},4:{slot:"armor"},5:{slot:"weapon",wtype:"sword"}};
const cards={10:{compound:"body"},11:{compound:"body",uniquePerCharacter:true},12:{compound:"weapon"}};
const def=Object.entries(items).map(([id,d])=>({id,...d,sources:[{tier:4}]}));
function fixture(overrides={}){const hero={id:"hero",job:"sniper",equipped:{weapon:"w",armor:"a",shield:"s"},inventory:[{uid:"w",itemId:1,tier:4,quality:5,owner:"hero",cards:[12],jewels:["o.crit.4"]},{uid:"bow",itemId:2,tier:4,quality:5,cards:[],jewels:[]},{uid:"s",itemId:3,tier:4,quality:5,cards:[],jewels:[]},{uid:"a",itemId:4,tier:4,quality:5,cards:[11,null],jewels:["b.hp.4"]},{uid:"locked",itemId:4,tier:4,quality:5,socketLocked:true,cards:[],jewels:[]},{uid:"foreign",itemId:5,tier:4,quality:5,cards:[],jewels:[]}],cards:{10:1,11:2,12:1}};
const account={inventory:hero.inventory,cards:hero.cards,jewels:{"b.dr.4":1,"r.bash.4":1}};
const defs={gearDefinitions:()=>def,cardDefinitions:()=>Object.entries(cards).map(([id,d])=>({id,...d,permanent:true,sources:[{type:"drop"}]})),gemDefinitions:()=>[{id:"b.dr.4",sources:[{type:"recipe"}]},{id:"r.bash.4",sources:[{type:"recipe"}]}]};
const evaluator=createLeijiNativeEvaluator({definitions:defs,items,cards,account,version:"v1",heroId:"hero",job:"sniper",allowedSlots:d=>[d.slot],usable:()=>true,
 equip:(h,uid,slot)=>{h.equipped[slot]=uid;return true},compound:slot=>slot==="armor"?"body":slot,parseGem:id=>({color:id[0]}),canUseGem:()=>true,colorFits:(color,slot)=>color==="b"?slot==="armor":slot==="weapon",
 jewelHoles:()=>2,twoHand:d=>!!d?.two,stats:h=>({n:h.inventory.length,hp:100}),flowSkills:()=>new Map([["bash",{deity:true}]]),selectedSkills:["bash"],focus:"bash",deity:"bash",
 sniperBow:d=>d.wtype==="bow",reservedUids:new Set(["foreign"]),...overrides});
return {hero,evaluator};}
test("all real candidate rows, legal sources/slots/locks/unique and color; no mutation",()=>{
 const {hero,evaluator}=fixture(),before=JSON.stringify(hero),rows=[...evaluator.singles(hero)];
 assert.ok(rows.find(r=>r.kind==="gear"&&r.slot==="weapon"&&r.uid==="bow").reason==="requires-atomic-hand-pair");
 assert.ok(rows.find(r=>r.uid==="foreign").locked);
 assert.ok(rows.find(r=>r.uid==="locked").locked);
 assert.equal(rows.find(r=>r.kind==="card"&&r.slot==="armor"&&r.hole===1&&r.id==="11").legal,false);
 assert.equal(rows.find(r=>r.kind==="gem"&&r.slot==="armor"&&r.id==="r.bash.4").legal,false);
 const card=rows.find(r=>r.kind==="card"&&r.slot==="armor"&&r.hole===1&&r.id==="10");
 const evaluated=evaluator.evaluate(hero,card);assert.equal(evaluated.status,"partial");assert.equal(evaluated.after.n,3);
 assert.equal(JSON.stringify(hero),before);
});
test("native catalogue scan holds analytical unknowns, does not copy inventory into every model draft",async()=>{
 const {hero,evaluator}=fixture();for(let i=0;i<1000;i++)hero.inventory.push({uid:"extra-"+i,itemId:4,tier:4,quality:5,cards:[],jewels:[]});
 const r=await evaluator.scan(hero,{kinds:["card"],evaluateRows:true,onBatch:rows=>{for(const r of rows)if(r.after)assert.equal(r.after.n,3)},yieldTask:async()=>{}});
 assert.ok(r.count>0);assert.equal(hero.inventory.length,1006);
});


test('native single card/gem trial draft conserves actual stock and exact rollback',()=>{const {hero,evaluator}=fixture(),account={inventory:hero.inventory,cards:{10:1,11:2},jewels:{'b.dr.4':1}};const before=structuredClone(account),rows=[...evaluator.singles(hero)];const card=rows.find(r=>r.kind==='card'&&r.slot==='armor'&&r.hole===1&&r.id==='10');const t=evaluator.draftTrial(hero,account,card);assert(t.ok,JSON.stringify(t));assert.equal(t.draft.account.cards[10],undefined);assert.equal(t.draft.hero.inventory.find(i=>i.uid==='a').cards[1],10);const restored=evaluator.restoreTrial(t.draft.hero,t.draft.account,t.restoreRef);assert(restored.ok,JSON.stringify(restored));assert.deepEqual(restored.draft.account,before);const gem=rows.find(r=>r.kind==='gem'&&r.slot==='armor'&&r.hole===0&&r.id==='b.dr.4');const g=evaluator.draftTrial(hero,account,gem);assert(g.ok,JSON.stringify(g));assert.deepEqual(g.draft.account.jewels,{'b.hp.4':1});const rollback=evaluator.restoreTrial(g.draft.hero,g.draft.account,g.restoreRef);assert.equal(rollback.ok,false); // original hp recipe deliberately absent from fixture registry; fail closed.
assert.deepEqual(account,before);});
test('reserved prior card/gem stock is not a new candidate and cannot be consumed by draft',()=>{const {hero,evaluator}=fixture({reservedStock:{cards:{10:1},jewels:{'b.dr.4':1}}});const rows=[...evaluator.singles(hero)],card=rows.find(r=>r.kind==='card'&&r.slot==='armor'&&r.hole===1&&r.id==='10'),gem=rows.find(r=>r.kind==='gem'&&r.slot==='armor'&&r.hole===0&&r.id==='b.dr.4');assert.equal(card.owned,false);assert.equal(gem.owned,false);const account={inventory:hero.inventory,cards:{10:1},jewels:{'b.dr.4':1}};assert.equal(evaluator.draftTrial(hero,account,{...card,owned:true}).ok,false);assert.equal(evaluator.draftTrial(hero,account,{...gem,owned:true}).ok,false);});
test('atomic two-hand transition and inverse restores exact previous weapon/shield pair',()=>{const {hero,evaluator}=fixture({job:'lord_knight'}),account={inventory:hero.inventory,cards:hero.cards,jewels:{}};const pairs=[...evaluator.pairs(hero,{slots:['weapon','shield']})],pair=pairs.find(r=>r.legal===true&&r.changes[0].uid==='bow'&&r.changes[1].empty===true);assert(pair);const draft=evaluator.draftTrial(hero,account,pair);assert(draft.ok,JSON.stringify(draft));assert.equal(draft.draft.hero.equipped.weapon,'bow');assert.equal(draft.draft.hero.equipped.shield,undefined);const inverse=evaluator.restoreTrial(draft.draft.hero,draft.draft.account,draft.restoreRef);assert(inverse.ok,JSON.stringify(inverse));assert.deepEqual(inverse.draft.hero.equipped,hero.equipped);assert.deepEqual(inverse.draft.account,account);});

test("sale-safe own gear permits reversible slot replacement, never socket change; foreign and explicit locks remain blocked",()=>{
 const {hero,evaluator}=fixture({job:"lord_knight"});const worn=hero.inventory.find(i=>i.uid==="a");worn.safe=true;
 const alternate={...structuredClone(worn),uid:"correct",safe:false};hero.inventory.push(alternate);
 const account={inventory:hero.inventory,cards:hero.cards,jewels:{"b.dr.4":1}},before=structuredClone(account);
 const rows=[...evaluator.singles(hero)],gear=rows.find(r=>r.kind==="gear"&&r.slot==="armor"&&r.uid==="correct");
 assert.equal(gear.locked,false);assert.equal(rows.find(r=>r.kind==="card"&&r.slot==="armor"&&r.hole===1&&r.id==="10").locked,true);
 const draft=evaluator.draftTrial(hero,account,gear);assert.ok(draft.ok,JSON.stringify(draft));assert.equal(draft.draft.hero.equipped.armor,"correct");assert.deepEqual(draft.draft.account,before);
 const inverse=evaluator.restoreTrial(draft.draft.hero,draft.draft.account,draft.restoreRef);assert.ok(inverse.ok,JSON.stringify(inverse));assert.deepEqual(inverse.draft.account,before);assert.equal(inverse.draft.hero.equipped.armor,"a");
 worn.locked=true;assert.equal([...evaluator.singles(hero)].find(r=>r.slot==="armor"&&r.uid==="correct").locked,true);
});
test("warehouse keep sale rule protects sockets but allows intact reversible movement",()=>{
 const {hero,evaluator}=fixture({job:"lord_knight",socketBlockedUids:new Set(["a"])});hero.inventory.push({...structuredClone(hero.inventory.find(i=>i.uid==="a")),uid:"warehouse-alt"});
 const account={inventory:hero.inventory,cards:hero.cards,jewels:{"b.dr.4":1}},before=structuredClone(account),rows=[...evaluator.singles(hero)];
 const gear=rows.find(r=>r.kind==="gear"&&r.slot==="armor"&&r.uid==="warehouse-alt");assert.equal(gear.locked,false);
 assert.equal(rows.find(r=>r.kind==="card"&&r.slot==="armor"&&r.id==="10").locked,true);
 const draft=evaluator.draftTrial(hero,account,gear);assert.ok(draft.ok);assert.deepEqual(draft.draft.account,before);
 const inverse=evaluator.restoreTrial(draft.draft.hero,draft.draft.account,draft.restoreRef);assert.ok(inverse.ok);assert.deepEqual(inverse.draft.account,before);
});import {exactSocketTransferUIDs} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-evaluator.js";
function transferFixture(slots=["head_top"],{locked=false,foreign=false,occupied=false,illegal=false,refine=10,refinable}={}){
 const items={},gear=[],cards={},defs=[],jewels={},hero={id:"fixture",job:"creator",equipped:{},inventory:[],cards:{}};
 slots.forEach((slot,index)=>{
   const itemId=5038+index,card=4000+index,key="b.hp.4",nativeSlot=slot.startsWith("acc")?"acc":slot;
   items[itemId]={slot:nativeSlot,wtype:slot==="weapon"?"mace":undefined};cards[card]={compound:nativeSlot};
   defs.push({id:String(itemId),sources:[{tier:4}]});gear.push({id:String(card),permanent:true,sources:[{type:"drop"}]});
   const a={uid:"old-"+slot,itemId,tier:4,quality:5,refine,safe:true,cards:[card,null],jewels:[key,null],...(locked?{cardLocked:true}:{})};
   const b={uid:"new-"+slot,itemId,tier:4,quality:5,refine,cards:[occupied?card:null,null],...(foreign?{owner:"other"}:{})};
   hero.inventory.push(a,b);hero.equipped[slot]=a.uid;
 });
 const account={inventory:hero.inventory,cards:{},jewels:{},kafra:7,dust:9};
 const e=createLeijiNativeEvaluator({definitions:{gearDefinitions:()=>defs,cardDefinitions:()=>gear,gemDefinitions:()=>[{id:"b.hp.4",sources:[{type:"recipe"}]}]},items,cards,account,version:"v1",heroId:hero.id,job:"creator",allowedSlots:d=>d.slot==="acc"?["acc1","acc2"]:[d.slot],usable:()=>true,equip:(h,uid,slot)=>{h.equipped[slot]=uid;return true},compound:x=>x,parseGem:()=>({color:"b"}),canUseGem:()=>!illegal,colorFits:()=>true,jewelHoles:()=>2,twoHand:()=>false,stats:h=>({sockets:h.inventory.filter(i=>Object.values(h.equipped).includes(i.uid)).reduce((n,i)=>n+i.cards.filter(Boolean).length+(i.jewels??[]).filter(Boolean).length,0)}),flowSkills:()=>new Map([["acid_terror",{deity:true}]]),selectedSkills:["acid_terror"],focus:"acid_terror",deity:"acid_terror",transferEligible:()=>true,refinable,socketBlockedUids:new Set(hero.inventory.map(i=>i.uid))});
 return {hero,account,e,slots};
}
test("native exact same-item safe old to empty spare moves card/gem arrays and restores missing jewel field, all slots",()=>{
 for(const slot of ["head_top","head_mid","head_low","armor","garment","shoes","weapon","shield","acc1","acc2"]){
  const {hero,account,e}=transferFixture([slot]),before=structuredClone(account),r=[...e.singles(hero)].find(r=>r.kind==="gear"&&r.slot===slot&&r.uid==="new-"+slot);
  assert.equal(r.locked,false,slot);const m=e.evaluate(hero,r);assert.equal(m.after.sockets,m.before.sockets,slot);
  const t=e.draftTrial(hero,account,r);assert.ok(t.ok,JSON.stringify(t));assert.equal(t.draft.hero.equipped[slot],"new-"+slot);assert.equal(t.draft.account.inventory[0].safe,true);assert.deepEqual(t.draft.account.inventory[0].cards,[null,null]);assert.equal(Object.hasOwn(t.draft.account.inventory[0],"jewels"),false);
  assert.deepEqual(t.draft.account.inventory[1].cards,before.inventory[0].cards);assert.deepEqual(t.draft.account.inventory[1].jewels,before.inventory[0].jewels);assert.deepEqual(t.draft.account.cards,{});
  assert.deepEqual([...exactSocketTransferUIDs(hero,t.draft.hero)].sort(),["new-"+slot,"old-"+slot]);
  const back=e.restoreTrial(t.draft.hero,t.draft.account,t.restoreRef);assert.ok(back.ok,JSON.stringify(back));assert.deepEqual(back.draft.account,before);assert.deepEqual(back.draft.hero.equipped,hero.equipped);assert.deepEqual(account,before);
 }
});
test("two hands transfer independent complete socket images and roll back atomically",()=>{
 const {hero,account,e}=transferFixture(["weapon","shield"]),before=structuredClone(account);
 const p=[...e.pairs(hero,{slots:["weapon","shield"]})].find(r=>r.legal===true&&r.changes.every(c=>c.uid==="new-"+c.slot));
 const t=e.draftTrial(hero,account,p);assert.ok(t.ok,JSON.stringify(t));assert.equal(t.restoreRef.filter(r=>r.transfer).length,2);
 const back=e.restoreTrial(t.draft.hero,t.draft.account,t.restoreRef);assert.ok(back.ok,JSON.stringify(back));assert.deepEqual(back.draft.account,before);assert.deepEqual(back.draft.hero.equipped,hero.equipped);
});
test("explicit lock, foreign, illegal gem and modified mounted transfer are fail closed",()=>{
 for(const opts of [{locked:true},{foreign:true},{illegal:true}]){const {hero,account,e}=transferFixture(["head_top"],opts),before=structuredClone(account);const r=[...e.singles(hero)].find(r=>r.kind==="gear"&&r.slot==="head_top"&&r.uid==="new-head_top");assert.equal(e.draftTrial(hero,account,r).ok,false);assert.deepEqual(account,before);}
 const {hero,account,e}=transferFixture(),r=[...e.singles(hero)].find(r=>r.kind==="gear"&&r.slot==="head_top"&&r.uid==="new-head_top"),t=e.draftTrial(hero,account,r);assert.ok(t.ok);
 const changed=structuredClone(t.draft.account);changed.inventory[1].cards[0]=null;assert.equal(e.restoreTrial(t.draft.hero,changed,t.restoreRef).ok,false);
 const forged=structuredClone(t.draft.hero);forged.inventory[1].cards[0]=null;assert.equal(exactSocketTransferUIDs(hero,forged).size,0);
});test("native non-refinable +0 accessories transfer exact sockets and roll back; unknown/refinable +0 cannot transfer",()=>{
 for(const slot of ["acc1","acc2"]){
  const nonrefinable=()=>false;
  const {hero,account,e}=transferFixture([slot],{refine:0,refinable:nonrefinable}),before=structuredClone(account);
  const row=[...e.singles(hero)].find(r=>r.kind==="gear"&&r.slot===slot&&r.uid==="new-"+slot),trial=e.draftTrial(hero,account,row);
  assert.equal(trial.ok,true,trial.reason);assert.equal(trial.restoreRef[0].transfer.from.uid,"old-"+slot);
  assert.equal(exactSocketTransferUIDs(hero,trial.draft.hero,nonrefinable).size,2);
  assert.equal(exactSocketTransferUIDs(hero,trial.draft.hero,()=>true).size,0);assert.equal(exactSocketTransferUIDs(hero,trial.draft.hero).size,0);
  const back=e.restoreTrial(trial.draft.hero,trial.draft.account,trial.restoreRef);assert.equal(back.ok,true,back.reason);assert.deepEqual(back.draft.account,before);assert.deepEqual(account,before);
  for(const refinable of [()=>true,()=>undefined,undefined]){
   const f=transferFixture([slot],{refine:0,refinable}),r=[...f.e.singles(f.hero)].find(r=>r.kind==="gear"&&r.slot===slot&&r.uid==="new-"+slot),d=f.e.draftTrial(f.hero,f.account,r);
   assert(!d.ok||d.restoreRef.every(r=>!r.transfer));
  }
 }
});
