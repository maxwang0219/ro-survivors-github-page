import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {LOCAL_LEARNING_KEY,LOCAL_RECOMMENDATION_KEY,portableLeijiRecommendations,localLeijiRecommendation,importLeijiRecommendations,leijiAdviceIdentity} from "../ro-survivors-frontend-2026-12-02/standalone-local-learning.js";
import {createLeijiAdviceSync,requestManualLeijiAdviceSync,LEIJI_ADVICE_MANUAL_EVENT,LEIJI_ADVICE_SYNC_KEY} from "../ro-survivors-frontend-2026-12-02/standalone-leiji-advice-sync.js";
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

test("manual sync after partial roster restoration refetches a still-current server head once, without changing game saves or raw evidence",async()=>{
 const s=storage(),remote=[{...row(account),account:"0000000000000000",hero:"otherHero"}];
 const save="game-save-bytes",raw="raw-evidence-bytes";
 s.setItem("ro.cloud.v1.test",save);s.setItem(LOCAL_LEARNING_KEY,raw);
 let heroes=[hero],calls=[];
 const client=createLeijiAdviceSync({storage:s,scope:()=>({account,heroes}),request:async args=>{calls.push(args);return {revision:7,rows:args.known===7?null:remote}}});
 assert.equal((await client.sync()).received,0,"filtered remote rows are not installed");
 assert.equal(JSON.parse(s.getItem(LEIJI_ADVICE_SYNC_KEY)).revision,7);
 heroes=[hero,"otherHero"];
 const target=new EventTarget();
 target.addEventListener(LEIJI_ADVICE_MANUAL_EVENT,e=>{e.detail.handled=true;void client.sync({force:true}).then(e.detail.complete)});
 assert.equal((await requestManualLeijiAdviceSync(target)).received,1);
 assert.equal(calls.at(-1).known,0);
 assert.equal(localLeijiRecommendation({id:"otherHero"},{...query,account},s).matchedContext,true);
 assert.equal((await requestManualLeijiAdviceSync(target)).received,0);
 assert.equal(calls.at(-1).known,7);
 assert.equal(calls.at(-1).upload.length,0);
 assert.equal(s.getItem("ro.cloud.v1.test"),save);assert.equal(s.getItem(LOCAL_LEARNING_KEY),raw);
 // Lost local archive is also repaired at the unchanged remote revision.
 seed(s,[]);
 assert.equal((await requestManualLeijiAdviceSync(target)).received,1);
 assert.equal(calls.at(-1).known,0);
 assert.equal((await requestManualLeijiAdviceSync(target)).received,0);
 assert.equal(calls.at(-1).known,7);
 assert.equal((await requestManualLeijiAdviceSync(new EventTarget())).status,"unavailable");
});
test("manual refetch does not reset quota or acknowledge a paused partial-roster download",async()=>{
 const s=storage();let heroes=[hero],calls=0,now=Date.now();
 const client=createLeijiAdviceSync({storage:s,now:()=>now,scope:()=>({account,heroes}),request:async args=>{
  calls++;if(calls===1)return {revision:7,rows:[]};
  if(calls===2)return {revision:args.known,rows:null,paused:true};
  return {revision:7,rows:[{...row(account),hero:"otherHero",account:"0000000000000000"}]};
 }});
 assert.equal((await client.sync()).status,"ok");heroes.push("otherHero");
 assert.equal((await client.sync({force:true})).status,"daily-budget");
 assert.equal(JSON.parse(s.getItem(LEIJI_ADVICE_SYNC_KEY)).revision,7);
 assert.equal((await client.sync({force:true})).status,"daily-budget");assert.equal(calls,2);
 now+=86400000;assert.equal((await client.sync({force:true})).received,1);
});
test("manual sync event is handled by the existing advisory RPC, not the main save path",()=>{
 const read=name=>readFileSync(new URL("../ro-survivors-frontend-2026-12-02/"+name,import.meta.url),"utf8");
 const ui=read("play-tools.js"),cloud=read("google-cloud-save.js");
 assert.match(ui,/立即同步雷基結論/);assert.match(ui,/await requestManualLeijiAdviceSync\(\)/);
 const handler=cloud.slice(cloud.indexOf("window.addEventListener(LEIJI_ADVICE_MANUAL_EVENT"),cloud.indexOf("watchCloudOwner(ok=>"));
 assert.match(handler,/runAdvice\(true\)/);assert.match(handler,/ownerVerified/);assert.doesNotMatch(handler,/ro_sync|uploadSave|applySave/);
});

test("verified advice tolerates up to five minutes of device clock skew without accepting stale or unconfirmed advice",()=>{
 const wire="0000000000000000",now=Date.now();
 for(const offset of [60_000,290_000]){
   const s=storage();assert.equal(importLeijiRecommendations(account,[hero],[row(wire,now+offset)],s),true);
   assert.equal(localLeijiRecommendation({id:hero},{...query,account},s).matchedContext,true);
 }
 const s=storage();assert.equal(importLeijiRecommendations(account,[hero],[row(wire,now+600_000)],s),false);
 assert.equal(importLeijiRecommendations(account,[hero],[{...row(wire,now+60_000),confirmed:{runs:5,wins:5,deaths:0,down:0,shield:0}}],s),false);
 assert.equal(importLeijiRecommendations(account,[hero],[row(wire,now-8*864e5)],s),true);
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},s).matchedContext,false);
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},s).staleReason,"age");
});


