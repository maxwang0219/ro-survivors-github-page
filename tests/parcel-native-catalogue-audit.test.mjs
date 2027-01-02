import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {LOADOUT_JOBS} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js';
import {SKILL_ATTRIBUTES} from '../ro-survivors-frontend-2026-12-02/standalone-skill-attributes-data.js';
import {classifyStockAttributes} from '../ro-survivors-frontend-2026-12-02/skill-attribute-fit.js';
globalThis.document={createElement:()=>({relList:{supports:()=>true},getContext:()=>({})}),addEventListener(){},querySelectorAll:()=>[]};
globalThis.window={addEventListener(){},matchMedia:()=>({matches:false,addEventListener(){}})};globalThis.localStorage={getItem(){return null},setItem(){}};globalThis.location=new URL('http://localhost/');
const {bg:items,gearRules}=await import('../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js');
const legal=(item,skill)=>!!items[item.itemId]&&gearRules.pool(item.itemId,undefined,item.tier).some(id=>id===skill||id==='beast_strafe'&&skill==='beast_strafing');
const file=readFileSync(new URL('../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js',import.meta.url),'utf8');
const src=file.slice(file.indexOf('const parcelKey='),file.indexOf('async function hT()'));
test('all 1071 shipped replacement pieces match actual native catalogue/primary formula and all 13 claims remain once-only at existing full stock',()=>{
 let owner=true,fail=false,uid=0;const old=Array.from({length:6000},(_,i)=>({uid:'old-'+i,itemId:1105,cards:[]}));
 const initial={inventory:old,unlocks:['prior'],cards:{4115:99},jewels:{'g.str.4':23},kafra:100};
 const store=new Map([['account',JSON.stringify(initial)],['pets',JSON.stringify({pets:{}})]]),get=k=>JSON.parse(store.get(k));
 const ctx={LOADOUT_JOBS,Fo:[],Ir:'account',bw:'pets',xa:k=>k,ds:{getItem:k=>store.get(k),setItem:(k,v)=>{if(fail)throw Error('synthetic write failure');store.set(k,v)}},Lw:get,encodeLocal:(_,v)=>v,$wQ0Z:()=>owner,D5:250,Aa:k=>k,d:k=>k,notifyCloudCheckpoint(){},Ae:items,we:SKILL_ATTRIBUTES,ig:()=>2,Lh:(itemId,n)=>({itemId,uid:'parcel-'+(++uid),cards:Array(n).fill(null)})};
 vm.runInNewContext(src,ctx);
 const rows=[['claimV2171Rev615Fix','v2171Rev615FixGear',undefined,12],...Array.from({length:4},(_,i)=>['claimV2171Rev615All','v2171Rev615AllGear',i,[95,95,95,93][i]]),...Array.from({length:7},(_,i)=>['claimV2171Rev615Sup','v2171Rev615SupGear',i,95]),['claimV2171Rev618Ninja','v2171Rev618NinjaGear',undefined,16]];
 let total=0;
 for(const [claim,getGear,index,n] of rows){
   const gear=ctx[getGear](index);assert.equal(gear.length,n);
   for(const piece of gear){const skill=piece.affixes.find(x=>x.stat==='skill').skill;
     assert.ok(legal(piece,skill),`${piece.itemId}/${skill}`);
     assert.notEqual(classifyStockAttributes(piece,legal).missing,true,`${piece.itemId}/${skill}`);
     assert.equal(piece.affixes.find(a=>a.stat==='cd').value,.04);assert.equal(piece.affixes.find(a=>a.stat==='skill').value,.20);
   }
   let before=store.get('account');owner=false;assert.throws(()=>ctx[claim](index));assert.equal(store.get('account'),before);owner=true;
   fail=true;assert.throws(()=>ctx[claim](index));assert.equal(store.get('account'),before);fail=false;
   ctx[claim](index);total+=n;assert.equal(get('account').inventory.length,6000+total);
   before=store.get('account');assert.throws(()=>ctx[claim](index));assert.equal(store.get('account'),before);
 }
 const after=get('account');assert.equal(total,1071);assert.equal(after.unlocks.length,14);assert.equal(new Set(after.inventory.map(i=>i.uid)).size,7071);assert.deepEqual(after.inventory.slice(0,6000),old);assert.deepEqual(after.cards,initial.cards);assert.deepEqual(after.jewels,initial.jewels);assert.equal(after.kafra,100);
});
