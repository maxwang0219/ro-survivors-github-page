import test from "node:test";
import assert from "node:assert/strict";
import {execFile,execFileSync,spawnSync} from "node:child_process";
import {promisify} from "node:util";
import {mkdtempSync,rmSync,readFileSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
const unavailable=()=>["initdb","pg_ctl","psql"].some(cmd=>spawnSync(cmd,["--version"]).status!==0);
if(unavailable()){const b=spawnSync("pg_config",["--bindir"],{encoding:"utf8"});if(b.status===0)process.env.PATH=b.stdout.trim()+":"+process.env.PATH}
test("private NPC sync merges devices without modifying ordinary saves, preserves owner isolation and caps records", {skip:unavailable()&&"PostgreSQL unavailable"},async()=>{
 const dir=mkdtempSync("/tmp/ro-npc-advice-");const env={...process.env,LC_ALL:"C"};delete env.PGHOSTADDR;delete env.PGSERVICE;
 const run=(cmd,args)=>execFileSync(cmd,args,{env,encoding:"utf8",stdio:"pipe"}).trim();
 const opt=["-XqAt","-v","ON_ERROR_STOP=1","-h",dir,"-U","postgres","-d","postgres"];
 const sql=q=>run("psql",[...opt,"-c",q]),file=q=>run("psql",[...opt,"-f",q]),ctl=(...args)=>run("pg_ctl",["-D",dir+"/pg",...args]);let started=false;
 try{
  run("initdb",["-D",dir+"/pg","-U","postgres","-E","UTF8","--no-locale","--auth-local=trust","--auth-host=reject"]);
  ctl("-o","-k "+dir+" -h ''","-l",dir+"/pg.log","start");started=true;
  sql("create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_app_meta_data jsonb);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;");
  const base=readFileSync("server/google-cloud-save.sql","utf8").replace("YOUR_GOOGLE_EMAIL","owner@example.test");writeFileSync(dir+"/base.sql",base);file(dir+"/base.sql");
  file("server/npc-advice-sync.sql");file("server/npc-advice-sync.sql");
  const owner=randomUUID(),other=randomUUID();
  sql(`insert into auth.users values ('${owner}','owner@example.test',now(),'{"provider":"google"}'),('${other}','other@example.test',now(),'{"provider":"google"}');`);
  const login=id=>`set role authenticated; set request.jwt.claim.sub='${id}';`;
  const concurrentSQL=async q=>(await promisify(execFile)("psql",[...opt,"-c",q],{env,encoding:"utf8"})).stdout.trim();
  const concurrentCall=async (id,rev,rows)=>JSON.parse(await concurrentSQL(login(id)+`select public.ro_npc_advice_sync('${id}',${rev},'${JSON.stringify(rows).replaceAll("'","''")}'::jsonb)`));
  const call=(id,rev,rows,player=id)=>JSON.parse(sql(login(id)+`select public.ro_npc_advice_sync('${player}',${rev},'${JSON.stringify(rows).replaceAll("'","''")}'::jsonb)`));
  const row=(n,at=Date.now()-1000)=>({hero:"hero"+n,account:"0000000000000000",at,build:"1111111111111111",common:"2222222222222222",mode:"clear",stage:"prontera",ruleset:"native",skills:["bowling_bash"],focus:"bowling_bash",deity:"bowling_bash",stats:{str:99},talents:{},gear:[{slot:"weapon",itemId:1101,affixes:[],cards:[],jewels:[]}],team:[],baseline:{runs:5},confirmed:{runs:10,wins:10,deaths:0,down:0,shield:0},difficulty:0,teamConfig:"3333333333333333"});
  const oldSave={format:"ro-survivors-save",version:1,data:{"ro-survivors.characters.v1":[{id:"hero1"}]}};
  sql(login(owner)+`select public.ro_sync('${owner}',0,'${JSON.stringify(oldSave)}',null)`);
  // Two devices finish AFK with different ordinary-save snapshots based on
  // revision 1. Actual simultaneous transactions cannot combine both saves.
  const saveA={...oldSave,data:{...oldSave.data,fixture:"device-a"}},saveB={...oldSave,data:{...oldSave.data,fixture:"device-b"}};
  const upload=save=>concurrentSQL(login(owner)+`select public.ro_sync('${owner}',1,'${JSON.stringify(save)}',null)`);
  const competing=await Promise.allSettled([upload(saveA),upload(saveB)]);
  assert.equal(competing.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(competing.filter(x=>x.status==="rejected").length,1);
  assert.match(competing.find(x=>x.status==="rejected").reason.stderr,/Version conflict/);
  assert.equal(sql("select max(revision) from ro_private.saves"),"2");
  const before=sql("select jsonb_agg(to_jsonb(s)) from ro_private.saves s");
  assert.deepEqual(call(owner,0,[]),{revision:0,rows:null});
  const first=call(owner,0,[row(1)]);assert.equal(first.revision,1);assert.equal(first.rows.length,1);
  const second=call(owner,0,[row(2)]);assert.equal(second.revision,2);assert.equal(second.rows.length,2);
  assert.deepEqual(call(owner,2,[]),{revision:2,rows:null});
  const newer=row(1,Date.now());newer.build="aaaaaaaaaaaaaaaa";
  const update=call(owner,2,[newer]);assert.equal(update.revision,3);assert.equal(update.rows.find(x=>x.hero==="hero1").build,newer.build);
  assert.deepEqual(call(owner,3,[row(1,Date.now()-10000)]),{revision:3,rows:null});
  assert.throws(()=>call(other,0,[]),/Access denied/);assert.throws(()=>call(owner,0,[],other),/Access denied/);
  assert.throws(()=>call(owner,3,[{...row(4),rawBattleLogs:[1]}]),/Invalid advice/);
  // A nested invalid upload must be rejected atomically at the RPC, not
  // corrupt the archive so every receiving client refuses its valid rows.
  const candidate=row(4),gear=candidate.gear[0],goodAdvice=sql("select advice::text from ro_private.npc_advice where player='"+owner+"'");
  const malformed=[{skills:[123]},{focus:"non_member"},{deity:"non_member"},{skills:["constructor"]},
   {at:String(candidate.at)},{difficulty:"0"},{baseline:{runs:"5"}},
   {confirmed:{runs:10,wins:10,deaths:0,shield:0}},{confirmed:{...candidate.confirmed,wins:11}},
   {confirmed:{...candidate.confirmed,down:-1}},{gear:["bad"]},{gear:[{...gear,itemId:"1101"}]},
   {gear:[{...gear,slot:"invalid"}]},{gear:[{...gear,cards:["4115"]}]},{gear:[{...gear,jewels:[123]}]},
   {gear:[{...gear,affixes:[{stat:"skill",rawBattleLogs:[1]}]}]},
   {stats:{str:99,rawBattleLogs:[1,2]}},{talents:{"test":101}},{team:[{job:"sniper",rawBattleLogs:[1]}]},
   {team:Array.from({length:5},()=>({job:"sniper",role:"strike"}))}];
  for(const patch of malformed){assert.throws(()=>call(owner,3,[{...candidate,...patch}]),/Invalid advice/);assert.deepEqual(call(owner,3,[]),{revision:3,rows:null});}
  assert.equal(sql("select advice::text from ro_private.npc_advice where player='"+owner+"'"),goodAdvice);
  assert.equal(sql("select jsonb_agg(to_jsonb(s)) from ro_private.saves s"),before);
  assert.throws(()=>call(owner,3,Array.from({length:129},(_,i)=>row(i))),/quota/);
  const batch=Array.from({length:128},(_,i)=>row(i+100,Date.now()-i));const capped=call(owner,3,batch);assert.ok(capped.rows.length<=128);
  assert.ok(+sql("select octet_length(advice::text) from ro_private.npc_advice")<=262144);
  sql("update ro_private.npc_advice set sent_day=timezone('UTC',now())::date,sent_bytes=8388607");
  assert.deepEqual(call(owner,0,[]),{revision:0,rows:null,paused:true});
  sql("update ro_private.npc_advice set sent_day=timezone('UTC',now())::date-1");
  assert.ok(call(owner,0,[]).rows.length>0);
  // Two devices race to sync the very same encounter from a stale known=0
  // revision. The server lock merges both; only the newest valid conclusion
  // remains, even when the older offline upload arrives last.
  const sameAt=Date.now()+1000,sameOlder=row(777,sameAt),sameNewer={...row(777,sameAt+1),build:"bbbbbbbbbbbbbbbb"};
  await Promise.all([concurrentCall(owner,0,[sameNewer]),concurrentCall(owner,0,[sameOlder])]);
  const latest=call(owner,0,[]);assert.equal(latest.rows.filter(x=>x.hero==="hero777").length,1);
  assert.equal(latest.rows.find(x=>x.hero==="hero777").build,sameNewer.build);
  const rev=latest.revision;assert.deepEqual(call(owner,rev,[sameOlder]),{revision:rev,rows:null},"late replay is an idempotent no-op");
  assert.equal(sql("select jsonb_agg(to_jsonb(s)) from ro_private.saves s"),before);
  assert.throws(()=>sql(login(owner)+"select * from ro_private.npc_advice"),/permission denied/);
  assert.equal(sql("select count(*) from ro_private.npc_advice"),"1");
 }finally{if(started)ctl("-m","immediate","stop");rmSync(dir,{recursive:true,force:true})}
});
