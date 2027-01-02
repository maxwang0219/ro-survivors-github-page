import test from 'node:test';
import assert from 'node:assert/strict';
import {createLeijiCatalog} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-catalog.js';
const hero={equipped:{weapon:'w1',shield:'s1'},power:10};
function fixture(){let reads=0,version='v1';const adapter={version:()=>version,gearDefinitions:()=>[{id:1,name:'sword',sources:[{stage:'ice'}]},{id:2,name:'dagger',sources:[{boss:'Phreeoni'}]},{id:2,sources:[{stage:'reward'}]},{id:3,name:'unowned',sources:[{shop:true}]},{id:4,name:'unknown',sources:[]}],cardDefinitions:()=>Array.from({length:60},(_,i)=>({id:i+1,sources:[{}]})),gemDefinitions:()=>[{id:'r-legal',sources:[{recipe:true}]},{id:'g-unknown',sources:[]}],inventory:()=>{reads++;return {gear:[{id:1,uid:'w1'},{id:1,uid:'w2',locked:true},{id:2,uid:'d1'},{id:2,uid:'d2',equippedOther:true},{id:2,uid:'d3'}],cards:{'60':2},gems:{'r-legal':1}}},slots:()=>[{slot:'weapon',uid:'w1',cards:[{index:0,id:'1'}],gems:[{index:0,id:'old'}]},{slot:'shield',uid:'s1',cards:[{index:0,id:'2',locked:true}],gems:[]}],gearLegal:(h,s,d)=>d.id==='4'?null:s.slot==='shield'?false:true,cardLegal:()=>true,gemLegal:(h,s,d)=>d.id==='r-legal'?true:null,pairLegal:(h,changes)=>changes.every(c=>c.id==='2'),stats:h=>({power:h.power,unknown:['conditional-proc']}),materialize:(h,c)=>{h.power+=c.length;return {ok:true}}};return {adapter,reads:()=>reads,version:v=>version=v}}
test('all definitions, duplicate source merge, all inventory copies, more than 48 card candidates, unknown rows',()=>{const f=fixture(),c=createLeijiCatalog(f.adapter),rows=[...c.singles(hero)];assert.equal(f.reads(),1);assert.equal(rows.filter(r=>r.kind==='card').length,120);assert.equal(rows.find(r=>r.kind==='card'&&r.id==='60'&&r.slot==='weapon').owned,true);assert.equal(rows.find(r=>r.uid==='d2').locked,true);assert.equal(rows.find(r=>r.id==='3'&&r.slot==='weapon').state,'not-owned');assert.equal(rows.find(r=>r.id==='4').legal,null);assert.equal(rows.find(r=>r.uid==='d1').sources.length,2);assert.equal(rows.find(r=>r.kind==='card'&&r.slot==='shield').locked,true);assert.equal(rows.find(r=>r.kind==='gem'&&r.id==='g-unknown').state,'unresolved');});
test('pair validates actual final pair rather than single-slot filter; no duplicate UID',()=>{const c=createLeijiCatalog(fixture().adapter),rows=[...c.pairs(hero,{slots:['weapon','shield']})];assert(rows.some(r=>r.legal===true&&r.changes[0].uid==='d1'&&r.changes[1].uid==='d3'));assert(rows.some(r=>r.legal===false&&r.reason==='same-uid'));assert(!rows.some(r=>r.changes.some(x=>x.locked)));});
test('isolated materialization, partial model, blocked unowned/locked, no mutation',()=>{const c=createLeijiCatalog(fixture().adapter),rows=[...c.singles(hero)],x=rows.find(r=>r.uid==='d1'&&r.slot==='weapon'),res=c.evaluate(hero,x);assert.equal(res.status,'partial');assert.equal(res.before.power,10);assert.equal(res.after.power,11);assert.deepEqual(res.unknown,['conditional-proc']);assert.equal(hero.power,10);assert.equal(c.evaluate(hero,rows.find(r=>r.uid==='d2')).status,'blocked');assert.equal(c.evaluate(hero,rows.find(r=>r.id==='3')).status,'blocked');});
test('static cache invalidates by version; returned rows cannot modify cached source',()=>{const f=fixture(),c=createLeijiCatalog(f.adapter);const a=c.definitions(hero);a.gear[0].sources[0].stage='changed';assert.equal(c.definitions(hero).gear[0].sources[0].stage,'ice');f.version('v2');assert.equal(c.definitions(hero).version,'v2');});
test('bounded chunks, deterministic counts, cancellation and only one inventory indexing pass',async()=>{const f=fixture(),c=createLeijiCatalog(f.adapter);let batches=[],n=0;const out=await c.scan(hero,{batchSize:7,onBatch:x=>{assert(x.length<=7);batches.push(x);n+=x.length},yieldTask:async()=>{}});assert.equal(out.count,n);assert.equal(out.aborted,false);assert.equal(f.reads(),1);const ctrl=new AbortController();const aborted=await c.scan(hero,{batchSize:3,signal:ctrl.signal,onBatch:()=>ctrl.abort(),yieldTask:async()=>{}});assert.equal(aborted.aborted,true);assert.equal(aborted.count,3);});
test('native failures never become zero or legal by default',()=>{const f=fixture();f.adapter.gemLegal=()=>{throw Error('bad')};f.adapter.materialize=()=>({ok:false,reason:'unsupported-proc'});const c=createLeijiCatalog(f.adapter),rows=[...c.singles(hero)];assert.equal(rows.find(r=>r.kind==='gem').legal,null);assert.equal(c.evaluate(hero,rows.find(r=>r.uid==='d1'&&r.slot==='weapon')).status,'unknown');});

