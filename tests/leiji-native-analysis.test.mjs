import test from 'node:test';import assert from 'node:assert/strict';
import {nativeLeijiPanel,nativeLeijiPanelProjection} from '../ro-survivors-frontend-2026-12-02/standalone-leiji-native-analysis.js';
test('native panel keeps physical/magic and survival dimensions separate, no combat claims',()=>{const a=nativeLeijiPanel({powerMelee:100,powerMagic:300,maxHp:1000,damageReduction:.2,haste:.1},{bash:{dmg:1}},'bash');const b=nativeLeijiPanel({powerMelee:110,powerMagic:300,maxHp:1000,damageReduction:.2,haste:.1},{bash:{dmg:1}},'bash');const g=nativeLeijiPanelProjection(a,b,{focusPower:'powerMelee'});assert.equal(g.metric,'powerMelee');assert.equal(g.gain,.1);assert.equal(g.trialEligible,true);assert.deepEqual(g.safety,{hp:0,ehp:0,dr:0});assert(g.metrics.powerMagic===0);assert(a.unknown.length>0);assert(!Object.hasOwn(g.metrics,'dps'));});
test('even large output gain cannot authorize exploratory candidate when HP/EHP/DR decrease or unknown',()=>{const a=nativeLeijiPanel({powerMelee:100,maxHp:1000,damageReduction:.2},{},'bash');const b=nativeLeijiPanel({powerMelee:200,maxHp:900,damageReduction:.1},{},'bash');assert.equal(nativeLeijiPanelProjection(a,b,{focusPower:'powerMelee'}).trialEligible,false);assert.equal(nativeLeijiPanelProjection(a,{powerMelee:200},{focusPower:'powerMelee'}).trialEligible,false);});

test("team-only knockdowns nominate safe damage rather than require personal EHP growth",()=>{
 const a=nativeLeijiPanel({powerMagic:100,maxHp:1000,damageReduction:.2},{},'acid_terror');
 const b=nativeLeijiPanel({powerMagic:108,maxHp:1000,damageReduction:.2},{},'acid_terror');
 const args={focusPower:'powerMagic',diagnosis:{issues:['team-survival']}};
 const g=nativeLeijiPanelProjection(a,b,args);assert.equal(g.metric,'powerMagic');assert.equal(g.trialEligible,true);
 const personal=nativeLeijiPanelProjection(a,b,{...args,diagnosis:{issues:['player-survival','team-survival']}});assert.equal(personal.metric,'powerMagic');assert.equal(personal.trialEligible,true);
 const protection=nativeLeijiPanel({powerMagic:110,maxHp:1100,damageReduction:.2},{},'acid_terror');assert.equal(nativeLeijiPanelProjection(a,protection,{...args,diagnosis:{issues:['player-survival']}}).metric,'panelEhp');
});

import {verifiedPrimaryFit} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-analysis.js";
test("same-item T4 Q5 +10 exact main roll comparison for Creator acid_terror",()=>{
 const base={itemId:5038,tier:4,quality:5,refine:10,safe:true,affixes:[{stat:"int",value:4},{stat:"dex",value:4},{stat:"cd",value:.04},{stat:"speed",value:.04},{stat:"skill",skill:"acid_terror",value:.2}]};
 const correct={...base,safe:false,affixes:[{stat:"str",value:4},{stat:"vit",value:4},{stat:"cd",value:.04},{stat:"area",value:.04},{stat:"skill",skill:"acid_terror",value:.2}]};
 assert.equal(verifiedPrimaryFit(base,correct,"acid_terror",["str"]),true);assert.equal(verifiedPrimaryFit(base,correct,"acid_terror",["int","dex"]),false);
 assert.equal(verifiedPrimaryFit(base,{...correct,refine:9},"acid_terror",["str"]),false);assert.equal(verifiedPrimaryFit(correct,base,"acid_terror",["str"]),false);
 for(const itemId of [1138,2110,2678])assert.equal(verifiedPrimaryFit({...base,itemId},{...correct,itemId},"acid_terror",["str"]),true);
});
import {nativeLeijiPrimaryProjection} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-analysis.js";
test("verified same-item primary improvement below 3 percent is only a strict safe hypothesis",()=>{
 const a=nativeLeijiPanel({powerMelee:1000,maxHp:1000,damageReduction:.2},{},'acid_terror'),b=nativeLeijiPanel({powerMelee:1010,maxHp:1008,damageReduction:.2},{},'acid_terror');
 assert.equal(nativeLeijiPrimaryProjection(a,b,{focusPower:"powerMelee"}).trialEligible,false);
 const fit=nativeLeijiPrimaryProjection(a,b,{focusPower:"powerMelee",fit:true});assert.equal(fit.trialEligible,true);assert.equal(fit.primaryFitVerified,true);assert.equal(fit.gain,.01);
 assert.equal(nativeLeijiPrimaryProjection(a,{...b,maxHp:999},{focusPower:"powerMelee",fit:true}).trialEligible,false);
});test("same-ID non-refinable +0 accessories qualify for primary fit with authoritative native rule only",()=>{
 for(const [id,focus,stat,wrong] of [[2678,"finger_offensive","str","dex"],[2677,"estin","int","agi"]]){
  const old={itemId:id,tier:4,quality:5,refine:0,affixes:[{stat:wrong,value:4},{stat:"cd",value:.04},{stat:"skill",skill:focus,value:.2}]},next={...old,affixes:[{stat,value:4},...old.affixes.slice(1)]};
  assert.equal(verifiedPrimaryFit(old,next,focus,[stat],x=>x===id?false:undefined),true);
  assert.equal(verifiedPrimaryFit(old,next,focus,[stat],()=>true),false);
  assert.equal(verifiedPrimaryFit(old,next,focus,[stat]),false);
 }
});
import {verifiedStatRollOrder} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-analysis.js";
test("legal chosen skill beats main, main beats secondary, secondary beats panel gain",()=>{
 const item=(stat,secondary,skill="finger_offensive",id=2678)=>({itemId:id,tier:4,quality:5,refine:0,affixes:[{stat,value:4},{stat:secondary,value:4},{stat:"cd",value:.04},{stat:"skill",skill,value:.2}]});
 const old=item("str","luk"),better=item("str","vit"),wrong=item("dex","vit"),other=item("str","vit","other");
 const order=(a,b)=>verifiedStatRollOrder(a,b,"finger_offensive",["str"],["vit"]);
 assert(order(old,better)>0);assert(order(better,wrong)<0);assert(order(better,other)<0);assert(order(other,wrong)>0);
 assert.equal(verifiedPrimaryFit(old,better,"finger_offensive",["str"],()=>false,["vit"]),true);
 assert.equal(verifiedPrimaryFit(better,wrong,"finger_offensive",["str"],()=>false,["vit"]),false);
 const a=nativeLeijiPanel({powerMelee:1000,maxHp:1000,damageReduction:.2},{},'finger_offensive'),b=nativeLeijiPanel({powerMelee:1000,maxHp:1005,damageReduction:.2},{},'finger_offensive');
 assert.equal(nativeLeijiPrimaryProjection(a,b,{focusPower:"powerMelee",fit:true}).trialEligible,true);
 assert.equal(nativeLeijiPrimaryProjection(a,{...b,powerMelee:2000},{focusPower:"powerMelee",orderedDowngrade:true}).trialEligible,false);
});
