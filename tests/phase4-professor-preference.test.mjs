import test from 'node:test';
import assert from 'node:assert/strict';
import {LOADOUT_JOBS} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js';
import {planTalents,fitSkillTree,raidVariant,stageBuild,rightAttackPathRanks,tuneFlowTalents,prepareSkillPlan,rankedFlow,adjustTrainingSockets,compatibleWaveSkill,waveAttributes} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import {glastAdvancement} from '../ro-survivors-frontend-2026-12-02/standalone-glast-heim-story.js';
import {registerAdvancedTalents,registerAdvancedSkills,advancedTalentIdsFor} from '../ro-survivors-frontend-2026-12-02/standalone-advanced-skills.js';
// The shipped game bundle is evaluated with isolated, in-memory DOM/storage
// shims. No battle, player's save, or separate simulation engine is used.
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k),key:i=>[...store.keys()][i],get length(){return store.size}};
const node=()=>({relList:{supports:()=>true},style:{},getContext:()=>({}),setAttribute(){},append(){},appendChild(){},addEventListener(){}});
globalThis.document={createElement:node,documentElement:node(),body:node(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},getElementById:()=>null};
globalThis.window=globalThis;globalThis.addEventListener=()=>{};globalThis.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});globalThis.location={href:'http://localhost/',origin:'http://localhost',protocol:'http:',search:''};
const m=await import('../ro-survivors-frontend-2026-12-02/build/soul_linker-JI7_ZzFw.js');
const reg=m.d,skillRegistry=m.g,text=(en,zh)=>zh||en;
assert.ok(Object.keys(reg).length>=1496,"Upstream talent catalog unexpectedly shrank");
registerAdvancedTalents(reg,m.c,text);
registerAdvancedSkills(skillRegistry,m.ActiveWeapon,{text,ring(){},decal(){},sound(){},random:()=>.5});
const classes=new Map([...m.J,...m.c].map(j=>[j.id,j]));
const activeAdvancedTalents=(c,chosen=[c.spec,c.secondarySpec].filter(Number.isInteger))=>new Set(advancedTalentIdsFor(c).map(id=>reg[id]).filter(n=>n&&(chosen.includes(n.branch)||c.talents[n.id]>0)));
const selection=(c,chosen=[c.spec,c.secondarySpec].filter(Number.isInteger))=>{
 const adv=activeAdvancedTalents(c,chosen);return adv.size?[...chosen,...[...adv].map(t=>t.id)]:chosen.length===2?chosen:chosen[0]??((classes.get(c.job)?.rank??1)>=2?-1:undefined);
};
const flowSkills=c=>{
 const lineage=m.bF(c.job),learned=[],starts=[];
 for(const [id,r] of Object.entries(c.talents))if(r>0){const n=reg[id];if(!n||!lineage.includes(n.job)||n.advanced&&!activeAdvancedTalents(c).has(n))continue;
  if(n.learn)learned.push(n.learn);if(n.advanced)learned.push(n.mod.skill);if(n.start&&m.bZ(n,c.testWeapon,c.testShield))starts.push(n.start.skill);
 }
 const ids=new Set([...starts,...m.f2(c.job,learned).map(x=>x.id)]);
 return new Map([...ids].filter(id=>{const s=skillRegistry[id];return s&&(!s.needsShield||c.testShield)&&(!s.weapons||s.weapons.includes(c.testWeapon))}).map(id=>[id,{deity:m.d6(id),starting:starts.includes(id)}]));
};
const ctx={talentsRegistry:reg,skillRegistry,lineage:m.bF,advancedTalentIdsFor,activeAdvancedTalents,
 specializationLimit:c=>(classes.get(c.job)?.rank??1)<2?0:c.advancedJob?2:1,
 talentSelection:selection,canRankTalent:m.w,validateTalents:m.cq,flowSkills,storage:localStorage};
const hero=(j,mode,level=100)=>{const spec=j.modes[mode],c={id:'isolated-'+j.id,job:j.baseJob,jobLevel:level,level:99,look:{gender:j.gender||'m'},talents:{},inventory:[],equipped:{},stats:{str:1,agi:1,vit:1,int:1,dex:1,luk:1}};c.advancedJob=glastAdvancement(c)?.id;c.testWeapon=m.bg[spec.gear.weapon[0]]?.wtype;c.testShield=!!spec.gear.shield?.length&&m.bg[spec.gear.shield[0]]?.slot==='shield';return c};

function actualProofFixture(j,mode,c,base,ref){
 const gear=Object.fromEntries(Object.entries(ref.gear).map(([slot,g])=>[slot,[g.id]]));
 const spec={...base,gear,twoHand:!gear.shield,verifiedGear:ref.gear,verifiedTalents:ref.talents,skill:ref.focus,deity:ref.deity,skillIds:ref.skills.slice(),
 slotAffixes:Object.fromEntries(Object.entries(ref.gear).map(([slot,g])=>[slot,[g.affix]]))};
 const specs=[...new Set(Object.keys(ref.talents).map(id=>reg[id]).filter(n=>n?.job===c.job).map(n=>n.branch))];
 c.testWeapon=m.bg[gear.weapon[0]]?.wtype;c.testShield=!!gear.shield?.length&&m.bg[gear.shield[0]]?.slot==="shield";
 return {spec,j:{...j,modes:{...j.modes,[mode]:spec},trees:{...j.trees,[mode]:{...j.trees[mode],specs}}}};
}