test('evaluation scan caches baseline once and propagates exact model failures',async()=>{const f=fixture();let baselines=0,statsCalls=0,evaluated=[];f.adapter.stats=h=>{statsCalls++;if(h.power===10)baselines++;return {power:h.power}};const c=createLeijiCatalog(f.adapter);await c.scan(hero,{evaluateRows:true,onBatch:x=>evaluated.push(...x),yieldTask:async()=>{}});assert.equal(baselines,1);assert.equal(statsCalls,1+evaluated.filter(x=>x.status==='modelled').length);assert(evaluated.some(x=>x.after?.power===11));f.adapter.stats=()=>{throw Error('native stats unavailable')};const out=[];await c.scan(hero,{evaluateRows:true,onBatch:x=>out.push(...x),yieldTask:async()=>{}});assert(out.some(x=>x.status==='unknown'));});

import {createNativeCatalogueDefinitions,topTierFlowEquipment} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-native-catalog.js';
test('native normalized sources include boss drops, job rewards, shop, unsourced cards and legal recipe distinction',()=>{const x=createNativeCatalogueDefinitions({items:{1:{slot:'weapon'},2:{slot:'armor'},3:{slot:'acc'},4:{slot:'weapon'}},cards:{10:{id:10,compound:'weapon',bonuses:[{group:{id:5}}]},11:{id:11,compound:'weapon'}},gearSources:()=>new Map([[1,[{stage:1,mob:'Phreeoni',boss:true}]]]),cardSources:()=>new Map([[10,[{stage:1,mob:'Phreeoni',boss:true}]]]),gearStages:[{id:'ice',tier:3},{id:'mvp',tier:4}],stages:[{id:'ice',tier:3}],stageRewards:{ice:{jobWeapon:true}},jobWeapons:{knight:[2]},shopItems:[3],rewardQuality:4,gearRules:{minimum:3},jewelGroups:{g:['str']},officialJewels:{groupsFor:(h,c)=>[{entries:[{what:'focus',utils:['haste']}]}],canCraft:(h,p)=>p!=='g.old.4',canUse:()=>true},parseJewel:s=>s,permanentCard:i=>i!==11});const g=x.gearDefinitions();assert.deepEqual(g.find(r=>r.id==='1').sources[0],{type:'drop',stage:'mvp',mob:'Phreeoni',boss:true,tier:4,rollable:true,maxQuality:5});assert.equal(g.find(r=>r.id==='2').sources[0].type,'job-reward');assert.equal(g.find(r=>r.id==='3').sources[0].type,'shop');assert.equal(g.find(r=>r.id==='4').sources.length,0);assert.equal(x.cardDefinitions().find(r=>r.id==='11').permanent,false);assert.equal(x.cardDefinitions().find(r=>r.id==='10').effectGroups[0],5);const gems=x.gemDefinitions({},['g.old.4']);assert.equal(gems.find(r=>r.id==='g.old.4').craftable,false);assert.equal(gems.find(r=>r.id==='g.old.4').usable,true);assert(gems.some(r=>r.id==='y.focus.haste.4'));});

