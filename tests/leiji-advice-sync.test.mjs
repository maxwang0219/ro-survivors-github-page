import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {LOCAL_LEARNING_KEY,LOCAL_RECOMMENDATION_KEY,portableLeijiRecommendations,localLeijiRecommendation,importLeijiRecommendations,leijiAdviceIdentity} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {createLeijiAdviceSync} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-advice-sync.js";
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v))}};
const account="1111111111111111",other="2222222222222222",hero="hero",teamConfig="3333333333333333",ruleset="native",mode="clear",stage="prontera";
const row=(scope,at=Date.now()-1000,build="4444444444444444")=>({hero,account:scope,at,build,common:"5555555555555555",mode,stage,ruleset,skills:["bowling_bash"],focus:"bowling_bash",deity:"bowling_bash",stats:{str:99},talents:{},gear:[{slot:"weapon",uid:"native-weapon",itemId:1101,affixes:[],cards:[],jewels:[]}],team:[],baseline:{runs:5},confirmed:{runs:10,wins:10,deaths:0,down:0,shield:0},difficulty:0,teamConfig});
const seed=(s,rows)=>s.setItem(LOCAL_RECOMMENDATION_KEY,JSON.stringify({v:1,rows}));
const query={mode,stage,ruleset,difficulty:0,teamConfig};
const reverseKeys=x=>Array.isArray(x)?x.map(reverseKeys):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).reverse().map(k=>[k,reverseKeys(x[k])])):x;
test("two verified devices carry only confirmed advice across local slot prefixes; raw battle memory never moves",async()=>{
 const a=storage(),b=storage(),r=row(account);seed(a,[{...r,rawBattleLogs:[1,2,3]},row(other)]);
 const raw=JSON.stringify({v:1,settings:{},groups:[],trials:{},results:[],autonomousTrials:{fixture:"do-not-send"}});
 a.setItem(LOCAL_LEARNING_KEY,raw);b.setItem(LOCAL_LEARNING_KEY,raw);
 let revision=0,remote=[],calls=[];
 const request=async args=>{calls.push(args);if(args.upload.length){const map=new Map(remote.map(r=>[leijiAdviceIdentity(r),r]));for(const r of args.upload){const id=leijiAdviceIdentity(r),old=map.get(id);if(!old||r.at>old.at)map.set(id,r)}
  const next=[...map.values()];if(JSON.stringify(next)!==JSON.stringify(remote)){revision++;remote=next}}
  return {revision,rows:args.known===revision?null:remote.map(reverseKeys)}};
 const device=(s,scope)=>createLeijiAdviceSync({request,scope:()=>({account:scope,heroes:[hero]}),storage:s});
 const first=device(a,account),second=device(b,other);
 assert.equal((await first.sync()).sent,1);assert.equal(remote[0].account,"0000000000000000");assert.equal(calls[0].upload[0].autonomousTrials,undefined);assert.equal(calls[0].upload[0].rawBattleLogs,undefined);
 assert.equal((await second.sync()).received,1);assert.equal(localLeijiRecommendation({id:hero},{...query,account:other},b).matchedContext,true);
 assert.equal(b.getItem(LOCAL_LEARNING_KEY),raw);assert.equal(a.getItem(LOCAL_LEARNING_KEY),raw);
 assert.equal((await second.sync({force:true})).sent,0,"JSONB key reorder is not a new recommendation");
 seed(b,[row(other,Date.now(),"6666666666666666")]);
 assert.equal((await second.sync({force:true})).sent,1);
 assert.equal((await first.sync({force:true})).received,1);
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},a).build,"6666666666666666");
 assert.equal((await first.sync({force:true})).sent,0);
 assert.equal(importLeijiRecommendations(account,[hero],[{...row(account),account:"bad"}],a),false);
 assert.ok(portableLeijiRecommendations(account,[hero],a).every(x=>x.confirmed.runs===10));
});
test("account switch during network response and malformed/missing revisions do not modify local advice",async()=>{
 const s=storage();let active=account,release;const pending=new Promise(r=>release=r);
 const a=createLeijiAdviceSync({storage:s,scope:()=>({account:active,heroes:[hero]}),request:()=>pending});
 const p=a.sync();active=other;release({revision:1,rows:[{...row(account),account:"0000000000000000"}]});
 assert.equal((await p).status,"changed-account");assert.equal(s.getItem(LOCAL_RECOMMENDATION_KEY),null);
 const bad=createLeijiAdviceSync({storage:s,scope:()=>({account,heroes:[hero]}),request:async()=>({revision:1,rows:null})});
 assert.equal((await bad.sync()).status,"invalid");assert.equal(s.getItem(LOCAL_RECOMMENDATION_KEY),null);
});
test("normal cloud/official save schema never enumerates device learning or advice state",()=>{
 const read=name=>readFileSync(new URL("../ro-survivors-frontend-2026-12-02/"+name,import.meta.url),"utf8");
 const profile=read("cloud-profile.js"),transfer=read("save-transfer.js");
 assert.doesNotMatch(profile,/ro\.device\.ai-(?:learning|recommendations)/);
 assert.match(transfer,/adviceScope\(owner\)/);assert.match(read("google-cloud-save.js"),/config\.npcAdviceSync===true/);
});

test("advice sync throttles polling and caps full responses per day without touching raw memory",async()=>{
 const s=storage();let now=Date.now(),revision=0,calls=0;
 const a=createLeijiAdviceSync({storage:s,now:()=>now,scope:()=>({account,heroes:[hero]}),request:async()=>{calls++;return {revision:++revision,rows:[]}}});
 assert.equal((await a.sync()).status,"ok");assert.equal((await a.sync()).status,"throttled");
 for(let i=1;i<24;i++)assert.equal((await a.sync({force:true})).status,"ok");
 assert.equal((await a.sync({force:true})).status,"daily-budget");assert.equal(calls,24);
 now+=86400000;assert.equal((await a.sync({force:true})).status,"ok");assert.equal(calls,25);
});

test("account-wide server budget pauses the feature locally until the following day",async()=>{
 const s=storage();let now=Date.now(),calls=0;
 const a=createLeijiAdviceSync({storage:s,now:()=>now,scope:()=>({account,heroes:[hero]}),request:async()=>{calls++;return {revision:0,rows:null,paused:true}}});
 assert.equal((await a.sync()).status,"daily-budget");
 assert.equal((await a.sync({force:true})).status,"daily-budget");assert.equal(calls,1);
 now+=86400000;assert.equal((await a.sync({force:true})).status,"daily-budget");assert.equal(calls,2);
});