const J=LOADOUT_JOBS.find(j=>j.id==='professor'),key='professor/raid/abyss_03';
const main=globalThis.RO_VERIFIED_LOADOUTS[key],prior=globalThis.RO_VERIFIED_ALTERNATIVES[key+'/advanced-original'];
const abbey=globalThis.RO_VERIFIED_LOADOUTS['professor/raid/abbey_03'],abbeyOrdinary=globalThis.RO_VERIFIED_ALTERNATIVES['professor/raid/abbey_03/clear-kit'];
const fixture=(row,stage='abyss_03',pick='')=>{
  const j=stageBuild(J,'raid',stage),c=hero(j,'raid'),{j:job,spec}=actualProofFixture(j,'raid',c,j.modes.raid,row);
  c.spec=job.trees.raid.specs[0];c.secondarySpec=job.trees.raid.specs[1];c.talents=structuredClone(row.talents);
  const opts={...ctx,gearRules:m.gearRules,flowStage:stage,raidStage:stage,skillChoices:pick?{'professor/raid':pick}:{}};
  return {c,job,spec,opts};
};
const plan=row=>({stage:'abyss_03',skills:row.skills.slice(),focus:row.focus,deity:row.deity});
const rec=(row,manualPick=false)=>({jobId:'professor',mode:'raid',raidStage:'abyss_03',skill:row.focus,deity:row.deity,gearSkill:'heavens_drive',skills:row.skills.slice(),manualPick});
test('Professor Abyss preference retains full previous profile and preserves all 85 keys',{
},()=>{
 assert.equal(main.focus,'heavens_drive');assert.equal(main.direct,10);
 assert.equal(prior.focus,'advanced_soul_burn');assert.equal(prior.direct,0);
 assert.equal(Object.keys(globalThis.RO_VERIFIED_LOADOUTS).length,70);
 assert.equal(Object.keys(globalThis.RO_VERIFIED_ALTERNATIVES).length,15);
 assert.equal(globalThis.RO_VERIFIED_ALTERNATIVES[key+'/clear-kit'],undefined);
 assert.equal(abbey.focus,'advanced_soul_burn');assert.equal(abbeyOrdinary.focus,'heavens_drive');
 assert.equal(main.metrics.pendingBattle,true);assert.equal(prior.metrics.pendingBattle,true);
});
test('actual native rankedFlow returns ordinary, explicit previous advanced, old clear alias, and unchanged Abbey',()=>{
 for(const [stage,pick,row] of [['abyss_03','',main],['abyss_03','advanced-original',prior],['abyss_03','clear-kit',main],['abbey_03','',abbey],['abbey_03','clear-kit',abbeyOrdinary]]){
   const {c,job,spec,opts}=fixture(row,stage,pick),picked=rankedFlow(opts,c,job,'raid',spec,true);
   assert.equal(picked.skill,row.focus,stage+' '+pick);assert.equal(picked.deity,row.deity);assert.deepEqual(picked.skillIds,row.skills);
   assert.ok(picked.skillIds.every(id=>flowSkills(c).has(id)&&compatibleWaveSkill(opts,picked.skill,id)));
   assert.ok(!Object.keys(c.talents).some(id=>reg[id]?.path?.endsWith('.a')));
 }
});
test('resume old automatic advanced or old manual clear-kit without rewriting talents, focus or skill plan',()=>{
 for(const [row,manualPick] of [[prior,false],[prior,true],[main,true]]){
   const {c,opts}=fixture(row),p=plan(row),old=structuredClone({p,c});
   const result=prepareSkillPlan({...opts,mode:'raid'},c,p,rec(row,manualPick),false);
   assert.equal(result.n,0);assert.deepEqual(c,old.c);assert.deepEqual(p,old.p);
 }
});
test('legacy automatic advanced loadout with incomplete exact kit is preserved without save',()=>{
 const {c,opts}=fixture(prior),p=plan(prior),r=rec(prior,false);
 localStorage.setItem('leiji.loadout.v1.'+c.id,JSON.stringify(r));
 const before=structuredClone({c,p});let saves=0;
 const trace={};
 try{
  const result=adjustTrainingSockets({...opts,trace,session:{plan:p},saveCharacterWithStash:()=>{saves++}},c,'abyss_03',{raid:3},true);
  assert.equal(result,false);assert.equal(saves,0);
  assert.deepEqual(c,before.c);assert.deepEqual(p,before.p);
  assert.equal(JSON.parse(localStorage.getItem('leiji.loadout.v1.'+c.id)).skill,prior.focus);
 }finally{localStorage.removeItem('leiji.loadout.v1.'+c.id)}
});