test("concurrent devices converge on canonical equal-time/build advice; a no-op upload is refetched, not falsely acknowledged",async()=>{
 const a=storage(),b=storage(),at=Date.now()-5000,base=row(account,at),loser={...base,confirmed:{...base.confirmed,dps:100}},winner={...base,confirmed:{...base.confirmed,dps:200}};
 seed(a,[loser]);seed(b,[winner]);
 a.setItem(LOCAL_LEARNING_KEY,"raw-A");b.setItem(LOCAL_LEARNING_KEY,"raw-B");a.setItem("ro.cloud.v1.fixture","save-A");b.setItem("ro.cloud.v1.fixture","save-B");
 let revision=0,remote=null;const calls=[];
 const request=async args=>{calls.push(args);for(const r of args.upload){if(!remote||r.at>remote.at||r.at===remote.at&&r.build===remote.build&&r.confirmed.dps>remote.confirmed.dps){remote=r;revision++}}return {revision,rows:args.known===revision?null:remote?[reverseKeys(remote)]:[]}};
 const device=s=>createLeijiAdviceSync({storage:s,scope:()=>({account,heroes:[hero]}),request});
 const x=device(a),y=device(b);
 // Use exactly the existing manual sync event/handoff used by the UI.
 const bind=client=>{const target=new EventTarget();target.addEventListener(LEIJI_ADVICE_MANUAL_EVENT,e=>{e.detail.handled=true;void client.sync({force:true}).then(e.detail.complete)});return ()=>requestManualLeijiAdviceSync(target)};
 const syncA=bind(x),syncB=bind(y);await syncB();await syncA();
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},a).confirmed.dps,200,"remote canonical tie winner must replace losing local row");
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},b).confirmed.dps,200);
 // An offline result replaces the local archive at the same identity and
 // timestamp/build, but the server remains at the revision already known.
 seed(a,[loser]);const after=await syncA();
 assert.equal(after.status,"ok");assert.equal(after.sent,1);
 assert.equal(calls.at(-2).known,revision);assert.equal(calls.at(-2).upload.length,1);
 assert.equal(calls.at(-1).known,0);assert.deepEqual(calls.at(-1).upload,[]);
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},a).confirmed.dps,200);
 assert.equal((await syncA()).sent,0);
 assert.equal(a.getItem(LOCAL_LEARNING_KEY),"raw-A");assert.equal(b.getItem(LOCAL_LEARNING_KEY),"raw-B");assert.equal(a.getItem("ro.cloud.v1.fixture"),"save-A");assert.equal(b.getItem("ro.cloud.v1.fixture"),"save-B");
});

test("a delayed response cannot downgrade another tab's newer shared sync marker or archive",async()=>{
 const s=storage(),at=Date.now()-5000,old={...row(account,at),account:"0000000000000000"},fresh={...row(account,at+1000,"6666666666666666"),account:"0000000000000000"};
 let finish;const pending=new Promise(r=>finish=r);s.setItem(LOCAL_LEARNING_KEY,"raw-evidence");s.setItem("ro.cloud.v1.fixture","game-save");
 const first=createLeijiAdviceSync({storage:s,scope:()=>({account,heroes:[hero]}),request:()=>pending});
 const second=createLeijiAdviceSync({storage:s,scope:()=>({account,heroes:[hero]}),request:async()=>({revision:2,rows:[fresh]})});
 const inFlight=first.sync();assert.equal((await second.sync()).revision,2);
 finish({revision:1,rows:[old]});assert.equal((await inFlight).status,"stale-response");
 const current=JSON.parse(s.getItem(LEIJI_ADVICE_SYNC_KEY));assert.equal(current.revision,2);assert.equal(current.downloads,2);
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},s).build,fresh.build);
 assert.equal(s.getItem(LOCAL_LEARNING_KEY),"raw-evidence");assert.equal(s.getItem("ro.cloud.v1.fixture"),"game-save");
});

test("new confirmed result created while an older RPC is pending remains dirty and uploads after reconnect",async()=>{
 const s=storage(),at=Date.now()-10000,older=row(account,at),newer=row(account,at+1000,"6666666666666666");seed(s,[older]);
 let finish,calls=[],online=true,revision=0,remote=[];
 const client=createLeijiAdviceSync({storage:s,scope:()=>({account,heroes:[hero]}),active:()=>online,request:args=>{calls.push(args);if(calls.length===1)return new Promise(r=>finish=r);if(calls.length===2)throw Error("lost network response");remote=args.upload;return Promise.resolve({revision:2,rows:remote})}});
 const p=client.sync();seed(s,[newer]);finish({revision:1,rows:[{...older,account:"0000000000000000"}]});assert.equal((await p).status,"ok");
 assert.equal(localLeijiRecommendation({id:hero},{...query,account},s).build,newer.build);
 assert.equal((await client.sync({force:true})).status,"unavailable");online=false;assert.equal((await client.sync({force:true})).status,"idle");
 online=true;assert.equal((await client.sync({force:true})).status,"ok");assert.equal(calls.at(-1).upload[0].build,newer.build);
 assert.match(readFileSync(new URL("../ro-survivors-frontend-2026-12-02/google-cloud-save.js",import.meta.url),"utf8"),/addEventListener\("online",\(\)=>queueAdvice\(true\)\)/,"real online handler bypasses old poll throttle");
});


test("a server-pruned old recommendation is acknowledged only after a full canonical reply, without endless retransmission",async()=>{
 const s=storage(),stale=row(account,Date.now()-1000);seed(s,[stale]);let calls=0;
 const client=createLeijiAdviceSync({storage:s,scope:()=>({account,heroes:[hero]}),request:async args=>{calls++;return {revision:1,rows:args.known===1?null:[{...row(account),hero:"different-roster",account:"0000000000000000"}]}}});
 assert.equal((await client.sync()).sent,1);
 assert.equal((await client.sync({force:true})).sent,0);
 assert.equal(calls,2);assert.equal(localLeijiRecommendation({id:hero},{...query,account},s).build,stale.build,"local valid result is not discarded solely because the cloud archive is full");
});