test('asynchronous pair preparation is cancellable and exact model dedup coverage is disclosed',async()=>{const f=fixture(),c=createLeijiCatalog(f.adapter),signal=new AbortController();let yielded=0;const paused=await c.scanPairs(hero,{slots:['weapon','shield'],batchSize:2,signal:signal.signal,yieldTask:async()=>{if(++yielded===1)signal.abort()}});assert.equal(paused.aborted,true);assert.equal(paused.count,0);const pairs=[];const all=await c.scanPairs(hero,{slots:['weapon','shield'],batchSize:3,distinctModel:true,evaluateRows:true,yieldTask:async()=>{},onBatch:b=>pairs.push(...b)});assert.equal(all.aborted,false);assert.equal(all.count,pairs.length);assert.equal(all.models[0]*all.models[1],all.count);assert(all.physical.every((n,i)=>n>=all.models[i]));});

test('large blocked catalogue uses fewer yielding batches without changing coverage, order or models',async()=>{
 const f=fixture();f.adapter.cardDefinitions=()=>Array.from({length:2000},(_,i)=>({id:i+1,sources:[{}]}));
 const c=createLeijiCatalog(f.adapter),runs=[];
 for(const maxBatchSize of [12,96]){
   const rows=[];let yields=0;
   const result=await c.scan(hero,{evaluateRows:true,batchSize:12,maxBatchSize,onBatch:batch=>{assert.ok(batch.length<=maxBatchSize);assert.ok(batch.filter(x=>x.status!=='blocked').length<=12);rows.push(...batch)},yieldTask:async()=>{yields++}});
   runs.push({result,rows,yields});
 }
 assert.deepEqual(runs[1].result,runs[0].result);assert.deepEqual(runs[1].rows,runs[0].rows);
 assert.ok(runs[1].yields<runs[0].yields/3);
});

test('native catalog discovers new source-backed items/cards on version change, but unresolved stages and missing permanence proof stay unresolved',()=>{
 const items={10:{id:10,slot:'weapon'}},cards={20:{id:20,compound:'weapon',bonuses:[]}};
 const stageList=[{id:'ice',tier:4}],gearSources=new Map([[10,[{stage:0,mob:'known'}]]]),cardSources=new Map([[20,[{stage:0,mob:'known'}]]]);
 const args={items,cards,gearSources:()=>gearSources,cardSources:()=>cardSources,gearStages:stageList};
 const unknown=createNativeCatalogueDefinitions(args);
 assert.equal(unknown.cardDefinitions()[0].permanent,false,'missing permanence proof fails closed');
 const defs=createNativeCatalogueDefinitions({...args,permanentCard:id=>id!==94147&&id!==94148});
 let version='old';
 const registry=createLeijiCatalog({version:()=>version,gearDefinitions:defs.gearDefinitions,cardDefinitions:defs.cardDefinitions});
 assert.equal(registry.definitions(hero).gear.length,1);assert.equal(registry.definitions(hero).cards.length,1);
 items[11]={id:11,slot:'weapon'};gearSources.set(11,[{stage:0,mob:'new'}]);
 cards[21]={id:21,compound:'weapon',bonuses:[{group:{id:1,value:.05}}]};cardSources.set(21,[{stage:0,mob:'new'}]);
 cards[22]={id:22,compound:'weapon',bonuses:[]};cardSources.set(22,[{stage:99,mob:'missing-stage'}]);
 version='new';
 const next=registry.definitions(hero);
 assert.equal(next.gear.find(x=>x.id==='11').sources[0].stage,'ice');
 assert.equal(next.cards.find(x=>x.id==='21').sources[0].mob,'new');
 assert.equal(next.cards.find(x=>x.id==='21').permanent,true);
 assert.deepEqual(next.cards.find(x=>x.id==='22').sources,[]);
});

test('T4 NPC fallback adds actual world/dungeon boss drops, but only through current native T4 sources',()=>{
 const items={1:{slot:'weapon'},2:{slot:'head_top'},3:{slot:'acc'},4:{slot:'weapon',starter:true},5:{slot:'weapon'},6:{slot:'armor'}};
 const stages=[{tier:4,monsters:['mob'],minis:[{id:'mini'}],mvp:{id:'mvp'}},{tier:3,monsters:['low']}],
   drops={mob:[{id:1}],mini:[{id:1}],mvp:[{id:2}],low:[{id:5}]};
 const bosses={newBoss:{gear:[{id:3},{id:1},{id:4},{id:999}]}};
 const input={items,stages,drops,bosses,bossTier:4};
 assert.deepEqual(topTierFlowEquipment(input),[1,2,3]);
 assert.deepEqual(topTierFlowEquipment({...input,bossTier:3}),[1,2]);
 bosses.anotherFutureBoss={gear:[{id:6}]};
 assert.deepEqual(topTierFlowEquipment(input),[1,2,3,6]);
});
