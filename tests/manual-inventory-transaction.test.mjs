import test from "node:test";
import assert from "node:assert/strict";
import {manualInventoryProtection,prepareManualDisposition} from '../ro-survivors-frontend-2026-12-02/manual-inventory-transaction.js';
import {planKafraGearMove} from '../ro-survivors-frontend-2026-12-02/custom-kafra-storage.js';
const make=(uid,extra={})=>({uid,itemId:1105,cards:[],...extra});
const mk=()=>({inventory:[make('soft',{safe:true,refine:10,cards:[4115,4115],jewels:['g.str.4','g.str.4']}),make('locked',{locked:true}),make('foreign'),make('trial'),make('preset'),make('explicit'),make('worn'),make('starter',{itemId:1101}),make('own')],cards:{4115:3},jewels:{'g.str.4':3},kafra:100,kafraBag:{byHero:{first:['own'],second:['foreign']}},customLoadouts:{test:{weapon:'preset'}}});
const context=stash=>{const rollback={gear:['trial'],cards:{4115:2}};return {blocked:manualInventoryProtection(stash,'first',{worn:new Set(['worn']),rollback,explicit:item=>item.uid==='explicit'}),price:()=>100,cardPrice:()=>10,validItem:item=>[1101,1105].includes(item.itemId),validCard:id=>id===4115,validJewel:key=>key==='g.str.4',rollback}};
test('manual override cannot remove starter, live reservations, hard locks or worn; safe/refined explicit selection returns all resources only once',()=>{
 const stash=mk(),before=structuredClone(stash),ctx=context(stash);
 for(const id of ['locked','foreign','trial','preset','explicit','worn','starter'])assert.throws(()=>prepareManualDisposition(stash,new Set(['soft',id]),new Map(),ctx),/受保護/);
 assert.deepEqual(stash,before);
 const {stash:after,gain,sold}=prepareManualDisposition(stash,new Set(['soft']),new Map([[4115,2]]),ctx);
 assert.equal(gain,120);assert.equal(after.kafra,220);assert.equal(after.cards[4115],3);assert.equal(after.jewels['g.str.4'],5);
 assert.equal(sold[0].uid,'soft');assert.deepEqual(sold[0].cards,[null,null]);assert.deepEqual(sold[0].jewels,[]);
 assert.deepEqual(stash,before);
 const discarded=prepareManualDisposition(stash,new Set(['soft']),new Map(),{...ctx,discard:true});
 assert.equal(discarded.gain,0);assert.equal(discarded.stash.kafra,100);assert.equal(discarded.stash.cards[4115],5);assert.equal(discarded.stash.jewels['g.str.4'],5);
});
test('manual transaction rejects stale selection, duplicate UID, invalid prices/sockets and rollback-reserved card sale without partial changes',()=>{
 const stash=mk(),ctx=context(stash),before=structuredClone(stash);
 assert.throws(()=>prepareManualDisposition(stash,new Set(['missing']),new Map(),ctx));
 assert.throws(()=>prepareManualDisposition(stash,new Set(['soft']),new Map(),{...ctx,price:()=>0}));
 assert.throws(()=>prepareManualDisposition(stash,new Set(['soft']),new Map(),{...ctx,validJewel:()=>false}));
 assert.throws(()=>prepareManualDisposition(stash,new Set(),new Map([[4115,2]]),ctx));
 const duplicate={...stash,inventory:[...stash.inventory,stash.inventory[0]]};
 assert.throws(()=>prepareManualDisposition(duplicate,new Set(['soft']),new Map(),ctx));
 const overflow={...stash,jewels:{'g.str.4':Number.MAX_SAFE_INTEGER}};
 assert.throws(()=>prepareManualDisposition(overflow,new Set(['soft']),new Map(),ctx));
 assert.deepEqual(stash,before);
});
test('personal bag withdrawal blocks other character reservation but can clear pre-existing duplicate own index',()=>{
 const stash=mk();assert.equal(planKafraGearMove(stash,'first',['foreign'],true),null);
 const duplicate=structuredClone(stash);duplicate.kafraBag.byHero.first.push('foreign');
 const fixed=planKafraGearMove(duplicate,'first',['foreign'],false);
 assert.deepEqual(fixed.kafraBag.byHero,{first:['own'],second:['foreign']});assert.deepEqual(fixed.inventory,stash.inventory);
});
