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
    baseline(){return null}
  });
  vm.runInContext(source.slice(source.indexOf("let ownerVerified"),source.indexOf("export async function installCloud")).replace("export function","function")+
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
