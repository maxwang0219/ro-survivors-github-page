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
