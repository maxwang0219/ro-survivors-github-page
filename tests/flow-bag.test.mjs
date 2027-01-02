import test from 'node:test';
import assert from 'node:assert/strict';
import {syncFlowBag,slotSkills,raidVariant,stageBuild} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import {LOADOUT_JOBS} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js';

for(const job of LOADOUT_JOBS)test(job.id+' verified flow stock, withdrawal and replacement',()=>{
  const c={id:'A',job:job.baseJob,advancedJob:job.id,look:{gender:job.gender},inventory:[],equipped:{}};
  const a={kafraBag:{gear:['extra'],cards:{42:1}}};
  const itemsRegistry={},allowed=new Set(),blocked=new Set();
  let n=0;
  const ctx={itemsRegistry,isOwner:true,bagBlocked:()=>blocked,gearRules:{pool:()=>[...allowed]},
    makeOwnerItem:(h,itemId)=>({uid:'item'+(++n),itemId,cards:[]})};
  const presets=Object.keys(job.modes).map(mode=>{
    const shown=stageBuild(mode==='raid'&&job.id==='assassin_cross'?raidVariant(job,1):job,mode,'abyss_03');
    const spec=shown.modes[mode],proof=globalThis.RO_VERIFIED_LOADOUTS[job.id+'/'+mode+(mode==='raid'?'/abyss_03'+(job.id==='assassin_cross'?'/dual':''):'')];
    if(!proof||proof.gear.weapon.id!==spec.gear.weapon[0]||(proof.gear.shield?.id||null)!==(spec.twoHand?null:spec.gear.shield?.[0]||null))return spec;
    return {...spec,skill:proof.focus,skillIds:proof.skills,gear:{...spec.gear,...Object.fromEntries(Object.entries(proof.gear).map(([slot,it])=>[slot,[it.id]]))},
      slotAffixes:Object.fromEntries(Object.entries(proof.gear).map(([slot,it])=>[slot,[it.affix]]))};
  });
  for(const s of presets){
    for(const [slot,ids] of Object.entries(s.gear)){
      if(!ids[0])continue;
      itemsRegistry[ids[0]]={slot:slot.startsWith('acc')?'acc':slot==='shield'&&job.id==='assassin_cross'&&s.skill==='venom_knife'?'weapon':slot};
      for(const skill of slotSkills(s,slot))allowed.add(skill);
    }
  }
  c.inventory.push({uid:'extra',itemId:1,tier:3});
  const first=syncFlowBag(ctx,c,a);
  assert.ok(!first.selected.has('extra')&&c.inventory[0].uid==='extra');
  assert.equal(a.kafraBag.cards[42],1);
  for(const spec of presets){
    const used=new Set();
    for(const [slot,ids] of Object.entries(spec.gear)){
      if(!ids.length||slot==='shield'&&spec.twoHand)continue;
      const item=c.inventory.find(x=>x.itemId===ids[0]&&!used.has(x.uid)&&first.selected.has(x.uid)&&
        x.tier===4&&x.quality===5&&x.affixes.some(y=>y.stat==='cd'&&y.value===.04)&&
        x.affixes.some(y=>slotSkills(spec,slot).includes(y.skill||y.stat)&&y.value===.2));
      assert.ok(item,spec.label+' '+slot);
      used.add(item.uid);
    }
  }
  assert.equal(syncFlowBag(ctx,c,a).changed,false);
  const original=c.inventory[1];original.refine=10;
  const spare={...structuredClone(original),uid:'spare'};
  c.inventory.push(spare);
  const upgraded=syncFlowBag(ctx,c,a);
  // Two identical daggers occupy different hands; a new +10 copy can upgrade the second +0 hand once.
  assert.equal(upgraded.changed,job.id==='assassin_cross');
  if(job.id==='assassin_cross')assert.ok(upgraded.selected.has(original.uid)&&upgraded.selected.has(spare.uid));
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

