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
for(const {j,mode,stage} of profiles)test(`${j.name} ${mode}/${stage}: right paths, 8 Job levels, focus/prayer and five skill unlocks`,()=>{
 for(const level of [1,25,49,50,51,70,99,100]){const c=hero(j,mode,level);planTalents(ctx,j,mode,c);legal(c);
  if(level===100){const spec=j.modes[mode],opts=flowSkills(c);assert.deepEqual(spec.skillIds.filter(id=>!opts.has(id)),[],j.id+' '+mode+' missing skills');assert.ok(opts.get(spec.skill)?.deity&&opts.get(spec.deity)?.deity,j.id+' '+mode+' focus/deity');assert.ok(spec.skillIds.every(id=>compatibleWaveSkill(ctx,spec.skill,id)),spec.skill+" / "+spec.skillIds);fitSkillTree(ctx,c,{mode,skills:spec.skillIds,focus:spec.skill,deity:spec.deity});legal(c);assert.ok(spec.skillIds.every(id=>flowSkills(c).has(id)));}
 }
});
test('paired path conversion preserves all point totals, non-path ranks, and final nodes despite unequal caps',()=>{
 const source=Object.fromEntries(Object.values(reg).filter(n=>n.path==='detecting.a').map(n=>[n.id,n.maxRank]));source['hunter.0.detecting']=1;
 const result=rightAttackPathRanks(reg,source);assert.equal(Object.values(result).reduce((a,b)=>a+b),Object.values(source).reduce((a,b)=>a+b));assert.equal(result['hunter.0.detecting'],1);assert.equal(result['hunter.0.kill_order'],1);assert.equal(result['hunter.0.hunt_focus'],3);assert.ok(!Object.keys(result).some(id=>reg[id].path==='detecting.a'));
});
test('Leiji reset analysis no longer selects left-side branches in either push flow',()=>{
 const a=LOADOUT_JOBS.find(j=>j.id==='sniper'),b=LOADOUT_JOBS.find(j=>j.id==='stalker');
 for(const [j,mode] of [[a,'clear'],[b,'raid']]){const c=hero(j,mode);planTalents(ctx,j,mode,c);const before={...c.talents};for(const useReset of [true,false])assert.equal(tuneFlowTalents(ctx,c,j,mode,{...j.modes[mode],calibration:{useReset}},{n:10,key:'stage'},{}),'');sameRanks(c.talents,before);legal(c)}
});

// The old preset may already be in a save. Replay a legal left-side allocation
// through Leiji's actual departure hook, not a separately written validator.
for(const [id,mode,skill] of [['sniper','clear','detecting'],['professor','raid','heavens_drive']])test(`${id}/${mode}: existing left save migrates via Leiji departure and retains skills`,()=>{
 const j=LOADOUT_JOBS.find(j=>j.id===id),c=hero(j,mode),spec=j.modes[mode];planTalents(ctx,j,mode,c);
 const before={...c.talents};const old={...before};
 const left=Object.values(reg).filter(n=>n.path===skill+'.a');const right=Object.values(reg).filter(n=>n.path===skill+'.b');assert.ok(left.length&&right.length);
 let points=right.reduce((a,n)=>a+(old[n.id]||0),0);assert.ok(points>0);
 const total=points;for(const n of right)delete old[n.id];for(const n of left){const rank=Math.min(n.maxRank,points);if(rank)old[n.id]=rank;points-=rank;}assert.equal(points,0);assert.ok(m.cp(old));sameRanks(m.cq(Object.entries(old),c.job,c.jobLevel,selection(c)),old);
 c.talents=old;const p={skills:spec.skillIds.slice(),focus:spec.skill,deity:spec.deity};const out=prepareSkillPlan({...ctx,mode},c,p,{jobId:j.id,mode,skill:spec.skill},false);
 assert.ok(out.n>=total);legal(c);assert.deepEqual(p.skills,spec.skillIds);assert.equal(p.deity,p.focus);
});

