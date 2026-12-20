import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
const file = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url),"utf8");
const src = file.slice(file.indexOf("const parcelKey="),file.indexOf("async function hT()"));
function fixture(){
  const store=new Map([["account",JSON.stringify({inventory:[],cards:{4318:3},unlocks:["old"],kafra:93})],["pets",JSON.stringify({pets:{poring:{intimacy:810,acc:true}}})]]);
  const get=k=>JSON.parse(store.get(k));
  const ctx={Ir:"account",bw:"pets",xa:k=>k,ds:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},Lw:get,
    encodeLocal:(_,v)=>v,$wQ0Z:()=>true,D5:250,Aa:k=>k,d:k=>k,notifyCloudCheckpoint(){},
    Zt:new Proxy({},{get:()=>true}),Fo:[{id:"poring",egg:9001},{id:"mastering",egg:9069},{id:"garm",egg:9150},{id:"later",egg:99999}]};
  vm.runInNewContext(src,ctx);
  return {get,ctx,store};
}
test("personal mail checks ownership, grants only missing pets and adds 19 stacks once",()=>{
  const {get,ctx}=fixture();
  const letter=ctx.parcelInbox().mail[0];
  assert.deepEqual(Array.from(letter.attach.pets,p=>p.item),[9069,9150]);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.parcelInbox().pending,0);
  assert.throws(()=>ctx.claimParcel(letter));
  ctx.$wQ0Z=()=>true;
  ctx.claimParcel(letter);
  assert.equal(ctx.parcelInbox().pending,0);
  assert.throws(()=>ctx.claimParcel(letter));
  assert.deepEqual(get("pets").pets.poring,{intimacy:810,acc:true});
  assert.equal(get("pets").pets.garm.intimacy,250);
  assert.equal(get("pets").pets.mastering.intimacy,250);
  assert.equal(get("pets").pets.later,undefined);
  const account=get("account");
  assert.equal(account.cards[4318],13);
  assert.equal(account.kafra,93);
  assert.equal(Object.values(account.cards).filter(v=>v===10).length,18);
  assert.ok(account.unlocks.includes("old"));
});
test("failed inventory write restores pet data and allows retry",()=>{
  const {ctx,store}=fixture(),before=new Map(store),save=ctx.ds.setItem;
  ctx.ds.setItem=(k,v)=>{if(k==="account")throw Error();save(k,v)};
  const letter=ctx.parcelInbox().mail[0];
  assert.throws(()=>ctx.claimParcel(letter));
  assert.deepEqual(store,before);
  ctx.ds.setItem=save;
  ctx.claimParcel(letter);
  assert.equal(ctx.parcelInbox().pending,0);
});
test("a full pet collection still receives cards and a changed collection needs a refresh",()=>{
  const {ctx,store,get}=fixture(),old=ctx.parcelInbox().mail[0];
  store.set("pets",JSON.stringify({pets:{poring:{},garm:{},mastering:{}}}));
  assert.throws(()=>ctx.claimParcel(old));
  const current=ctx.parcelInbox().mail[0];
  assert.equal(current.attach.pets.length,0);
  ctx.claimParcel(current);
  assert.equal(get("account").cards[4318],13);
});
