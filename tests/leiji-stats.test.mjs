import test from "node:test";
import assert from "node:assert/strict";
import {deriveLeijiSkillStats,optimizeLeijiStats,legalLeijiStats} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-stats.js";
const keys=["str","agi","vit","int","dex","luk"],cost=n=>Array.from({length:n-1},(_,i)=>Math.floor(i/10)+2).reduce((a,b)=>a+b,0);
const rules={min:1,max:99,left:(level,s)=>Math.floor(1273*level/99)-keys.reduce((n,k)=>n+cost(s[k]),0)};
const h={level:99,stats:{str:40,agi:80,vit:80,int:1,dex:1,luk:40}};
const evidence={provenance:"native-exact",invalid:false,samples:Array.from({length:5},()=>({win:1,deaths:0,revives:0,shield:0,allyDown:0,top:[["attack",100]]}))};
function model(s,id="attack",critEligible=true,katar=false){
 const hp=1000+20*s.vit,dr=.6,flee=Math.min(.5,.46+.004*s.agi+.0002*s.luk),crit=Math.min(1,(.8+.01*s.luk)*(katar?2:1));
 const hit=id==="hybrid"?100+3*s.int+3*s.dex+s.str:id==="martyr"?100+3*s.str+.8*hp:100+3*s.str;
 return {hp,ehp:hp/(1-dr),dr,flee,rawDr:.75,rawFlee:.46+.004*s.agi+.0002*s.luk,regen:1+s.vit,skills:[{id,hit,cooldown:2-.001*s.agi,cast:id==="hybrid"?1-.005*s.dex:0,critEligible,crit,critMult:2.5}]};
}
const run=(opts={})=>optimizeLeijiStats({hero:h,plan:{focus:"attack",skills:["attack"]},rules,evaluate:model,baseline:evidence,...opts});
test("native nonlinear point costs reclaim combined AGI/LUK overflow and ensure exact safety",()=>{
 const x=run();assert.ok(x.eligible);assert.ok(x.reclaimed.agi>0&&x.reclaimed.luk>0);assert.ok(x.stats.str>h.stats.str);
 assert.ok(legalLeijiStats(rules,99,x.stats));assert.equal(x.stats.vit,h.stats.vit);for(const v of Object.values(x.safety))assert.ok(v>=-1e-9);
 assert.equal(x.caps.nextFlee,.5);assert.equal(x.caps.nextCrit,1);assert.ok(x.evaluations<=320);
});
test("selected skill direct native sensitivity, separate cast and secondary scaling",()=>{
 const derive=id=>deriveLeijiSkillStats({rules,focus:id,skills:[id],evaluate:s=>model(s,id)});
 assert.deepEqual(derive("attack").primary,["str"]);assert.deepEqual(derive("hybrid").primary,["int","dex"]);
 assert.ok(derive("hybrid").secondary.includes("str"));assert.ok(derive("hybrid").response.hybrid.dex.cast>0);
 assert.ok(derive("martyr").primary.includes("vit"));
});
test("effective crit katar and ineligible: do not double count, or invest in irrelevant crit",()=>{
 let x=run({evaluate:s=>model(s,"attack",true,true)});assert.equal(x.caps.baseCrit,1);assert.equal(x.caps.nextCrit,1);
 x=run({evaluate:s=>model(s,"attack",false)});assert.equal(x.caps.baseCrit,null);assert.ok(x.stats.luk<=h.stats.luk);
});
test("unknown or mixed evidence never authorizes; lock and budget respected",()=>{
 assert.equal(run({baseline:undefined}).eligible,false);
 const partial=structuredClone(evidence);delete partial.samples[0].deaths;assert.equal(run({baseline:partial}).eligible,false);
 const x=run({locks:{str:{kind:"fixed",value:40},agi:{kind:"min",value:60}}});assert.equal(x.stats.str,40);assert.ok(x.stats.agi>=60);
 assert.equal(run({locks:{str:{kind:"fixed",value:90}}}).eligible,false);
 assert.equal(run({hero:{level:1,stats:h.stats}}).eligible,false);
});
test("capped DR does not imply VIT and HP are dispensable",()=>{
 const x=run();assert.equal(x.caps.baseDR,.6);assert.ok(x.after.hp>=x.before.hp);assert.ok(x.after.regen>=x.before.regen);
 assert.ok(!x.reportOnly||x.reportOnly.safety.hp<0);
});
import {makeNativeLeijiStatProvider} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-native-stats.js";
import {localLeijiHash} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {compareLeijiTrialReceipt} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-trial.js";
test("native stat draft is transactional and inverse cannot overwrite manual or changed locked allocation",()=>{
 const hero={...structuredClone(h),id:"hero",inventory:[{uid:"weapon"}],equipped:{weapon:"weapon"}},plan={focus:"attack",skills:["attack"]},account={cards:{10:3},jewels:{"r.x.4":1}};
 const inspect=x=>{const build=localLeijiHash(x.stats);return {account:"123456789abcdef0",hero:"hero",build,context:"223456789abcdef0",common:"323456789abcdef0",anchor:build,generation:"g1",mode:"clear",stage:"prontera",ruleset:"r1",manualOverride:false,locked:false}};
 const p=makeNativeLeijiStatProvider({rules,probe:()=>model,validatePlan:()=>true});
 const picked=p.pick(hero,account,plan,{snapshot:inspect(hero),inspect,baseline:evidence});
 assert.ok(picked.candidate);const c=picked.candidate;assert.equal(c.proposal.type,"stats");assert.deepEqual(c.draft.account,account);assert.deepEqual(c.draft.hero.inventory,hero.inventory);
 assert.deepEqual(p.restore(c.draft.hero,account,plan,c.restoreRef,{inspect}).draft.hero.stats,hero.stats);
 assert.equal(p.restore(c.draft.hero,account,plan,c.restoreRef,{inspect,locks:{str:{kind:"fixed",value:c.draft.hero.stats.str}}}),null);
 const manual=structuredClone(c.draft.hero);manual.stats.str--;assert.equal(p.restore(manual,account,plan,c.restoreRef,{inspect}),null);
 assert.equal(p.pick(hero,account,plan,{snapshot:{...inspect(hero),locked:true},inspect,baseline:evidence}).candidate,null);
 assert.equal(p.pick(hero,account,plan,{snapshot:{...inspect(hero),manualOverride:true},inspect,baseline:evidence}).candidate,null);
});
test("team-only downings preserve player HP and optimize the actual dominant skill before measured trial",()=>{
 const base=structuredClone(evidence);base.samples.forEach(r=>r.allyDown=3);
 const x=run({baseline:base});assert.equal(x.eligible,true);assert.equal(x.axis,"statSkillProxy");assert.ok(x.after.hp>=x.before.hp);
 base.samples[0].deaths=1;const risk=run({baseline:base});assert.equal(risk.axis,"panelEhp");
});
