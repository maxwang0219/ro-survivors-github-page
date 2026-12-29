import test from 'node:test';
import assert from 'node:assert/strict';
import {syncFlowBag,slotSkills} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import {LOADOUT_JOBS} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js';

for(const job of LOADOUT_JOBS)test(job.id+' four-mode stock, withdrawal and replacement',()=>{
  const c={id:'A',job:job.baseJob,advancedJob:job.id,look:{gender:job.gender},inventory:[],equipped:{}};
  const a={kafraBag:{gear:['extra'],cards:{42:1}}};
  const itemsRegistry={},allowed=new Set(),blocked=new Set();
  let n=0;
  const ctx={itemsRegistry,isOwner:true,bagBlocked:()=>blocked,gearRules:{pool:()=>[...allowed]},
    makeOwnerItem:(h,itemId)=>({uid:'item'+(++n),itemId,cards:[]})};
  for(const s of Object.values(job.modes)){
    for(const [slot,ids] of Object.entries(s.gear)){
      if(!ids[0])continue;
      itemsRegistry[ids[0]]={slot:slot.startsWith('acc')?'acc':slot};
      allowed.add(slotSkills(s,slot)[0]);
    }
  }
  c.inventory.push({uid:'extra',itemId:1,tier:3});
  const first=syncFlowBag(ctx,c,a);
  assert.ok(!first.selected.has('extra')&&c.inventory[0].uid==='extra');
  assert.equal(a.kafraBag.cards[42],1);
  for(const spec of Object.values(job.modes)){
    const used=new Set();
    for(const [slot,ids] of Object.entries(spec.gear)){
      if(!ids.length||slot==='shield'&&spec.twoHand)continue;
      const item=c.inventory.find(x=>x.itemId===ids[0]&&!used.has(x.uid)&&first.selected.has(x.uid)&&
        x.tier===4&&x.quality===5&&x.affixes.some(y=>y.stat==='cd'&&y.value===.04)&&
        x.affixes.some(y=>(y.skill||y.stat)===slotSkills(spec,slot)[0]&&y.value===.2));
      assert.ok(item,spec.label+' '+slot);
      used.add(item.uid);
    }
  }
  assert.equal(syncFlowBag(ctx,c,a).changed,false);
  const original=c.inventory[1];original.refine=10;
  const spare={...structuredClone(original),uid:'spare'};
  c.inventory.push(spare);
  assert.equal(syncFlowBag(ctx,c,a).changed,false);
  blocked.add(original.uid);
  const fromVault=syncFlowBag(ctx,c,a);
  assert.ok(fromVault.selected.has(spare.uid)&&!fromVault.selected.has(original.uid));
  assert.equal(fromVault.added.length,0);
  c.inventory.pop();
  assert.equal(syncFlowBag(ctx,c,a).added.length,1);
  assert.equal(syncFlowBag(ctx,c,a).changed,false);
  const saved=[...a.kafraBag.byHero.A];
  syncFlowBag(ctx,{...c,id:'B'},a);
  assert.deepEqual(a.kafraBag.byHero.A,saved);
  assert.equal(original.refine,10);
});

