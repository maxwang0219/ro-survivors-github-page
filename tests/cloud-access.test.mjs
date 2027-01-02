import {readFileSync} from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";

const source=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/google-cloud-save.js",import.meta.url),"utf8");
function access() {
  const jobs=new Set(),changes=[],requests=[];
  const context=vm.createContext({
    peers:{start(id){assert.equal(id,'allowed')},reset(){}},
    setTimeout(fn,ms){if(!ms)jobs.add(fn);return fn},
    clearTimeout(fn){jobs.delete(fn)},
    rpc(who,args){requests.push([who.id,args.known]);if(who.id!=="allowed")throw {code:"42501"}},
    baseline(){return null},
    localStorage:{getItem(){return null}},
    syncDate(){},status(){}
  });
  vm.runInContext(source.slice(source.indexOf("let ownerVerified"),source.indexOf("export async function installCloud")).replace("export function","function")+
    "let generation=0,verified,reviewBase=null; const key='fixture';"+
    source.slice(source.indexOf("  let authIdentity,"),source.indexOf("  const scope="))+
    source.slice(source.indexOf("  let identity="),source.indexOf("  client.auth.onAuthStateChange")),context);
  context.watchCloudOwner(value=>changes.push(value));
  return {context,requests,changes,login(id){
    context.updateAccess(id?"SIGNED_IN":"SIGNED_OUT",id?{user:{id},expires_at:Date.now()/1000+3600}:null);
  },async flush(){for(const fn of jobs){jobs.delete(fn);await fn()}}};
}
test("guests and denied accounts never see owner controls and switching revokes immediately",async()=>{
  const a=access();
  a.login("visitor");await a.flush();
  assert.deepEqual(a.changes,[false]);
  a.login("allowed");await a.flush();
  assert.deepEqual(a.changes,[false,true]);
  a.login("visitor");
  assert.deepEqual(a.changes,[false,true,false]);
  await a.flush();
  assert.equal(a.changes.at(-1),false);
});
test("late verification cannot unlock the plaza after sign-out",async()=>{
  const a=access();
  let done;
  a.context.rpc=()=>new Promise(resolve=>{done=resolve});
  a.login("allowed");
  const pending=a.flush();
  a.login(null);
  done();
  await pending;
  assert.deepEqual(a.changes,[false]);
});

// Drive the watchdog with a fake clock and a fake SDK, without a live account.
function watch() {
  const records=new Map(),events=[];
  let now=100000,session={user:{id:"owner"},access_token:"not-for-logs",expires_at:150};
  const store={getItem:k=>records.get(k),setItem:(k,v)=>records.set(k,v)};
  const ctx=vm.createContext({clearTimeout(){},setTimeout(fn,ms){return {fn,ms}},Date:{now:()=>now},navigator:{onLine:true},document:{hidden:false},ownerVerified:true});
  vm.runInContext(source.slice(source.indexOf("const accessLabels"),source.indexOf("let ownerVerified")),ctx);
  const auth={async getSession(){return {data:{session}}}};
  const history=ctx.accessHistory(store);
  const monitor=ctx.sessionWatch(auth,history,(kind,s)=>events.push([kind,s?.user.id]));
  monitor.event("INITIAL_SESSION",session);
  return {monitor,history,events,auth,ctx,session,advance:ms=>now+=ms};
}
test("foreground refresh follows the SDK without repeating verification for unchanged sessions",async()=>{
  const {monitor,auth,session,events}=watch();
  await monitor.check();assert.equal(events.length,1);
  auth.getSession=async()=>({data:{session:{...session,access_token:"rotated",expires_at:350}}});
  await monitor.check();assert.deepEqual(events.at(-1),["RECHECK","owner"]);
  await monitor.check();assert.equal(events.length,2);
});
test("network failures back off, do not sign out and reconnect verifies the account",async()=>{
  const {monitor,auth,history,events,session,ctx,advance}=watch();
  let calls=0;
  auth.getSession=async()=>{calls++;return {error:new Error("private token")}};
  await monitor.check();await monitor.check();assert.equal(calls,1);
  advance(6000);await monitor.check();assert.equal(calls,2);
  assert.equal(events.length,1);assert.equal(history.read()[0].code,"retry");
  auth.getSession=async()=>({data:{session}});
  ctx.document.hidden=true;await monitor.check(true);assert.equal(events.length,1);
  ctx.document.hidden=false;await monitor.check(true);assert.deepEqual(events.at(-1),["RECHECK","owner"]);
  assert.doesNotMatch(JSON.stringify(history.read()),/owner|private token|not-for-logs/);
});
test("concurrent wakeups share one check and a late response cannot undo sign-out",async()=>{
  const {monitor,auth,events,session,history}=watch();
  let finish,calls=0;
  auth.getSession=()=>new Promise(done=>{calls++;finish=done});
  const pending=monitor.check(true);await monitor.check(true);
  monitor.manual(true);monitor.event("SIGNED_OUT",null);
  finish({data:{session}});await pending;
  assert.equal(calls,1);assert.equal(history.read()[0].code,"manual");
  assert.deepEqual(events.at(-1),["SIGNED_OUT",undefined]);
});
test("missing and invalid sessions revoke access and keep diagnostics bounded",async()=>{
  for(const error of [null,{code:"refresh_token_not_found"},{code:"session_expired"}]){
    const {monitor,auth,history,events,advance}=watch();
    auth.getSession=async()=>({data:{session:null},error});
    await monitor.check();assert.deepEqual(events.at(-1),["SESSION_MISSING",undefined]);
    assert.equal(history.read()[0].code,!error?"missing":error.code==="session_expired"?"revoked":"refreshLost");
    for(let i=0;i<25;i++){advance(301000);history.add("offline")}
    history.add("private token");assert.equal(history.read().length,20);
    assert.equal(history.read()[0].code,"offline");
  }
});
test("expired owner session revokes and a new valid session re-verifies",async()=>{
  const a=access();
  a.login("allowed");await a.flush();
  a.context.updateAccess("SIGNED_IN",{user:{id:"allowed"},expires_at:Date.now()/1000-1});
  assert.equal(a.changes.at(-1),false);
  a.login("allowed");await a.flush();
  assert.deepEqual(a.changes,[false,true,false,true]);
});

test("access verification observes actual account epoch, not same-owner token refresh",async()=>{
  const a=access();
  a.login("allowed");await a.flush();
  const first=vm.runInContext("identityEpoch",a.context);
  a.login("allowed");await a.flush();
  assert.equal(vm.runInContext("identityEpoch",a.context),first);
  a.login("visitor");a.login("allowed");await a.flush();
  assert.equal(vm.runInContext("identityEpoch",a.context),first+2);
  assert.deepEqual(a.changes,[false,true,false,true]);
});