for(const {j,mode,stage} of profiles)test(`${j.name} ${mode}/${stage}: NPC alternative and custom skill selections retain right branches`,()=>{
 const picks=mode==='clear'?['','ai2','ai3','custom']:['','second','clear-kit','custom'];
 for(const pick of picks){
   // Production forces the dual dagger branch for Assassin COPY.
   if(j.id==='assassin_cross'&&mode==='raid'&&pick==='clear-kit'&&!stage.endsWith('-dual'))continue;
   const spec=j.modes[mode],c=hero(j,mode),key=j.id+'/'+mode;
   const raidStage=mode==="raid"?stage.replace(/-dual$/,""):undefined;
   const reference=globalThis.RO_VERIFIED_LOADOUTS[key+(raidStage?"/"+raidStage+(stage.endsWith("-dual")?"/dual":""):"")];
   const opts={...ctx,gearRules:m.gearRules,raidStage,flowStage:raidStage,skillChoices:{[key]:pick},raidCustom:{[key]:{skills:spec.skillIds,focus:spec.skill}}};
   const alternative=pick==="clear-kit"&&raidStage&&!stage.endsWith("-dual")?globalThis.RO_VERIFIED_ALTERNATIVES[key+"/"+raidStage+"/clear-kit"]:null;
   const proof=alternative||(!pick?reference:null);
   const treeMode=proof?proof.treeMode:mode==='raid'&&(pick==='clear-kit'||j.id==='champion'&&pick==='second')?'clear':mode;
   const measured=proof?actualProofFixture(j,mode,c,spec,proof):{j,spec};
   planTalents(opts,measured.j,treeMode,c);
   let selected;try{selected=rankedFlow(opts,c,measured.j,mode,measured.spec,true)}catch(e){const draft=rankedFlow(opts,c,measured.j,mode,measured.spec,false);throw Error(j.id+" "+mode+" "+stage+" pick="+pick+": "+e.message+"; focus="+draft.skill+" skills="+draft.skillIds+" alternatives="+draft.alternatives+" options="+[...flowSkills(c).keys()]+" pool="+draft.raidMenu?.pool)}
   assert.equal(selected.skill,selected.deity);
   assert.ok(selected.skillIds.length>=1&&selected.skillIds.length<=5);assert.equal(new Set(selected.skillIds).size,selected.skillIds.length);assert.ok(selected.skillIds.every(id=>compatibleWaveSkill(opts,selected.skill,id)),selected.skill+" / "+selected.skillIds);if(j.id==="assassin_cross"&&stage.endsWith("-dual")){assert.equal(selected.skill,"venom_knife");assert.ok(!selected.skillIds.includes("advanced_create_poison"))}
   fitSkillTree(opts,c,{mode:treeMode,skills:selected.skillIds,focus:selected.skill,deity:selected.deity});
   legal(c);assert.ok(selected.skillIds.every(id=>flowSkills(c).has(id)));
 }
});

test('Leiji inter-run AI stores a right-side-only talent change without replacing manual selected skills',()=>{
 const j=LOADOUT_JOBS.find(j=>j.id==='sniper'),mode='clear',spec=j.modes.clear,c=hero(j,mode);planTalents(ctx,j,mode,c);
 const old={...c.talents},left=Object.values(reg).filter(n=>n.path==='detecting.a'),right=Object.values(reg).filter(n=>n.path==='detecting.b');
 let points=right.reduce((a,n)=>a+(old[n.id]||0),0);for(const n of right)delete old[n.id];for(const n of left){const rank=Math.min(points,n.maxRank);if(rank)old[n.id]=rank;points-=rank;}assert.equal(points,0);assert.ok(m.cp(old));c.talents=old;c.cards={};
 c.inventory=[{uid:"test-bow",itemId:1734,cards:[],jewels:[],affixes:[],tier:4,quality:5,refine:10}];c.equipped={weapon:"test-bow"};
 const plan={skills:spec.skillIds.slice(),focus:spec.skill,deity:spec.deity};const storeKey='leiji.loadout.v1.'+c.id;
 localStorage.setItem(storeKey,JSON.stringify({jobId:j.id,mode,gearSkill:spec.gearSkill,manualPick:true,skills:plan.skills,skill:plan.focus,deity:plan.deity}));
 localStorage.setItem('ro.custom.tools.v1.combat.'+c.id,JSON.stringify(Array.from({length:3},()=>({auto:true,job:j.id,mode,stage:'prt_castle',cardDifficulty:'普通',squad:1,deaths:0,win:true}))));
 let saved=0;const ai={...ctx,trace:{},session:{plan},readAccount:()=>({jewels:{}}),jewelHoles:()=>0,saveCharacterWithStash:()=>{saved++},stats:()=>({damageMult:1,areaMult:1,speedMult:1,maxHp:1000,critChance:.5,critMult:2,haste:0,flee:0,damageReduction:.2,powerMelee:1,powerRanged:1,powerMagic:1,powerHybrid:1,ext:{}})};
 try{assert.equal(adjustTrainingSockets(ai,c,'prt_castle',{}),true,JSON.stringify(ai.trace));assert.equal(saved,1);legal(c);assert.deepEqual(plan.skills,spec.skillIds);assert.equal(plan.focus,spec.skill);assert.equal(plan.deity,spec.deity)}finally{localStorage.removeItem(storeKey);localStorage.removeItem('ro.custom.tools.v1.combat.'+c.id)}
});
