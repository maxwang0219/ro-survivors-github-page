import test from 'node:test';import assert from 'node:assert/strict';
import {recentFlowSelection,restoreRecentFlowSelection,rememberRecentLoadout,readRecentLoadouts,validCustomTrainingPlan} from '../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js';
const mk=()=>{let map=new Map();return {storage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)},skillChoices:{},extraChoices:{},raidCustom:{},pendingWeapons:{},cardSelections:{},floorRaids:[{id:'abyss_03'},{id:'abbey_03'}]}};
test('recent recipes restore alternate and weapon with exact stage/hero, keep distinct stages and alternatives',()=>{
 const c=mk(),h={id:'h'},key='lord_knight/raid',wk='ro-survivors.weapon.v1.h.lord_knight.raid';
 c.raidStage='abyss_03';c.skillChoices[key]='spear';c.pendingWeapons[wk]='auto';
 const one={kind:'apply-builtin',job:'lord_knight',mode:'raid',selection:recentFlowSelection(c,h,'lord_knight','raid')};rememberRecentLoadout(c,one);
 c.raidStage='abbey_03';c.skillChoices[key]='';c.pendingWeapons[wk]='1138';
 const two={...one,selection:recentFlowSelection(c,h,'lord_knight','raid')};rememberRecentLoadout(c,two);assert.equal(readRecentLoadouts(c).length,2);
 assert.equal(restoreRecentFlowSelection(c,h,one),true);assert.equal(c.raidStage,'abyss_03');assert.equal(c.skillChoices[key],'spear');assert.equal(c.pendingWeapons[wk],'auto');
 assert.equal(restoreRecentFlowSelection(c,h,two),true);assert.equal(c.raidStage,'abbey_03');assert.equal(c.skillChoices[key],'');assert.equal(c.pendingWeapons[wk],'1138');
 assert.equal(restoreRecentFlowSelection(c,{id:'other'},one),false);assert.equal(restoreRecentFlowSelection(c,h,{...one,selection:undefined}),false);
});
test('native custom plan must contain legal focus, deity, distinct selected skills and required starting skills',()=>{
 const ctx={flowSkills:()=>new Map([['bash',{deity:true}],['endure',{starting:true}],['other',{}]])},plan={skills:['bash','endure'],focus:'bash',deity:'bash'};
 assert.equal(validCustomTrainingPlan(ctx,{},plan),true);for(const p of [{...plan,skills:['bash']},{...plan,skills:['bash','endure','unknown']},{...plan,deity:'endure'},{...plan,skills:['bash','endure','bash']}])assert.equal(validCustomTrainingPlan(ctx,{},p),false);
 assert.equal(validCustomTrainingPlan(ctx,{},null),true);
});
