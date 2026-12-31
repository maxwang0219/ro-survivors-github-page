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
const sameRanks=(a,b)=>assert.deepEqual(Object.entries(a).sort(),Object.entries(b).sort());
const legal=c=>{assert.ok(m.cp(c.talents));sameRanks(m.cq(Object.entries(c.talents),c.job,c.jobLevel,selection(c)),c.talents);assert.ok(!Object.entries(c.talents).some(([id,r])=>r>0&&reg[id]?.path?.endsWith('.a')));const sum=job=>Object.entries(c.talents).reduce((n,[id,r])=>n+(reg[id]?.job===job?r:0),0);assert.equal(sum(c.job),c.jobLevel);const first=m.bF(c.job)[0];if(first!==c.job)assert.equal(sum(first),50)};
const profiles=LOADOUT_JOBS.flatMap(j=>[{j,mode:'clear',stage:'ordinary'},...['abyss_03','abbey_03'].flatMap(stage=>[{j:stageBuild(j,'raid',stage),mode:'raid',stage},...(j.id==='assassin_cross'?[{j:stageBuild(raidVariant(j,1),'raid',stage),mode:'raid',stage:stage+'-dual'}]:[])])]);
import {bindKit} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
import fs from 'node:fs';
const rows=[];
const makeCtx=(j,mode,pick,spec)=>{const key=j.id+'/'+mode;return {...ctx,gearRules:m.gearRules,raidStage:mode==='raid'?'abyss_03':undefined,skillChoices:{[key]:pick},raidCustom:{[key]:{skills:spec.skillIds,focus:spec.skill}}}};
test('139 actual selectable clear/raid modules: matching focus, legal slots and compatible skill families',()=>{
 for(const j0 of LOADOUT_JOBS)for(const mode of ['clear','raid'])for(const dual of j0.id==='assassin_cross'&&mode==='raid'?[false,true]:[false]){
  const j=dual?raidVariant(j0,1):j0,s=j.modes[mode];
  for(const pick of mode==='clear'?['','ai2','ai3','custom']:['','second','clear-kit','custom']){
   if(j.id==='assassin_cross'&&mode==='raid'&&!dual&&pick==='clear-kit')continue;
   const c=hero(j,mode),opts=makeCtx(j,mode,pick,s),reference=globalThis.RO_VERIFIED_LOADOUTS[j.id+'/'+mode+(mode==='raid'?'/abyss_03'+(dual?'/dual':''):'')],alternative=pick==="clear-kit"&&mode==="raid"&&!dual?globalThis.RO_VERIFIED_ALTERNATIVES[j.id+"/raid/abyss_03/clear-kit"]:null,proof=alternative||(!pick?reference:null),treeMode=proof?proof.treeMode:mode==='raid'&&(pick==='clear-kit'||j.id==='champion'&&pick==='second')?'clear':mode;
   const measured=proof?actualProofFixture(j,mode,c,s,proof):{j,spec:s};
   planTalents(opts,measured.j,treeMode,c);
   const a=rankedFlow(opts,c,measured.j,mode,measured.spec,true);
   assert.equal(a.skill,a.deity);
   assert.ok(a.skillIds.length>0&&a.skillIds.length<=5);
   assert.equal(new Set(a.skillIds).size,a.skillIds.length);
   assert.ok(a.skillIds.every(id=>flowSkills(c).has(id)&&compatibleWaveSkill(opts,a.skill,id)),j.id+'/'+mode+'/'+pick);
   if(!pick&&reference){assert.deepEqual(new Set(a.skillIds),new Set(reference.skills),j.id+'/'+mode);assert.deepEqual(new Set(a.primaryStats),new Set(reference.primary),j.id+"/"+mode);assert.deepEqual(new Set(a.secondaryStats),new Set(reference.secondary),j.id+"/"+mode)}
   const b=bindKit(opts,c,a,j.id,mode);
   assert.deepEqual(b.skillIds,a.skillIds);
   for(const [slot,[id]] of Object.entries(b.slotAffixes)){
    const pool=m.gearRules.pool(b.gear[slot][0],c.job,4);
    assert.ok(pool.includes(id)||id==="basic"&&m.gearRules.basic(4)>=.2,j.id+'/'+mode+'/'+slot+' '+id);
    assert.ok(b.skillIds.includes(id)||b.inactiveAffixes.includes(slot));
   }
   if(j.id==='assassin_cross'&&(dual||mode==='clear')){assert.equal(b.skill,'venom_knife');assert.ok(!b.skillIds.includes('advanced_create_poison'));assert.ok(b.secondaryStats.includes('int'));assert.ok(!b.secondaryStats.includes('dex'));}
   rows.push({job:j.id,name:j.name,mode,dual,pick:pick||'AI1',focus:a.skill,skills:a.skillIds,pri:a.primaryStats,sec:a.secondaryStats,legal:true,inactiveAffixes:b.inactiveAffixes,guideMatch:!pick});
  }
 }
 assert.equal(rows.length,139);
 if(process.env.RO_AFFINITY_REPORT)fs.writeFileSync(process.env.RO_AFFINITY_REPORT,JSON.stringify(rows,null,2));
});
test('Ninja has exactly one upstream support: never invent or duplicate a skill to fill a slot',()=>{
 const j=LOADOUT_JOBS.find(j=>j.id==='ninja');
 for(const mode of ['clear','raid']){
  const c=hero(j,mode);planTalents(ctx,j,mode,c);
  const list=[...flowSkills(c).keys()].filter(id=>skillRegistry[id]?.type==='buff');
  assert.deepEqual(list,['mirror_image']);
  const a=rankedFlow(makeCtx(j,mode,'',j.modes[mode]),c,j,mode,j.modes[mode],true);
  assert.equal(a.skillIds.length,mode==='clear'?4:3);assert.ok(a.skillIds.includes('mirror_image'));
 }
});
test('Leiji existing double dagger poison-field loadout migrates to pure venom without a false skill or left branch',()=>{
 const j=raidVariant(LOADOUT_JOBS.find(j=>j.id==='assassin_cross'),1),c=hero(j,'raid');
 c.inventory=[{uid:'main',itemId:1219},{uid:'off',itemId:1219}];c.equipped={weapon:'main',shield:'off'};
 planTalents(ctx,j,'raid',c);
 const p={focus:'advanced_create_poison',deity:'advanced_create_poison',skills:['advanced_create_poison','venom_knife','advanced_deadly_poison','enchant_poison','cloaking']};
 prepareSkillPlan({...ctx,mode:'raid'},c,p,{jobId:j.id,mode:'raid',skill:'advanced_create_poison'},false);
 assert.equal(p.focus,'venom_knife');assert.equal(p.deity,p.focus);assert.ok(!p.skills.includes('advanced_create_poison'));assert.equal(p.skills.length,5);assert.ok(p.skills.every(id=>flowSkills(c).has(id)));legal(c);
});
test('Damage formula policy agrees with actual upstream ActiveWeapon power, including Taekwon and poison-field exception',()=>{
 const sentinel={powerMelee:11,powerRanged:22,powerMagic:33,powerHybrid:44,hybridDmg:0,skillMelee:1,skillRanged:1,skillMagic:1,skillHybrid:1,areaSkillDmg:0};
 const source=m.ActiveWeapon.prototype.power;
 for(const [id,num,power] of [['venom_knife',11,'powerMelee'],['advanced_create_poison',22,'powerRanged'],['advanced_acid_bomb',44,'powerHybrid'],['advanced_soul_rend',44,'powerHybrid'],['raid',22,'powerRanged'],['advanced_full_strip',22,'powerRanged'],['advanced_pressure',33,'powerMagic'],['tornado_kick',33,'powerKick']]){
  const tags=skillRegistry[id].tags;
  assert.equal(source.call({id,has:t=>tags.includes(t)},{stats:sentinel}),num);
  const a=waveAttributes(ctx,'arbitrary','clear',{skill:id,skillIds:[id],primaryStats:['str'],secondaryStats:[]});
  assert.equal(a.wavePower,power);
 }
});
